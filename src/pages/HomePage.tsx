import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BedDouble,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Usb,
  Wind,
} from 'lucide-react';
import { SearchPanel, getTodayISO } from '../components/SearchPanel.tsx';
import { formatINR, type CitySummary } from '../shared/types.ts';

const HERO_IMG = '/src/assets/images/hero_luxury_coach_1798102977081.jpg';
const SURAT_IMG = '/src/assets/images/dest_surat_skyline_1798102976257.jpg';
const MUMBAI_IMG = '/src/assets/images/dest_mumbai_coast_1798102977140.jpg';
const PALITANA_IMG = '/src/assets/images/dest_bhavnagar_palitana_1798102978287.jpg';

interface RouteRow {
  id: string;
  code: string;
  name: string;
  originCity: CitySummary | null;
  destinationCity: CitySummary | null;
  durationLabel: string;
  startingFare: number | null;
  bypassCities: string[];
  isPrimary: boolean;
  isDemo: boolean;
  allowSegmentBooking: boolean;
}

interface FleetRow {
  id: string;
  name: string;
  capacity: number;
  amenities: string[];
  imageUrl: string;
  busTypeName: string;
  busTypeDescription: string;
  templateName: string;
  isDemo: boolean;
}

export function HomePage() {
  const navigate = useNavigate();
  const [cities, setCities] = useState<CitySummary[]>([]);
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [fleet, setFleet] = useState<FleetRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Contact form state
  const [contact, setContact] = useState({
    name: '',
    email: '',
    phone: '',
    subject: '',
    message: '',
  });
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactStatus, setContactStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/public/cities').then((r) => r.json()),
      fetch('/api/public/routes').then((r) => r.json()),
      fetch('/api/public/fleet').then((r) => r.json()),
    ])
      .then(([cData, rData, fData]) => {
        if (!active) return;
        setCities(cData.cities ?? []);
        setRoutes(rData.routes ?? []);
        setFleet(fData.fleet ?? []);
      })
      .catch((err) => console.error('Homepage load error:', err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const destinations = [
    {
      name: 'Surat',
      region: 'South Gujarat',
      summary: 'Primary direct corridor from Bhavnagar with configured pickup and drop points.',
      image: SURAT_IMG,
      from: 'bhavnagar',
      to: 'surat',
    },
    {
      name: 'Mumbai',
      region: 'Maharashtra',
      summary: 'Overnight coastal connection serving South Gujarat terminals and Mumbai.',
      image: MUMBAI_IMG,
      from: 'bhavnagar',
      to: 'mumbai',
    },
    {
      name: 'Palitana & Bhavnagar',
      region: 'Saurashtra Hub',
      summary: 'Operating hub connecting Palitana, Songadh, and Sihor toward South Gujarat.',
      image: PALITANA_IMG,
      from: 'palitana',
      to: 'surat',
    },
  ];

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setContactStatus(null);
    setContactSubmitting(true);
    try {
      const resp = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contact),
      });
      const data = (await resp.json()) as { ok?: boolean; message?: string; error?: string };
      if (!resp.ok) {
        setContactStatus({ type: 'err', text: data.error || 'Could not submit inquiry.' });
      } else {
        setContactStatus({
          type: 'ok',
          text: data.message || 'Thank you. Your inquiry has been logged.',
        });
        setContact({ name: '', email: '', phone: '', subject: '', message: '' });
      }
    } catch {
      setContactStatus({ type: 'err', text: 'Network error. Please try again.' });
    } finally {
      setContactSubmitting(false);
    }
  };

  return (
    <main className="overflow-x-clip">
      {/* 1. Hero Section + Floating Search Panel */}
      <section className="relative bg-[#172b2a]">
        <div className="relative min-h-[540px] w-full overflow-hidden lg:min-h-[600px]">
          <img
            src={HERO_IMG}
            alt="Alankar Travels modern white and turquoise luxury coach on the highway"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#172b2a]/85 via-[#172b2a]/45 to-[#172b2a]/25"
            aria-hidden="true"
          />
          <div className="relative mx-auto flex max-w-7xl flex-col justify-end px-4 pb-32 pt-24 sm:px-6 lg:px-8 lg:pb-36 lg:pt-28">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-2xl"
            >
              <p className="text-xs font-medium tracking-wide text-[#bdefe8]">
                Bhavnagar, Gujarat · Direct Intercity Coach Reservations
              </p>
              <h1 className="mt-3 font-display text-4xl font-bold leading-[1.1] tracking-tight text-white [text-wrap:balance] sm:text-5xl lg:text-6xl">
                Your Journey Begins With Comfort.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-white/90 sm:text-lg">
                Travel with confidence. Experience comfortable journeys, convenient bookings and
                reliable service with Alankar Travels.
              </p>
            </motion.div>
          </div>
        </div>

        {/* Floating Search Panel */}
        <div className="relative z-10 mx-auto -mt-24 max-w-7xl px-4 sm:px-6 lg:px-8">
          <SearchPanel cities={cities} />
        </div>
      </section>

      {/* Subtle spacing band */}
      <div className="h-14 bg-gradient-to-b from-[#eaf7f4]/50 to-white" aria-hidden="true" />

      {/* 2. Popular Destinations */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-medium text-[#0e9683]">Destinations</p>
            <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#172b2a]">
              Connecting Saurashtra, South Gujarat and Mumbai
            </h2>
          </div>
          <Link
            to="/routes"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0e9683] whitespace-nowrap hover:text-[#172b2a] transition-colors"
          >
            View all routes
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          {destinations.map((dest) => (
            <button
              key={dest.name}
              type="button"
              onClick={() =>
                navigate(`/search?from=${dest.from}&to=${dest.to}&date=${getTodayISO()}&passengers=1`)
              }
              className="group overflow-hidden rounded-2xl border border-[#d6e6e3] bg-white text-left transition-all hover:border-[#13bda6] hover:shadow-[0_14px_32px_-20px_rgba(23,43,42,0.28)] cursor-pointer"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#eaf7f4]">
                <img
                  src={dest.image}
                  alt={`${dest.name} destination`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </div>
              <div className="p-5">
                <p className="text-xs text-[#526867]">{dest.region}</p>
                <h3 className="mt-1 font-display text-xl font-bold text-[#172b2a]">{dest.name}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#526867]">{dest.summary}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0e9683] group-hover:text-[#172b2a]">
                  Explore schedule
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Popular Routes */}
      <section className="bg-[#eaf7f4]/55 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-medium text-[#0e9683]">Configured Corridors</p>
              <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#172b2a]">
                Direct routes from Bhavnagar and Saurashtra
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-[#526867]">
                Only explicitly authorized boarding and dropping terminals are bookable. Pass-through
                highway bypass cities are noted clearly on each route.
              </p>
            </div>
            <span className="text-xs text-[#526867]">Demonstration fares shown</span>
          </div>

          <div className="mt-8 divide-y divide-[#d6e6e3] rounded-2xl border border-[#d6e6e3] bg-white">
            {loading ? (
              <div className="p-6 space-y-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-xl bg-[#eaf7f4]" />
                ))}
              </div>
            ) : (
              routes.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col gap-4 p-5 transition-colors hover:bg-[#eaf7f4]/35 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#526867]">
                      <span className="font-mono">{r.code}</span>
                      {r.isPrimary && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#0e9683]">Primary Corridor</span>
                        </>
                      )}
                      {r.allowSegmentBooking && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Segment stops enabled</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 font-display text-lg font-bold text-[#172b2a]">{r.name}</h3>
                    {r.bypassCities.length > 0 && (
                      <p className="mt-1 text-xs text-[#526867]">
                        Bypass (not bookable): {r.bypassCities.join(', ')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-6 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <p className="text-xs text-[#526867]">From</p>
                      <p className="font-display text-lg font-bold text-[#172b2a] tabular-nums">
                        {r.startingFare !== null ? formatINR(r.startingFare) : '—'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/search?from=${r.originCity?.slug || 'bhavnagar'}&to=${
                            r.destinationCity?.slug || 'surat'
                          }&date=${getTodayISO()}&passengers=1`,
                        )
                      }
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#172b2a] px-4 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#13bda6] cursor-pointer"
                    >
                      Book Seats
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* 4. Why Travel With Alankar Travels */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="text-xs font-medium text-[#0e9683]">Service Standards</p>
            <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#172b2a] [text-wrap:balance]">
              Built for one operator, focused on every passenger
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#526867]">
              Rather than aggregating dozens of operators, this platform gives travelers direct
              access to Alankar Travels seat availability, terminal policies, and ticket support.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:col-span-8">
            {[
              {
                num: '01.',
                title: 'Live seat reservation locking',
                body: 'Selected seats are atomically locked for five minutes so two passengers cannot double-book the same berth during checkout.',
              },
              {
                num: '02.',
                title: 'Privacy-first gender seat indicators',
                body: 'The seat map displays pink for female-booked and blue for male-booked seats without exposing any passenger names or contact details.',
              },
              {
                num: '03.',
                title: 'Accurate boarding & dropping stops',
                body: 'Only authorized passenger terminals appear for booking. Highway bypass cities like Vadodara, Bharuch, and Ankleshwar stay non-bookable.',
              },
              {
                num: '04.',
                title: 'Verified tickets & transparent refunds',
                body: 'PNR tickets and QR verification codes are issued only after server-verified payment, backed by configurable cancellation slabs.',
              },
            ].map((item) => (
              <div key={item.num} className="border-t border-[#d6e6e3] pt-5">
                <h3 className="font-display text-lg font-bold text-[#172b2a]">
                  <span className="mr-2 font-mono text-sm font-medium text-[#0e9683]">
                    {item.num}
                  </span>
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#526867]">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Our Fleet */}
      <section id="fleet" className="bg-[#eaf7f4]/55 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-medium text-[#0e9683]">Our Fleet</p>
              <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#172b2a]">
                Sleeper, executive seater, and combo coaches
              </h2>
            </div>
            <span className="text-xs text-[#526867]">
              Temporary demonstration imagery — replace with fleet photos
            </span>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {fleet.map((bus) => (
              <article
                key={bus.id}
                className="overflow-hidden rounded-2xl border border-[#d6e6e3] bg-white"
              >
                <div className="aspect-[4/3] overflow-hidden bg-[#eaf7f4]">
                  {bus.imageUrl ? (
                    <img
                      src={bus.imageUrl}
                      alt={bus.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-[#526867]">
                      {bus.busTypeName}
                    </div>
                  )}
                </div>
                <div className="p-5">
                  <div className="flex items-center gap-2 text-xs text-[#526867]">
                    <span>{bus.busTypeName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{bus.capacity} seats</span>
                  </div>
                  <h3 className="mt-1.5 font-display text-lg font-bold text-[#172b2a]">
                    {bus.name}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#526867]">
                    {bus.busTypeDescription}
                  </p>
                  <p className="mt-4 border-t border-[#eaf7f4] pt-3 text-xs text-[#526867]">
                    {bus.amenities.slice(0, 4).join(' · ')}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Travel Amenities */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-6 border-y border-[#d6e6e3] py-10 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { icon: Snowflake, label: 'Climate Control AC' },
            { icon: BedDouble, label: 'Clean Sleeper Berths' },
            { icon: Usb, label: 'USB Charging Points' },
            { icon: Sparkles, label: 'Reading Lights' },
            { icon: Wind, label: 'Privacy Curtains' },
            { icon: ShieldCheck, label: 'Emergency Exits' },
          ].map(({ icon: Icon, label }) => (
            <div key={label} className="flex flex-col items-start gap-2.5">
              <Icon className="h-5 w-5 text-[#0e9683]" aria-hidden="true" />
              <span className="text-sm font-medium text-[#172b2a]">{label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 7. About & Travel Updates */}
      <section id="about" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-start">
          <div className="lg:col-span-7">
            <p className="text-xs font-medium text-[#0e9683]">About Alankar Travels</p>
            <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#172b2a]">
              Based in Bhavnagar, built for reliable Gujarat road travel
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#526867]">
              Alankar Travels operates private intercity coach services anchored in Bhavnagar,
              Gujarat, focusing on the Bhavnagar → Surat corridor alongside configured connections
              across Saurashtra (Palitana, Songadh, Sihor), South Gujarat (Navsari, Chikhli,
              Valsad, Vapi), and Mumbai.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-[#526867]">
              This digital platform is structured as a direct operator booking system so schedules,
              fares, vehicle seat templates, boarding points, and cancellation policies are managed
              directly by company staff inside the protected administration console.
            </p>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#d6e6e3] bg-[#eaf7f4]/50 p-6">
            <p className="text-xs font-medium text-[#0e9683]">Service Updates</p>
            <div className="mt-4 space-y-4 divide-y divide-[#d6e6e3]">
              <div className="pt-1">
                <p className="text-xs text-[#526867]">Route Notice</p>
                <p className="mt-1 text-sm font-semibold text-[#172b2a]">
                  Bypass cities excluded from boarding selection
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#526867]">
                  Vadodara, Bharuch, and Ankleshwar are configured as pass-through locations on
                  Bhavnagar–Surat trips unless explicitly authorized as terminals by operations.
                </p>
              </div>
              <div className="pt-4">
                <p className="text-xs text-[#526867]">Payment Mode</p>
                <p className="mt-1 text-sm font-semibold text-[#172b2a]">
                  Razorpay Sandbox active for demonstration
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#526867]">
                  Live payment settlement activates once Alankar Travels supplies verified merchant
                  keys via environment variables.
                </p>
              </div>
              <div className="pt-4 flex items-center gap-2 text-xs text-[#526867]">
                <Clock className="h-3.5 w-3.5 text-[#0e9683]" aria-hidden="true" />
                <span>Verified passenger reviews appear after completed journeys.</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Contact Desk */}
      <section id="contact" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 rounded-3xl border border-[#d6e6e3] bg-white p-6 sm:p-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-[#0e9683]">Contact Desk</p>
            <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#172b2a]">
              Questions about routes, group bookings, or corporate travel?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#526867]">
              Send an inquiry directly to the operations inbox. All submissions are saved to the
              admin console for prompt follow-up.
            </p>
          </div>

          <form onSubmit={handleContactSubmit} className="space-y-4 lg:col-span-7">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Your full name"
                value={contact.name}
                onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))}
                className="h-11 rounded-xl border border-[#d6e6e3] px-3.5 text-sm text-[#172b2a] focus:border-[#13bda6] focus:outline-none focus:ring-2 focus:ring-[#13bda6]/20"
              />
              <input
                type="email"
                required
                placeholder="Email address"
                value={contact.email}
                onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))}
                className="h-11 rounded-xl border border-[#d6e6e3] px-3.5 text-sm text-[#172b2a] focus:border-[#13bda6] focus:outline-none focus:ring-2 focus:ring-[#13bda6]/20"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <input
                type="tel"
                placeholder="Mobile number (optional)"
                value={contact.phone}
                onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
                className="h-11 rounded-xl border border-[#d6e6e3] px-3.5 text-sm text-[#172b2a] focus:border-[#13bda6] focus:outline-none focus:ring-2 focus:ring-[#13bda6]/20"
              />
              <input
                type="text"
                required
                placeholder="Subject (e.g., Bhavnagar to Surat group trip)"
                value={contact.subject}
                onChange={(e) => setContact((c) => ({ ...c, subject: e.target.value }))}
                className="h-11 rounded-xl border border-[#d6e6e3] px-3.5 text-sm text-[#172b2a] focus:border-[#13bda6] focus:outline-none focus:ring-2 focus:ring-[#13bda6]/20"
              />
            </div>
            <textarea
              required
              rows={3}
              placeholder="How can we help you?"
              value={contact.message}
              onChange={(e) => setContact((c) => ({ ...c, message: e.target.value }))}
              className="w-full rounded-xl border border-[#d6e6e3] p-3.5 text-sm text-[#172b2a] focus:border-[#13bda6] focus:outline-none focus:ring-2 focus:ring-[#13bda6]/20"
            />
            {contactStatus && (
              <p
                className={`flex items-center gap-2 text-xs font-medium ${
                  contactStatus.type === 'ok' ? 'text-[#0e9683]' : 'text-red-700'
                }`}
              >
                {contactStatus.type === 'ok' && (
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                {contactStatus.text}
              </p>
            )}
            <button
              type="submit"
              disabled={contactSubmitting}
              className="inline-flex h-11 items-center justify-center rounded-xl bg-[#13bda6] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#0e9683] disabled:opacity-60 cursor-pointer"
            >
              {contactSubmitting ? 'Sending...' : 'Send Inquiry'}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
