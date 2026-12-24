import crypto from 'node:crypto';
import { Router } from 'express';
import { and, asc, desc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  auditLogs,
  boardingPoints,
  bookings,
  bookingSeats,
  bookingSegments,
  buses,
  busTypes,
  cancellationPolicies,
  cities,
  contactInquiries,
  coupons,
  droppingPoints,
  passengers,
  payments,
  refunds,
  roles,
  routes,
  routeStops,
  seatLocks,
  seats,
  seatTemplates,
  trips,
  tripSeats,
  tripStops,
  userRoles,
  users,
} from '../db/schema.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../middleware/auth.ts';
import { broadcastTripUpdate } from './ws.ts';

export const adminRouter = Router();

// Every admin route requires Firebase Auth + operational role
adminRouter.use(requireAuth);

const ALL_OPS = ['SUPER_ADMIN', 'STAFF', 'ACCOUNTANT'] as const;
const OPS_WRITE = ['SUPER_ADMIN', 'STAFF'] as const;

function sanitizeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  const trimmed = s.replace(/\r?\n/g, ' ');
  // Neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${safe.replace(/"/g, '""')}"`;
}

function addMinutesToHHMM(hhmm: string, minsToAdd: number): { time: string; dayOffset: number } {
  const [h, m] = hhmm.split(':').map(Number);
  const total = h * 60 + m + minsToAdd;
  const dayOffset = Math.floor(total / 1440);
  const rem = ((total % 1440) + 1440) % 1440;
  return {
    time: `${String(Math.floor(rem / 60)).padStart(2, '0')}:${String(rem % 60).padStart(2, '0')}`,
    dayOffset,
  };
}

adminRouter.get('/overview', requireRoles([...ALL_OPS]), async (_req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const allBookings = await db.select().from(bookings);
    const allPayments = await db.select().from(payments);
    const allRefunds = await db.select().from(refunds);
    const allTrips = await db.select().from(trips);
    const allBuses = await db.select().from(buses).where(eq(buses.isActive, true));
    const allRoutes = await db.select().from(routes);
    const activeBookingSeats = await db
      .select()
      .from(bookingSeats)
      .where(eq(bookingSeats.isActive, true));

    const routeMap = new Map(allRoutes.map((r) => [r.id, r]));
    const tripMap = new Map(allTrips.map((t) => [t.id, t]));

    const confirmedBookings = allBookings.filter((b) => b.status === 'CONFIRMED');
    const todayBookings = allBookings.filter(
      (b) => b.createdAt.toISOString().slice(0, 10) === today,
    );
    const upcomingTrips = allTrips.filter(
      (t) => t.journeyDate >= today && t.status === 'SCHEDULED',
    );
    const successfulPayments = allPayments.filter((p) => p.status === 'SUCCESS');
    const pendingPayments = allPayments.filter((p) => p.status === 'PENDING');

    const totalRevenue = successfulPayments.reduce((acc, p) => acc + Number(p.amount), 0);
    const totalRefundAmount = allRefunds.reduce((acc, r) => acc + Number(r.amount), 0);

    const totalCapacityAcrossUpcoming = upcomingTrips.reduce((acc, t) => {
      const bus = allBuses.find((b) => b.id === t.busId);
      return acc + (bus?.capacity ?? 30);
    }, 0);
    const seatOccupancyPct =
      totalCapacityAcrossUpcoming > 0
        ? Math.min(
            100,
            Math.round((activeBookingSeats.length / totalCapacityAcrossUpcoming) * 100),
          )
        : 0;

    // Route performance chart data
    const revenueByRoute = new Map<string, { route: string; revenue: number; bookings: number }>();
    for (const bk of confirmedBookings) {
      const trip = tripMap.get(bk.tripId);
      const route = trip ? routeMap.get(trip.routeId) : undefined;
      const key = route?.name ?? 'Unknown';
      const entry = revenueByRoute.get(key) ?? { route: key, revenue: 0, bookings: 0 };
      entry.revenue += Number(bk.totalAmount);
      entry.bookings += 1;
      revenueByRoute.set(key, entry);
    }

    // Daily trend (last 7 dates present)
    const dailyMap = new Map<string, { date: string; revenue: number; bookings: number }>();
    for (const bk of allBookings) {
      const d = bk.createdAt.toISOString().slice(0, 10);
      const cur = dailyMap.get(d) ?? { date: d, revenue: 0, bookings: 0 };
      cur.bookings += 1;
      if (bk.status === 'CONFIRMED') cur.revenue += Number(bk.totalAmount);
      dailyMap.set(d, cur);
    }

    res.json({
      kpis: {
        totalBookings: allBookings.length,
        confirmedBookings: confirmedBookings.length,
        todayBookings: todayBookings.length,
        upcomingJourneys: upcomingTrips.length,
        totalRevenue: Number(totalRevenue.toFixed(2)),
        pendingPayments: pendingPayments.length,
        successfulPayments: successfulPayments.length,
        refundCount: allRefunds.length,
        refundAmount: Number(totalRefundAmount.toFixed(2)),
        seatOccupancyPct,
        activeBuses: allBuses.length,
      },
      routePerformance: Array.from(revenueByRoute.values()),
      dailyTrend: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    });
  } catch (error) {
    console.error('Admin overview failed:', error);
    res.status(500).json({ error: 'Unable to load dashboard analytics.' });
  }
});

