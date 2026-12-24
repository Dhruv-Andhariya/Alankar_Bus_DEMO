import { Router } from 'express';
import { and, asc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { runSeed } from '../db/seed.ts';
import {
  boardingPoints,
  bookingSeats,
  buses,
  busTypes,
  cancellationPolicies,
  cities,
  contactInquiries,
  coupons,
  droppingPoints,
  routes,
  routeStops,
  seatLocks,
  seatTemplates,
  trips,
  tripSeats,
  tripStops,
} from '../db/schema.ts';
import { optionalAuth, type AuthRequest } from '../middleware/auth.ts';
import { formatDurationMinutes, type TripSearchResult } from '../shared/types.ts';
import {
  acquireSeatLocksAtomic,
  buildTripSeatMap,
  countAvailableSeatsFromRecords,
  purgeExpiredLocks,
  releaseSeatLocksForSession,
} from './seatEngine.ts';

export const publicRouter = Router();

let seedPromise: Promise<void> | null = null;
export async function ensureSeededLazily(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      const existing = await db.select({ id: cities.id }).from(cities).limit(1);
      if (existing.length === 0) {
        await runSeed();
      }
    } catch (error) {
      seedPromise = null;
      throw error;
    }
  })();
  return seedPromise;
}

publicRouter.get('/cities', async (_req, res) => {
  try {
    await ensureSeededLazily();
    const rows = await db
      .select()
      .from(cities)
      .where(eq(cities.isActive, true))
      .orderBy(asc(cities.name));
    res.json({ cities: rows });
  } catch (error) {
    console.error('Failed to load cities:', error);
    res.status(500).json({ error: 'Unable to load destinations right now.' });
  }
});

publicRouter.get('/routes', async (_req, res) => {
  try {
    await ensureSeededLazily();
    const allCities = await db.select().from(cities);
    const cityMap = new Map(allCities.map((c) => [c.id, c]));
    const allRoutes = await db
      .select()
      .from(routes)
      .where(eq(routes.isActive, true))
      .orderBy(asc(routes.code));
    const allStops = await db
      .select()
      .from(routeStops)
      .orderBy(asc(routeStops.stopOrder));
    const allTrips = await db
      .select()
      .from(trips)
      .where(eq(trips.isActive, true));

    const payload = allRoutes.map((r) => {
      const origin = cityMap.get(r.originCityId);
      const dest = cityMap.get(r.destinationCityId);
      const stops = allStops
        .filter((s) => s.routeId === r.id)
        .map((s) => ({
          id: s.id,
          cityId: s.cityId,
          cityName: cityMap.get(s.cityId)?.name ?? '',
          stopOrder: s.stopOrder,
          isBypass: s.isBypass,
          allowBoarding: s.allowBoarding,
          allowDropping: s.allowDropping,
          minutesFromOrigin: s.minutesFromOrigin,
          fareFromOrigin: Number(s.fareFromOrigin),
        }));
      const matchingTrips = allTrips.filter((t) => t.routeId === r.id);
      const startingFare =
        matchingTrips.length > 0
          ? Math.min(...matchingTrips.map((t) => Number(t.baseFare)))
          : null;

      return {
        id: r.id,
        code: r.code,
        name: r.name,
        originCity: origin ?? null,
        destinationCity: dest ?? null,
        distanceKm: r.distanceKm,
        estimatedDurationMinutes: r.estimatedDurationMinutes,
        durationLabel: formatDurationMinutes(r.estimatedDurationMinutes),
        allowSegmentBooking: r.allowSegmentBooking,
        isPrimary: r.isPrimary,
        isDemo: r.isDemo,
        notes: r.notes,
        startingFare,
        stops,
        bypassCities: stops.filter((s) => s.isBypass).map((s) => s.cityName),
      };
    });

    res.json({ routes: payload });
  } catch (error) {
    console.error('Failed to load routes:', error);
    res.status(500).json({ error: 'Unable to load routes right now.' });
  }
});

