import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const roleCodeEnum = pgEnum('role_code', [
  'SUPER_ADMIN',
  'STAFF',
  'ACCOUNTANT',
  'CUSTOMER',
]);

export const busLayoutKindEnum = pgEnum('bus_layout_kind', [
  'SEATER',
  'SLEEPER',
  'SEATER_SLEEPER',
]);

export const deckEnum = pgEnum('deck_type', ['LOWER', 'UPPER']);

export const seatKindEnum = pgEnum('seat_kind', ['SEATER', 'SLEEPER']);

export const seatPositionEnum = pgEnum('seat_position', [
  'WINDOW',
  'AISLE',
  'MIDDLE',
]);

export const passengerGenderEnum = pgEnum('passenger_gender', [
  'MALE',
  'FEMALE',
  'OTHER',
]);

export const tripStatusEnum = pgEnum('trip_status', [
  'SCHEDULED',
  'ACTIVE',
  'COMPLETED',
  'CANCELLED',
]);

export const bookingStatusEnum = pgEnum('booking_status', [
  'PENDING',
  'PAYMENT_PENDING',
  'CONFIRMED',
  'PAYMENT_FAILED',
  'CANCELLED',
  'REFUND_PENDING',
  'REFUNDED',
  'EXPIRED',
]);

export const paymentStatusEnum = pgEnum('payment_status', [
  'PENDING',
  'SUCCESS',
  'FAILED',
  'EXPIRED',
  'REFUNDED',
]);

export const refundStatusEnum = pgEnum('refund_status', [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
]);

export const discountTypeEnum = pgEnum('discount_type', ['PERCENT', 'FLAT']);

// 1. Identity & RBAC
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: roleCodeEnum('code').notNull().unique(),
  label: text('label').notNull(),
  description: text('description').notNull().default(''),
});

export const userRoles = pgTable(
  'user_roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_roles_user_role_idx').on(table.userId, table.roleId)],
);

export const adminCredentials = pgTable(
  'admin_credentials',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    loginId: text('login_id').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
);

