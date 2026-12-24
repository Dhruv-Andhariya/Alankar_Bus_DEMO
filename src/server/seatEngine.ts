import crypto from 'node:crypto';
import { and, eq, gt, lt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  bookingSeats,
  bookingSegments,
  seats,
  seatLocks,
  tripSeats,
} from '../db/schema.ts';
import { segmentsOverlap, type SeatMapItem, type SeatVisualState } from '../shared/types.ts';
import { broadcastTripUpdate } from './ws.ts';

export const SEAT_LOCK_TTL_MS = 5 * 60 * 1000; // 5 minutes

export async function purgeExpiredLocks(tripId?: string): Promise<number> {
  const now = new Date();
  const whereClause = tripId
    ? and(eq(seatLocks.tripId, tripId), lt(seatLocks.expiresAt, now))
    : lt(seatLocks.expiresAt, now);

  const deleted = await db
    .delete(seatLocks)
    .where(whereClause)
    .returning({ id: seatLocks.id, tripId: seatLocks.tripId, seatId: seatLocks.seatId });

  if (deleted.length > 0) {
    const byTrip = new Map<string, string[]>();
    for (const row of deleted) {
      const list = byTrip.get(row.tripId) ?? [];
      list.push(row.seatId);
      byTrip.set(row.tripId, list);
    }
    for (const [tId, seatIds] of byTrip.entries()) {
      broadcastTripUpdate(tId, { type: 'seat:released', seatIds });
    }
  }
  return deleted.length;
}

export async function buildTripSeatMap(params: {
  tripId: string;
  fromStopOrder: number;
  toStopOrder: number;
  sessionKey?: string;
}): Promise<SeatMapItem[]> {
  const { tripId, fromStopOrder, toStopOrder, sessionKey } = params;
  await purgeExpiredLocks(tripId);

  const tSeats = await db
    .select({
      seatId: tripSeats.seatId,
      seatNumber: tripSeats.seatNumber,
      fare: tripSeats.fare,
      isOverrideBlocked: tripSeats.isOverrideBlocked,
      deck: seats.deck,
      rowIndex: seats.rowIndex,
      colIndex: seats.colIndex,
      rowSpan: seats.rowSpan,
      colSpan: seats.colSpan,
      seatKind: seats.seatKind,
      position: seats.position,
    })
    .from(tripSeats)
    .innerJoin(seats, eq(tripSeats.seatId, seats.id))
    .where(eq(tripSeats.tripId, tripId));

  // Public query ONLY pulls seatId, segment bounds, and gender — NEVER passenger PII!
  const activeBooked = await db
    .select({
      seatId: bookingSeats.seatId,
      passengerGender: bookingSeats.passengerGender,
      fromStopOrder: bookingSeats.fromStopOrder,
      toStopOrder: bookingSeats.toStopOrder,
    })
    .from(bookingSeats)
    .where(and(eq(bookingSeats.tripId, tripId), eq(bookingSeats.isActive, true)));

  const now = new Date();
  const activeLocks = await db
    .select({
      seatId: seatLocks.seatId,
      fromStopOrder: seatLocks.fromStopOrder,
      toStopOrder: seatLocks.toStopOrder,
      sessionKey: seatLocks.sessionKey,
      expiresAt: seatLocks.expiresAt,
    })
    .from(seatLocks)
    .where(and(eq(seatLocks.tripId, tripId), gt(seatLocks.expiresAt, now)));

  return tSeats.map((ts) => {
    let state: SeatVisualState = 'AVAILABLE';
    let lockExpiresAt: string | null = null;
    let isMine = false;

    const overlappingBooking = activeBooked.find(
      (b) =>
        b.seatId === ts.seatId &&
        segmentsOverlap(fromStopOrder, toStopOrder, b.fromStopOrder, b.toStopOrder),
    );

    if (overlappingBooking) {
      // Strictly display only the 5 approved customer-facing seat states
      state =
        overlappingBooking.passengerGender === 'FEMALE'
          ? 'BOOKED_FEMALE'
          : 'BOOKED_MALE';
    } else if (ts.isOverrideBlocked) {
      // Map admin hold to LOCKED (temporarily held) so public map never introduces forbidden categories
      state = 'LOCKED';
    } else {
      const overlappingLock = activeLocks.find(
        (l) =>
          l.seatId === ts.seatId &&
          segmentsOverlap(fromStopOrder, toStopOrder, l.fromStopOrder, l.toStopOrder),
      );
      if (overlappingLock) {
        if (sessionKey && overlappingLock.sessionKey === sessionKey) {
          state = 'SELECTED';
          isMine = true;
          lockExpiresAt = overlappingLock.expiresAt.toISOString();
        } else {
          state = 'LOCKED';
          lockExpiresAt = overlappingLock.expiresAt.toISOString();
        }
      }
    }

    return {
      id: ts.seatId,
      seatNumber: ts.seatNumber,
      deck: ts.deck,
      rowIndex: ts.rowIndex,
      colIndex: ts.colIndex,
      rowSpan: ts.rowSpan,
      colSpan: ts.colSpan,
      seatKind: ts.seatKind,
      position: ts.position,
      fare: Number(ts.fare),
      state,
      lockExpiresAt,
      isMine,
    };
  });
}

