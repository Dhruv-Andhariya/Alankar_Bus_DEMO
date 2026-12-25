import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { and, asc, desc, eq, gt, inArray } from 'drizzle-orm';
import QRCode from 'qrcode';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  auditLogs,
  adminCredentials,
  boardingPoints,
  bookings,
  bookingSeats,
  bookingSegments,
  buses,
  busTypes,
  cancellationPolicies,
  cities,
  coupons,
  droppingPoints,
  notifications,
  passengers,
  payments,
  refunds,
  routes,
  routeStops,
  seatLocks,
  trips,
  tripSeats,
  users,
} from '../db/schema.ts';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { canTransitionBooking, segmentsOverlap, type BookingStatus } from '../shared/types.ts';
import {
  computeSandboxSignature,
  createRazorpayOrder,
  getRazorpayPublicMode,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from './razorpay.ts';
import { getTicketUrl, sendTicketDelivery, type TicketDelivery } from './ticketNotifications.ts';
import { broadcastTripUpdate } from './ws.ts';
import { createAdminSession, verifyAdminPassword } from './adminAuth.ts';

export const bookingRouter = Router();

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait and try again.' },
});

bookingRouter.post('/auth/admin/login', adminLoginLimiter, async (req, res) => {
  const parsed = z.object({
    loginId: z.string().trim().min(1).max(80),
    password: z.string().min(1).max(256),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your Admin ID and password.' });
    return;
  }

  try {
    const loginId = parsed.data.loginId.toLowerCase();
    const [credential] = await db
      .select({
        userId: adminCredentials.userId,
        passwordHash: adminCredentials.passwordHash,
      })
      .from(adminCredentials)
      .innerJoin(users, eq(adminCredentials.userId, users.id))
      .where(
        and(
          eq(adminCredentials.loginId, loginId),
          eq(adminCredentials.isActive, true),
          eq(users.isActive, true),
        ),
      );

    if (!credential || !(await verifyAdminPassword(parsed.data.password, credential.passwordHash))) {
      res.status(401).json({ error: 'Invalid Admin ID or password.' });
      return;
    }

    res.json({ token: createAdminSession(credential.userId) });
  } catch (error) {
    console.error('Admin login failed:', error);
    res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

function generatePNR(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[crypto.randomInt(chars.length)];
  }
  return `AT${suffix}`;
}

async function dispatchBookingTicketNotifications(bookingId: string): Promise<void> {
  try {
    const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    if (!booking || booking.status !== 'CONFIRMED') {
      throw new Error('Ticket notifications require a confirmed booking.');
    }

    const [trip] = await db.select().from(trips).where(eq(trips.id, booking.tripId));
    const [fromCity] = await db.select().from(cities).where(eq(cities.id, booking.fromCityId));
    const [toCity] = await db.select().from(cities).where(eq(cities.id, booking.toCityId));
    const seatRows = await db
      .select({ seatNumber: bookingSeats.seatNumber })
      .from(bookingSeats)
      .where(eq(bookingSeats.bookingId, booking.id));
    const ticketUrl = getTicketUrl(booking.pnr);
    const subject = `Alankar Travels ticket — PNR ${booking.pnr}`;
    const body = [
      'Your Alankar Travels booking is confirmed.',
      `PNR: ${booking.pnr}`,
      `Journey: ${fromCity?.name ?? 'Origin'} to ${toCity?.name ?? 'destination'}`,
      `Date and departure: ${trip?.journeyDate ?? 'See ticket'} at ${trip?.departureTime ?? 'see ticket'}`,
      `Seats: ${seatRows.map((seat) => seat.seatNumber).join(', ')}`,
      `Paid: INR ${Number(booking.totalAmount).toFixed(2)}`,
      `Ticket: ${ticketUrl}`,
      'To view the ticket, enter the booking email address or mobile number on the ticket page.',
    ].join('\n');

    const deliveries: TicketDelivery[] = [
      {
        channel: 'EMAIL',
        recipient: booking.contactEmail,
        subject,
        body,
        pnr: booking.pnr,
        ticketUrl,
      },
    ];
    if (booking.whatsappOptIn) {
      deliveries.push({
        channel: 'WHATSAPP',
        recipient: booking.contactPhone,
        subject,
        body: `Your Alankar Travels booking ${booking.pnr} is confirmed. Ticket: ${ticketUrl}`,
        pnr: booking.pnr,
        ticketUrl,
      });
    }

    for (const delivery of deliveries) {
      await db
        .insert(notifications)
        .values({
          bookingId: booking.id,
          userId: booking.userId,
          channel: delivery.channel,
          recipient: delivery.recipient,
          subject: delivery.subject,
          body: delivery.body,
          status: 'QUEUED',
        })
        .onConflictDoNothing({
          target: [notifications.bookingId, notifications.channel],
        });
    }

    const notificationRows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.bookingId, booking.id));
    for (const notification of notificationRows) {
      const delivery = deliveries.find((item) => item.channel === notification.channel);
      if (
        !delivery ||
        (notification.status !== 'QUEUED' && notification.status !== 'FAILED')
      ) {
        continue;
      }

      const [claimed] = await db
        .update(notifications)
        .set({ status: 'SENDING' })
        .where(
          and(
            eq(notifications.id, notification.id),
            inArray(notifications.status, ['QUEUED', 'FAILED']),
          ),
        )
        .returning({ id: notifications.id });
      if (!claimed) continue;

      try {
        await sendTicketDelivery(delivery);
        await db
          .update(notifications)
          .set({ status: 'SENT' })
          .where(eq(notifications.id, notification.id));
      } catch (error) {
        console.error(
          `Ticket ${notification.channel} delivery failed for booking ${booking.id}:`,
          error instanceof Error ? error.message : 'Unknown delivery error.',
        );
        try {
          await db
            .update(notifications)
            .set({ status: 'FAILED' })
            .where(eq(notifications.id, notification.id));
        } catch (statusError) {
          console.error(
            `Could not record failed ${notification.channel} delivery for booking ${booking.id}:`,
            statusError,
          );
        }
      }
    }
  } catch (error) {
    console.error(
      `Could not prepare ticket notifications for confirmed booking ${bookingId}:`,
      error instanceof Error ? error.message : 'Unknown notification error.',
    );
  }
}

async function computeCouponDiscount(code: string | undefined, baseFare: number) {
  if (!code) return { code: null, discountAmount: 0 };
  const normalized = code.trim().toUpperCase();
  const [coupon] = await db
    .select()
    .from(coupons)
    .where(and(eq(coupons.code, normalized), eq(coupons.isActive, true)));
  if (!coupon) return { code: null, discountAmount: 0 };
  if (coupon.expiresAt && coupon.expiresAt < new Date()) return { code: null, discountAmount: 0 };
  if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) return { code: null, discountAmount: 0 };
  if (baseFare < Number(coupon.minOrderAmount)) return { code: null, discountAmount: 0 };

  let discount =
    coupon.discountType === 'FLAT'
      ? Number(coupon.discountValue)
      : (baseFare * Number(coupon.discountValue)) / 100;
  if (coupon.maxDiscount) discount = Math.min(discount, Number(coupon.maxDiscount));
  discount = Math.min(discount, baseFare);
  return { code: coupon.code, discountAmount: Number(discount.toFixed(2)) };
}

