import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, pool } from './index.ts';
import {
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
  passengers,
  payments,
  reviews,
  roles,
  routes,
  routeStops,
  seats,
  seatTemplates,
  trips,
  tripSeats,
  tripStops,
} from './schema.ts';

const HERO_BUS_IMG = '/src/assets/images/hero_luxury_coach_1798102977081.jpg';
const SLEEPER_IMG = '/src/assets/images/fleet_sleeper_interior_1798102976910.jpg';
const SEATER_IMG = '/src/assets/images/fleet_seater_coach_1798102977714.jpg';
const SURAT_IMG = '/src/assets/images/dest_surat_skyline_1798102976257.jpg';
const MUMBAI_IMG = '/src/assets/images/dest_mumbai_coast_1798102977140.jpg';
const PALITANA_IMG = '/src/assets/images/dest_bhavnagar_palitana_1798102978287.jpg';

function addMinutesToHHMM(hhmm: string, minsToAdd: number): { time: string; dayOffset: number } {
  const [h, m] = hhmm.split(':').map(Number);
  const total = h * 60 + m + minsToAdd;
  const dayOffset = Math.floor(total / 1440);
  const rem = ((total % 1440) + 1440) % 1440;
  const hh = String(Math.floor(rem / 60)).padStart(2, '0');
  const mm = String(rem % 60).padStart(2, '0');
  return { time: `${hh}:${mm}`, dayOffset };
}