publicRouter.get('/fleet', async (_req, res) => {
  try {
    await ensureSeededLazily();
    const rows = await db
      .select({
        id: buses.id,
        name: buses.name,
        capacity: buses.capacity,
        amenities: buses.amenities,
        imageUrl: buses.imageUrl,
        isDemo: buses.isDemo,
        busTypeName: busTypes.name,
        layoutKind: busTypes.kind,
        isAc: busTypes.isAc,
        busTypeDescription: busTypes.description,
        templateName: seatTemplates.name,
        hasUpperDeck: seatTemplates.hasUpperDeck,
      })
      .from(buses)
      .innerJoin(busTypes, eq(buses.busTypeId, busTypes.id))
      .innerJoin(seatTemplates, eq(buses.seatTemplateId, seatTemplates.id))
      .where(eq(buses.isActive, true));

    res.json({ fleet: rows });
  } catch (error) {
    console.error('Failed to load fleet:', error);
    res.status(500).json({ error: 'Unable to load fleet information.' });
  }
});

publicRouter.get('/policies', async (_req, res) => {
  try {
    await ensureSeededLazily();
    const policyRows = await db
      .select()
      .from(cancellationPolicies)
      .where(eq(cancellationPolicies.isActive, true))
      .orderBy(asc(cancellationPolicies.sortOrder));
    const couponRows = await db
      .select({
        code: coupons.code,
        description: coupons.description,
        discountType: coupons.discountType,
        discountValue: coupons.discountValue,
        maxDiscount: coupons.maxDiscount,
        minOrderAmount: coupons.minOrderAmount,
        isDemo: coupons.isDemo,
      })
      .from(coupons)
      .where(eq(coupons.isActive, true));
    res.json({ cancellationPolicies: policyRows, coupons: couponRows });
  } catch (error) {
    console.error('Failed to load policies:', error);
    res.status(500).json({ error: 'Unable to load policy details.' });
  }
});