async function loadFullBookingDetail(bookingId: string) {
  const [bk] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!bk) return null;

  const [trip] = await db.select().from(trips).where(eq(trips.id, bk.tripId));
  const [route] = await db.select().from(routes).where(eq(routes.id, trip.routeId));
  const [bus] = await db
    .select({
      name: buses.name,
      registrationNumber: buses.registrationNumber,
      busTypeName: busTypes.name,
    })
    .from(buses)
    .innerJoin(busTypes, eq(buses.busTypeId, busTypes.id))
    .where(eq(buses.id, trip.busId));

  const [fromCity] = await db.select().from(cities).where(eq(cities.id, bk.fromCityId));
  const [toCity] = await db.select().from(cities).where(eq(cities.id, bk.toCityId));
  const [bp] = await db.select().from(boardingPoints).where(eq(boardingPoints.id, bk.boardingPointId));
  const [dp] = await db.select().from(droppingPoints).where(eq(droppingPoints.id, bk.droppingPointId));
  const paxList = await db.select().from(passengers).where(eq(passengers.bookingId, bk.id));
  const paymentList = await db
    .select({
      id: payments.id,
      gateway: payments.gateway,
      mode: payments.mode,
      orderId: payments.orderId,
      paymentId: payments.paymentId,
      amount: payments.amount,
      currency: payments.currency,
      method: payments.method,
      status: payments.status,
      failureReason: payments.failureReason,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .where(eq(payments.bookingId, bk.id))
    .orderBy(desc(payments.createdAt));

  const refundList = await db
    .select()
    .from(refunds)
    .where(eq(refunds.bookingId, bk.id))
    .orderBy(desc(refunds.createdAt));

  let qrDataUrl: string | null = null;
  if (bk.status === 'CONFIRMED') {
    qrDataUrl = await QRCode.toDataURL(
      JSON.stringify({
        operator: 'Alankar Travels',
        pnr: bk.pnr,
        date: trip.journeyDate,
        from: fromCity?.name,
        to: toCity?.name,
        seats: paxList.map((p) => p.seatNumber),
      }),
      { width: 220, margin: 1 },
    );
  }

  return {
    booking: {
      id: bk.id,
      pnr: bk.pnr,
      status: bk.status,
      tripId: bk.tripId,
      fromCity: fromCity?.name ?? '',
      toCity: toCity?.name ?? '',
      boardingPoint: bp ? { name: bp.name, address: bp.address, landmark: bp.landmark } : null,
      droppingPoint: dp ? { name: dp.name, address: dp.address, landmark: dp.landmark } : null,
      contactName: bk.contactName,
      contactEmail: bk.contactEmail,
      contactPhone: bk.contactPhone,
      emergencyContact: bk.emergencyContact,
      baseFare: Number(bk.baseFare),
      taxAmount: Number(bk.taxAmount),
      discountAmount: Number(bk.discountAmount),
      totalAmount: Number(bk.totalAmount),
      couponCode: bk.couponCode,
      cancelReason: bk.cancelReason,
      cancelledAt: bk.cancelledAt,
      createdAt: bk.createdAt,
    },
    trip: {
      tripCode: trip.tripCode,
      journeyDate: trip.journeyDate,
      departureTime: trip.departureTime,
      arrivalTime: trip.arrivalTime,
      arrivalDayOffset: trip.arrivalDayOffset,
      routeName: route.name,
      busName: bus.name,
      busTypeName: bus.busTypeName,
      isDemo: trip.isDemo,
    },
    passengers: paxList.map((p) => ({
      id: p.id,
      fullName: p.fullName,
      age: p.age,
      gender: p.gender,
      seatNumber: p.seatNumber,
    })),
    payments: paymentList.map((p) => ({ ...p, amount: Number(p.amount) })),
    refunds: refundList.map((r) => ({
      ...r,
      amount: Number(r.amount),
      cancellationCharge: Number(r.cancellationCharge),
    })),
    qrDataUrl,
    paymentMode: getRazorpayPublicMode().mode,
  };
}

// Auth profile routes
bookingRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

bookingRouter.put('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    fullName: z.string().trim().min(2).max(120),
    phone: z.string().trim().max(20),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid name and mobile number.' });
    return;
  }
  try {
    const [updated] = await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.dbUser!.id))
      .returning();
    res.json({
      user: {
        ...req.dbUser!,
        fullName: updated.fullName,
        phone: updated.phone,
      },
    });
  } catch (error) {
    console.error('Failed to update profile:', error);
    res.status(500).json({ error: 'Unable to update your profile right now.' });
  }
});