// 2. Locations & Network
export const cities = pgTable('cities', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  slug: text('slug').notNull().unique(),
  state: text('state').notNull().default('Gujarat'),
  region: text('region').notNull().default('Gujarat'),
  isHub: boolean('is_hub').notNull().default(false),
  isDefaultBypass: boolean('is_default_bypass').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  description: text('description').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Fleet & Seat Templates
export const busTypes = pgTable('bus_types', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  kind: busLayoutKindEnum('kind').notNull(),
  isAc: boolean('is_ac').notNull().default(true),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const seatTemplates = pgTable('seat_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  layoutKind: busLayoutKindEnum('layout_kind').notNull(),
  hasUpperDeck: boolean('has_upper_deck').notNull().default(false),
  lowerRows: integer('lower_rows').notNull().default(10),
  lowerCols: integer('lower_cols').notNull().default(5),
  upperRows: integer('upper_rows').notNull().default(0),
  upperCols: integer('upper_cols').notNull().default(0),
  aisleColIndex: integer('aisle_col_index').notNull().default(2),
  totalSeats: integer('total_seats').notNull(),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const seats = pgTable(
  'seats',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    templateId: uuid('template_id')
      .notNull()
      .references(() => seatTemplates.id, { onDelete: 'cascade' }),
    seatNumber: text('seat_number').notNull(),
    deck: deckEnum('deck').notNull().default('LOWER'),
    rowIndex: integer('row_index').notNull(),
    colIndex: integer('col_index').notNull(),
    rowSpan: integer('row_span').notNull().default(1),
    colSpan: integer('col_span').notNull().default(1),
    seatKind: seatKindEnum('seat_kind').notNull().default('SEATER'),
    position: seatPositionEnum('position').notNull().default('WINDOW'),
    fareDelta: numeric('fare_delta', { precision: 10, scale: 2 })
      .notNull()
      .default('0.00'),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [
    uniqueIndex('seats_template_number_idx').on(table.templateId, table.seatNumber),
  ],
);

export const buses = pgTable('buses', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  registrationNumber: text('registration_number').notNull().unique(),
  busTypeId: uuid('bus_type_id')
    .notNull()
    .references(() => busTypes.id),
  seatTemplateId: uuid('seat_template_id')
    .notNull()
    .references(() => seatTemplates.id),
  capacity: integer('capacity').notNull(),
  amenities: jsonb('amenities').$type<string[]>().notNull().default([]),
  imageUrl: text('image_url').notNull().default(''),
  isDemo: boolean('is_demo').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 4. Routes, Stops, Boarding & Dropping Points
export const routes = pgTable('routes', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  originCityId: uuid('origin_city_id')
    .notNull()
    .references(() => cities.id),
  destinationCityId: uuid('destination_city_id')
    .notNull()
    .references(() => cities.id),
  distanceKm: integer('distance_km'),
  estimatedDurationMinutes: integer('estimated_duration_minutes'),
  allowSegmentBooking: boolean('allow_segment_booking').notNull().default(false),
  isPrimary: boolean('is_primary').notNull().default(false),
  isDemo: boolean('is_demo').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const routeStops = pgTable(
  'route_stops',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    routeId: uuid('route_id')
      .notNull()
      .references(() => routes.id, { onDelete: 'cascade' }),
    cityId: uuid('city_id')
      .notNull()
      .references(() => cities.id),
    stopOrder: integer('stop_order').notNull(),
    isBypass: boolean('is_bypass').notNull().default(false),
    allowBoarding: boolean('allow_boarding').notNull().default(false),
    allowDropping: boolean('allow_dropping').notNull().default(false),
    minutesFromOrigin: integer('minutes_from_origin').notNull().default(0),
    fareFromOrigin: numeric('fare_from_origin', { precision: 10, scale: 2 })
      .notNull()
      .default('0.00'),
  },
  (table) => [
    uniqueIndex('route_stops_route_order_idx').on(table.routeId, table.stopOrder),
    uniqueIndex('route_stops_route_city_idx').on(table.routeId, table.cityId),
  ],
);

export const boardingPoints = pgTable('boarding_points', {
  id: uuid('id').defaultRandom().primaryKey(),
  cityId: uuid('city_id')
    .notNull()
    .references(() => cities.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  address: text('address').notNull().default(''),
  landmark: text('landmark').notNull().default(''),
  offsetMinutes: integer('offset_minutes').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

export const droppingPoints = pgTable('dropping_points', {
  id: uuid('id').defaultRandom().primaryKey(),
  cityId: uuid('city_id')
    .notNull()
    .references(() => cities.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  address: text('address').notNull().default(''),
  landmark: text('landmark').notNull().default(''),
  offsetMinutes: integer('offset_minutes').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

// 5. Trips (Scheduled Journeys) & Per-Trip Inventory
export const trips = pgTable(
  'trips',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tripCode: text('trip_code').notNull().unique(),
    routeId: uuid('route_id')
      .notNull()
      .references(() => routes.id),
    busId: uuid('bus_id')
      .notNull()
      .references(() => buses.id),
    journeyDate: text('journey_date').notNull(), // YYYY-MM-DD
    departureTime: text('departure_time').notNull(), // HH:MM
    arrivalTime: text('arrival_time').notNull(), // HH:MM
    arrivalDayOffset: integer('arrival_day_offset').notNull().default(0),
    baseFare: numeric('base_fare', { precision: 10, scale: 2 }).notNull(),
    taxRatePct: numeric('tax_rate_pct', { precision: 5, scale: 2 })
      .notNull()
      .default('5.00'),
    status: tripStatusEnum('status').notNull().default('SCHEDULED'),
    operatingDays: text('operating_days').notNull().default('Daily'),
    isDemo: boolean('is_demo').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('trips_route_date_idx').on(table.routeId, table.journeyDate)],
);

export const tripStops = pgTable(
  'trip_stops',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    routeStopId: uuid('route_stop_id')
      .notNull()
      .references(() => routeStops.id, { onDelete: 'cascade' }),
    cityId: uuid('city_id')
      .notNull()
      .references(() => cities.id),
    stopOrder: integer('stop_order').notNull(),
    arrivalTime: text('arrival_time').notNull().default(''),
    departureTime: text('departure_time').notNull().default(''),
    isBypass: boolean('is_bypass').notNull().default(false),
    allowBoarding: boolean('allow_boarding').notNull().default(false),
    allowDropping: boolean('allow_dropping').notNull().default(false),
  },
  (table) => [uniqueIndex('trip_stops_trip_order_idx').on(table.tripId, table.stopOrder)],
);

export const tripSeats = pgTable(
  'trip_seats',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id),
    seatNumber: text('seat_number').notNull(),
    fare: numeric('fare', { precision: 10, scale: 2 }).notNull(),
    isOverrideBlocked: boolean('is_override_blocked').notNull().default(false),
    overrideNote: text('override_note').notNull().default(''),
  },
  (table) => [uniqueIndex('trip_seats_trip_seat_idx').on(table.tripId, table.seatId)],
);

// 6. Real-Time Expiring Seat Locks (Atomic DB-backed + WS Broadcast)
export const seatLocks = pgTable(
  'seat_locks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id, { onDelete: 'cascade' }),
    seatNumber: text('seat_number').notNull(),
    fromStopOrder: integer('from_stop_order').notNull(),
    toStopOrder: integer('to_stop_order').notNull(),
    sessionKey: text('session_key').notNull(), // client ownership token
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    lockToken: text('lock_token').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('seat_locks_trip_expires_idx').on(table.tripId, table.expiresAt),
    index('seat_locks_session_idx').on(table.sessionKey),
  ],
);

// 7. Coupons & Cancellation Policies
export const coupons = pgTable('coupons', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull().default(''),
  discountType: discountTypeEnum('discount_type').notNull(),
  discountValue: numeric('discount_value', { precision: 10, scale: 2 }).notNull(),
  maxDiscount: numeric('max_discount', { precision: 10, scale: 2 }),
  minOrderAmount: numeric('min_order_amount', { precision: 10, scale: 2 })
    .notNull()
    .default('0.00'),
  usageLimit: integer('usage_limit'),
  usedCount: integer('used_count').notNull().default(0),
  expiresAt: timestamp('expires_at'),
  isActive: boolean('is_active').notNull().default(true),
  isDemo: boolean('is_demo').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const cancellationPolicies = pgTable('cancellation_policies', {
  id: uuid('id').defaultRandom().primaryKey(),
  label: text('label').notNull(),
  minHoursBefore: integer('min_hours_before').notNull(),
  maxHoursBefore: integer('max_hours_before'),
  refundPercent: integer('refund_percent').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  isDemo: boolean('is_demo').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 8. Bookings, Segments, Passengers
export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    pnr: text('pnr').notNull().unique(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id),
    fromCityId: uuid('from_city_id')
      .notNull()
      .references(() => cities.id),
    toCityId: uuid('to_city_id')
      .notNull()
      .references(() => cities.id),
    fromStopOrder: integer('from_stop_order').notNull(),
    toStopOrder: integer('to_stop_order').notNull(),
    boardingPointId: uuid('boarding_point_id')
      .notNull()
      .references(() => boardingPoints.id),
    droppingPointId: uuid('dropping_point_id')
      .notNull()
      .references(() => droppingPoints.id),
    contactName: text('contact_name').notNull(),
    contactEmail: text('contact_email').notNull(),
    contactPhone: text('contact_phone').notNull(),
    whatsappOptIn: boolean('whatsapp_opt_in').notNull().default(false),
    emergencyContact: text('emergency_contact').notNull().default(''),
    baseFare: numeric('base_fare', { precision: 10, scale: 2 }).notNull(),
    taxAmount: numeric('tax_amount', { precision: 10, scale: 2 }).notNull(),
    discountAmount: numeric('discount_amount', { precision: 10, scale: 2 })
      .notNull()
      .default('0.00'),
    totalAmount: numeric('total_amount', { precision: 10, scale: 2 }).notNull(),
    couponCode: text('coupon_code'),
    status: bookingStatusEnum('status').notNull().default('PENDING'),
    lockSessionKey: text('lock_session_key').notNull().default(''),
    idempotencyKey: text('idempotency_key').unique(),
    cancelReason: text('cancel_reason'),
    cancelledAt: timestamp('cancelled_at'),
    expiresAt: timestamp('expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('bookings_trip_status_idx').on(table.tripId, table.status),
    index('bookings_user_idx').on(table.userId),
  ],
);

export const bookingSeats = pgTable(
  'booking_seats',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id),
    seatNumber: text('seat_number').notNull(),
    fare: numeric('fare', { precision: 10, scale: 2 }).notNull(),
    passengerGender: passengerGenderEnum('passenger_gender').notNull(),
    fromStopOrder: integer('from_stop_order').notNull(),
    toStopOrder: integer('to_stop_order').notNull(),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [index('booking_seats_trip_seat_idx').on(table.tripId, table.seatId)],
);

export const bookingSegments = pgTable(
  'booking_segments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    bookingSeatId: uuid('booking_seat_id')
      .notNull()
      .references(() => bookingSeats.id, { onDelete: 'cascade' }),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id),
    fromStopOrder: integer('from_stop_order').notNull(),
    toStopOrder: integer('to_stop_order').notNull(),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [
    index('booking_segments_conflict_idx').on(
      table.tripId,
      table.seatId,
      table.fromStopOrder,
      table.toStopOrder,
    ),
  ],
);

export const passengers = pgTable('passengers', {
  id: uuid('id').defaultRandom().primaryKey(),
  bookingId: uuid('booking_id')
    .notNull()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  bookingSeatId: uuid('booking_seat_id')
    .notNull()
    .references(() => bookingSeats.id, { onDelete: 'cascade' }),
  fullName: text('full_name').notNull(),
  age: integer('age').notNull(),
  gender: passengerGenderEnum('gender').notNull(),
  seatNumber: text('seat_number').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 9. Payments & Refunds
export const payments = pgTable('payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  bookingId: uuid('booking_id')
    .notNull()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  gateway: text('gateway').notNull().default('RAZORPAY'),
  mode: text('mode').notNull().default('SANDBOX'), // SANDBOX | LIVE
  orderId: text('order_id').notNull().unique(),
  paymentId: text('payment_id').unique(),
  signature: text('signature'),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  currency: text('currency').notNull().default('INR'),
  method: text('method').notNull().default('UPI'),
  status: paymentStatusEnum('status').notNull().default('PENDING'),
  webhookEventId: text('webhook_event_id').unique(),
  failureReason: text('failure_reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const refunds = pgTable('refunds', {
  id: uuid('id').defaultRandom().primaryKey(),
  bookingId: uuid('booking_id')
    .notNull()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  paymentId: uuid('payment_id').references(() => payments.id, {
    onDelete: 'set null',
  }),
  refundRef: text('refund_ref').notNull().unique(),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  cancellationCharge: numeric('cancellation_charge', { precision: 10, scale: 2 })
    .notNull()
    .default('0.00'),
  refundPercent: integer('refund_percent').notNull().default(0),
  status: refundStatusEnum('status').notNull().default('PENDING'),
  reason: text('reason').notNull().default(''),
  processedByUserId: uuid('processed_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  processedAt: timestamp('processed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. Reviews, Contact, Notifications, Audit Logs
export const reviews = pgTable('reviews', {
  id: uuid('id').defaultRandom().primaryKey(),
  bookingId: uuid('booking_id').references(() => bookings.id, {
    onDelete: 'set null',
  }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  authorName: text('author_name').notNull(),
  routeLabel: text('route_label').notNull().default(''),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull(),
  isApproved: boolean('is_approved').notNull().default(false),
  isDemo: boolean('is_demo').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contactInquiries = pgTable('contact_inquiries', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('NEW'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  bookingId: uuid('booking_id').references(() => bookings.id, {
    onDelete: 'set null',
  }),
  channel: text('channel').notNull().default('EMAIL'), // EMAIL | SMS | WHATSAPP
  recipient: text('recipient').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  status: text('status').notNull().default('QUEUED'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('notifications_booking_channel_idx').on(table.bookingId, table.channel),
]);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    actorEmail: text('actor_email').notNull().default('system'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull().default(''),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_created_idx').on(table.createdAt)],
);