publicRouter.get('/trips/search', async (req, res) => {
  try {
    await ensureSeededLazily();
    const schema = z.object({
      from: z.string().min(1),
      to: z.string().min(1),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      passengers: z.coerce.number().int().min(1).max(6).optional().default(1),
    });

    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Please choose origin, destination, and a valid travel date.',
      });
      return;
    }

    const { from, to, date, passengers } = parsed.data;
    if (from === to) {
      res.status(400).json({
        error: 'Origin and destination cannot be the same city.',
      });
      return;
    }

    await purgeExpiredLocks();

    const allCities = await db.select().from(cities);
    const cityMap = new Map(allCities.map((c) => [c.id, c]));
    const fromCityObj =
      allCities.find((c) => c.id === from || c.slug === from.toLowerCase()) ?? null;
    const toCityObj =
      allCities.find((c) => c.id === to || c.slug === to.toLowerCase()) ?? null;

    if (!fromCityObj || !toCityObj) {
      res.json({ trips: [], message: 'No configured service found for the selected cities.' });
      return;
    }

    const activeRoutes = await db
      .select()
      .from(routes)
      .where(eq(routes.isActive, true));
    const allStops = await db
      .select()
      .from(routeStops)
      .orderBy(asc(routeStops.stopOrder));

    const matchedRoutes: Array<{
      route: typeof activeRoutes[number];
      fromStop: typeof allStops[number];
      toStop: typeof allStops[number];
      bypassCities: string[];
    }> = [];

    let bypassBlockedNotice = false;

    for (const r of activeRoutes) {
      const rStops = allStops.filter((s) => s.routeId === r.id);
      const fromStop = rStops.find((s) => s.cityId === fromCityObj.id);
      const toStop = rStops.find((s) => s.cityId === toCityObj.id);
      if (!fromStop || !toStop) continue;
      if (fromStop.stopOrder >= toStop.stopOrder) continue;

      // Enforce strict bypass rule: bypass locations cannot be booked!
      if (fromStop.isBypass || toStop.isBypass || !fromStop.allowBoarding || !toStop.allowDropping) {
        bypassBlockedNotice = true;
        continue;
      }

      // If segment booking is disabled on this route, only allow origin -> destination
      if (!r.allowSegmentBooking) {
        const isFullTrip =
          fromStop.cityId === r.originCityId && toStop.cityId === r.destinationCityId;
        if (!isFullTrip) continue;
      }

      matchedRoutes.push({
        route: r,
        fromStop,
        toStop,
        bypassCities: rStops
          .filter((s) => s.isBypass)
          .map((s) => cityMap.get(s.cityId)?.name ?? '')
          .filter(Boolean),
      });
    }

    if (matchedRoutes.length === 0) {
      res.json({
        trips: [],
        bypassBlocked: bypassBlockedNotice,
        message: bypassBlockedNotice
          ? 'Selected stop is configured as a highway bypass location and is not an authorized passenger terminal on this route.'
          : 'No scheduled services are currently configured for this route and date.',
      });
      return;
    }

    const allTripsOnDate = await db
      .select()
      .from(trips)
      .where(and(eq(trips.journeyDate, date), eq(trips.isActive, true)));

    const allBuses = await db
      .select({
        id: buses.id,
        name: buses.name,
        amenities: buses.amenities,
        imageUrl: buses.imageUrl,
        capacity: buses.capacity,
        busTypeName: busTypes.name,
        layoutKind: busTypes.kind,
        isAc: busTypes.isAc,
      })
      .from(buses)
      .innerJoin(busTypes, eq(buses.busTypeId, busTypes.id));
    const busMap = new Map(allBuses.map((b) => [b.id, b]));

    const allBp = await db.select().from(boardingPoints).where(eq(boardingPoints.isActive, true));
    const allDp = await db.select().from(droppingPoints).where(eq(droppingPoints.isActive, true));

    const results: TripSearchResult[] = [];
    const now = new Date();

    for (const mr of matchedRoutes) {
      const routeTrips = allTripsOnDate.filter(
        (t) => t.routeId === mr.route.id && t.status === 'SCHEDULED',
      );
      for (const t of routeTrips) {
        const bus = busMap.get(t.busId);
        if (!bus) continue;

        const tSeats = await db
          .select({
            seatId: tripSeats.seatId,
            fare: tripSeats.fare,
            isOverrideBlocked: tripSeats.isOverrideBlocked,
          })
          .from(tripSeats)
          .where(eq(tripSeats.tripId, t.id));

        const activeBooked = await db
          .select({
            seatId: bookingSeats.seatId,
            fromStopOrder: bookingSeats.fromStopOrder,
            toStopOrder: bookingSeats.toStopOrder,
          })
          .from(bookingSeats)
          .where(and(eq(bookingSeats.tripId, t.id), eq(bookingSeats.isActive, true)));

        const activeLocks = await db
          .select({
            seatId: seatLocks.seatId,
            fromStopOrder: seatLocks.fromStopOrder,
            toStopOrder: seatLocks.toStopOrder,
          })
          .from(seatLocks)
          .where(and(eq(seatLocks.tripId, t.id), gt(seatLocks.expiresAt, now)));

        const availableSeats = countAvailableSeatsFromRecords({
          totalSeats: tSeats.length,
          tSeats,
          activeBooked,
          activeLocks,
          fromStopOrder: mr.fromStop.stopOrder,
          toStopOrder: mr.toStop.stopOrder,
        });

        // Compute segment fare ratio proportionally if intermediate segment
        const fullDur = mr.route.estimatedDurationMinutes || 420;
        const segDur = Math.max(
          30,
          mr.toStop.minutesFromOrigin - mr.fromStop.minutesFromOrigin,
        );
        const isFullRoute =
          mr.fromStop.cityId === mr.route.originCityId &&
          mr.toStop.cityId === mr.route.destinationCityId;

        const baseMinSeatFare =
          tSeats.length > 0
            ? Math.min(...tSeats.map((s) => Number(s.fare)))
            : Number(t.baseFare);

        const segRatio = isFullRoute
          ? 1
          : Math.min(1, Math.max(0.45, segDur / fullDur));

        const startingFare = Math.round((baseMinSeatFare * segRatio) / 10) * 10;

        const tStops = await db
          .select()
          .from(tripStops)
          .where(eq(tripStops.tripId, t.id));
        const fromTStop = tStops.find((s) => s.stopOrder === mr.fromStop.stopOrder);
        const toTStop = tStops.find((s) => s.stopOrder === mr.toStop.stopOrder);

        if (availableSeats < 0) continue;

        results.push({
          tripId: t.id,
          tripCode: t.tripCode,
          routeId: mr.route.id,
          routeName: mr.route.name,
          routeCode: mr.route.code,
          busId: bus.id,
          busName: bus.name,
          busTypeName: bus.busTypeName,
          layoutKind: bus.layoutKind,
          isAc: bus.isAc,
          busImageUrl: bus.imageUrl,
          amenities: bus.amenities,
          journeyDate: t.journeyDate,
          departureTime: fromTStop?.departureTime || t.departureTime,
          arrivalTime: toTStop?.arrivalTime || t.arrivalTime,
          arrivalDayOffset: t.arrivalDayOffset,
          durationLabel: formatDurationMinutes(isFullRoute ? fullDur : segDur),
          fromCity: {
            id: fromCityObj.id,
            name: fromCityObj.name,
            stopOrder: mr.fromStop.stopOrder,
          },
          toCity: {
            id: toCityObj.id,
            name: toCityObj.name,
            stopOrder: mr.toStop.stopOrder,
          },
          bypassCities: mr.bypassCities,
          boardingPoints: allBp
            .filter((bp) => bp.cityId === fromCityObj.id)
            .map((bp) => ({
              id: bp.id,
              cityId: bp.cityId,
              name: bp.name,
              address: bp.address,
              landmark: bp.landmark,
              offsetMinutes: bp.offsetMinutes,
            })),
          droppingPoints: allDp
            .filter((dp) => dp.cityId === toCityObj.id)
            .map((dp) => ({
              id: dp.id,
              cityId: dp.cityId,
              name: dp.name,
              address: dp.address,
              landmark: dp.landmark,
              offsetMinutes: dp.offsetMinutes,
            })),
          startingFare,
          taxRatePct: Number(t.taxRatePct),
          availableSeats,
          totalSeats: tSeats.length,
          allowSegmentBooking: mr.route.allowSegmentBooking,
          isDemo: t.isDemo,
        });
      }
    }

    const filtered = results.filter((r) => r.availableSeats >= passengers);
    res.json({
      trips: filtered.length > 0 ? filtered : results,
      insufficientForCount: filtered.length === 0 && results.length > 0,
    });
  } catch (error) {
    console.error('Trip search failed:', error);
    res.status(500).json({ error: 'Unable to search buses right now.' });
  }
});