// Initiate booking + Razorpay order (STRICT server-side fare & lock verification)
bookingRouter.post('/bookings/initiate', optionalAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    tripId: z.string().uuid(),
    fromCityId: z.string().uuid(),
    toCityId: z.string().uuid(),
    boardingPointId: z.string().uuid(),
    droppingPointId: z.string().uuid(),
    sessionKey: z.string().min(8).max(128),
    couponCode: z.string().trim().max(32).optional(),
    contactName: z.string().trim().min(2).max(120),
    contactEmail: z.string().trim().email(),
    contactPhone: z.string().trim().regex(/^[0-9+\-\s]{8,16}$/),
    whatsappOptIn: z.boolean().optional().default(false),
    emergencyContact: z.string().trim().max(20).optional().default(''),
    passengers: z
      .array(
        z.object({
          seatId: z.string().uuid(),
          fullName: z.string().trim().min(2).max(120),
          age: z.number().int().min(1).max(120),
          gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
        }),
      )
      .min(1)
      .max(6),
    idempotencyKey: z.string().min(8).max(128).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please verify all passenger details, contact info, and boarding/dropping points.',
    });
    return;
  }

  const input = parsed.data;
  try {
    // Idempotency check
    if (input.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(bookings)
        .where(eq(bookings.idempotencyKey, input.idempotencyKey));
      if (existing) {
        const [pm] = await db
          .select()
          .from(payments)
          .where(eq(payments.bookingId, existing.id))
          .orderBy(desc(payments.createdAt));
        res.json({
          bookingId: existing.id,
          pnr: existing.pnr,
          totalAmount: Number(existing.totalAmount),
          baseFare: Number(existing.baseFare),
          taxAmount: Number(existing.taxAmount),
          discountAmount: Number(existing.discountAmount),
          orderId: pm?.orderId,
          mode: pm?.mode ?? getRazorpayPublicMode().mode,
          keyId: getRazorpayPublicMode().keyId,
        });
        return;
      }
    }

    const [trip] = await db.select().from(trips).where(eq(trips.id, input.tripId));
    if (!trip || trip.status !== 'SCHEDULED') {
      res.status(404).json({ error: 'Selected trip is no longer available for booking.' });
      return;
    }

    const [route] = await db.select().from(routes).where(eq(routes.id, trip.routeId));
    const rStops = await db
      .select()
      .from(routeStops)
      .where(eq(routeStops.routeId, route.id))
      .orderBy(asc(routeStops.stopOrder));

    const fromStop = rStops.find((s) => s.cityId === input.fromCityId);
    const toStop = rStops.find((s) => s.cityId === input.toCityId);
    if (!fromStop || !toStop || fromStop.stopOrder >= toStop.stopOrder) {
      res.status(400).json({ error: 'Invalid route segment selected.' });
      return;
    }
    if (fromStop.isBypass || toStop.isBypass || !fromStop.allowBoarding || !toStop.allowDropping) {
      res.status(400).json({ error: 'Bypass locations cannot be booked as boarding or dropping points.' });
      return;
    }

    const [bp] = await db
      .select()
      .from(boardingPoints)
      .where(and(eq(boardingPoints.id, input.boardingPointId), eq(boardingPoints.cityId, input.fromCityId)));
    const [dp] = await db
      .select()
      .from(droppingPoints)
      .where(and(eq(droppingPoints.id, input.droppingPointId), eq(droppingPoints.cityId, input.toCityId)));
    if (!bp || !dp) {
      res.status(400).json({ error: 'Selected boarding or dropping point is invalid for this city.' });
      return;
    }

    const now = new Date();
    const myLocks = await db
      .select()
      .from(seatLocks)
      .where(
        and(
          eq(seatLocks.tripId, input.tripId),
          eq(seatLocks.sessionKey, input.sessionKey),
          gt(seatLocks.expiresAt, now),
        ),
      );

    for (const pax of input.passengers) {
      const held = myLocks.find((l) => l.seatId === pax.seatId);
      if (!held) {
        res.status(409).json({
          error: 'One or more selected seat locks expired. Please re-select your seats.',
        });
        return;
      }
    }

    // Authoritative server-side pricing
    const tSeats = await db.select().from(tripSeats).where(eq(tripSeats.tripId, input.tripId));
    const tSeatMap = new Map(tSeats.map((s) => [s.seatId, s]));

    const fullDur = route.estimatedDurationMinutes || 420;
    const segDur = Math.max(30, toStop.minutesFromOrigin - fromStop.minutesFromOrigin);
    const isFullRoute =
      fromStop.cityId === route.originCityId && toStop.cityId === route.destinationCityId;
    const segRatio = isFullRoute ? 1 : Math.min(1, Math.max(0.45, segDur / fullDur));

    let baseFare = 0;
    const seatAssignments: Array<{
      seatId: string;
      seatNumber: string;
      fare: number;
      fullName: string;
      age: number;
      gender: 'MALE' | 'FEMALE' | 'OTHER';
    }> = [];

    for (const pax of input.passengers) {
      const ts = tSeatMap.get(pax.seatId);
      if (!ts) {
        res.status(400).json({ error: 'Invalid seat selection.' });
        return;
      }
      const seatFare = Math.round((Number(ts.fare) * segRatio) / 10) * 10;
      baseFare += seatFare;
      seatAssignments.push({
        seatId: pax.seatId,
        seatNumber: ts.seatNumber,
        fare: seatFare,
        fullName: pax.fullName,
        age: pax.age,
        gender: pax.gender,
      });
    }

    const couponRes = await computeCouponDiscount(input.couponCode, baseFare);
    const taxableBase = Math.max(0, baseFare - couponRes.discountAmount);
    const taxAmount = Number(((taxableBase * Number(trip.taxRatePct)) / 100).toFixed(2));
    const totalAmount = Number((taxableBase + taxAmount).toFixed(2));

    const pnr = generatePNR();
    const lockExpiry = new Date(
      Math.max(...myLocks.map((l) => l.expiresAt.getTime()), now.getTime() + 5 * 60 * 1000),
    );

    const created = await db.transaction(async (tx) => {
      // Double-check segment overlap inside transaction
      const activeSegs = await tx
        .select()
        .from(bookingSegments)
        .where(and(eq(bookingSegments.tripId, input.tripId), eq(bookingSegments.isActive, true)));
      for (const sa of seatAssignments) {
        const conflict = activeSegs.some(
          (seg) =>
            seg.seatId === sa.seatId &&
            segmentsOverlap(fromStop.stopOrder, toStop.stopOrder, seg.fromStopOrder, seg.toStopOrder),
        );
        if (conflict) {
          throw new Error(`SEAT_CONFLICT:${sa.seatNumber}`);
        }
      }

      const [bk] = await tx
        .insert(bookings)
        .values({
          pnr,
          userId: req.dbUser?.id ?? null,
          tripId: input.tripId,
          fromCityId: input.fromCityId,
          toCityId: input.toCityId,
          fromStopOrder: fromStop.stopOrder,
          toStopOrder: toStop.stopOrder,
          boardingPointId: input.boardingPointId,
          droppingPointId: input.droppingPointId,
          contactName: input.contactName,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
          whatsappOptIn: input.whatsappOptIn,
          emergencyContact: input.emergencyContact,
          baseFare: baseFare.toFixed(2),
          taxAmount: taxAmount.toFixed(2),
          discountAmount: couponRes.discountAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          couponCode: couponRes.code,
          status: 'PAYMENT_PENDING',
          lockSessionKey: input.sessionKey,
          idempotencyKey: input.idempotencyKey ?? null,
          expiresAt: lockExpiry,
        })
        .returning();

      // Store pending seats/passengers with isActive=false until payment is verified!
      for (const sa of seatAssignments) {
        const [bs] = await tx
          .insert(bookingSeats)
          .values({
            bookingId: bk.id,
            tripId: input.tripId,
            seatId: sa.seatId,
            seatNumber: sa.seatNumber,
            fare: sa.fare.toFixed(2),
            passengerGender: sa.gender,
            fromStopOrder: fromStop.stopOrder,
            toStopOrder: toStop.stopOrder,
            isActive: false,
          })
          .returning();

        await tx.insert(passengers).values({
          bookingId: bk.id,
          bookingSeatId: bs.id,
          fullName: sa.fullName,
          age: sa.age,
          gender: sa.gender,
          seatNumber: sa.seatNumber,
        });
      }

      return bk;
    });

    const rzOrder = await createRazorpayOrder({
      amountInRupees: totalAmount,
      receipt: pnr,
      notes: { bookingId: created.id, pnr },
    });

    await db.insert(payments).values({
      bookingId: created.id,
      gateway: 'RAZORPAY',
      mode: rzOrder.mode,
      orderId: rzOrder.orderId,
      amount: totalAmount.toFixed(2),
      currency: rzOrder.currency,
      method: 'UPI',
      status: 'PENDING',
    });

    res.status(201).json({
      bookingId: created.id,
      pnr: created.pnr,
      baseFare,
      taxAmount,
      discountAmount: couponRes.discountAmount,
      totalAmount,
      orderId: rzOrder.orderId,
      amountPaise: rzOrder.amountPaise,
      currency: rzOrder.currency,
      mode: rzOrder.mode,
      keyId: rzOrder.keyId,
      expiresAt: lockExpiry.toISOString(),
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('SEAT_CONFLICT:')) {
      res.status(409).json({
        error: `Seat ${error.message.split(':')[1]} was just confirmed by another traveler.`,
      });
      return;
    }
    console.error('Booking initiation failed:', error);
    res.status(500).json({ error: 'Unable to initiate checkout. Please try again.' });
  }
});