adminRouter.get('/meta', requireRoles([...ALL_OPS]), async (_req, res) => {
  try {
    const [cityRows, busTypeRows, tplRows, roleRows, bpRows, dpRows] = await Promise.all([
      db.select().from(cities).orderBy(asc(cities.name)),
      db.select().from(busTypes).orderBy(asc(busTypes.name)),
      db.select().from(seatTemplates).orderBy(asc(seatTemplates.name)),
      db.select().from(roles),
      db.select().from(boardingPoints),
      db.select().from(droppingPoints),
    ]);
    res.json({
      cities: cityRows,
      busTypes: busTypeRows,
      seatTemplates: tplRows,
      roles: roleRows,
      boardingPoints: bpRows,
      droppingPoints: dpRows,
    });
  } catch (error) {
    console.error('Admin meta error:', error);
    res.status(500).json({ error: 'Unable to load reference data.' });
  }
});

// Bus management
adminRouter.get('/buses', requireRoles([...ALL_OPS]), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: buses.id,
        name: buses.name,
        registrationNumber: buses.registrationNumber,
        busTypeId: buses.busTypeId,
        busTypeName: busTypes.name,
        seatTemplateId: buses.seatTemplateId,
        seatTemplateName: seatTemplates.name,
        capacity: buses.capacity,
        amenities: buses.amenities,
        imageUrl: buses.imageUrl,
        isDemo: buses.isDemo,
        isActive: buses.isActive,
        createdAt: buses.createdAt,
      })
      .from(buses)
      .innerJoin(busTypes, eq(buses.busTypeId, busTypes.id))
      .innerJoin(seatTemplates, eq(buses.seatTemplateId, seatTemplates.id))
      .orderBy(desc(buses.createdAt));
    res.json({ buses: rows });
  } catch (error) {
    console.error('Admin buses list error:', error);
    res.status(500).json({ error: 'Unable to load buses.' });
  }
});

adminRouter.post('/buses', requireRoles([...OPS_WRITE]), async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(120),
    registrationNumber: z.string().trim().min(4).max(32),
    busTypeId: z.string().uuid(),
    seatTemplateId: z.string().uuid(),
    amenities: z.array(z.string()).default([]),
    imageUrl: z.string().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all bus fields.' });
    return;
  }

  try {
    const [tpl] = await db
      .select()
      .from(seatTemplates)
      .where(eq(seatTemplates.id, parsed.data.seatTemplateId));
    if (!tpl) {
      res.status(400).json({ error: 'Selected seat template not found.' });
      return;
    }

    const [created] = await db
      .insert(buses)
      .values({
        name: parsed.data.name,
        registrationNumber: parsed.data.registrationNumber.toUpperCase(),
        busTypeId: parsed.data.busTypeId,
        seatTemplateId: parsed.data.seatTemplateId,
        capacity: tpl.totalSeats,
        amenities: parsed.data.amenities,
        imageUrl: parsed.data.imageUrl,
        isDemo: false,
      })
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'BUS_CREATED',
      entityType: 'bus',
      entityId: created.id,
      details: { name: created.name, registrationNumber: created.registrationNumber },
    });

    res.status(201).json({ bus: created });
  } catch (error) {
    console.error('Create bus error:', error);
    res.status(400).json({ error: 'Could not add bus. Check that registration number is unique.' });
  }
});