publicRouter.get('/trips/:tripId', async (req, res) => {
  try {
    await ensureSeededLazily();
    const { tripId } = req.params;
    if (!z.string().uuid().safeParse(tripId).success) {
      res.status(400).json({ error: 'Invalid trip identifier.' });
      return;
    }

    const [trip] = await db.select().from(trips).where(eq(trips.id, tripId));
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }

    const [route] = await db.select().from(routes).where(eq(routes.id, trip.routeId));
    const [bus] = await db
      .select({
        id: buses.id,
        name: buses.name,
        capacity: buses.capacity,
        amenities: buses.amenities,
        imageUrl: buses.imageUrl,
        busTypeName: busTypes.name,
        layoutKind: busTypes.kind,
        isAc: busTypes.isAc,
        templateId: seatTemplates.id,
        templateName: seatTemplates.name,
        hasUpperDeck: seatTemplates.hasUpperDeck,
        lowerRows: seatTemplates.lowerRows,
        lowerCols: seatTemplates.lowerCols,
        upperRows: seatTemplates.upperRows,
        upperCols: seatTemplates.upperCols,
        aisleColIndex: seatTemplates.aisleColIndex,
      })
      .from(buses)
      .innerJoin(busTypes, eq(buses.busTypeId, busTypes.id))
      .innerJoin(seatTemplates, eq(buses.seatTemplateId, seatTemplates.id))
      .where(eq(buses.id, trip.busId));

    const allCities = await db.select().from(cities);
    const cityMap = new Map(allCities.map((c) => [c.id, c]));

    const tStops = await db
      .select()
      .from(tripStops)
      .where(eq(tripStops.tripId, trip.id))
      .orderBy(asc(tripStops.stopOrder));

    const stops = tStops.map((s) => ({
      id: s.id,
      cityId: s.cityId,
      cityName: cityMap.get(s.cityId)?.name ?? '',
      stopOrder: s.stopOrder,
      isBypass: s.isBypass,
      allowBoarding: s.allowBoarding,
      allowDropping: s.allowDropping,
      arrivalTime: s.arrivalTime,
      departureTime: s.departureTime,
    }));

    const allBp = await db.select().from(boardingPoints).where(eq(boardingPoints.isActive, true));
    const allDp = await db.select().from(droppingPoints).where(eq(droppingPoints.isActive, true));

    const policies = await db
      .select()
      .from(cancellationPolicies)
      .where(eq(cancellationPolicies.isActive, true))
      .orderBy(asc(cancellationPolicies.sortOrder));

    res.json({
      trip: {
        id: trip.id,
        tripCode: trip.tripCode,
        journeyDate: trip.journeyDate,
        departureTime: trip.departureTime,
        arrivalTime: trip.arrivalTime,
        arrivalDayOffset: trip.arrivalDayOffset,
        baseFare: Number(trip.baseFare),
        taxRatePct: Number(trip.taxRatePct),
        status: trip.status,
        isDemo: trip.isDemo,
      },
      route: {
        id: route.id,
        code: route.code,
        name: route.name,
        distanceKm: route.distanceKm,
        durationLabel: formatDurationMinutes(route.estimatedDurationMinutes),
        allowSegmentBooking: route.allowSegmentBooking,
        notes: route.notes,
        originCityId: route.originCityId,
        destinationCityId: route.destinationCityId,
      },
      bus,
      stops,
      boardingPointsByCity: stops
        .filter((s) => !s.isBypass && s.allowBoarding)
        .reduce<Record<string, typeof allBp>>((acc, s) => {
          acc[s.cityId] = allBp.filter((b) => b.cityId === s.cityId);
          return acc;
        }, {}),
      droppingPointsByCity: stops
        .filter((s) => !s.isBypass && s.allowDropping)
        .reduce<Record<string, typeof allDp>>((acc, s) => {
          acc[s.cityId] = allDp.filter((d) => d.cityId === s.cityId);
          return acc;
        }, {}),
      cancellationPolicies: policies,
    });
  } catch (error) {
    console.error('Failed to fetch trip details:', error);
    res.status(500).json({ error: 'Unable to load bus details.' });
  }
});