// Sandbox payment helper — runs real server HMAC signing & verification path without claiming live Razorpay settlement
bookingRouter.post('/bookings/:bookingId/sandbox-simulate', async (req, res) => {
  const { bookingId } = req.params;
  const schema = z.object({
    outcome: z.enum(['SUCCESS', 'FAILED']),
    method: z.enum(['UPI', 'CARD', 'NETBANKING', 'WALLET']).optional().default('UPI'),
    sessionKey: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !z.string().uuid().safeParse(bookingId).success) {
    res.status(400).json({ error: 'Invalid sandbox payment request.' });
    return;
  }

  try {
    const [bk] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    if (!bk || bk.lockSessionKey !== parsed.data.sessionKey) {
      res.status(403).json({ error: 'Booking session mismatch.' });
      return;
    }

    const [pm] = await db
      .select()
      .from(payments)
      .where(eq(payments.bookingId, bk.id))
      .orderBy(desc(payments.createdAt));

    if (!pm || pm.mode !== 'SANDBOX') {
      res.status(400).json({ error: 'Sandbox simulation is only available in sandbox mode.' });
      return;
    }

    if (parsed.data.outcome === 'FAILED') {
      await db
        .update(payments)
        .set({
          status: 'FAILED',
          method: parsed.data.method,
          failureReason: 'Simulated sandbox decline by traveler.',
          updatedAt: new Date(),
        })
        .where(eq(payments.id, pm.id));

      if (canTransitionBooking(bk.status as BookingStatus, 'PAYMENT_FAILED')) {
        await db
          .update(bookings)
          .set({ status: 'PAYMENT_FAILED', updatedAt: new Date() })
          .where(eq(bookings.id, bk.id));
      }

      // Safely release seat locks so inventory immediately returns to AVAILABLE
      const deletedLocks = await db
        .delete(seatLocks)
        .where(
          and(
            eq(seatLocks.tripId, bk.tripId),
            eq(seatLocks.sessionKey, bk.lockSessionKey),
          ),
        )
        .returning({ seatId: seatLocks.seatId });

      if (deletedLocks.length > 0) {
        broadcastTripUpdate(bk.tripId, {
          type: 'seat:released',
          seatIds: deletedLocks.map((d) => d.seatId),
        });
      }

      res.json({ ok: false, status: 'PAYMENT_FAILED', pnr: bk.pnr });
      return;
    }

    const paymentId = `pay_sbx_${crypto.randomBytes(6).toString('hex')}`;
    const signature = computeSandboxSignature(pm.orderId, paymentId);

    const verified = await finalizeVerifiedPayment({
      orderId: pm.orderId,
      paymentId,
      signature,
      method: parsed.data.method,
    });

    if (!verified.ok) {
      res.status(409).json({ error: verified.error });
      return;
    }

    res.json({ ok: true, status: 'CONFIRMED', pnr: verified.pnr, bookingId: bk.id });
  } catch (error) {
    console.error('Sandbox simulation error:', error);
    res.status(500).json({ error: 'Unable to process sandbox payment.' });
  }
});

async function finalizeVerifiedPayment(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  method?: string;
  webhookEventId?: string;
}): Promise<{ ok: boolean; pnr?: string; bookingId?: string; error?: string }> {
  const [pm] = await db
    .select()
    .from(payments)
    .where(eq(payments.orderId, params.orderId));
  if (!pm) return { ok: false, error: 'Payment order not found.' };

  if (pm.status === 'SUCCESS') {
    const [existingBk] = await db.select().from(bookings).where(eq(bookings.id, pm.bookingId));
    await dispatchBookingTicketNotifications(pm.bookingId);
    return { ok: true, pnr: existingBk?.pnr, bookingId: pm.bookingId };
  }

  const sigOk = verifyRazorpaySignature({
    orderId: params.orderId,
    paymentId: params.paymentId,
    signature: params.signature,
    mode: pm.mode === 'LIVE' ? 'LIVE' : 'SANDBOX',
  });
  if (!sigOk) {
    return { ok: false, error: 'Payment signature verification failed.' };
  }

  const txOut = await db.transaction(async (tx) => {
    const [bk] = await tx.select().from(bookings).where(eq(bookings.id, pm.bookingId));
    if (!bk) return { ok: false as const, error: 'Booking record missing.' };

    const pendingSeats = await tx
      .select()
      .from(bookingSeats)
      .where(eq(bookingSeats.bookingId, bk.id));

    // Check segment overlaps one last time before permanently confirming
    const activeSegs = await tx
      .select()
      .from(bookingSegments)
      .where(and(eq(bookingSegments.tripId, bk.tripId), eq(bookingSegments.isActive, true)));

    for (const ps of pendingSeats) {
      const clash = activeSegs.some(
        (seg) =>
          seg.seatId === ps.seatId &&
          segmentsOverlap(ps.fromStopOrder, ps.toStopOrder, seg.fromStopOrder, seg.toStopOrder),
      );
      if (clash) {
        return {
          ok: false as const,
          error: `Seat ${ps.seatNumber} was already confirmed by another booking.`,
        };
      }
    }

    await tx
      .update(payments)
      .set({
        paymentId: params.paymentId,
        signature: params.signature,
        method: params.method || pm.method,
        status: 'SUCCESS',
        webhookEventId: params.webhookEventId ?? pm.webhookEventId,
        updatedAt: new Date(),
      })
      .where(eq(payments.id, pm.id));

    await tx
      .update(bookings)
      .set({ status: 'CONFIRMED', updatedAt: new Date() })
      .where(eq(bookings.id, bk.id));

    for (const ps of pendingSeats) {
      await tx
        .update(bookingSeats)
        .set({ isActive: true })
        .where(eq(bookingSeats.id, ps.id));

      await tx.insert(bookingSegments).values({
        bookingId: bk.id,
        bookingSeatId: ps.id,
        tripId: bk.tripId,
        seatId: ps.seatId,
        fromStopOrder: ps.fromStopOrder,
        toStopOrder: ps.toStopOrder,
        isActive: true,
      });
    }

    if (bk.couponCode) {
      const [cp] = await tx.select().from(coupons).where(eq(coupons.code, bk.couponCode));
      if (cp) {
        await tx
          .update(coupons)
          .set({ usedCount: cp.usedCount + 1 })
          .where(eq(coupons.id, cp.id));
      }
    }

    // Release temporary seat locks now that seats are permanently booked
    await tx
      .delete(seatLocks)
      .where(
        and(eq(seatLocks.tripId, bk.tripId), eq(seatLocks.sessionKey, bk.lockSessionKey)),
      );

    await tx.insert(auditLogs).values({
      actorUserId: bk.userId,
      actorEmail: bk.contactEmail,
      action: 'BOOKING_CONFIRMED',
      entityType: 'booking',
      entityId: bk.id,
      details: { pnr: bk.pnr, paymentId: params.paymentId, mode: pm.mode },
    });

    return {
      ok: true as const,
      pnr: bk.pnr,
      bookingId: bk.id,
      tripId: bk.tripId,
      seatIds: pendingSeats.map((s) => s.seatId),
    };
  });

  if (txOut.ok && txOut.tripId && txOut.seatIds) {
    broadcastTripUpdate(txOut.tripId, {
      type: 'seat:booked',
      seatIds: txOut.seatIds,
    });
  }

  if (txOut.ok) await dispatchBookingTicketNotifications(txOut.bookingId);

  return txOut;
}

