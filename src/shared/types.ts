export type RoleCode = 'SUPER_ADMIN' | 'STAFF' | 'ACCOUNTANT' | 'CUSTOMER';

export type BookingStatus =
  | 'PENDING'
  | 'PAYMENT_PENDING'
  | 'CONFIRMED'
  | 'PAYMENT_FAILED'
  | 'CANCELLED'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'EXPIRED';

export type SeatVisualState =
  | 'AVAILABLE'
  | 'SELECTED'
  | 'LOCKED'
  | 'BOOKED_FEMALE'
  | 'BOOKED_MALE';

export type PassengerGender = 'MALE' | 'FEMALE' | 'OTHER';

export const ALLOWED_BOOKING_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ['PAYMENT_PENDING', 'EXPIRED', 'CANCELLED'],
  PAYMENT_PENDING: ['CONFIRMED', 'PAYMENT_FAILED', 'EXPIRED', 'CANCELLED'],
  CONFIRMED: ['CANCELLED', 'REFUND_PENDING'],
  PAYMENT_FAILED: ['PAYMENT_PENDING', 'EXPIRED'],
  CANCELLED: ['REFUND_PENDING', 'REFUNDED'],
  REFUND_PENDING: ['REFUNDED'],
  REFUNDED: [],
  EXPIRED: [],
};

export function canTransitionBooking(
  from: BookingStatus,
  to: BookingStatus,
): boolean {
  return ALLOWED_BOOKING_TRANSITIONS[from]?.includes(to) ?? false;
}

export function segmentsOverlap(
  aFrom: number,
  aTo: number,
  bFrom: number,
  bTo: number,
): boolean {
  // Half-open interval [from, to) overlap check:
  // Passenger A (0 -> 1) and Passenger B (1 -> 2) do NOT overlap!
  return Math.max(aFrom, bFrom) < Math.min(aTo, bTo);
}

export interface CitySummary {
  id: string;
  name: string;
  slug: string;
  state: string;
  region: string;
  isHub: boolean;
  isDefaultBypass: boolean;
  isActive: boolean;
  description: string;
  imageUrl: string;
}

export interface StopSummary {
  id: string;
  cityId: string;
  cityName: string;
  stopOrder: number;
  isBypass: boolean;
  allowBoarding: boolean;
  allowDropping: boolean;
  arrivalTime?: string;
  departureTime?: string;
  minutesFromOrigin?: number;
  fareFromOrigin?: number;
}

export interface BoardingPointItem {
  id: string;
  cityId: string;
  name: string;
  address: string;
  landmark: string;
  offsetMinutes: number;
}

export interface SeatMapItem {
  id: string;
  seatNumber: string;
  deck: 'LOWER' | 'UPPER';
  rowIndex: number;
  colIndex: number;
  rowSpan: number;
  colSpan: number;
  seatKind: 'SEATER' | 'SLEEPER';
  position: 'WINDOW' | 'AISLE' | 'MIDDLE';
  fare: number;
  state: SeatVisualState;
  lockExpiresAt: string | null;
  isMine: boolean;
}

export interface TripSearchResult {
  tripId: string;
  tripCode: string;
  routeId: string;
  routeName: string;
  routeCode: string;
  busId: string;
  busName: string;
  busTypeName: string;
  layoutKind: 'SEATER' | 'SLEEPER' | 'SEATER_SLEEPER';
  isAc: boolean;
  busImageUrl: string;
  amenities: string[];
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  arrivalDayOffset: number;
  durationLabel: string;
  fromCity: { id: string; name: string; stopOrder: number };
  toCity: { id: string; name: string; stopOrder: number };
  bypassCities: string[];
  boardingPoints: BoardingPointItem[];
  droppingPoints: BoardingPointItem[];
  startingFare: number;
  taxRatePct: number;
  availableSeats: number;
  totalSeats: number;
  allowSegmentBooking: boolean;
  isDemo: boolean;
}

export function formatINR(value: number | string): string {
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatDurationMinutes(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}