adminRouter.patch('/buses/:id', requireRoles([...OPS_WRITE]), async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(120).optional(),
    isActive: z.boolean().optional(),
    amenities: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !z.string().uuid().safeParse(req.params.id).success) {
    res.status(400).json({ error: 'Invalid bus update request.' });
    return;
  }

  try {
    const [updated] = await db
      .update(buses)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(buses.id, req.params.id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Bus not found.' });
      return;
    }

    await db.insert(auditLogs).values({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'BUS_UPDATED',
      entityType: 'bus',
      entityId: updated.id,
      details: parsed.data,
    });

    res.json({ bus: updated });
  } catch (error) {
    console.error('Update bus error:', error);
    res.status(500).json({ error: 'Unable to update bus.' });
  }
});

// Route management (with explicit bypass vs boarding/dropping controls)
adminRouter.get('/routes', requireRoles([...ALL_OPS]), async (_req, res) => {
  try {
    const [routeRows, stopRows, cityRows] = await Promise.all([
      db.select().from(routes).orderBy(asc(routes.code)),
      db.select().from(routeStops).orderBy(asc(routeStops.stopOrder)),
      db.select().from(cities),
    ]);
    const cityMap = new Map(cityRows.map((c) => [c.id, c.name]));

    const payload = routeRows.map((r) => ({
      ...r,
      originName: cityMap.get(r.originCityId) ?? '',
      destinationName: cityMap.get(r.destinationCityId) ?? '',
      stops: stopRows
        .filter((s) => s.routeId === r.id)
        .map((s) => ({ ...s, cityName: cityMap.get(s.cityId) ?? '' })),
    }));
    res.json({ routes: payload });
  } catch (error) {
    console.error('Admin routes error:', error);
    res.status(500).json({ error: 'Unable to load routes.' });
  }
});