bookingRouter.post('/bookings/verify-payment', async (req, res) => {
  const schema = z.object({
    orderId: z.string().min(4),
    paymentId: z.string().min(4),
    signature: z.string().min(8),
    method: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment verification payload.' });
    return;
  }

  try {
    const out = await finalizeVerifiedPayment(parsed.data);
    if (!out.ok) {
      res.status(400).json({ error: out.error });
      return;
    }
    res.json({ ok: true, status: 'CONFIRMED', pnr: out.pnr, bookingId: out.bookingId });
  } catch (error) {
    console.error('Payment verification error:', error);
    res.status(500).json({ error: 'Unable to verify payment right now.' });
  }
});

// Razorpay webhook endpoint (idempotent via webhook_event_id)
bookingRouter.post('/webhooks/razorpay', async (req, res) => {
  const sig = req.header('x-razorpay-signature') || '';
  const eventId = req.header('x-razorpay-event-id') || '';
  const rawBody = JSON.stringify(req.body ?? {});

  if (!verifyRazorpayWebhookSignature(rawBody, sig)) {
    res.status(400).json({ error: 'Invalid webhook signature.' });
    return;
  }

  try {
    if (eventId) {
      const [dup] = await db
        .select()
        .from(payments)
        .where(eq(payments.webhookEventId, eventId));
      if (dup) {
        res.json({ ok: true, duplicate: true });
        return;
      }
    }

    const eventType = req.body?.event as string | undefined;
    const entity = req.body?.payload?.payment?.entity as
      | { id?: string; order_id?: string; method?: string }
      | undefined;

    if (eventType === 'payment.captured' && entity?.order_id && entity?.id) {
      const [pm] = await db
        .select()
        .from(payments)
        .where(eq(payments.orderId, entity.order_id));
      if (pm && pm.status !== 'SUCCESS') {
        await db
          .update(payments)
          .set({
            status: 'SUCCESS',
            paymentId: entity.id,
            method: entity.method || pm.method,
            webhookEventId: eventId || null,
            updatedAt: new Date(),
          })
          .where(eq(payments.id, pm.id));
        await db
          .update(bookings)
          .set({ status: 'CONFIRMED', updatedAt: new Date() })
          .where(eq(bookings.id, pm.bookingId));
        await dispatchBookingTicketNotifications(pm.bookingId);
      }
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Webhook handling failed:', error);
    res.status(500).json({ error: 'Webhook processing error.' });
  }
});

// Customer's own bookings
bookingRouter.get('/bookings/my', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userBookings = await db
      .select()
      .from(bookings)
      .where(eq(bookings.userId, req.dbUser!.id))
      .orderBy(desc(bookings.createdAt));

    const detailed = [];
    for (const bk of userBookings) {
      const d = await loadFullBookingDetail(bk.id);
      if (d) detailed.push(d);
    }

    res.json({ bookings: detailed });
  } catch (error) {
    console.error('Failed to fetch customer bookings:', error);
    res.status(500).json({ error: 'Unable to load your bookings right now.' });
  }
});