publicRouter.get('/trips/:tripId/seats', async (req, res) => {
  try {
    const { tripId } = req.params;
    if (!z.string().uuid().safeParse(tripId).success) {
      res.status(400).json({ error: 'Invalid trip identifier.' });
      return;
    }

    const fromStopOrder = Number(req.query.fromStopOrder ?? 0);
    const toStopOrder = Number(req.query.toStopOrder ?? 99);
    const sessionKey = typeof req.query.sessionKey === 'string' ? req.query.sessionKey : undefined;

    if (!Number.isInteger(fromStopOrder) || !Number.isInteger(toStopOrder) || fromStopOrder >= toStopOrder) {
      res.status(400).json({ error: 'Invalid journey segment stop range.' });
      return;
    }

    const [trip] = await db.select().from(trips).where(eq(trips.id, tripId));
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }

    const seatMap = await buildTripSeatMap({
      tripId,
      fromStopOrder,
      toStopOrder,
      sessionKey,
    });

    res.json({ seats: seatMap, serverTime: new Date().toISOString() });
  } catch (error) {
    console.error('Failed to load seat map:', error);
    res.status(500).json({ error: 'Unable to load seat layout right now.' });
  }
});

publicRouter.post('/seats/lock', optionalAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    tripId: z.string().uuid(),
    seatIds: z.array(z.string().uuid()).min(1).max(6),
    fromStopOrder: z.number().int().min(0),
    toStopOrder: z.number().int().min(1),
    sessionKey: z.string().min(8).max(128),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid seat lock request.' });
    return;
  }

  try {
    const result = await acquireSeatLocksAtomic({
      ...parsed.data,
      userId: req.dbUser?.id ?? null,
    });
    if (!result.ok) {
      res.status(409).json(result);
      return;
    }
    res.json(result);
  } catch (error) {
    console.error('Seat lock error:', error);
    res.status(500).json({ error: 'Unable to lock selected seats right now.' });
  }
});