adminRouter.post('/routes', requireRoles([...OPS_WRITE]), async (req: AuthRequest, res) => {
  const schema = z.object({
    code: z.string().trim().min(3).max(20),
    name: z.string().trim().min(3).max(120),
    originCityId: z.string().uuid(),
    destinationCityId: z.string().uuid(),
    distanceKm: z.number().int().positive().optional(),
    estimatedDurationMinutes: z.number().int().positive().optional(),
    allowSegmentBooking: z.boolean().default(false),
    notes: z.string().max(500).optional().default(''),
    stops: z
      .array(
        z.object({
          cityId: z.string().uuid(),
          stopOrder: z.number().int().min(0),
          isBypass: z.boolean(),
          allowBoarding: z.boolean(),
          allowDropping: z.boolean(),
          minutesFromOrigin: z.number().int().min(0),
        }),
      )
      .min(2),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid route definition.' });
    return;
  }

  try {
    const created = await db.transaction(async (tx) => {
      const [r] = await tx
        .insert(routes)
        .values({
          code: parsed.data.code.toUpperCase(),
          name: parsed.data.name,
          originCityId: parsed.data.originCityId,
          destinationCityId: parsed.data.destinationCityId,
          distanceKm: parsed.data.distanceKm ?? null,
          estimatedDurationMinutes: parsed.data.estimatedDurationMinutes ?? null,
          allowSegmentBooking: parsed.data.allowSegmentBooking,
          notes: parsed.data.notes,
          isDemo: false,
        })
        .returning();

      for (const s of parsed.data.stops) {
        await tx.insert(routeStops).values({
          routeId: r.id,
          cityId: s.cityId,
          stopOrder: s.stopOrder,
          isBypass: s.isBypass,
          // Strictly enforce: bypass stops can NEVER allow boarding or dropping
          allowBoarding: s.isBypass ? false : s.allowBoarding,
          allowDropping: s.isBypass ? false : s.allowDropping,
          minutesFromOrigin: s.minutesFromOrigin,
        });
      }

      return r;
    });

    await db.insert(auditLogs).values({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'ROUTE_CREATED',
      entityType: 'route',
      entityId: created.id,
      details: { code: created.code, name: created.name },
    });

    res.status(201).json({ route: created });
  } catch (error) {
    console.error('Create route error:', error);
    res.status(400).json({ error: 'Could not create route. Ensure code is unique.' });
  }
});

adminRouter.patch('/routes/:id', requireRoles([...OPS_WRITE]), async (req: AuthRequest, res) => {
  const schema = z.object({
    allowSegmentBooking: z.boolean().optional(),
    isActive: z.boolean().optional(),
    notes: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !z.string().uuid().safeParse(req.params.id).success) {
    res.status(400).json({ error: 'Invalid route update.' });
    return;
  }

  try {
    const [updated] = await db
      .update(routes)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(routes.id, req.params.id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Route not found.' });
      return;
    }

    await db.insert(auditLogs).values({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'ROUTE_UPDATED',
      entityType: 'route',
      entityId: updated.id,
      details: parsed.data,
    });

    res.json({ route: updated });
  } catch (error) {
    console.error('Route update error:', error);
    res.status(500).json({ error: 'Unable to update route.' });
  }
});

// Trip management
adminRouter.get('/trips', requireRoles([...ALL_OPS]), async (_req, res) => {
  try {
    const [tripRows, routeRows, busRows, activeBooked, activeLocks] = await Promise.all([
      db.select().from(trips).orderBy(desc(trips.journeyDate), asc(trips.departureTime)),
      db.select().from(routes),
      db.select().from(buses),
      db.select().from(bookingSeats).where(eq(bookingSeats.isActive, true)),
      db.select().from(seatLocks).where(gt(seatLocks.expiresAt, new Date())),
    ]);
    const routeMap = new Map(routeRows.map((r) => [r.id, r]));
    const busMap = new Map(busRows.map((b) => [b.id, b]));

    const payload = tripRows.map((t) => {
      const bus = busMap.get(t.busId);
      const bookedCount = activeBooked.filter((b) => b.tripId === t.id).length;
      const lockedCount = activeLocks.filter((l) => l.tripId === t.id).length;
      return {
        ...t,
        baseFare: Number(t.baseFare),
        taxRatePct: Number(t.taxRatePct),
        routeName: routeMap.get(t.routeId)?.name ?? '',
        routeCode: routeMap.get(t.routeId)?.code ?? '',
        busName: bus?.name ?? '',
        capacity: bus?.capacity ?? 0,
        bookedCount,
        lockedCount,
      };
    });
    res.json({ trips: payload });
  } catch (error) {
    console.error('Admin trips list error:', error);
    res.status(500).json({ error: 'Unable to load trips.' });
  }
});

adminRouter.post('/trips', requireRoles([...OPS_WRITE]), async (req: AuthRequest, res) => {
  const schema = z.object({
    routeId: z.string().uuid(),
    busId: z.string().uuid(),
    journeyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    departureTime: z.string().regex(/^\d{2}:\d{2}$/),
    baseFare: z.number().positive(),
    taxRatePct: z.number().min(0).max(28).default(5),
    operatingDays: z.string().max(60).optional().default('Daily'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all trip schedule fields.' });
    return;
  }

  try {
    const [route] = await db.select().from(routes).where(eq(routes.id, parsed.data.routeId));
    const [bus] = await db.select().from(buses).where(eq(buses.id, parsed.data.busId));
    if (!route || !bus) {
      res.status(400).json({ error: 'Route or bus not found.' });
      return;
    }

    const duration = route.estimatedDurationMinutes ?? 420;
    const arr = addMinutesToHHMM(parsed.data.departureTime, duration);
    const tripCode = `AT-${route.code.replace(/[^A-Z0-9]/g, '').slice(0, 4)}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const created = await db.transaction(async (tx) => {
      const [trip] = await tx
        .insert(trips)
        .values({
          tripCode,
          routeId: route.id,
          busId: bus.id,
          journeyDate: parsed.data.journeyDate,
          departureTime: parsed.data.departureTime,
          arrivalTime: arr.time,
          arrivalDayOffset: arr.dayOffset,
          baseFare: parsed.data.baseFare.toFixed(2),
          taxRatePct: parsed.data.taxRatePct.toFixed(2),
          operatingDays: parsed.data.operatingDays,
          status: 'SCHEDULED',
          isDemo: false,
        })
        .returning();

      const rStops = await tx
        .select()
        .from(routeStops)
        .where(eq(routeStops.routeId, route.id))
        .orderBy(asc(routeStops.stopOrder));

      await tx.insert(tripStops).values(
        rStops.map((rs) => {
          const st = addMinutesToHHMM(parsed.data.departureTime, rs.minutesFromOrigin);
          return {
            tripId: trip.id,
            routeStopId: rs.id,
            cityId: rs.cityId,
            stopOrder: rs.stopOrder,
            arrivalTime: st.time,
            departureTime: st.time,
            isBypass: rs.isBypass,
            allowBoarding: rs.allowBoarding,
            allowDropping: rs.allowDropping,
          };
        }),
      );

      const tplSeats = await tx
        .select()
        .from(seats)
        .where(eq(seats.templateId, bus.seatTemplateId));

      await tx.insert(tripSeats).values(
        tplSeats.map((s) => ({
          tripId: trip.id,
          seatId: s.id,
          seatNumber: s.seatNumber,
          fare: (parsed.data.baseFare + Number(s.fareDelta)).toFixed(2),
        })),
      );

      return trip;
    });

    await db.insert(auditLogs).values({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'TRIP_CREATED',
      entityType: 'trip',
      entityId: created.id,
      details: { tripCode: created.tripCode, journeyDate: created.journeyDate, baseFare: parsed.data.baseFare },
    });

    res.status(201).json({ trip: created });
  } catch (error) {
    console.error('Create trip error:', error);
    res.status(500).json({ error: 'Unable to schedule trip.' });
  }
});

// Admin seat inspector & override (never overwrites active booked seat)
adminRouter.get('/trips/:tripId/seats', requireRoles([...OPS_WRITE]), async (req, res) => {
  try {
    const { tripId } = req.params;
    const tSeats = await db
      .select({
        id: tripSeats.id,
        seatId: tripSeats.seatId,
        seatNumber: tripSeats.seatNumber,
        fare: tripSeats.fare,
        isOverrideBlocked: tripSeats.isOverrideBlocked,
        overrideNote: tripSeats.overrideNote,
        deck: seats.deck,
        seatKind: seats.seatKind,
        position: seats.position,
      })
      .from(tripSeats)
      .innerJoin(seats, eq(tripSeats.seatId, seats.id))
      .where(eq(tripSeats.tripId, tripId));

    const booked = await db
      .select()
      .from(bookingSeats)
      .where(and(eq(bookingSeats.tripId, tripId), eq(bookingSeats.isActive, true)));

    const locks = await db
      .select()
      .from(seatLocks)
      .where(and(eq(seatLocks.tripId, tripId), gt(seatLocks.expiresAt, new Date())));

    res.json({
      seats: tSeats.map((s) => {
        const b = booked.find((x) => x.seatId === s.seatId);
        const l = locks.find((x) => x.seatId === s.seatId);
        return {
          ...s,
          fare: Number(s.fare),
          bookedGender: b?.passengerGender ?? null,
          isBooked: Boolean(b),
          lockExpiresAt: l?.expiresAt ?? null,
        };
      }),
    });
  } catch (error) {
    console.error('Admin seat inspect error:', error);
    res.status(500).json({ error: 'Unable to inspect trip seats.' });
  }
});

adminRouter.patch('/trips/:tripId/seats/:seatId', requireRoles(['SUPER_ADMIN']), async (req: AuthRequest, res) => {
  const schema = z.object({
    fare: z.number().positive().optional(),
    isOverrideBlocked: z.boolean().optional(),
    overrideNote: z.string().max(200).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid seat override request.' });
    return;
  }

  try {
    const { tripId, seatId } = req.params;
    const activeBooked = await db
      .select()
      .from(bookingSeats)
      .where(
        and(
          eq(bookingSeats.tripId, tripId),
          eq(bookingSeats.seatId, seatId),
          eq(bookingSeats.isActive, true),
        ),
      );
    if (activeBooked.length > 0 && parsed.data.isOverrideBlocked) {
      res.status(409).json({
        error: 'Cannot block a seat with an active confirmed booking. Cancel the booking first.',
      });
      return;
    }

    const updateSet: Record<string, unknown> = {};
    if (parsed.data.fare !== undefined) updateSet['fare'] = parsed.data.fare.toFixed(2);
    if (parsed.data.isOverrideBlocked !== undefined)
      updateSet['isOverrideBlocked'] = parsed.data.isOverrideBlocked;
    if (parsed.data.overrideNote !== undefined)
      updateSet['overrideNote'] = parsed.data.overrideNote;

    const [updated] = await db
      .update(tripSeats)
      .set(updateSet)
      .where(and(eq(tripSeats.tripId, tripId), eq(tripSeats.seatId, seatId)))
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'TRIP_SEAT_OVERRIDE',
      entityType: 'trip_seat',
      entityId: updated.id,
      details: { tripId, seatId, ...parsed.data },
    });

    broadcastTripUpdate(tripId, { type: 'trip:updated', seatIds: [seatId] });
    res.json({ seat: updated });
  } catch (error) {
    console.error('Seat override error:', error);
    res.status(500).json({ error: 'Unable to update seat configuration.' });
  }
});

// Booking management
adminRouter.get('/bookings', requireRoles([...ALL_OPS]), async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';

    const [bkRows, tripRows, routeRows, cityRows, paxRows, pmRows, rfRows] = await Promise.all([
      db.select().from(bookings).orderBy(desc(bookings.createdAt)),
      db.select().from(trips),
      db.select().from(routes),
      db.select().from(cities),
      db.select().from(passengers),
      db.select().from(payments),
      db.select().from(refunds),
    ]);

    const tripMap = new Map(tripRows.map((t) => [t.id, t]));
    const routeMap = new Map(routeRows.map((r) => [r.id, r]));
    const cityMap = new Map(cityRows.map((c) => [c.id, c.name]));

    let items = bkRows.map((b) => {
      const trip = tripMap.get(b.tripId);
      const route = trip ? routeMap.get(trip.routeId) : undefined;
      const pax = paxRows.filter((p) => p.bookingId === b.id);
      const pm = pmRows.find((p) => p.bookingId === b.id);
      const rf = rfRows.find((r) => r.bookingId === b.id);
      return {
        id: b.id,
        pnr: b.pnr,
        status: b.status,
        contactName: b.contactName,
        contactEmail: b.contactEmail,
        contactPhone: b.contactPhone,
        fromCity: cityMap.get(b.fromCityId) ?? '',
        toCity: cityMap.get(b.toCityId) ?? '',
        routeName: route?.name ?? '',
        journeyDate: trip?.journeyDate ?? '',
        departureTime: trip?.departureTime ?? '',
        seatNumbers: pax.map((p) => p.seatNumber),
        passengers: pax.map((p) => ({ fullName: p.fullName, age: p.age, gender: p.gender, seatNumber: p.seatNumber })),
        totalAmount: Number(b.totalAmount),
        paymentStatus: pm?.status ?? 'PENDING',
        paymentMode: pm?.mode ?? 'SANDBOX',
        refundStatus: rf?.status ?? null,
        refundAmount: rf ? Number(rf.amount) : 0,
        createdAt: b.createdAt,
      };
    });

    if (statusFilter && statusFilter !== 'ALL') {
      items = items.filter((i) => i.status === statusFilter);
    }
    if (q) {
      items = items.filter(
        (i) =>
          i.pnr.toLowerCase().includes(q) ||
          i.contactName.toLowerCase().includes(q) ||
          i.contactEmail.toLowerCase().includes(q) ||
          i.contactPhone.toLowerCase().includes(q),
      );
    }

    res.json({ bookings: items });
  } catch (error) {
    console.error('Admin bookings error:', error);
    res.status(500).json({ error: 'Unable to load bookings.' });
  }
});

// Customers
adminRouter.get('/customers', requireRoles([...OPS_WRITE]), async (_req, res) => {
  try {
    const [userRows, bkRows, urRows, roleRows] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(bookings),
      db.select().from(userRoles),
      db.select().from(roles),
    ]);
    const roleMap = new Map(roleRows.map((r) => [r.id, r.code]));

    const payload = userRows.map((u) => {
      const userBks = bkRows.filter((b) => b.userId === u.id);
      const uRoles = urRows
        .filter((ur) => ur.userId === u.id)
        .map((ur) => roleMap.get(ur.roleId))
        .filter(Boolean);
      return {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        isActive: u.isActive,
        roles: uRoles,
        bookingCount: userBks.length,
        totalSpent: userBks
          .filter((b) => b.status === 'CONFIRMED')
          .reduce((acc, b) => acc + Number(b.totalAmount), 0),
        createdAt: u.createdAt,
      };
    });
    res.json({ customers: payload });
  } catch (error) {
    console.error('Admin customers error:', error);
    res.status(500).json({ error: 'Unable to load customers.' });
  }
});

// Payments & Refunds
adminRouter.get('/payments', requireRoles([...ALL_OPS]), async (_req, res) => {
  try {
    const [pmRows, rfRows, bkRows] = await Promise.all([
      db.select().from(payments).orderBy(desc(payments.createdAt)),
      db.select().from(refunds).orderBy(desc(refunds.createdAt)),
      db.select().from(bookings),
    ]);
    const bkMap = new Map(bkRows.map((b) => [b.id, b]));

    res.json({
      payments: pmRows.map((p) => ({
        id: p.id,
        orderId: p.orderId,
        paymentId: p.paymentId,
        pnr: bkMap.get(p.bookingId)?.pnr ?? '',
        contactName: bkMap.get(p.bookingId)?.contactName ?? '',
        amount: Number(p.amount),
        currency: p.currency,
        method: p.method,
        mode: p.mode,
        status: p.status,
        failureReason: p.failureReason,
        createdAt: p.createdAt,
      })),
      refunds: rfRows.map((r) => ({
        id: r.id,
        refundRef: r.refundRef,
        pnr: bkMap.get(r.bookingId)?.pnr ?? '',
        amount: Number(r.amount),
        cancellationCharge: Number(r.cancellationCharge),
        refundPercent: r.refundPercent,
        status: r.status,
        reason: r.reason,
        processedAt: r.processedAt,
        createdAt: r.createdAt,
      })),
    });
  } catch (error) {
    console.error('Admin payments error:', error);
    res.status(500).json({ error: 'Unable to load payment records.' });
  }
});

adminRouter.patch('/refunds/:id', requireRoles(['SUPER_ADMIN', 'ACCOUNTANT']), async (req: AuthRequest, res) => {
  const schema = z.object({
    status: z.enum(['PROCESSING', 'COMPLETED', 'FAILED']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !z.string().uuid().safeParse(req.params.id).success) {
    res.status(400).json({ error: 'Invalid refund update.' });
    return;
  }

  try {
    const [updated] = await db
      .update(refunds)
      .set({
        status: parsed.data.status,
        processedByUserId: req.dbUser!.id,
        processedAt: parsed.data.status === 'COMPLETED' ? new Date() : null,
      })
      .where(eq(refunds.id, req.params.id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Refund record not found.' });
      return;
    }

    if (parsed.data.status === 'COMPLETED') {
      await db
        .update(bookings)
        .set({ status: 'REFUNDED', updatedAt: new Date() })
        .where(eq(bookings.id, updated.bookingId));
      if (updated.paymentId) {
        await db
          .update(payments)
          .set({ status: 'REFUNDED', updatedAt: new Date() })
          .where(eq(payments.id, updated.paymentId));
      }
    }

    await db.insert(auditLogs).values({
      actorUserId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'REFUND_STATUS_UPDATED',
      entityType: 'refund',
      entityId: updated.id,
      details: { refundRef: updated.refundRef, status: parsed.data.status },
    });

    res.json({ refund: updated });
  } catch (error) {
    console.error('Update refund error:', error);
    res.status(500).json({ error: 'Unable to update refund status.' });
  }
});

// Policies, Coupons, Inquiries, Audit Logs
adminRouter.get('/policies', requireRoles([...ALL_OPS]), async (_req, res) => {
  const [pol, cp, inq] = await Promise.all([
    db.select().from(cancellationPolicies).orderBy(asc(cancellationPolicies.sortOrder)),
    db.select().from(coupons).orderBy(desc(coupons.createdAt)),
    db.select().from(contactInquiries).orderBy(desc(contactInquiries.createdAt)),
  ]);
  res.json({ cancellationPolicies: pol, coupons: cp, inquiries: inq });
});

adminRouter.patch('/policies/:id', requireRoles(['SUPER_ADMIN']), async (req: AuthRequest, res) => {
  const schema = z.object({
    refundPercent: z.number().int().min(0).max(100),
    label: z.string().trim().min(3).max(140).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !z.string().uuid().safeParse(req.params.id).success) {
    res.status(400).json({ error: 'Invalid cancellation policy update.' });
    return;
  }
  const [updated] = await db
    .update(cancellationPolicies)
    .set({ ...parsed.data, isDemo: false, updatedAt: new Date() })
    .where(eq(cancellationPolicies.id, req.params.id))
    .returning();
  await db.insert(auditLogs).values({
    actorUserId: req.dbUser!.id,
    actorEmail: req.dbUser!.email,
    action: 'POLICY_UPDATED',
    entityType: 'cancellation_policy',
    entityId: req.params.id,
    details: parsed.data,
  });
  res.json({ policy: updated });
});

adminRouter.post('/coupons', requireRoles(['SUPER_ADMIN']), async (req: AuthRequest, res) => {
  const schema = z.object({
    code: z.string().trim().min(3).max(24),
    description: z.string().trim().max(200).optional().default(''),
    discountType: z.enum(['PERCENT', 'FLAT']),
    discountValue: z.number().positive(),
    maxDiscount: z.number().positive().optional(),
    minOrderAmount: z.number().min(0).default(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid coupon details.' });
    return;
  }
  try {
    const [created] = await db
      .insert(coupons)
      .values({
        code: parsed.data.code.toUpperCase(),
        description: parsed.data.description,
        discountType: parsed.data.discountType,
        discountValue: parsed.data.discountValue.toFixed(2),
        maxDiscount: parsed.data.maxDiscount ? parsed.data.maxDiscount.toFixed(2) : null,
        minOrderAmount: parsed.data.minOrderAmount.toFixed(2),
        isDemo: false,
      })
      .returning();
    res.status(201).json({ coupon: created });
  } catch {
    res.status(400).json({ error: 'Coupon code already exists.' });
  }
});

adminRouter.get('/audit-logs', requireRoles(['SUPER_ADMIN']), async (_req, res) => {
  const logs = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(100);
  res.json({ logs });
});

// CSV Export
adminRouter.get('/reports/export', requireRoles([...ALL_OPS]), async (req, res) => {
  const type = req.query.type === 'payments' ? 'payments' : 'bookings';
  try {
    let csv = '';
    if (type === 'bookings') {
      const rows = await db.select().from(bookings).orderBy(desc(bookings.createdAt));
      csv += 'PNR,Status,Contact Name,Email,Phone,Base Fare,Tax,Discount,Total,Coupon,Created At\n';
      for (const r of rows) {
        csv += [
          r.pnr,
          r.status,
          r.contactName,
          r.contactEmail,
          r.contactPhone,
          r.baseFare,
          r.taxAmount,
          r.discountAmount,
          r.totalAmount,
          r.couponCode ?? '',
          r.createdAt.toISOString(),
        ]
          .map(sanitizeCsvCell)
          .join(',') + '\n';
      }
    } else {
      const rows = await db.select().from(payments).orderBy(desc(payments.createdAt));
      csv += 'Order ID,Payment ID,Gateway,Mode,Amount,Currency,Method,Status,Created At\n';
      for (const r of rows) {
        csv += [
          r.orderId,
          r.paymentId ?? '',
          r.gateway,
          r.mode,
          r.amount,
          r.currency,
          r.method,
          r.status,
          r.createdAt.toISOString(),
        ]
          .map(sanitizeCsvCell)
          .join(',') + '\n';
      }
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="alankar-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
    );
    res.send(csv);
  } catch (error) {
    console.error('CSV export error:', error);
    res.status(500).json({ error: 'Unable to export report.' });
  }
});
