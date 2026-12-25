import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  Bus,
  CalendarClock,
  CreditCard,
  Download,
  LayoutDashboard,
  Map,
  Plus,
  ScrollText,
  Settings,
  Ticket,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { formatINR } from '../shared/types.ts';

type Tab =
  | 'overview'
  | 'buses'
  | 'routes'
  | 'trips'
  | 'bookings'
  | 'payments'
  | 'customers'
  | 'policies';

export function AdminDashboardPage() {
  const { profile, isOpsUser, loading: authLoading, signIn } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [adminId, setAdminId] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginPending, setLoginPending] = useState(false);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [overview, setOverview] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [meta, setMeta] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [buses, setBuses] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [routes, setRoutes] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [trips, setTrips] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [bookings, setBookings] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [paymentsData, setPaymentsData] = useState<{ payments: any[]; refunds: any[] }>({
    payments: [],
    refunds: [],
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [customers, setCustomers] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [policiesData, setPoliciesData] = useState<{ cancellationPolicies: any[]; coupons: any[]; inquiries: any[] }>({
    cancellationPolicies: [],
    coupons: [],
    inquiries: [],
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [bookingSearch, setBookingSearch] = useState('');
  const [inspectedTripId, setInspectedTripId] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [inspectedSeats, setInspectedSeats] = useState<any[]>([]);

  // Form states
  const [newBus, setNewBus] = useState({ name: '', registrationNumber: '', busTypeId: '', seatTemplateId: '' });
  const [newTrip, setNewTrip] = useState({ routeId: '', busId: '', journeyDate: new Date().toISOString().slice(0, 10), departureTime: '21:30', baseFare: '650' });
  const [newCoupon, setNewCoupon] = useState({ code: '', discountType: 'FLAT', discountValue: '100', minOrderAmount: '500' });

  const flash = (type: 'ok' | 'err', text: string) => {
    setMessage({ type, text });
    window.setTimeout(() => setMessage(null), 5000);
  };

  const handleSignIn = async (event: FormEvent) => {
    event.preventDefault();
    setLoginPending(true);
    setLoginError('');
    try {
      await signIn(adminId, password);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Unable to sign in.');
    } finally {
      setLoginPending(false);
    }
  };

  const loadTabData = useCallback(async (activeTab: Tab) => {
    if (!isOpsUser) return;
    try {
      if (!meta) {
        const m = await authFetch('/api/admin/meta');
        if (m.ok) {
          const md = await m.json();
          setMeta(md);
          if (md.busTypes?.[0] && !newBus.busTypeId) {
            setNewBus((b) => ({
              ...b,
              busTypeId: md.busTypes[0].id,
              seatTemplateId: md.seatTemplates?.[0]?.id || '',
            }));
          }
        }
      }
      if (activeTab === 'overview') {
        const r = await authFetch('/api/admin/overview');
        if (r.ok) setOverview(await r.json());
      } else if (activeTab === 'buses') {
        const r = await authFetch('/api/admin/buses');
        if (r.ok) setBuses((await r.json()).buses ?? []);
      } else if (activeTab === 'routes') {
        const r = await authFetch('/api/admin/routes');
        if (r.ok) setRoutes((await r.json()).routes ?? []);
      } else if (activeTab === 'trips') {
        const [tr, rr, br] = await Promise.all([
          authFetch('/api/admin/trips'),
          authFetch('/api/admin/routes'),
          authFetch('/api/admin/buses'),
        ]);
        if (tr.ok) setTrips((await tr.json()).trips ?? []);
        if (rr.ok) {
          const rd = (await rr.json()).routes ?? [];
          setRoutes(rd);
          if (rd[0] && !newTrip.routeId) setNewTrip((t) => ({ ...t, routeId: rd[0].id }));
        }
        if (br.ok) {
          const bd = (await br.json()).buses ?? [];
          setBuses(bd);
          if (bd[0] && !newTrip.busId) setNewTrip((t) => ({ ...t, busId: bd[0].id }));
        }
      } else if (activeTab === 'bookings') {
        const r = await authFetch(
          `/api/admin/bookings${bookingSearch ? `?q=${encodeURIComponent(bookingSearch)}` : ''}`,
        );
        if (r.ok) setBookings((await r.json()).bookings ?? []);
      } else if (activeTab === 'payments') {
        const r = await authFetch('/api/admin/payments');
        if (r.ok) setPaymentsData(await r.json());
      } else if (activeTab === 'customers') {
        const r = await authFetch('/api/admin/customers');
        if (r.ok) setCustomers((await r.json()).customers ?? []);
      } else if (activeTab === 'policies') {
        const [p, a] = await Promise.all([
          authFetch('/api/admin/policies'),
          authFetch('/api/admin/audit-logs'),
        ]);
        if (p.ok) setPoliciesData(await p.json());
        if (a.ok) setAuditLogs((await a.json()).logs ?? []);
      }
    } catch {
      flash('err', 'Failed to refresh admin data.');
    }
  }, [isOpsUser, bookingSearch, meta]);

  useEffect(() => {
    void loadTabData(tab);
  }, [tab, loadTabData]);

  const handleExportCsv = async (type: 'bookings' | 'payments') => {
    const resp = await authFetch(`/api/admin/reports/export?type=${type}`);
    if (!resp.ok) {
      flash('err', 'Could not export CSV report.');
      return;
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alankar-${type}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddBus = async (e: FormEvent) => {
    e.preventDefault();
    const resp = await authFetch('/api/admin/buses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...newBus,
        amenities: ['Air Conditioning', 'USB Charging', 'Reading Light'],
      }),
    });
    const d = await resp.json();
    if (!resp.ok) return flash('err', d.error || 'Could not add bus.');
    flash('ok', `Added ${d.bus.name}.`);
    setNewBus((b) => ({ ...b, name: '', registrationNumber: '' }));
    void loadTabData('buses');
  };

  const handleAddTrip = async (e: FormEvent) => {
    e.preventDefault();
    const resp = await authFetch('/api/admin/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...newTrip,
        baseFare: Number(newTrip.baseFare),
      }),
    });
    const d = await resp.json();
    if (!resp.ok) return flash('err', d.error || 'Could not schedule trip.');
    flash('ok', `Scheduled trip ${d.trip.tripCode}.`);
    void loadTabData('trips');
  };

  const handleInspectTripSeats = async (tripId: string) => {
    setInspectedTripId(tripId);
    const r = await authFetch(`/api/admin/trips/${tripId}/seats`);
    if (r.ok) setInspectedSeats((await r.json()).seats ?? []);
  };

  const handleToggleSeatBlock = async (tripId: string, seatId: string, nextBlocked: boolean) => {
    const r = await authFetch(`/api/admin/trips/${tripId}/seats/${seatId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isOverrideBlocked: nextBlocked, overrideNote: 'Manual admin hold' }),
    });
    const d = await r.json();
    if (!r.ok) return flash('err', d.error || 'Override blocked.');
    flash('ok', nextBlocked ? 'Seat temporarily held with audit log.' : 'Seat hold removed.');
    void handleInspectTripSeats(tripId);
  };

  const handleToggleRouteSegment = async (routeId: string, allowSegmentBooking: boolean) => {
    const r = await authFetch(`/api/admin/routes/${routeId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allowSegmentBooking }),
    });
    if (r.ok) {
      flash('ok', 'Route segment policy updated.');
      void loadTabData('routes');
    }
  };

  const handleCompleteRefund = async (refundId: string) => {
    const r = await authFetch(`/api/admin/refunds/${refundId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    if (r.ok) {
      flash('ok', 'Refund marked completed.');
      void loadTabData('payments');
    }
  };

  const handleUpdatePolicy = async (id: string, refundPercent: number) => {
    const r = await authFetch(`/api/admin/policies/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refundPercent }),
    });
    if (r.ok) {
      flash('ok', 'Cancellation slab updated.');
      void loadTabData('policies');
    }
  };

  const handleCreateCoupon = async (e: FormEvent) => {
    e.preventDefault();
    const r = await authFetch('/api/admin/coupons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: newCoupon.code,
        discountType: newCoupon.discountType,
        discountValue: Number(newCoupon.discountValue),
        minOrderAmount: Number(newCoupon.minOrderAmount),
      }),
    });
    const d = await r.json();
    if (!r.ok) return flash('err', d.error || 'Could not create coupon.');
    flash('ok', `Created coupon ${d.coupon.code}.`);
    setNewCoupon({ code: '', discountType: 'FLAT', discountValue: '100', minOrderAmount: '500' });
    void loadTabData('policies');
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eaf7f4]/40 text-sm text-[#526867]">
        Verifying operations session...
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eaf7f4]/50 p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#d6e6e3] bg-white p-8 text-center">
          <p className="font-display text-xl font-bold text-[#172b2a]">Alankar Travels Admin</p>
          <p className="mt-2 text-sm text-[#526867]">
            Sign in with your administrator ID and password to manage operations.
          </p>
          <form onSubmit={(event) => void handleSignIn(event)} className="mt-6 space-y-3 text-left">
            <label className="block text-xs font-semibold text-[#526867]">
              Admin ID
              <input
                autoComplete="username"
                required
                value={adminId}
                onChange={(event) => setAdminId(event.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-[#d6e6e3] px-3 text-sm text-[#172b2a] outline-none focus:border-[#13bda6]"
              />
            </label>
            <label className="block text-xs font-semibold text-[#526867]">
              Password
              <input
                autoComplete="current-password"
                required
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-[#d6e6e3] px-3 text-sm text-[#172b2a] outline-none focus:border-[#13bda6]"
              />
            </label>
            {loginError && <p role="alert" className="text-sm text-red-600">{loginError}</p>}
            <button
              type="submit"
              disabled={loginPending}
              className="h-11 w-full rounded-xl bg-[#13bda6] text-sm font-semibold text-white hover:bg-[#0e9683] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loginPending ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
          <Link to="/" className="mt-4 inline-block text-xs text-[#526867] hover:text-[#172b2a]">
            Return to public website
          </Link>
        </div>
      </div>
    );
  }

  if (!isOpsUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eaf7f4]/50 p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#d6e6e3] bg-white p-8 text-center">
          <p className="font-display text-xl font-bold text-[#172b2a]">Restricted Access</p>
          <p className="mt-2 text-sm text-[#526867]">
            {profile?.email} does not hold an operational role (Super Admin, Staff, or Accountant).
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex h-10 items-center justify-center rounded-xl bg-[#172b2a] px-5 text-xs font-semibold text-white"
          >
            Back to Website
          </Link>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: Tab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'bookings', label: 'Bookings', icon: Ticket },
    { id: 'trips', label: 'Trips & Seats', icon: CalendarClock },
    { id: 'routes', label: 'Routes & Bypass', icon: Map },
    { id: 'buses', label: 'Fleet Buses', icon: Bus },
    { id: 'payments', label: 'Payments & Refunds', icon: CreditCard },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'policies', label: 'Policies & Audit', icon: Settings },
  ];

  return (
    <div className="flex min-h-screen bg-[#f4faf8] text-[#172b2a]">
      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#d6e6e3] bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-[#d6e6e3] px-5">
          <span className="font-display text-base font-bold tracking-tight">
            Alankar Ops
          </span>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-[#eaf7f4] text-[#0e9683]'
                  : 'text-[#526867] hover:bg-[#f4faf8] hover:text-[#172b2a]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="border-t border-[#d6e6e3] p-4 text-xs text-[#526867]">
          <p className="truncate font-medium text-[#172b2a]">{profile?.email}</p>
          <p className="mt-0.5">{profile?.roles.join(', ')}</p>
          <Link
            to="/"
            className="mt-3 inline-flex items-center gap-1.5 font-semibold text-[#0e9683] hover:text-[#172b2a]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Customer Site
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 overflow-x-hidden">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d6e6e3] bg-white px-5 py-4 lg:px-8">
          <div>
            <p className="text-xs text-[#526867]">Admin / {navItems.find((n) => n.id === tab)?.label}</p>
            <h1 className="font-display text-xl font-bold text-[#172b2a]">
              {navItems.find((n) => n.id === tab)?.label}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Admin section"
              value={tab}
              onChange={(e) => setTab(e.target.value as Tab)}
              className="h-9 rounded-lg border border-[#d6e6e3] px-2.5 text-xs font-medium lg:hidden"
            >
              {navItems.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleExportCsv('bookings')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#d6e6e3] bg-white px-3 text-xs font-semibold text-[#172b2a] hover:bg-[#eaf7f4] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export Bookings CSV
            </button>
          </div>
        </header>

        <main className="p-5 lg:p-8 space-y-6">
          {message && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs font-medium ${
                message.type === 'ok'
                  ? 'border-[#13bda6]/50 bg-[#eaf7f4] text-[#172b2a]'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {message.text}
            </div>
          )}

          {/* OVERVIEW */}
          {tab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {[
                  { label: 'Total Revenue', value: formatINR(overview.kpis.totalRevenue) },
                  { label: 'Total Bookings', value: `${overview.kpis.totalBookings} (${overview.kpis.confirmedBookings} confirmed)` },
                  { label: 'Upcoming Journeys', value: overview.kpis.upcomingJourneys },
                  { label: 'Seat Occupancy', value: `${overview.kpis.seatOccupancyPct}%` },
                  { label: "Today's Bookings", value: overview.kpis.todayBookings },
                  { label: 'Pending Payments', value: overview.kpis.pendingPayments },
                  { label: 'Refunds Logged', value: `${overview.kpis.refundCount} (${formatINR(overview.kpis.refundAmount)})` },
                  { label: 'Active Coaches', value: overview.kpis.activeBuses },
                ].map((k) => (
                  <div key={k.label} className="rounded-xl border border-[#d6e6e3] bg-white p-4">
                    <p className="text-xs text-[#526867]">{k.label}</p>
                    <p className="mt-1.5 font-display text-xl font-bold text-[#172b2a] tabular-nums">
                      {k.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-[#d6e6e3] bg-white p-5">
                  <h2 className="font-display text-sm font-bold text-[#172b2a]">
                    Route Revenue Performance (INR)
                  </h2>
                  <div className="mt-4 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overview.routePerformance}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#eaf7f4" />
                        <XAxis dataKey="route" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="revenue" fill="#13bda6" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="rounded-xl border border-[#d6e6e3] bg-white p-5">
                  <h2 className="font-display text-sm font-bold text-[#172b2a]">
                    Daily Booking Volume
                  </h2>
                  <div className="mt-4 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overview.dailyTrend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#eaf7f4" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="bookings" fill="#172b2a" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* BUSES */}
          {tab === 'buses' && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddBus}
                className="grid grid-cols-1 gap-3 rounded-xl border border-[#d6e6e3] bg-white p-5 md:grid-cols-5"
              >
                <input
                  required
                  placeholder="Coach name"
                  value={newBus.name}
                  onChange={(e) => setNewBus((b) => ({ ...b, name: e.target.value }))}
                  className="h-10 rounded-lg border border-[#d6e6e3] px-3 text-xs"
                />
                <input
                  required
                  placeholder="Registration (e.g. GJ-04-XX-1111)"
                  value={newBus.registrationNumber}
                  onChange={(e) => setNewBus((b) => ({ ...b, registrationNumber: e.target.value }))}
                  className="h-10 rounded-lg border border-[#d6e6e3] px-3 text-xs font-mono uppercase"
                />
                <select
                  value={newBus.busTypeId}
                  onChange={(e) => setNewBus((b) => ({ ...b, busTypeId: e.target.value }))}
                  className="h-10 rounded-lg border border-[#d6e6e3] px-2 text-xs"
                >
                  {(meta?.busTypes ?? []).map((bt: { id: string; name: string }) => (
                    <option key={bt.id} value={bt.id}>{bt.name}</option>
                  ))}
                </select>
                <select
                  value={newBus.seatTemplateId}
                  onChange={(e) => setNewBus((b) => ({ ...b, seatTemplateId: e.target.value }))}
                  className="h-10 rounded-lg border border-[#d6e6e3] px-2 text-xs"
                >
                  {(meta?.seatTemplates ?? []).map((st: { id: string; name: string }) => (
                    <option key={st.id} value={st.id}>{st.name}</option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#13bda6] px-4 text-xs font-semibold text-white cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Coach
                </button>
              </form>

              <div className="overflow-x-auto rounded-xl border border-[#d6e6e3] bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#d6e6e3] bg-[#eaf7f4]/60 text-[#526867]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Coach</th>
                      <th className="px-4 py-3 font-semibold">Registration</th>
                      <th className="px-4 py-3 font-semibold">Type</th>
                      <th className="px-4 py-3 font-semibold">Layout</th>
                      <th className="px-4 py-3 text-right font-semibold">Seats</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eaf7f4]">
                    {buses.map((b) => (
                      <tr key={b.id} className="hover:bg-[#f4faf8]">
                        <td className="px-4 py-3 font-semibold">{b.name}</td>
                        <td className="px-4 py-3 font-mono">{b.registrationNumber}</td>
                        <td className="px-4 py-3">{b.busTypeName}</td>
                        <td className="px-4 py-3 text-[#526867]">{b.seatTemplateName}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{b.capacity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ROUTES */}
          {tab === 'routes' && (
            <div className="space-y-4">
              {routes.map((r) => (
                <div key={r.id} className="rounded-xl border border-[#d6e6e3] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-xs text-[#0e9683]">{r.code}</p>
                      <h2 className="font-display text-lg font-bold">{r.name}</h2>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={r.allowSegmentBooking}
                        onChange={(e) => void handleToggleRouteSegment(r.id, e.target.checked)}
                        className="h-4 w-4 accent-[#13bda6]"
                      />
                      Allow intermediate segment booking
                    </label>
                  </div>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#eaf7f4] text-[#526867]">
                        <tr>
                          <th className="py-1.5">Order</th>
                          <th className="py-1.5">City</th>
                          <th className="py-1.5">Classification</th>
                          <th className="py-1.5">Boarding</th>
                          <th className="py-1.5">Dropping</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#eaf7f4]">
                        {r.stops.map((s: { id: string; stopOrder: number; cityName: string; isBypass: boolean; allowBoarding: boolean; allowDropping: boolean }) => (
                          <tr key={s.id}>
                            <td className="py-2 font-mono">{s.stopOrder}</td>
                            <td className="py-2 font-medium">{s.cityName}</td>
                            <td className="py-2 text-[#526867]">
                              {s.isBypass ? 'Bypass (non-bookable)' : 'Terminal stop'}
                            </td>
                            <td className="py-2">{s.allowBoarding ? 'Yes' : 'No'}</td>
                            <td className="py-2">{s.allowDropping ? 'Yes' : 'No'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TRIPS & SEATS */}
          {tab === 'trips' && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddTrip}
                className="grid grid-cols-1 gap-3 rounded-xl border border-[#d6e6e3] bg-white p-5 md:grid-cols-6"
              >
                <select
                  value={newTrip.routeId}
                  onChange={(e) => setNewTrip((t) => ({ ...t, routeId: e.target.value }))}
                  className="h-10 rounded-lg border border-[#d6e6e3] px-2 text-xs"
                >
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
                <select
                  value={newTrip.busId}
                  onChange={(e) => setNewTrip((t) => ({ ...t, busId: e.target.value }))}
                  className="h-10 rounded-lg border border-[#d6e6e3] px-2 text-xs"
                >
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={newTrip.journeyDate}
                  onChange={(e) => setNewTrip((t) => ({ ...t, journeyDate: e.target.value }))}
                  className="h-10 rounded-lg border border-[#d6e6e3] px-2 text-xs tabular-nums"
                />
                <input
                  type="time"
                  value={newTrip.departureTime}
                  onChange={(e) => setNewTrip((t) => ({ ...t, departureTime: e.target.value }))}
                  className="h-10 rounded-lg border border-[#d6e6e3] px-2 text-xs tabular-nums"
                />
                <input
                  type="number"
                  min={100}
                  placeholder="Base fare"
                  value={newTrip.baseFare}
                  onChange={(e) => setNewTrip((t) => ({ ...t, baseFare: e.target.value }))}
                  className="h-10 rounded-lg border border-[#d6e6e3] px-3 text-xs tabular-nums"
                />
                <button
                  type="submit"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#13bda6] px-4 text-xs font-semibold text-white cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Schedule
                </button>
              </form>

              <div className="overflow-x-auto rounded-xl border border-[#d6e6e3] bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#d6e6e3] bg-[#eaf7f4]/60 text-[#526867]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Trip</th>
                      <th className="px-4 py-3 font-semibold">Route</th>
                      <th className="px-4 py-3 font-semibold">Date & Time</th>
                      <th className="px-4 py-3 text-right font-semibold">Base Fare</th>
                      <th className="px-4 py-3 text-right font-semibold">Booked / Locked</th>
                      <th className="px-4 py-3 text-right font-semibold">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eaf7f4]">
                    {trips.slice(0, 30).map((t) => (
                      <tr key={t.id} className="hover:bg-[#f4faf8]">
                        <td className="px-4 py-3 font-mono">{t.tripCode}</td>
                        <td className="px-4 py-3 font-medium">{t.routeName}</td>
                        <td className="px-4 py-3 tabular-nums">{t.journeyDate} · {t.departureTime}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatINR(t.baseFare)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {t.bookedCount}/{t.capacity} · {t.lockedCount} held
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleInspectTripSeats(t.id)}
                            className="font-semibold text-[#0e9683] hover:text-[#172b2a] cursor-pointer"
                          >
                            Seats
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {inspectedTripId && (
                <div className="rounded-xl border border-[#d6e6e3] bg-white p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold">
                      Seat Inspector & Authorized Override
                    </h3>
                    <button
                      type="button"
                      onClick={() => setInspectedTripId(null)}
                      className="text-xs text-[#526867] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6 md:grid-cols-10">
                    {inspectedSeats.map((s) => (
                      <button
                        key={s.seatId}
                        type="button"
                        disabled={s.isBooked}
                        onClick={() =>
                          void handleToggleSeatBlock(inspectedTripId, s.seatId, !s.isOverrideBlocked)
                        }
                        className={`rounded-lg border p-2 text-center text-[11px] font-mono ${
                          s.isBooked
                            ? s.bookedGender === 'FEMALE'
                              ? 'border-[#ec4899] bg-[#fce7f3] text-[#9d174d] cursor-not-allowed'
                              : 'border-[#3b82f6] bg-[#dbeafe] text-[#1e40af] cursor-not-allowed'
                            : s.isOverrideBlocked || s.lockExpiresAt
                              ? 'border-[#f59e0b] bg-[#fef3c7] text-[#92400e] cursor-pointer'
                              : 'border-[#d6e6e3] bg-[#f4faf8] text-[#172b2a] cursor-pointer'
                        }`}
                      >
                        <div className="font-semibold">{s.seatNumber}</div>
                        <div className="text-[10px]">
                          {s.isBooked ? s.bookedGender?.[0] : s.isOverrideBlocked ? 'HOLD' : `₹${s.fare}`}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* BOOKINGS */}
          {tab === 'bookings' && (
            <div className="space-y-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Search PNR, name, email, or phone..."
                  value={bookingSearch}
                  onChange={(e) => setBookingSearch(e.target.value)}
                  className="h-10 max-w-sm flex-1 rounded-lg border border-[#d6e6e3] bg-white px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void loadTabData('bookings')}
                  className="h-10 rounded-lg bg-[#172b2a] px-4 text-xs font-semibold text-white cursor-pointer"
                >
                  Search
                </button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-[#d6e6e3] bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#d6e6e3] bg-[#eaf7f4]/60 text-[#526867]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">PNR</th>
                      <th className="px-4 py-3 font-semibold">Customer</th>
                      <th className="px-4 py-3 font-semibold">Route & Date</th>
                      <th className="px-4 py-3 font-semibold">Seats</th>
                      <th className="px-4 py-3 text-right font-semibold">Amount</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eaf7f4]">
                    {bookings.map((b) => (
                      <tr key={b.id} className="hover:bg-[#f4faf8]">
                        <td className="px-4 py-3 font-mono font-semibold">{b.pnr}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{b.contactName}</div>
                          <div className="text-[#526867]">{b.contactPhone}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div>{b.fromCity} → {b.toCity}</div>
                          <div className="text-[#526867] tabular-nums">{b.journeyDate} · {b.departureTime}</div>
                        </td>
                        <td className="px-4 py-3 font-mono">{b.seatNumbers.join(', ')}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatINR(b.totalAmount)}</td>
                        <td className="px-4 py-3 font-medium">{b.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PAYMENTS & REFUNDS */}
          {tab === 'payments' && (
            <div className="space-y-6">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleExportCsv('payments')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#d6e6e3] bg-white px-3 text-xs font-semibold cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export Payments CSV
                </button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-[#d6e6e3] bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#d6e6e3] bg-[#eaf7f4]/60 text-[#526867]">
                    <tr>
                      <th className="px-4 py-3">Order ID</th>
                      <th className="px-4 py-3">PNR</th>
                      <th className="px-4 py-3">Method / Mode</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eaf7f4]">
                    {paymentsData.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono">{p.orderId}</td>
                        <td className="px-4 py-3 font-mono font-semibold">{p.pnr}</td>
                        <td className="px-4 py-3">{p.method} · {p.mode}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatINR(p.amount)}</td>
                        <td className="px-4 py-3 font-medium">{p.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {paymentsData.refunds.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-[#d6e6e3] bg-white">
                  <div className="border-b border-[#eaf7f4] px-4 py-3 text-xs font-bold">
                    Refund Queue
                  </div>
                  <table className="w-full text-left text-xs">
                    <tbody className="divide-y divide-[#eaf7f4]">
                      {paymentsData.refunds.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-3 font-mono">{r.refundRef}</td>
                          <td className="px-4 py-3 font-mono">{r.pnr}</td>
                          <td className="px-4 py-3 tabular-nums">{formatINR(r.amount)} ({r.refundPercent}%)</td>
                          <td className="px-4 py-3">{r.status}</td>
                          <td className="px-4 py-3 text-right">
                            {r.status === 'PENDING' && (
                              <button
                                type="button"
                                onClick={() => void handleCompleteRefund(r.id)}
                                className="rounded-lg bg-[#13bda6] px-3 py-1 text-white font-semibold cursor-pointer"
                              >
                                Mark Refunded
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* CUSTOMERS */}
          {tab === 'customers' && (
            <div className="overflow-x-auto rounded-xl border border-[#d6e6e3] bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#d6e6e3] bg-[#eaf7f4]/60 text-[#526867]">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Roles</th>
                    <th className="px-4 py-3 text-right">Bookings</th>
                    <th className="px-4 py-3 text-right">Total Spent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eaf7f4]">
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-medium">{c.fullName || '—'}</td>
                      <td className="px-4 py-3">{c.email}</td>
                      <td className="px-4 py-3 text-[#526867]">{c.roles.join(', ')}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{c.bookingCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatINR(c.totalSpent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* POLICIES, COUPONS, INQUIRIES & AUDIT LOGS */}
          {tab === 'policies' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-[#d6e6e3] bg-white p-5">
                <h2 className="font-display text-sm font-bold">Cancellation Policy Slabs</h2>
                <div className="mt-3 divide-y divide-[#eaf7f4]">
                  {policiesData.cancellationPolicies.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                      <span>{p.label}</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          defaultValue={p.refundPercent}
                          onBlur={(e) => void handleUpdatePolicy(p.id, Number(e.target.value))}
                          className="h-8 w-20 rounded border border-[#d6e6e3] px-2 text-right font-mono tabular-nums"
                        />
                        <span className="text-[#526867]">% refund</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#d6e6e3] bg-white p-5">
                <h2 className="font-display text-sm font-bold">Promotional Coupons</h2>
                <form onSubmit={handleCreateCoupon} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-5">
                  <input required placeholder="CODE" value={newCoupon.code} onChange={(e) => setNewCoupon((c) => ({ ...c, code: e.target.value.toUpperCase() }))} className="h-9 rounded-lg border border-[#d6e6e3] px-2.5 text-xs font-mono uppercase" />
                  <select value={newCoupon.discountType} onChange={(e) => setNewCoupon((c) => ({ ...c, discountType: e.target.value }))} className="h-9 rounded-lg border border-[#d6e6e3] px-2 text-xs">
                    <option value="FLAT">Flat INR</option>
                    <option value="PERCENT">Percent %</option>
                  </select>
                  <input type="number" min={1} placeholder="Value" value={newCoupon.discountValue} onChange={(e) => setNewCoupon((c) => ({ ...c, discountValue: e.target.value }))} className="h-9 rounded-lg border border-[#d6e6e3] px-2.5 text-xs" />
                  <input type="number" min={0} placeholder="Min order" value={newCoupon.minOrderAmount} onChange={(e) => setNewCoupon((c) => ({ ...c, minOrderAmount: e.target.value }))} className="h-9 rounded-lg border border-[#d6e6e3] px-2.5 text-xs" />
                  <button type="submit" className="h-9 rounded-lg bg-[#13bda6] text-xs font-semibold text-white cursor-pointer">Create Coupon</button>
                </form>
                <div className="mt-4 space-y-2 text-xs">
                  {policiesData.coupons.map((cp) => (
                    <div key={cp.id} className="flex justify-between border-t border-[#eaf7f4] pt-2">
                      <span className="font-mono font-semibold">{cp.code}</span>
                      <span className="text-[#526867]">
                        {cp.discountType === 'FLAT' ? `₹${cp.discountValue}` : `${cp.discountValue}%`} off · Min ₹{cp.minOrderAmount} · Used {cp.usedCount}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {auditLogs.length > 0 && (
                <div className="rounded-xl border border-[#d6e6e3] bg-white p-5">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <ScrollText className="h-4 w-4 text-[#0e9683]" aria-hidden="true" />
                    Recent Audit Log
                  </div>
                  <div className="mt-3 divide-y divide-[#eaf7f4] text-xs">
                    {auditLogs.slice(0, 15).map((l) => (
                      <div key={l.id} className="flex flex-wrap justify-between gap-2 py-2">
                        <span className="font-mono font-medium">{l.action}</span>
                        <span className="text-[#526867]">{l.actorEmail} · {new Date(l.createdAt).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