publicRouter.post('/seats/release', async (req, res) => {
  const schema = z.object({
    tripId: z.string().uuid(),
    seatIds: z.array(z.string().uuid()).optional(),
    sessionKey: z.string().min(8).max(128),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid seat release request.' });
    return;
  }

  try {
    const released = await releaseSeatLocksForSession(parsed.data);
    res.json({ ok: true, releasedSeatIds: released });
  } catch (error) {
    console.error('Seat release error:', error);
    res.status(500).json({ error: 'Unable to release seat lock.' });
  }
});

publicRouter.post('/coupons/validate', async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(2).max(32),
    orderAmount: z.number().positive(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid promo code.' });
    return;
  }

  try {
    const code = parsed.data.code.toUpperCase();
    const [coupon] = await db
      .select()
      .from(coupons)
      .where(and(eq(coupons.code, code), eq(coupons.isActive, true)));

    if (!coupon) {
      res.status(404).json({ error: 'Promo code not found or inactive.' });
      return;
    }
    if (coupon.expiresAt && coupon.expiresAt < new Date()) {
      res.status(400).json({ error: 'This promo code has expired.' });
      return;
    }
    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
      res.status(400).json({ error: 'Promo code usage limit reached.' });
      return;
    }
    if (parsed.data.orderAmount < Number(coupon.minOrderAmount)) {
      res.status(400).json({
        error: `Minimum order value for ${code} is ₹${Math.round(Number(coupon.minOrderAmount))}.`,
      });
      return;
    }

    let discount =
      coupon.discountType === 'FLAT'
        ? Number(coupon.discountValue)
        : (parsed.data.orderAmount * Number(coupon.discountValue)) / 100;

    if (coupon.maxDiscount) {
      discount = Math.min(discount, Number(coupon.maxDiscount));
    }
    discount = Math.min(discount, parsed.data.orderAmount);

    res.json({
      valid: true,
      code: coupon.code,
      description: coupon.description,
      discountAmount: Number(discount.toFixed(2)),
    });
  } catch (error) {
    console.error('Coupon validation error:', error);
    res.status(500).json({ error: 'Unable to verify promo code.' });
  }
});

publicRouter.post('/contact', async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email(),
    phone: z.string().trim().max(20).optional().default(''),
    subject: z.string().trim().min(3).max(140),
    message: z.string().trim().min(10).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required inquiry fields.' });
    return;
  }

  try {
    const [row] = await db.insert(contactInquiries).values(parsed.data).returning();
    res.status(201).json({
      ok: true,
      id: row.id,
      message: 'Your message has been received by the Alankar Travels desk.',
    });
  } catch (error) {
    console.error('Contact form error:', error);
    res.status(500).json({ error: 'Unable to submit your message right now.' });
  }
});
