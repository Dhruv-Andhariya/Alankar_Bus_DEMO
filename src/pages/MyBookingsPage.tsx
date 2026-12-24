import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, LogOut, Search, User as UserIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { formatINR } from '../shared/types.ts';

interface MyBookingItem {
  booking: {
    id: string;
    pnr: string;
    status: string;
    fromCity: string;
    toCity: string;
    totalAmount: number;
    contactEmail: string;
  };
  trip: {
    journeyDate: string;
    departureTime: string;
    busName: string;
  };
  passengers: Array<{ seatNumber: string }>;
}

export function MyBookingsPage() {
  const { firebaseUser, profile, isOpsUser, signIn, signOut, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [bookings, setBookings] = useState<MyBookingItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [pnrInput, setPnrInput] = useState('');
  const [contactInput, setContactInput] = useState('');

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName || '');
      setPhone(profile.phone || '');
    }
  }, [profile]);

  useEffect(() => {
    if (!firebaseUser) {
      setBookings([]);
      return;
    }
    setLoading(true);
    authFetch('/api/bookings/my')
      .then((r) => (r.ok ? r.json() : { bookings: [] }))
      .then((d) => setBookings(d.bookings ?? []))
      .finally(() => setLoading(false));
  }, [firebaseUser]);

  const handleLookup = (e: FormEvent) => {
    e.preventDefault();
    if (!pnrInput.trim()) return;
    navigate(
      `/ticket/${encodeURIComponent(pnrInput.trim().toUpperCase())}?contact=${encodeURIComponent(
        contactInput.trim(),
      )}`,
    );
  };

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileSaved(false);
    const resp = await authFetch('/api/auth/me', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, phone }),
    });
    if (resp.ok) {
      await refreshProfile();
      setProfileSaved(true);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#d6e6e3] pb-6">
        <div>
          <p className="text-xs font-medium text-[#0e9683]">Account & Bookings</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-[#172b2a]">My Bookings</h1>
        </div>
        {firebaseUser && (
          <div className="flex items-center gap-3">
            {isOpsUser && (
              <Link
                to="/admin"
                className="rounded-xl bg-[#172b2a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#13bda6]"
              >
                Open Admin Console
              </Link>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#d6e6e3] px-3.5 py-2 text-xs font-semibold text-[#172b2a] hover:bg-[#eaf7f4] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        )}
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Guest PNR lookup + Profile */}
        <div className="space-y-6 lg:col-span-4">
          <form
            onSubmit={handleLookup}
            className="rounded-2xl border border-[#d6e6e3] bg-white p-5 space-y-3"
          >
            <h2 className="font-display text-base font-bold text-[#172b2a]">
              Retrieve ticket by PNR
            </h2>
            <input
              type="text"
              required
              placeholder="PNR (e.g., AT7K2P9Q)"
              value={pnrInput}
              onChange={(e) => setPnrInput(e.target.value.toUpperCase())}
              className="h-10 w-full rounded-lg border border-[#d6e6e3] px-3 text-sm font-mono uppercase"
            />
            <input
              type="text"
              required
              placeholder="Booking email or mobile"
              value={contactInput}
              onChange={(e) => setContactInput(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#d6e6e3] px-3 text-sm"
            />
            <button
              type="submit"
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#13bda6] text-xs font-semibold text-white hover:bg-[#0e9683] cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Find Ticket
            </button>
          </form>

          {firebaseUser ? (
            <form
              onSubmit={handleProfileSave}
              className="rounded-2xl border border-[#d6e6e3] bg-[#eaf7f4]/40 p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#172b2a]">
                <UserIcon className="h-4 w-4 text-[#0e9683]" aria-hidden="true" />
                Account Profile
              </div>
              <p className="text-xs text-[#526867]">{profile?.email}</p>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name"
                className="h-10 w-full rounded-lg border border-[#d6e6e3] bg-white px-3 text-sm"
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Mobile number"
                className="h-10 w-full rounded-lg border border-[#d6e6e3] bg-white px-3 text-sm"
              />
              {profileSaved && <p className="text-xs text-[#0e9683]">Profile saved.</p>}
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#172b2a] px-4 text-xs font-semibold text-white cursor-pointer"
              >
                Update Profile
              </button>
            </form>
          ) : (
            <div className="rounded-2xl border border-[#d6e6e3] bg-[#eaf7f4]/40 p-5">
              <h2 className="font-display text-base font-bold text-[#172b2a]">
                Sign in for booking history
              </h2>
              <p className="mt-1.5 text-xs text-[#526867]">
                View all upcoming trips, past journeys, refunds, and downloadable tickets in one
                place.
              </p>
              <button
                type="button"
                onClick={() => void signIn()}
                className="mt-4 h-10 w-full rounded-lg bg-[#172b2a] text-xs font-semibold text-white cursor-pointer"
              >
                Sign in with Google
              </button>
            </div>
          )}
        </div>

        {/* Right: Bookings list */}
        <div className="lg:col-span-8">
          {!firebaseUser ? (
            <div className="rounded-2xl border border-[#d6e6e3] bg-white p-10 text-center">
              <p className="font-display text-lg font-bold text-[#172b2a]">
                Guest checkout supported
              </p>
              <p className="mt-2 text-sm text-[#526867]">
                Use the PNR lookup form to access any guest booking, or sign in to view your account
                history.
              </p>
            </div>
          ) : loading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div key={i} className="h-24 animate-pulse rounded-2xl bg-[#eaf7f4]" />
              ))}
            </div>
          ) : bookings.length === 0 ? (
            <div className="rounded-2xl border border-[#d6e6e3] bg-white p-10 text-center">
              <p className="font-display text-lg font-bold text-[#172b2a]">No bookings yet</p>
              <p className="mt-2 text-sm text-[#526867]">
                Search available routes from Bhavnagar to book your first trip.
              </p>
              <Link
                to="/routes"
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#13bda6] px-5 py-2.5 text-xs font-semibold text-white"
              >
                Explore Routes
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {bookings.map((item) => (
                <div
                  key={item.booking.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-[#d6e6e3] bg-white p-5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#526867]">
                      <span className="font-mono font-semibold text-[#172b2a]">
                        {item.booking.pnr}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.booking.status}</span>
                    </div>
                    <p className="mt-1 font-display text-lg font-bold text-[#172b2a]">
                      {item.booking.fromCity} → {item.booking.toCity}
                    </p>
                    <p className="text-xs text-[#526867] tabular-nums">
                      {item.trip.journeyDate} · {item.trip.departureTime} · {item.trip.busName} ·
                      Seats {item.passengers.map((p) => p.seatNumber).join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-display text-lg font-bold text-[#172b2a] tabular-nums">
                      {formatINR(item.booking.totalAmount)}
                    </span>
                    <Link
                      to={`/ticket/${item.booking.pnr}?contact=${encodeURIComponent(
                        item.booking.contactEmail,
                      )}`}
                      className="rounded-lg border border-[#13bda6] px-3.5 py-2 text-xs font-semibold text-[#0e9683] hover:bg-[#eaf7f4] whitespace-nowrap"
                    >
                      View Ticket
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