// Lookup booking by PNR (privacy check: matches contactEmail/Phone OR owner/admin)
bookingRouter.get('/bookings/pnr/:pnr', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const pnr = req.params.pnr.trim().toUpperCase();
    const contact =
      typeof req.query.contact === 'string' ? req.query.contact.trim().toLowerCase() : '';

    const [bk] = await db.select().from(bookings).where(eq(bookings.pnr, pnr));
    if (!bk) {
      res.status(404).json({ error: 'No booking found for that PNR.' });
      return;
    }

    const isOwner = Boolean(req.dbUser && bk.userId && req.dbUser.id === bk.userId);
    const isAdmin = Boolean(
      req.dbUser?.roles.some((r) => ['SUPER_ADMIN', 'STAFF', 'ACCOUNTANT'].includes(r)),
    );
    const matchesContact = Boolean(
      contact &&
        (bk.contactEmail.toLowerCase() === contact ||
          bk.contactPhone.replace(/\D/g, '') === contact.replace(/\D/g, '')),
    );

    if (!isOwner && !isAdmin && !matchesContact) {
      res.status(403).json({
        error: 'Enter the email address or mobile number used for this booking to view ticket details.',
      });
      return;
    }

    const detail = await loadFullBookingDetail(bk.id);
    res.json(detail);
  } catch (error) {
    console.error('PNR lookup error:', error);
    res.status(500).json({ error: 'Unable to retrieve ticket details.' });
  }
});