export async function acquireSeatLocksAtomic(params: {
  tripId: string;
  seatIds: string[];
  fromStopOrder: number;
  toStopOrder: number;
  sessionKey: string;
  userId?: string | null;
}): Promise<{
  ok: boolean;
  lockedSeatIds?: string[];
  expiresAt?: string;
  error?: string;
  conflictSeatNumbers?: string[];
}> {
  const { tripId, seatIds, fromStopOrder, toStopOrder, sessionKey, userId } = params;
  const uniqueSeatIds = Array.from(new Set(seatIds));
  if (uniqueSeatIds.length === 0) {
    return { ok: false, error: 'Select at least one seat.' };
  }
  if (uniqueSeatIds.length > 6) {
    return { ok: false, error: 'You can lock up to 6 seats per booking.' };
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + SEAT_LOCK_TTL_MS);

  const txResult = await db.transaction(async (tx) => {
    // Cleanup expired locks inside transaction
    await tx
      .delete(seatLocks)
      .where(and(eq(seatLocks.tripId, tripId), lt(seatLocks.expiresAt, now)));

    // Validate all requested seats belong to this trip
    const tSeats = await tx
      .select()
      .from(tripSeats)
      .where(eq(tripSeats.tripId, tripId));
    const tSeatMap = new Map(tSeats.map((s) => [s.seatId, s]));

    for (const sId of uniqueSeatIds) {
      const found = tSeatMap.get(sId);
      if (!found) {
        return { ok: false as const, error: 'One or more selected seats do not exist on this trip.' };
      }
      if (found.isOverrideBlocked) {
        return {
          ok: false as const,
          error: `Seat ${found.seatNumber} is currently held by operations.`,
          conflictSeatNumbers: [found.seatNumber],
        };
      }
    }

    // Check active confirmed booking segments for overlap
    const activeSegs = await tx
      .select()
      .from(bookingSegments)
      .where(and(eq(bookingSegments.tripId, tripId), eq(bookingSegments.isActive, true)));

    const conflictBooked: string[] = [];
    for (const sId of uniqueSeatIds) {
      const hasOverlap = activeSegs.some(
        (seg) =>
          seg.seatId === sId &&
          segmentsOverlap(fromStopOrder, toStopOrder, seg.fromStopOrder, seg.toStopOrder),
      );
      if (hasOverlap) {
        conflictBooked.push(tSeatMap.get(sId)!.seatNumber);
      }
    }
    if (conflictBooked.length > 0) {
      return {
        ok: false as const,
        error: `Seat ${conflictBooked.join(', ')} has already been booked for this segment.`,
        conflictSeatNumbers: conflictBooked,
      };
    }

    // Check active locks from other sessions for overlap
    const existingLocks = await tx
      .select()
      .from(seatLocks)
      .where(and(eq(seatLocks.tripId, tripId), gt(seatLocks.expiresAt, now)));

    const conflictLocked: string[] = [];
    for (const sId of uniqueSeatIds) {
      const foreignLock = existingLocks.find(
        (l) =>
          l.seatId === sId &&
          l.sessionKey !== sessionKey &&
          segmentsOverlap(fromStopOrder, toStopOrder, l.fromStopOrder, l.toStopOrder),
      );
      if (foreignLock) {
        conflictLocked.push(tSeatMap.get(sId)!.seatNumber);
      }
    }
    if (conflictLocked.length > 0) {
      return {
        ok: false as const,
        error: `Seat ${conflictLocked.join(', ')} is temporarily locked by another traveler.`,
        conflictSeatNumbers: conflictLocked,
      };
    }

    // Refresh/insert locks for current session atomically
    for (const sId of uniqueSeatIds) {
      const existingMine = existingLocks.find(
        (l) => l.seatId === sId && l.sessionKey === sessionKey,
      );
      if (existingMine) {
        await tx
          .update(seatLocks)
          .set({
            fromStopOrder,
            toStopOrder,
            expiresAt,
            userId: userId ?? existingMine.userId,
          })
          .where(eq(seatLocks.id, existingMine.id));
      } else {
        await tx.insert(seatLocks).values({
          tripId,
          seatId: sId,
          seatNumber: tSeatMap.get(sId)!.seatNumber,
          fromStopOrder,
          toStopOrder,
          sessionKey,
          userId: userId ?? null,
          lockToken: crypto.randomBytes(16).toString('hex'),
          expiresAt,
        });
      }
    }

    return {
      ok: true as const,
      lockedSeatIds: uniqueSeatIds,
      expiresAt: expiresAt.toISOString(),
    };
  });

  if (txResult.ok && txResult.lockedSeatIds) {
    broadcastTripUpdate(tripId, {
      type: 'seat:locked',
      seatIds: txResult.lockedSeatIds,
      expiresAt: txResult.expiresAt,
    });
  }

  return txResult;
}