function formatDateOffset(offsetDays: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export async function runSeed() {
  console.log('Seeding Alankar Travels demonstration database...');

  // 1. Roles
  const roleSeeds = [
    { code: 'SUPER_ADMIN' as const, label: 'Super Admin', description: 'Complete platform and operations access' },
    { code: 'STAFF' as const, label: 'Booking Staff', description: 'Manage bookings and passenger manifests' },
    { code: 'ACCOUNTANT' as const, label: 'Accountant', description: 'Read-only access to payments and financial reports' },
    { code: 'CUSTOMER' as const, label: 'Customer', description: 'Search routes and manage personal bookings' },
  ];
  for (const r of roleSeeds) {
    await db.insert(roles).values(r).onConflictDoNothing({ target: roles.code });
  }

  // 2. Cities
  const citySeeds = [
    {
      name: 'Bhavnagar',
      slug: 'bhavnagar',
      state: 'Gujarat',
      region: 'Saurashtra',
      isHub: true,
      isDefaultBypass: false,
      description: 'Primary operating hub connecting Saurashtra with South Gujarat and Mumbai.',
      imageUrl: PALITANA_IMG,
    },
    {
      name: 'Surat',
      slug: 'surat',
      state: 'Gujarat',
      region: 'South Gujarat',
      isHub: true,
      isDefaultBypass: false,
      description: 'Flagship corridor destination along the Tapi river with multiple configured pickup and drop points.',
      imageUrl: SURAT_IMG,
    },
    {
      name: 'Vadodara (Baroda)',
      slug: 'vadodara',
      state: 'Gujarat',
      region: 'Central Gujarat',
      isHub: false,
      isDefaultBypass: true,
      description: 'Pass-through highway bypass location on primary Bhavnagar–Surat journeys.',
      imageUrl: '',
    },
    {
      name: 'Bharuch',
      slug: 'bharuch',
      state: 'Gujarat',
      region: 'South Gujarat',
      isHub: false,
      isDefaultBypass: true,
      description: 'Pass-through highway bypass location on primary Bhavnagar–Surat journeys.',
      imageUrl: '',
    },
    {
      name: 'Ankleshwar',
      slug: 'ankleshwar',
      state: 'Gujarat',
      region: 'South Gujarat',
      isHub: false,
      isDefaultBypass: true,
      description: 'Pass-through highway bypass location on primary Bhavnagar–Surat journeys.',
      imageUrl: '',
    },
    {
      name: 'Navsari',
      slug: 'navsari',
      state: 'Gujarat',
      region: 'South Gujarat',
      isHub: false,
      isDefaultBypass: false,
      description: 'South Gujarat regional destination on the coastal Mumbai corridor.',
      imageUrl: '',
    },
    {
      name: 'Chikhli',
      slug: 'chikhli',
      state: 'Gujarat',
      region: 'South Gujarat',
      isHub: false,
      isDefaultBypass: false,
      description: 'South Gujarat stop along NH-48.',
      imageUrl: '',
    },
    {
      name: 'Valsad',
      slug: 'valsad',
      state: 'Gujarat',
      region: 'South Gujarat',
      isHub: false,
      isDefaultBypass: false,
      description: 'Coastal South Gujarat connection serving intercity commuters.',
      imageUrl: '',
    },
    {
      name: 'Vapi',
      slug: 'vapi',
      state: 'Gujarat',
      region: 'South Gujarat',
      isHub: false,
      isDefaultBypass: false,
      description: 'Industrial and gateway town connecting Gujarat with Maharashtra.',
      imageUrl: '',
    },
    {
      name: 'Mumbai',
      slug: 'mumbai',
      state: 'Maharashtra',
      region: 'Maharashtra',
      isHub: true,
      isDefaultBypass: false,
      description: 'Overnight coastal service connecting Saurashtra and South Gujarat to Mumbai.',
      imageUrl: MUMBAI_IMG,
    },
    {
      name: 'Palitana',
      slug: 'palitana',
      state: 'Gujarat',
      region: 'Saurashtra',
      isHub: false,
      isDefaultBypass: false,
      description: 'Pilgrimage and heritage town at the foothills of Shatrunjaya.',
      imageUrl: PALITANA_IMG,
    },
    {
      name: 'Songadh (Palitana)',
      slug: 'songadh-palitana',
      state: 'Gujarat',
      region: 'Saurashtra',
      isHub: false,
      isDefaultBypass: false,
      description: 'Town near Palitana on the Bhavnagar corridor.',
      imageUrl: '',
    },
    {
      name: 'Sihor',
      slug: 'sihor',
      state: 'Gujarat',
      region: 'Saurashtra',
      isHub: false,
      isDefaultBypass: false,
      description: 'Historic town west of Bhavnagar on the Saurashtra approach.',
      imageUrl: '',
    },
  ];

  for (const c of citySeeds) {
    await db.insert(cities).values(c).onConflictDoNothing({ target: cities.slug });
  }
  const allCities = await db.select().from(cities);
  const cityBySlug = new Map(allCities.map((c) => [c.slug, c]));

  // 3. Boarding & Dropping Points (NOTE: NO points seeded for bypass-only cities!)
  const existingBoarding = await db.select().from(boardingPoints);
  if (existingBoarding.length === 0) {
    const bpSeeds = [
      { slug: 'bhavnagar', name: 'Bhavnagar Central Office (Demo)', address: 'Station Road, Bhavnagar', landmark: 'Near Ghogha Circle', offsetMinutes: 0 },
      { slug: 'bhavnagar', name: 'Nari Chowkdi (Demo)', address: 'Bhavnagar–Ahmedabad Highway', landmark: 'Highway Circle', offsetMinutes: 20 },
      { slug: 'bhavnagar', name: 'Nilambaug Circle (Demo)', address: 'Nilambaug Road, Bhavnagar', landmark: 'Main Junction', offsetMinutes: 10 },
      { slug: 'surat', name: 'Kamrej Crossroads (Demo)', address: 'NH-48, Kamrej, Surat', landmark: 'Toll Approach', offsetMinutes: 0 },
      { slug: 'surat', name: 'Hirabaug Circle (Demo)', address: 'Varachha Main Road, Surat', landmark: 'Opposite Garden', offsetMinutes: 20 },
      { slug: 'surat', name: 'Adajan Patiya (Demo)', address: 'Rander Road, Surat', landmark: 'Bridge Approach', offsetMinutes: 35 },
      { slug: 'palitana', name: 'Taleti Gate Stand (Demo)', address: 'Palitana Foothills Road', landmark: 'Main Bus Approach', offsetMinutes: 0 },
      { slug: 'songadh-palitana', name: 'Songadh Highway Stop (Demo)', address: 'State Highway, Songadh', landmark: 'Near Check Post', offsetMinutes: 0 },
      { slug: 'sihor', name: 'Sihor Main Chowk (Demo)', address: 'Bhavnagar Road, Sihor', landmark: 'Near Bus Stand', offsetMinutes: 0 },
      { slug: 'navsari', name: 'Grid Chokdi (Demo)', address: 'NH-48 Bypass, Navsari', landmark: 'Grid Junction', offsetMinutes: 0 },
      { slug: 'vapi', name: 'Gunjan Chokdi (Demo)', address: 'NH-48, Vapi', landmark: 'Gunjan Flyover', offsetMinutes: 0 },
    ];
    for (const bp of bpSeeds) {
      const city = cityBySlug.get(bp.slug);
      if (city) {
        await db.insert(boardingPoints).values({
          cityId: city.id,
          name: bp.name,
          address: bp.address,
          landmark: bp.landmark,
          offsetMinutes: bp.offsetMinutes,
        });
      }
    }
  }

  const existingDropping = await db.select().from(droppingPoints);
  if (existingDropping.length === 0) {
    const dpSeeds = [
      { slug: 'surat', name: 'Kamrej Crossroads (Demo)', address: 'NH-48, Kamrej, Surat', landmark: 'Highway Entry', offsetMinutes: -25 },
      { slug: 'surat', name: 'Hirabaug Circle (Demo)', address: 'Varachha Road, Surat', landmark: 'Main Circle', offsetMinutes: -10 },
      { slug: 'surat', name: 'Sahara Darwaja (Demo)', address: 'Ring Road, Surat', landmark: 'Central Drop Point', offsetMinutes: 0 },
      { slug: 'bhavnagar', name: 'Nari Chowkdi (Demo)', address: 'Highway Entry, Bhavnagar', landmark: 'Bypass Circle', offsetMinutes: -15 },
      { slug: 'bhavnagar', name: 'Bhavnagar Central Office (Demo)', address: 'Station Road, Bhavnagar', landmark: 'Near Ghogha Circle', offsetMinutes: 0 },
      { slug: 'navsari', name: 'Grid Chokdi (Demo)', address: 'NH-48, Navsari', landmark: 'Highway Junction', offsetMinutes: 0 },
      { slug: 'vapi', name: 'Gunjan Chokdi (Demo)', address: 'NH-48, Vapi', landmark: 'Gunjan Flyover', offsetMinutes: 0 },
      { slug: 'mumbai', name: 'Borivali National Park (Demo)', address: 'Western Express Highway, Mumbai', landmark: 'Main Gate', offsetMinutes: -30 },
      { slug: 'mumbai', name: 'Andheri East Bisleri (Demo)', address: 'Western Express Highway, Mumbai', landmark: 'Metro Approach', offsetMinutes: -15 },
      { slug: 'mumbai', name: 'Dadar East TT Circle (Demo)', address: 'Dr. Ambedkar Road, Mumbai', landmark: 'Central Terminus Approach', offsetMinutes: 0 },
    ];
    for (const dp of dpSeeds) {
      const city = cityBySlug.get(dp.slug);
      if (city) {
        await db.insert(droppingPoints).values({
          cityId: city.id,
          name: dp.name,
          address: dp.address,
          landmark: dp.landmark,
          offsetMinutes: dp.offsetMinutes,
        });
      }
    }
  }

  // 4. Bus Types
  const busTypeSeeds = [
    { name: 'AC Sleeper (2+1)', kind: 'SLEEPER' as const, isAc: true, description: 'Full flat sleeper berths with privacy curtains and individual charging points.' },
    { name: 'AC Executive Seater (2+2)', kind: 'SEATER' as const, isAc: true, description: 'Ergonomic reclining seats with panoramic windows for comfortable daytime travel.' },
    { name: 'AC Seater + Sleeper (2+1)', kind: 'SEATER_SLEEPER' as const, isAc: true, description: 'Flexible coach offering both semi-sleeper seats and full-length upper/lower berths.' },
  ];
  for (const bt of busTypeSeeds) {
    await db.insert(busTypes).values(bt).onConflictDoNothing({ target: busTypes.name });
  }
  const allBusTypes = await db.select().from(busTypes);
  const btByName = new Map(allBusTypes.map((b) => [b.name, b]));

  // 5. Seat Templates & Physical Seats
  // Template A: 2+1 AC Sleeper (30 berths: 15 Lower + 15 Upper)
  await db
    .insert(seatTemplates)
    .values({
      name: 'Sleeper 2+1 (30 Berths)',
      layoutKind: 'SLEEPER',
      hasUpperDeck: true,
      lowerRows: 5,
      lowerCols: 4,
      upperRows: 5,
      upperCols: 4,
      aisleColIndex: 1,
      totalSeats: 30,
      description: 'Demo layout: 5 rows per deck with 1 single window berth on left and 2 berths on right.',
    })
    .onConflictDoNothing({ target: seatTemplates.name });

  // Template B: 2+2 AC Seater (36 seats: Lower Deck)
  await db
    .insert(seatTemplates)
    .values({
      name: 'Executive Seater 2+2 (36 Seats)',
      layoutKind: 'SEATER',
      hasUpperDeck: false,
      lowerRows: 9,
      lowerCols: 5,
      upperRows: 0,
      upperCols: 0,
      aisleColIndex: 2,
      totalSeats: 36,
      description: 'Demo layout: 9 rows of 2+2 reclining push-back seats on a single deck.',
    })
    .onConflictDoNothing({ target: seatTemplates.name });

  // Template C: 2+1 AC Seater + Sleeper (32 total: 10 seats + 6 berths lower, 16 upper? Wait: clean 5 rows x 3 lower + 5 upper = 30, or 12 lower seats + 6 lower berths + 15 upper berths = 33)
  await db
    .insert(seatTemplates)
    .values({
      name: 'Combo Seater + Sleeper (30)',
      layoutKind: 'SEATER_SLEEPER',
      hasUpperDeck: true,
      lowerRows: 5,
      lowerCols: 4,
      upperRows: 5,
      upperCols: 4,
      aisleColIndex: 1,
      totalSeats: 30,
      description: 'Demo layout: Lower deck features 2+1 semi-sleeper seats & single berths; upper deck features sleeper berths.',
    })
    .onConflictDoNothing({ target: seatTemplates.name });

  const allTemplates = await db.select().from(seatTemplates);
  const tplByName = new Map(allTemplates.map((t) => [t.name, t]));

  const sleeperTpl = tplByName.get('Sleeper 2+1 (30 Berths)')!;
  const sleeperExisting = await db.select().from(seats).where(eq(seats.templateId, sleeperTpl.id));
  if (sleeperExisting.length === 0) {
    const sleeperSeats: Array<typeof seats.$inferInsert> = [];
    for (const deck of ['LOWER', 'UPPER'] as const) {
      const prefix = deck === 'LOWER' ? 'L' : 'U';
      const deckDelta = deck === 'LOWER' ? '50.00' : '0.00';
      let num = 1;
      for (let row = 0; row < 5; row++) {
        // Left single berth (col 0)
        sleeperSeats.push({
          templateId: sleeperTpl.id,
          seatNumber: `${prefix}${num++}`,
          deck,
          rowIndex: row,
          colIndex: 0,
          seatKind: 'SLEEPER',
          position: 'WINDOW',
          fareDelta: deck === 'LOWER' ? '100.00' : '50.00',
        });
        // Right double berths (col 2, col 3)
        sleeperSeats.push({
          templateId: sleeperTpl.id,
          seatNumber: `${prefix}${num++}`,
          deck,
          rowIndex: row,
          colIndex: 2,
          seatKind: 'SLEEPER',
          position: 'AISLE',
          fareDelta: deckDelta,
        });
        sleeperSeats.push({
          templateId: sleeperTpl.id,
          seatNumber: `${prefix}${num++}`,
          deck,
          rowIndex: row,
          colIndex: 3,
          seatKind: 'SLEEPER',
          position: 'WINDOW',
          fareDelta: deckDelta,
        });
      }
    }
    await db.insert(seats).values(sleeperSeats).onConflictDoNothing();
  }

  const seaterTpl = tplByName.get('Executive Seater 2+2 (36 Seats)')!;
  const seaterExisting = await db.select().from(seats).where(eq(seats.templateId, seaterTpl.id));
  if (seaterExisting.length === 0) {
    const seaterSeats: Array<typeof seats.$inferInsert> = [];
    const cols = [
      { col: 0, letter: 'A', pos: 'WINDOW' as const },
      { col: 1, letter: 'B', pos: 'AISLE' as const },
      { col: 3, letter: 'C', pos: 'AISLE' as const },
      { col: 4, letter: 'D', pos: 'WINDOW' as const },
    ];
    for (let row = 0; row < 9; row++) {
      for (const c of cols) {
        seaterSeats.push({
          templateId: seaterTpl.id,
          seatNumber: `${c.letter}${row + 1}`,
          deck: 'LOWER',
          rowIndex: row,
          colIndex: c.col,
          seatKind: 'SEATER',
          position: c.pos,
          fareDelta: c.pos === 'WINDOW' ? '30.00' : '0.00',
        });
      }
    }
    await db.insert(seats).values(seaterSeats).onConflictDoNothing();
  }

  const comboTpl = tplByName.get('Combo Seater + Sleeper (30)')!;
  const comboExisting = await db.select().from(seats).where(eq(seats.templateId, comboTpl.id));
  if (comboExisting.length === 0) {
    const comboSeats: Array<typeof seats.$inferInsert> = [];
    let sNum = 1;
    for (let row = 0; row < 5; row++) {
      // Lower: single sleeper on left, 2 semi-sleeper seats on right
      comboSeats.push({
        templateId: comboTpl.id,
        seatNumber: `SL${row + 1}`,
        deck: 'LOWER',
        rowIndex: row,
        colIndex: 0,
        seatKind: 'SLEEPER',
        position: 'WINDOW',
        fareDelta: '200.00',
      });
      comboSeats.push({
        templateId: comboTpl.id,
        seatNumber: `S${sNum++}`,
        deck: 'LOWER',
        rowIndex: row,
        colIndex: 2,
        seatKind: 'SEATER',
        position: 'AISLE',
        fareDelta: '0.00',
      });
      comboSeats.push({
        templateId: comboTpl.id,
        seatNumber: `S${sNum++}`,
        deck: 'LOWER',
        rowIndex: row,
        colIndex: 3,
        seatKind: 'SEATER',
        position: 'WINDOW',
        fareDelta: '0.00',
      });
    }
    let uNum = 1;
    for (let row = 0; row < 5; row++) {
      comboSeats.push({
        templateId: comboTpl.id,
        seatNumber: `U${uNum++}`,
        deck: 'UPPER',
        rowIndex: row,
        colIndex: 0,
        seatKind: 'SLEEPER',
        position: 'WINDOW',
        fareDelta: '180.00',
      });
      comboSeats.push({
        templateId: comboTpl.id,
        seatNumber: `U${uNum++}`,
        deck: 'UPPER',
        rowIndex: row,
        colIndex: 2,
        seatKind: 'SLEEPER',
        position: 'AISLE',
        fareDelta: '140.00',
      });
      comboSeats.push({
        templateId: comboTpl.id,
        seatNumber: `U${uNum++}`,
        deck: 'UPPER',
        rowIndex: row,
        colIndex: 3,
        seatKind: 'SLEEPER',
        position: 'WINDOW',
        fareDelta: '140.00',
      });
    }
    await db.insert(seats).values(comboSeats).onConflictDoNothing();
  }

  // 6. Buses (clearly labeled demonstration fleet)
  const busSeeds = [
    {
      name: 'Alankar Prime Sleeper (Demo)',
      registrationNumber: 'GJ-04-DEMO-0101',
      busTypeId: btByName.get('AC Sleeper (2+1)')!.id,
      seatTemplateId: sleeperTpl.id,
      capacity: 30,
      amenities: ['Air Conditioning', 'Reading Light', 'USB Charging', 'Blanket & Pillow', 'Water Bottle', 'Emergency Exit'],
      imageUrl: SLEEPER_IMG,
      isDemo: true,
    },
    {
      name: 'Alankar Executive Seater (Demo)',
      registrationNumber: 'GJ-04-DEMO-0202',
      busTypeId: btByName.get('AC Executive Seater (2+2)')!.id,
      seatTemplateId: seaterTpl.id,
      capacity: 36,
      amenities: ['Air Conditioning', 'Push-back Seats', 'USB Charging', 'Overhead Luggage', 'Water Bottle'],
      imageUrl: SEATER_IMG,
      isDemo: true,
    },
    {
      name: 'Alankar Coastal Combo (Demo)',
      registrationNumber: 'GJ-04-DEMO-0303',
      busTypeId: btByName.get('AC Seater + Sleeper (2+1)')!.id,
      seatTemplateId: comboTpl.id,
      capacity: 30,
      amenities: ['Air Conditioning', 'Reading Light', 'USB Charging', 'Curtains', 'First Aid Kit', 'Blanket & Pillow'],
      imageUrl: HERO_BUS_IMG,
      isDemo: true,
    },
    {
      name: 'Alankar Bhavnagar Dayliner (Demo)',
      registrationNumber: 'GJ-04-DEMO-0404',
      busTypeId: btByName.get('AC Executive Seater (2+2)')!.id,
      seatTemplateId: seaterTpl.id,
      capacity: 36,
      amenities: ['Air Conditioning', 'Push-back Seats', 'USB Charging', 'Overhead Luggage', 'Water Bottle'],
      imageUrl: SEATER_IMG,
      isDemo: true,
    },
    {
      name: 'Alankar Saurashtra Sleeper (Demo)',
      registrationNumber: 'GJ-04-DEMO-0505',
      busTypeId: btByName.get('AC Sleeper (2+1)')!.id,
      seatTemplateId: sleeperTpl.id,
      capacity: 30,
      amenities: ['Air Conditioning', 'Reading Light', 'USB Charging', 'Blanket & Pillow', 'Water Bottle', 'Emergency Exit'],
      imageUrl: SLEEPER_IMG,
      isDemo: true,
    },
    {
      name: 'Alankar Mumbai Coastal Sleeper (Demo)',
      registrationNumber: 'GJ-04-DEMO-0606',
      busTypeId: btByName.get('AC Sleeper (2+1)')!.id,
      seatTemplateId: sleeperTpl.id,
      capacity: 30,
      amenities: ['Air Conditioning', 'Reading Light', 'USB Charging', 'Blanket & Pillow', 'Water Bottle', 'Emergency Exit'],
      imageUrl: SLEEPER_IMG,
      isDemo: true,
    },
    {
      name: 'Alankar Palitana Combo Coach (Demo)',
      registrationNumber: 'GJ-04-DEMO-0707',
      busTypeId: btByName.get('AC Seater + Sleeper (2+1)')!.id,
      seatTemplateId: comboTpl.id,
      capacity: 30,
      amenities: ['Air Conditioning', 'Reading Light', 'USB Charging', 'Curtains', 'First Aid Kit', 'Blanket & Pillow'],
      imageUrl: HERO_BUS_IMG,
      isDemo: true,
    },
  ];
  for (const b of busSeeds) {
    await db.insert(buses).values(b).onConflictDoNothing({ target: buses.registrationNumber });
  }
  const allBuses = await db.select().from(buses);
  const busByReg = new Map(allBuses.map((b) => [b.registrationNumber, b]));

  // 7. Routes & Route Stops (Strict Bypass Handling!)
  const routeDefs = [
    {
      code: 'BHV-SRT',
      name: 'Bhavnagar → Surat',
      originSlug: 'bhavnagar',
      destSlug: 'surat',
      distanceKm: 360,
      estimatedDurationMinutes: 420,
      allowSegmentBooking: false,
      isPrimary: true,
      notes: 'Primary demonstration route. Vadodara, Bharuch, and Ankleshwar are highway bypass locations and not bookable passenger terminals.',
      stops: [
        { slug: 'bhavnagar', order: 0, isBypass: false, board: true, drop: false, mins: 0, fare: '0.00' },
        { slug: 'vadodara', order: 1, isBypass: true, board: false, drop: false, mins: 240, fare: '0.00' },
        { slug: 'bharuch', order: 2, isBypass: true, board: false, drop: false, mins: 315, fare: '0.00' },
        { slug: 'ankleshwar', order: 3, isBypass: true, board: false, drop: false, mins: 335, fare: '0.00' },
        { slug: 'surat', order: 4, isBypass: false, board: false, drop: true, mins: 420, fare: '650.00' },
      ],
    },
    {
      code: 'SRT-BHV',
      name: 'Surat → Bhavnagar',
      originSlug: 'surat',
      destSlug: 'bhavnagar',
      distanceKm: 360,
      estimatedDurationMinutes: 420,
      allowSegmentBooking: false,
      isPrimary: false,
      notes: 'Return demonstration route. Ankleshwar, Bharuch, and Vadodara are highway bypass locations.',
      stops: [
        { slug: 'surat', order: 0, isBypass: false, board: true, drop: false, mins: 0, fare: '0.00' },
        { slug: 'ankleshwar', order: 1, isBypass: true, board: false, drop: false, mins: 85, fare: '0.00' },
        { slug: 'bharuch', order: 2, isBypass: true, board: false, drop: false, mins: 105, fare: '0.00' },
        { slug: 'vadodara', order: 3, isBypass: true, board: false, drop: false, mins: 180, fare: '0.00' },
        { slug: 'bhavnagar', order: 4, isBypass: false, board: false, drop: true, mins: 420, fare: '650.00' },
      ],
    },
    {
      code: 'BHV-MUM',
      name: 'Bhavnagar → Mumbai',
      originSlug: 'bhavnagar',
      destSlug: 'mumbai',
      distanceKm: 630,
      estimatedDurationMinutes: 720,
      allowSegmentBooking: true,
      isPrimary: false,
      notes: 'Segment-enabled demonstration corridor. Configured stops allow non-overlapping seat reuse (e.g., Bhavnagar→Surat and Surat→Mumbai).',
      stops: [
        { slug: 'bhavnagar', order: 0, isBypass: false, board: true, drop: false, mins: 0, fare: '0.00' },
        { slug: 'vadodara', order: 1, isBypass: true, board: false, drop: false, mins: 240, fare: '0.00' },
        { slug: 'bharuch', order: 2, isBypass: true, board: false, drop: false, mins: 315, fare: '0.00' },
        { slug: 'ankleshwar', order: 3, isBypass: true, board: false, drop: false, mins: 335, fare: '0.00' },
        { slug: 'surat', order: 4, isBypass: false, board: true, drop: true, mins: 410, fare: '650.00' },
        { slug: 'navsari', order: 5, isBypass: false, board: true, drop: true, mins: 455, fare: '740.00' },
        { slug: 'vapi', order: 6, isBypass: false, board: true, drop: true, mins: 540, fare: '880.00' },
        { slug: 'mumbai', order: 7, isBypass: false, board: false, drop: true, mins: 720, fare: '1150.00' },
      ],
    },
    {
      code: 'PLT-SRT',
      name: 'Palitana → Surat',
      originSlug: 'palitana',
      destSlug: 'surat',
      distanceKm: 415,
      estimatedDurationMinutes: 495,
      allowSegmentBooking: true,
      isPrimary: false,
      notes: 'Saurashtra feeder demonstration service connecting Palitana, Songadh, and Sihor to Surat via Bhavnagar.',
      stops: [
        { slug: 'palitana', order: 0, isBypass: false, board: true, drop: false, mins: 0, fare: '0.00' },
        { slug: 'songadh-palitana', order: 1, isBypass: false, board: true, drop: false, mins: 30, fare: '0.00' },
        { slug: 'sihor', order: 2, isBypass: false, board: true, drop: false, mins: 45, fare: '0.00' },
        { slug: 'bhavnagar', order: 3, isBypass: false, board: true, drop: false, mins: 75, fare: '0.00' },
        { slug: 'vadodara', order: 4, isBypass: true, board: false, drop: false, mins: 315, fare: '0.00' },
        { slug: 'bharuch', order: 5, isBypass: true, board: false, drop: false, mins: 390, fare: '0.00' },
        { slug: 'ankleshwar', order: 6, isBypass: true, board: false, drop: false, mins: 410, fare: '0.00' },
        { slug: 'surat', order: 7, isBypass: false, board: false, drop: true, mins: 495, fare: '720.00' },
      ],
    },
  ];

  for (const rDef of routeDefs) {
    const originCity = cityBySlug.get(rDef.originSlug)!;
    const destCity = cityBySlug.get(rDef.destSlug)!;
    await db
      .insert(routes)
      .values({
        code: rDef.code,
        name: rDef.name,
        originCityId: originCity.id,
        destinationCityId: destCity.id,
        distanceKm: rDef.distanceKm,
        estimatedDurationMinutes: rDef.estimatedDurationMinutes,
        allowSegmentBooking: rDef.allowSegmentBooking,
        isPrimary: rDef.isPrimary,
        notes: rDef.notes,
        isDemo: true,
      })
      .onConflictDoNothing({ target: routes.code });

    const [routeRow] = await db.select().from(routes).where(eq(routes.code, rDef.code));
    for (const s of rDef.stops) {
      const stopCity = cityBySlug.get(s.slug)!;
      await db
        .insert(routeStops)
        .values({
          routeId: routeRow.id,
          cityId: stopCity.id,
          stopOrder: s.order,
          isBypass: s.isBypass,
          allowBoarding: s.board,
          allowDropping: s.drop,
          minutesFromOrigin: s.mins,
          fareFromOrigin: s.fare,
        })
        .onConflictDoNothing();
    }
  }

  // 8. Coupons & Cancellation Policies (Demo configurable slabs)
  const couponSeeds = [
    {
      code: 'FIRST100',
      description: 'Demo offer: Flat ₹100 off on first intercity booking above ₹500',
      discountType: 'FLAT' as const,
      discountValue: '100.00',
      maxDiscount: '100.00',
      minOrderAmount: '500.00',
      usageLimit: 500,
      isDemo: true,
    },
    {
      code: 'SURAT10',
      description: 'Demo offer: 10% off up to ₹150 on Surat corridor bookings',
      discountType: 'PERCENT' as const,
      discountValue: '10.00',
      maxDiscount: '150.00',
      minOrderAmount: '450.00',
      usageLimit: 1000,
      isDemo: true,
    },
  ];
  for (const cp of couponSeeds) {
    await db.insert(coupons).values(cp).onConflictDoNothing({ target: coupons.code });
  }

  const existingPolicies = await db.select().from(cancellationPolicies);
  if (existingPolicies.length === 0) {
    await db.insert(cancellationPolicies).values([
      { label: 'More than 24 hours before departure (Demo)', minHoursBefore: 24, maxHoursBefore: null, refundPercent: 90, sortOrder: 1, isDemo: true },
      { label: '12 to 24 hours before departure (Demo)', minHoursBefore: 12, maxHoursBefore: 24, refundPercent: 70, sortOrder: 2, isDemo: true },
      { label: '4 to 12 hours before departure (Demo)', minHoursBefore: 4, maxHoursBefore: 12, refundPercent: 50, sortOrder: 3, isDemo: true },
      { label: 'Less than 4 hours before departure (Demo)', minHoursBefore: 0, maxHoursBefore: 4, refundPercent: 0, sortOrder: 4, isDemo: true },
    ]);
  }

  // 9. Trips for the next 7 days (relative to today)
  const allRoutes = await db.select().from(routes);
  const routeByCode = new Map(allRoutes.map((r) => [r.code, r]));
  const allRouteStops = await db.select().from(routeStops);
  const allSeats = await db.select().from(seats);

  const scheduleTemplates = [
    { suffix: 'S1', routeCode: 'BHV-SRT', busReg: 'GJ-04-DEMO-0101', dep: '22:00', durationMins: 420, baseFare: 680 },
    { suffix: 'S2', routeCode: 'BHV-SRT', busReg: 'GJ-04-DEMO-0202', dep: '07:30', durationMins: 435, baseFare: 520 },
    { suffix: 'S3', routeCode: 'BHV-SRT', busReg: 'GJ-04-DEMO-0303', dep: '20:30', durationMins: 420, baseFare: 600 },
    { suffix: 'S4', routeCode: 'BHV-SRT', busReg: 'GJ-04-DEMO-0404', dep: '09:00', durationMins: 420, baseFare: 540 },
    { suffix: 'R1', routeCode: 'SRT-BHV', busReg: 'GJ-04-DEMO-0101', dep: '22:30', durationMins: 420, baseFare: 680 },
    { suffix: 'R2', routeCode: 'SRT-BHV', busReg: 'GJ-04-DEMO-0505', dep: '08:00', durationMins: 435, baseFare: 540 },
    { suffix: 'M1', routeCode: 'BHV-MUM', busReg: 'GJ-04-DEMO-0101', dep: '19:00', durationMins: 720, baseFare: 1150 },
    { suffix: 'M2', routeCode: 'BHV-MUM', busReg: 'GJ-04-DEMO-0606', dep: '20:00', durationMins: 720, baseFare: 1150 },
    { suffix: 'P1', routeCode: 'PLT-SRT', busReg: 'GJ-04-DEMO-0303', dep: '20:00', durationMins: 495, baseFare: 720 },
    { suffix: 'P2', routeCode: 'PLT-SRT', busReg: 'GJ-04-DEMO-0707', dep: '19:00', durationMins: 495, baseFare: 720 },
  ];

  const createdTripIds: string[] = [];
  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const journeyDate = formatDateOffset(dayOffset);
    for (const tpl of scheduleTemplates) {
      const route = routeByCode.get(tpl.routeCode)!;
      const bus = busByReg.get(tpl.busReg)!;
      const tripCode = `AT-${tpl.suffix}-${journeyDate.replaceAll('-', '')}`;
      const arr = addMinutesToHHMM(tpl.dep, tpl.durationMins);

      const inserted = await db
        .insert(trips)
        .values({
          tripCode,
          routeId: route.id,
          busId: bus.id,
          journeyDate,
          departureTime: tpl.dep,
          arrivalTime: arr.time,
          arrivalDayOffset: arr.dayOffset,
          baseFare: tpl.baseFare.toFixed(2),
          taxRatePct: '5.00',
          status: 'SCHEDULED',
          operatingDays: 'Daily (Demo)',
          isDemo: true,
        })
        .onConflictDoNothing({ target: trips.tripCode })
        .returning();

      if (inserted.length > 0) {
        const trip = inserted[0];
        createdTripIds.push(trip.id);

        // Create trip_stops
        const rStops = allRouteStops.filter((rs) => rs.routeId === route.id);
        await db.insert(tripStops).values(
          rStops.map((rs) => {
            const st = addMinutesToHHMM(tpl.dep, rs.minutesFromOrigin);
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

        // Create trip_seats
        const busTemplateSeats = allSeats.filter((s) => s.templateId === bus.seatTemplateId);
        await db.insert(tripSeats).values(
          busTemplateSeats.map((s) => ({
            tripId: trip.id,
            seatId: s.id,
            seatNumber: s.seatNumber,
            fare: (tpl.baseFare + Number(s.fareDelta)).toFixed(2),
          })),
        );
      }
    }
  }

  // 10. Pre-seed sample gender-coded bookings ONLY on day 0 / day 1 sleeper trips so seat map immediately illustrates Pink/Blue categories
  const existingBookings = await db.select().from(bookings);
  if (existingBookings.length === 0) {
    const today = formatDateOffset(0);
    const tomorrow = formatDateOffset(1);
    const targetCodes = [
      `AT-S1-${today.replaceAll('-', '')}`,
      `AT-S1-${tomorrow.replaceAll('-', '')}`,
      `AT-M1-${today.replaceAll('-', '')}`,
    ];
    const bhvCity = cityBySlug.get('bhavnagar')!;
    const srtCity = cityBySlug.get('surat')!;
    const allBp = await db.select().from(boardingPoints);
    const allDp = await db.select().from(droppingPoints);
    const bhvBp = allBp.find((b) => b.cityId === bhvCity.id)!;
    const srtDp = allDp.find((d) => d.cityId === srtCity.id)!;

    for (const code of targetCodes) {
      const [tripRow] = await db.select().from(trips).where(eq(trips.tripCode, code));
      if (!tripRow) continue;
      const tSeats = await db.select().from(tripSeats).where(eq(tripSeats.tripId, tripRow.id));
      const seatByNo = new Map(tSeats.map((s) => [s.seatNumber, s]));
      const rStops = allRouteStops.filter((rs) => rs.routeId === tripRow.routeId);
      const fromOrder = 0;
      const toStop = rStops.find((rs) => rs.cityId === srtCity.id) ?? rStops[rStops.length - 1];
      const toOrder = toStop.stopOrder;

      const sampleGroups = [
        {
          pnr: `ATD-${code.slice(-6)}-F1`,
          contactName: 'Demo Passenger Group A',
          contactEmail: 'demo-a@alankartravels.example',
          contactPhone: '9800000101',
          passengers: [
            { seatNo: 'L1', name: 'Sample Female Passenger 1', age: 29, gender: 'FEMALE' as const },
            { seatNo: 'L2', name: 'Sample Female Passenger 2', age: 27, gender: 'FEMALE' as const },
          ],
        },
        {
          pnr: `ATD-${code.slice(-6)}-M1`,
          contactName: 'Demo Passenger Group B',
          contactEmail: 'demo-b@alankartravels.example',
          contactPhone: '9800000102',
          passengers: [
            { seatNo: 'L4', name: 'Sample Male Passenger 1', age: 34, gender: 'MALE' as const },
            { seatNo: 'U3', name: 'Sample Male Passenger 2', age: 31, gender: 'MALE' as const },
          ],
        },
      ];

      for (const grp of sampleGroups) {
        const pickedSeats = grp.passengers
          .map((p) => ({ p, ts: seatByNo.get(p.seatNo) }))
          .filter((x): x is { p: (typeof grp.passengers)[number]; ts: typeof tSeats[number] } => Boolean(x.ts));
        if (pickedSeats.length === 0) continue;

        const baseSum = pickedSeats.reduce((acc, x) => acc + Number(x.ts.fare), 0);
        const tax = Number((baseSum * 0.05).toFixed(2));
        const total = Number((baseSum + tax).toFixed(2));

        const [bk] = await db
          .insert(bookings)
          .values({
            pnr: grp.pnr,
            tripId: tripRow.id,
            fromCityId: bhvCity.id,
            toCityId: srtCity.id,
            fromStopOrder: fromOrder,
            toStopOrder: toOrder,
            boardingPointId: bhvBp.id,
            droppingPointId: srtDp.id,
            contactName: grp.contactName,
            contactEmail: grp.contactEmail,
            contactPhone: grp.contactPhone,
            baseFare: baseSum.toFixed(2),
            taxAmount: tax.toFixed(2),
            discountAmount: '0.00',
            totalAmount: total.toFixed(2),
            status: 'CONFIRMED',
            idempotencyKey: `seed-${grp.pnr}`,
          })
          .onConflictDoNothing()
          .returning();

        if (!bk) continue;

        for (const item of pickedSeats) {
          const [bs] = await db
            .insert(bookingSeats)
            .values({
              bookingId: bk.id,
              tripId: tripRow.id,
              seatId: item.ts.seatId,
              seatNumber: item.ts.seatNumber,
              fare: item.ts.fare,
              passengerGender: item.p.gender,
              fromStopOrder: fromOrder,
              toStopOrder: toOrder,
              isActive: true,
            })
            .returning();

          await db.insert(bookingSegments).values({
            bookingId: bk.id,
            bookingSeatId: bs.id,
            tripId: tripRow.id,
            seatId: item.ts.seatId,
            fromStopOrder: fromOrder,
            toStopOrder: toOrder,
            isActive: true,
          });

          await db.insert(passengers).values({
            bookingId: bk.id,
            bookingSeatId: bs.id,
            fullName: item.p.name,
            age: item.p.age,
            gender: item.p.gender,
            seatNumber: item.ts.seatNumber,
          });
        }

        await db.insert(payments).values({
          bookingId: bk.id,
          gateway: 'RAZORPAY',
          mode: 'SANDBOX',
          orderId: `order_seed_${crypto.randomBytes(6).toString('hex')}`,
          paymentId: `pay_seed_${crypto.randomBytes(6).toString('hex')}`,
          amount: total.toFixed(2),
          currency: 'INR',
          method: 'UPI',
          status: 'SUCCESS',
        });
      }
    }
  }

  // 11. Note on reviews: Do NOT invent fake customer testimonials claiming real riders!
  // We keep reviews table empty by default so real verified customers can submit reviews after travel.
  // Verify count silently.
  const reviewCount = await db.select().from(reviews);
  console.log(`Seed complete. Created ${createdTripIds.length} new trips. Reviews currently: ${reviewCount.length}.`);
}

// Allow direct CLI execution (`npx tsx src/db/seed.ts`)
if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  runSeed()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await pool.end();
      process.exit(1);
    });
}