// Cancel booking & calculate policy-based refund
bookingRouter.post('/bookings/:bookingId/cancel', optionalAuth, async (req: AuthRequest, res) => {
  const { bookingId } = req.params;
  const schema = z.object({
    reason: z.string().trim().min(3).max(400),
    contact: z.string().trim().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !z.string().uuid().safeParse(bookingId).success) {
    res.status(400).json({ error: 'Please provide a cancellation reason.' });
    return;
  }

  try {
    const [bk] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    if (!bk) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const isOwner = Boolean(req.dbUser && bk.userId && req.dbUser.id === bk.userId);
    const isAdmin = Boolean(
      req.dbUser?.roles.some((r) => ['SUPER_ADMIN', 'STAFF'].includes(r)),
    );
    const contact = (parsed.data.contact || '').trim().toLowerCase();
    const matchesContact = Boolean(
      contact &&
        (bk.contactEmail.toLowerCase() === contact ||
          bk.contactPhone.replace(/\D/g, '') === contact.replace(/\D/g, '')),
    );

    if (!isOwner && !isAdmin && !matchesContact) {
      res.status(403).json({ error: 'You are not authorized to cancel this booking.' });
      return;
    }

    if (!canTransitionBooking(bk.status as BookingStatus, 'CANCELLED')) {
      res.status(400).json({ error: `Booking in ${bk.status} status cannot be cancelled.` });
      return;
    }

    const [trip] = await db.select().from(trips).where(eq(trips.id, bk.tripId));
    const depDateTime = new Date(`${trip.journeyDate}T${trip.departureTime}:00+05:30`);
    const hoursUntilDep = Math.max(0, (depDateTime.getTime() - Date.now()) / (1000 * 60 * 60));

    const policies = await db
      .select()
      .from(cancellationPolicies)
      .where(eq(cancellationPolicies.isActive, true))
      .orderBy(asc(cancellationPolicies.sortOrder));

    const matchedSlab =
      policies.find(
        (p) =>
          hoursUntilDep >= p.minHoursBefore &&
          (p.maxHoursBefore === null || hoursUntilDep < p.maxHoursBefore),
      ) ?? policies[policies.length - 1];

    const refundPercent = matchedSlab?.refundPercent ?? 0;
    const paidAmount = Number(bk.totalAmount);
    const refundAmount = Number(((paidAmount * refundPercent) / 100).toFixed(2));
    const cancellationCharge = Number((paidAmount - refundAmount).toFixed(2));

    const [pm] = await db
      .select()
      .from(payments)
      .where(eq(payments.bookingId, bk.id))
      .orderBy(desc(payments.createdAt));

    const releasedSeatIds = await db.transaction(async (tx) => {
      await tx
        .update(bookings)
        .set({
          status: refundAmount > 0 ? 'REFUND_PENDING' : 'CANCELLED',
          cancelReason: parsed.data.reason,
          cancelledAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bk.id));

      const seatsList = await tx
        .update(bookingSeats)
        .set({ isActive: false })
        .where(eq(bookingSeats.bookingId, bk.id))
        .returning({ seatId: bookingSeats.seatId });

      await tx
        .update(bookingSegments)
        .set({ isActive: false })
        .where(eq(bookingSegments.bookingId, bk.id));

      await tx.insert(refunds).values({
        bookingId: bk.id,
        paymentId: pm?.id ?? null,
        refundRef: `RFD-${bk.pnr}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        amount: refundAmount.toFixed(2),
        cancellationCharge: cancellationCharge.toFixed(2),
        refundPercent,
        status: refundAmount > 0 ? 'PENDING' : 'COMPLETED',
        reason: parsed.data.reason,
      });

      await tx.insert(auditLogs).values({
        actorUserId: req.dbUser?.id ?? null,
        actorEmail: req.dbUser?.email ?? bk.contactEmail,
        action: 'BOOKING_CANCELLED',
        entityType: 'booking',
        entityId: bk.id,
        details: { pnr: bk.pnr, refundPercent, refundAmount, cancellationCharge, reason: parsed.data.reason },
      });

      return seatsList.map((s) => s.seatId);
    });

    broadcastTripUpdate(bk.tripId, {
      type: 'seat:released',
      seatIds: releasedSeatIds,
    });

    res.json({
      ok: true,
      pnr: bk.pnr,
      status: refundAmount > 0 ? 'REFUND_PENDING' : 'CANCELLED',
      refundPercent,
      refundAmount,
      cancellationCharge,
    });
  } catch (error) {
    console.error('Cancellation failed:', error);
    res.status(500).json({ error: 'Unable to process cancellation right now.' });
  }
});