export async function releaseSeatLocksForSession(params: {
  tripId: string;
  seatIds?: string[];
  sessionKey: string;
}): Promise<string[]> {
  const { tripId, seatIds, sessionKey } = params;
  const rows = await db
    .select()
    .from(seatLocks)
    .where(and(eq(seatLocks.tripId, tripId), eq(seatLocks.sessionKey, sessionKey)));

  const toDelete =
    seatIds && seatIds.length > 0
      ? rows.filter((r) => seatIds.includes(r.seatId))
      : rows;

  const releasedSeatIds: string[] = [];
  for (const r of toDelete) {
    await db.delete(seatLocks).where(eq(seatLocks.id, r.id));
    releasedSeatIds.push(r.seatId);
  }

  if (releasedSeatIds.length > 0) {
    broadcastTripUpdate(tripId, {
      type: 'seat:released',
      seatIds: releasedSeatIds,
    });
  }

  return releasedSeatIds;
}

export function countAvailableSeatsFromRecords(params: {
  totalSeats: number;
  tSeats: Array<{ seatId: string; isOverrideBlocked: boolean }>;
  activeBooked: Array<{ seatId: string; fromStopOrder: number; toStopOrder: number }>;
  activeLocks: Array<{ seatId: string; fromStopOrder: number; toStopOrder: number }>;
  fromStopOrder: number;
  toStopOrder: number;
}): number {
  const { tSeats, activeBooked, activeLocks, fromStopOrder, toStopOrder } = params;
  let available = 0;
  for (const ts of tSeats) {
    if (ts.isOverrideBlocked) continue;
    const isBooked = activeBooked.some(
      (b) =>
        b.seatId === ts.seatId &&
        segmentsOverlap(fromStopOrder, toStopOrder, b.fromStopOrder, b.toStopOrder),
    );
    if (isBooked) continue;
    const isLocked = activeLocks.some(
      (l) =>
        l.seatId === ts.seatId &&
        segmentsOverlap(fromStopOrder, toStopOrder, l.fromStopOrder, l.toStopOrder),
    );
    if (isLocked) continue;
    available++;
  }
  return available;
}
