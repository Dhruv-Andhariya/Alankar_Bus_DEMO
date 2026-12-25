import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import { SeatMap } from '../components/SeatMap.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import {
  formatINR,
  type BoardingPointItem,
  type PassengerGender,
  type SeatMapItem,
  type StopSummary,
} from '../shared/types.ts';

interface TripDetailPayload {
  trip: {
    id: string;
    tripCode: string;
    journeyDate: string;
    departureTime: string;
    arrivalTime: string;
    arrivalDayOffset: number;
    baseFare: number;
    taxRatePct: number;
    isDemo: boolean;
  };
  route: {
    id: string;
    code: string;
    name: string;
    durationLabel: string;
    allowSegmentBooking: boolean;
    originCityId: string;
    destinationCityId: string;
    notes: string;
  };
  bus: {
    id: string;
    name: string;
    busTypeName: string;
    layoutKind: 'SEATER' | 'SLEEPER' | 'SEATER_SLEEPER';
    amenities: string[];
    imageUrl: string;
    hasUpperDeck: boolean;
    lowerRows: number;
    lowerCols: number;
    upperRows: number;
    upperCols: number;
  };
  stops: StopSummary[];
  boardingPointsByCity: Record<string, BoardingPointItem[]>;
  droppingPointsByCity: Record<string, BoardingPointItem[]>;
  cancellationPolicies: Array<{
    id: string;
    label: string;
    refundPercent: number;
  }>;
}

interface PaxDraft {
  seatId: string;
  seatNumber: string;
  fare: number;
  fullName: string;
  age: string;
  gender: PassengerGender;
}

interface RazorpayPaymentResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name: string; email: string; contact: string };
  theme: { color: string };
  handler: (response: RazorpayPaymentResponse) => void | Promise<void>;
  modal: { ondismiss: () => void };
}

interface RazorpayCheckoutInstance {
  open(): void;
  on(
    event: 'payment.failed',
    handler: (response: { error?: { description?: string } }) => void,
  ): void;
}

type RazorpayCheckoutConstructor = new (
  options: RazorpayCheckoutOptions,
) => RazorpayCheckoutInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayCheckoutConstructor;
  }
}

function loadRazorpayCheckout(): Promise<RazorpayCheckoutConstructor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);

  return new Promise((resolve, reject) => {
    const scriptUrl = 'https://checkout.razorpay.com/v1/checkout.js';
    const existingScript = document.querySelector<HTMLScriptElement>(`script[src="${scriptUrl}"]`);
    const script = existingScript ?? document.createElement('script');

    script.addEventListener(
      'load',
      () => {
        if (window.Razorpay) resolve(window.Razorpay);
        else reject(new Error('Razorpay Checkout did not initialize.'));
      },
      { once: true },
    );
    script.addEventListener(
      'error',
      () => reject(new Error('Could not load Razorpay Checkout.')),
      { once: true },
    );

    if (!existingScript) {
      script.src = scriptUrl;
      script.async = true;
      document.body.appendChild(script);
    }
  });
}

function getOrCreateLockSessionKey(): string {
  const existing = window.sessionStorage.getItem('alankar_lock_session');
  if (existing && existing.length >= 16) return existing;
  const key = `sess_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
  window.sessionStorage.setItem('alankar_lock_session', key);
  return key;
}

export function TripBookingPage() {
  const { tripId } = useParams<{ tripId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const sessionKeyRef = useRef<string>(getOrCreateLockSessionKey());

  const [detail, setDetail] = useState<TripDetailPayload | null>(null);
  const [seatMap, setSeatMap] = useState<SeatMapItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [busySeatId, setBusySeatId] = useState<string | null>(null);

  const [fromCityId, setFromCityId] = useState(searchParams.get('fromCityId') || '');
  const [toCityId, setToCityId] = useState(searchParams.get('toCityId') || '');
  const [fromOrder, setFromOrder] = useState(Number(searchParams.get('fromOrder') ?? 0));
  const [toOrder, setToOrder] = useState(Number(searchParams.get('toOrder') ?? 4));

  const [selectedSeats, setSelectedSeats] = useState<SeatMapItem[]>([]);
  const [lockExpiresAt, setLockExpiresAt] = useState<number | null>(null);
  const [remainingSecs, setRemainingSecs] = useState<number>(0);

  const [step, setStep] = useState<'SEATS' | 'DETAILS' | 'PAYMENT'>('SEATS');
  const [boardingPointId, setBoardingPointId] = useState('');
  const [droppingPointId, setDroppingPointId] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [emergencyContact, setEmergencyContact] = useState('');
  const [paxDrafts, setPaxDrafts] = useState<PaxDraft[]>([]);
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountAmount: number } | null>(
    null,
  );
  const [couponMsg, setCouponMsg] = useState<string | null>(null);

  const [pendingOrder, setPendingOrder] = useState<{
    bookingId: string;
    pnr: string;
    orderId: string;
    keyId: string | null;
    totalAmount: number;
    mode: 'SANDBOX' | 'LIVE';
  } | null>(null);
  const [processingPay, setProcessingPay] = useState(false);

  useEffect(() => {
    if (profile) {
      setContactName((v) => v || profile.fullName || '');
      setContactEmail((v) => v || profile.email || '');
      setContactPhone((v) => v || profile.phone || '');
    }
  }, [profile]);

  const fetchSeatMap = useCallback(async () => {
    if (!tripId) return;
    const params = new URLSearchParams({
      fromStopOrder: String(fromOrder),
      toStopOrder: String(toOrder),
      sessionKey: sessionKeyRef.current,
    });
    const resp = await fetch(`/api/public/trips/${tripId}/seats?${params.toString()}`);
    if (!resp.ok) return;
    const data = (await resp.json()) as { seats: SeatMapItem[] };
    setSeatMap(data.seats);
    const mine = data.seats.filter((s) => s.isMine);
    if (mine.length > 0) {
      setSelectedSeats(mine);
      const minExp = Math.min(
        ...mine
          .map((s) => (s.lockExpiresAt ? new Date(s.lockExpiresAt).getTime() : Infinity)),
      );
      if (Number.isFinite(minExp)) setLockExpiresAt(minExp);
    } else if (selectedSeats.length > 0 && mine.length === 0) {
      setSelectedSeats([]);
      setLockExpiresAt(null);
    }
  }, [tripId, fromOrder, toOrder]);

  useEffect(() => {
    if (!tripId) return;
    setLoading(true);
    fetch(`/api/public/trips/${tripId}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Trip unavailable.');
        return d as TripDetailPayload;
      })
      .then((d) => {
        setDetail(d);
        const fCity = fromCityId || d.route.originCityId;
        const tCity = toCityId || d.route.destinationCityId;
        const fStop = d.stops.find((s) => s.cityId === fCity) ?? d.stops[0];
        const tStop = d.stops.find((s) => s.cityId === tCity) ?? d.stops[d.stops.length - 1];
        setFromCityId(fStop.cityId);
        setToCityId(tStop.cityId);
        setFromOrder(fStop.stopOrder);
        setToOrder(tStop.stopOrder);

        const bps = d.boardingPointsByCity[fStop.cityId] ?? [];
        const dps = d.droppingPointsByCity[tStop.cityId] ?? [];
        if (bps[0]) setBoardingPointId(bps[0].id);
        if (dps[0]) setDroppingPointId(dps[0].id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load bus details.'))
      .finally(() => setLoading(false));
  }, [tripId]);

  useEffect(() => {
    if (!detail) return;
    void fetchSeatMap();
  }, [detail, fromOrder, toOrder, fetchSeatMap]);

  // Real-time WebSocket updates for this trip room
  useEffect(() => {
    if (!tripId) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/seats`);

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'join', tripId }));
    };
    ws.onmessage = () => {
      void fetchSeatMap();
    };
    return () => {
      ws.close();
    };
  }, [tripId, fetchSeatMap]);

  // 5-minute countdown timer
  useEffect(() => {
    if (!lockExpiresAt) {
      setRemainingSecs(0);
      return;
    }
    const tick = () => {
      const diff = Math.max(0, Math.floor((lockExpiresAt - Date.now()) / 1000));
      setRemainingSecs(diff);
      if (diff === 0) {
        setSelectedSeats([]);
        setLockExpiresAt(null);
        setLockMessage('Your 5-minute seat lock expired. Please re-select your seats.');
        setStep('SEATS');
        void fetchSeatMap();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [lockExpiresAt, fetchSeatMap]);

  const boardingOptions = useMemo(
    () => (detail ? detail.boardingPointsByCity[fromCityId] ?? [] : []),
    [detail, fromCityId],
  );
  const droppingOptions = useMemo(
    () => (detail ? detail.droppingPointsByCity[toCityId] ?? [] : []),
    [detail, toCityId],
  );

  const handleToggleSeat = async (seat: SeatMapItem) => {
    if (!tripId) return;
    setLockMessage(null);
    setBusySeatId(seat.id);

    const isCurrentlySelected = selectedSeats.some((s) => s.id === seat.id);
    try {
      if (isCurrentlySelected) {
        await fetch('/api/public/seats/release', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tripId,
            seatIds: [seat.id],
            sessionKey: sessionKeyRef.current,
          }),
        });
        const remaining = selectedSeats.filter((s) => s.id !== seat.id);
        setSelectedSeats(remaining);
        if (remaining.length === 0) setLockExpiresAt(null);
      } else {
        const nextIds = [...selectedSeats.map((s) => s.id), seat.id];
        if (nextIds.length > 6) {
          setLockMessage('You can reserve up to 6 seats per booking.');
          return;
        }
        const resp = await authFetch('/api/public/seats/lock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tripId,
            seatIds: nextIds,
            fromStopOrder: fromOrder,
            toStopOrder: toOrder,
            sessionKey: sessionKeyRef.current,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setLockMessage(data.error || 'Seat is temporarily held by another traveler.');
          await fetchSeatMap();
          return;
        }
        setSelectedSeats((prev) => [...prev, seat]);
        if (data.expiresAt) setLockExpiresAt(new Date(data.expiresAt).getTime());
      }
      await fetchSeatMap();
    } catch {
      setLockMessage('Could not update seat lock. Please retry.');
    } finally {
      setBusySeatId(null);
    }
  };

  const baseFare = selectedSeats.reduce((acc, s) => acc + s.fare, 0);
  const discountAmount = appliedCoupon?.discountAmount ?? 0;
  const taxable = Math.max(0, baseFare - discountAmount);
  const taxRate = detail?.trip.taxRatePct ?? 5;
  const taxAmount = Number(((taxable * taxRate) / 100).toFixed(2));
  const totalAmount = Number((taxable + taxAmount).toFixed(2));

  const proceedToDetails = () => {
    if (selectedSeats.length === 0) {
      setLockMessage('Select at least one available seat to proceed.');
      return;
    }
    setPaxDrafts(
      selectedSeats.map((s) => {
        const prev = paxDrafts.find((p) => p.seatId === s.id);
        return (
          prev || {
            seatId: s.id,
            seatNumber: s.seatNumber,
            fare: s.fare,
            fullName: '',
            age: '',
            gender: 'MALE',
          }
        );
      }),
    );
    setStep('DETAILS');
  };

  const handleApplyCoupon = async () => {
    setCouponMsg(null);
    if (!couponInput.trim()) return;
    const resp = await fetch('/api/public/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: couponInput.trim(), orderAmount: baseFare }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setAppliedCoupon(null);
      setCouponMsg(data.error || 'Invalid promo code.');
      return;
    }
    setAppliedCoupon({ code: data.code, discountAmount: data.discountAmount });
    setCouponMsg(`Applied ${data.code}: saved ${formatINR(data.discountAmount)}.`);
  };

  const handleInitiateCheckout = async () => {
    if (!detail) return;
    setError(null);
    if (!boardingPointId || !droppingPointId) {
      setError('Select both boarding and dropping points.');
      return;
    }
    if (!contactName.trim() || !contactEmail.trim() || !contactPhone.trim()) {
      setError('Enter contact name, email, and mobile number.');
      return;
    }
    for (const p of paxDrafts) {
      if (!p.fullName.trim() || !p.age || Number(p.age) < 1) {
        setError(`Enter full name and valid age for seat ${p.seatNumber}.`);
        return;
      }
    }
    if (!termsAccepted) {
      setError('Accept the booking terms and cancellation policy to continue.');
      return;
    }

    setProcessingPay(true);
    try {
      const resp = await authFetch('/api/bookings/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tripId: detail.trip.id,
          fromCityId,
          toCityId,
          boardingPointId,
          droppingPointId,
          sessionKey: sessionKeyRef.current,
          couponCode: appliedCoupon?.code,
          contactName: contactName.trim(),
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim(),
          whatsappOptIn,
          emergencyContact: emergencyContact.trim(),
          passengers: paxDrafts.map((p) => ({
            seatId: p.seatId,
            fullName: p.fullName.trim(),
            age: Number(p.age),
            gender: p.gender,
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'Could not initiate checkout.');
        return;
      }
      setPendingOrder({
        bookingId: data.bookingId,
        pnr: data.pnr,
        orderId: data.orderId,
        keyId: data.keyId ?? null,
        totalAmount: data.totalAmount,
        mode: data.mode,
      });
      setStep('PAYMENT');
    } catch {
      setError('Network error initiating checkout.');
    } finally {
      setProcessingPay(false);
    }
  };

  const handleSandboxPayment = async (outcome: 'SUCCESS' | 'FAILED', method: 'UPI' | 'CARD') => {
    if (!pendingOrder) return;
    setProcessingPay(true);
    setError(null);
    try {
      const resp = await fetch(`/api/bookings/${pendingOrder.bookingId}/sandbox-simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outcome,
          method,
          sessionKey: sessionKeyRef.current,
        }),
      });
      const data = await resp.json();
      if (outcome === 'FAILED') {
        setError('Payment declined in sandbox simulation. Your temporary seat locks have been safely released.');
        setPendingOrder(null);
        setSelectedSeats([]);
        setLockExpiresAt(null);
        setStep('SEATS');
        await fetchSeatMap();
        return;
      }
      if (!resp.ok) {
        setError(data.error || 'Payment verification failed.');
        return;
      }
      navigate(`/ticket/${data.pnr}?contact=${encodeURIComponent(contactEmail.trim())}`);
    } catch {
      setError('Could not complete payment verification.');
    } finally {
      setProcessingPay(false);
    }
  };

  const handleRazorpayCheckout = async () => {
    if (!pendingOrder?.keyId) return;
    setProcessingPay(true);
    setError(null);

    try {
      const Razorpay = await loadRazorpayCheckout();
      const checkout = new Razorpay({
        key: pendingOrder.keyId,
        amount: Math.round(pendingOrder.totalAmount * 100),
        currency: 'INR',
        name: 'Alankar Travels',
        description: `Bus booking ${pendingOrder.pnr}`,
        order_id: pendingOrder.orderId,
        prefill: {
          name: contactName.trim(),
          email: contactEmail.trim(),
          contact: contactPhone.trim(),
        },
        theme: { color: '#13bda6' },
        handler: async (payment) => {
          try {
            const resp = await fetch('/api/bookings/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderId: payment.razorpay_order_id,
                paymentId: payment.razorpay_payment_id,
                signature: payment.razorpay_signature,
              }),
            });
            const data = await resp.json();
            if (!resp.ok) {
              setError(data.error || 'Payment verification failed. Contact support before retrying.');
              setProcessingPay(false);
              return;
            }
            navigate(`/ticket/${data.pnr}?contact=${encodeURIComponent(contactEmail.trim())}`);
          } catch {
            setError('Payment was received, but confirmation could not be checked. Contact support before retrying.');
            setProcessingPay(false);
          }
        },
        modal: {
          ondismiss: () => setProcessingPay(false),
        },
      });

      checkout.on('payment.failed', (response) => {
        setError(response.error?.description || 'Payment failed. You can try again before the seat hold expires.');
        setProcessingPay(false);
      });
      checkout.open();
    } catch (checkoutError) {
      console.error('Failed to open Razorpay Checkout:', checkoutError);
      setError('Could not open Razorpay Checkout. Check your connection and try again.');
      setProcessingPay(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-96 animate-pulse rounded-2xl bg-[#eaf7f4]" />
      </main>
    );
  }

  if (!detail) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#172b2a]">Trip not found</h1>
        <p className="mt-2 text-sm text-[#526867]">{error || 'This scheduled service may have been removed.'}</p>
      </main>
    );
  }

  const mm = String(Math.floor(remainingSecs / 60)).padStart(2, '0');
  const ss = String(remainingSecs % 60).padStart(2, '0');

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header strip */}
      <div className="flex flex-col gap-4 border-b border-[#d6e6e3] pb-6 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-medium text-[#0e9683]">
            Alankar Travels · {detail.trip.tripCode} · {detail.trip.journeyDate}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#172b2a] sm:text-3xl">
            {detail.bus.name}
          </h1>
          <p className="mt-1 text-sm text-[#526867]">
            {detail.route.name} · {detail.trip.departureTime} → {detail.trip.arrivalTime} (
            {detail.route.durationLabel}) · {detail.bus.busTypeName}
          </p>
        </div>

        {/* Stepper */}
        <div className="flex items-center gap-2 text-xs font-semibold">
          {(['SEATS', 'DETAILS', 'PAYMENT'] as const).map((s, idx) => (
            <span
              key={s}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${
                step === s ? 'bg-[#172b2a] text-white' : 'bg-[#eaf7f4] text-[#526867]'
              }`}
            >
              <span>{idx + 1}.</span>
              <span>{s === 'SEATS' ? 'Seats' : s === 'DETAILS' ? 'Passengers' : 'Payment'}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Live 5-minute lock countdown banner */}
      {lockExpiresAt && remainingSecs > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#13bda6]/40 bg-[#eaf7f4] px-4 py-3 text-sm text-[#172b2a]">
          <span className="inline-flex items-center gap-2 font-medium">
            <Lock className="h-4 w-4 text-[#0e9683]" aria-hidden="true" />
            Seats {selectedSeats.map((s) => s.seatNumber).join(', ')} locked exclusively for you
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-[#0e9683] tabular-nums">
            <Clock className="h-4 w-4" aria-hidden="true" />
            {mm}:{ss} remaining
          </span>
        </div>
      )}

      {lockMessage && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {lockMessage}
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Left main panel */}
        <div className="lg:col-span-7">
          {step === 'SEATS' && (
            <div className="rounded-2xl border border-[#d6e6e3] bg-white p-5 sm:p-6">
              <h2 className="font-display text-lg font-bold text-[#172b2a]">
                Select your seats
              </h2>
              <p className="mt-1 text-xs text-[#526867]">
                Click any available seat to atomically lock it for 5 minutes. Live availability updates
                automatically across devices.
              </p>

              <div className="mt-6">
                <SeatMap
                  seats={seatMap}
                  hasUpperDeck={detail.bus.hasUpperDeck}
                  lowerRows={detail.bus.lowerRows}
                  lowerCols={detail.bus.lowerCols}
                  upperRows={detail.bus.upperRows}
                  upperCols={detail.bus.upperCols}
                  selectedSeatIds={selectedSeats.map((s) => s.id)}
                  onToggleSeat={(seat) => void handleToggleSeat(seat)}
                  busySeatId={busySeatId}
                />
              </div>

              {/* Boarding & Dropping Stop Info */}
              <div className="mt-8 grid grid-cols-1 gap-4 border-t border-[#d6e6e3] pt-6 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#172b2a]">
                    Boarding point
                  </label>
                  <select
                    value={boardingPointId}
                    onChange={(e) => setBoardingPointId(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[#d6e6e3] bg-[#eaf7f4]/40 px-3 text-sm text-[#172b2a]"
                  >
                    {boardingOptions.map((bp) => (
                      <option key={bp.id} value={bp.id}>
                        {bp.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#172b2a]">
                    Dropping point
                  </label>
                  <select
                    value={droppingPointId}
                    onChange={(e) => setDroppingPointId(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[#d6e6e3] bg-[#eaf7f4]/40 px-3 text-sm text-[#172b2a]"
                  >
                    {droppingOptions.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        {dp.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {step === 'DETAILS' && (
            <div className="space-y-6 rounded-2xl border border-[#d6e6e3] bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#172b2a]">
                  Passenger details
                </h2>
                <button
                  type="button"
                  onClick={() => setStep('SEATS')}
                  className="text-xs font-semibold text-[#0e9683] hover:text-[#172b2a] cursor-pointer"
                >
                  Change seats
                </button>
              </div>

              <div className="space-y-4">
                {paxDrafts.map((pax, idx) => (
                  <div
                    key={pax.seatId}
                    className="rounded-xl border border-[#d6e6e3] bg-[#f8fbfa] p-4"
                  >
                    <p className="mb-3 text-xs font-semibold text-[#172b2a] font-mono">
                      Seat {pax.seatNumber} · {formatINR(pax.fare)}
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <input
                        type="text"
                        placeholder="Passenger full name"
                        value={pax.fullName}
                        onChange={(e) =>
                          setPaxDrafts((arr) =>
                            arr.map((p, i) => (i === idx ? { ...p, fullName: e.target.value } : p)),
                          )
                        }
                        className="h-10 rounded-lg border border-[#d6e6e3] bg-white px-3 text-sm text-[#172b2a] sm:col-span-6"
                      />
                      <input
                        type="number"
                        min={1}
                        max={120}
                        placeholder="Age"
                        value={pax.age}
                        onChange={(e) =>
                          setPaxDrafts((arr) =>
                            arr.map((p, i) => (i === idx ? { ...p, age: e.target.value } : p)),
                          )
                        }
                        className="h-10 rounded-lg border border-[#d6e6e3] bg-white px-3 text-sm text-[#172b2a] tabular-nums sm:col-span-2"
                      />
                      <select
                        value={pax.gender}
                        onChange={(e) =>
                          setPaxDrafts((arr) =>
                            arr.map((p, i) =>
                              i === idx
                                ? { ...p, gender: e.target.value as PassengerGender }
                                : p,
                            ),
                          )
                        }
                        className="h-10 rounded-lg border border-[#d6e6e3] bg-white px-3 text-sm text-[#172b2a] sm:col-span-4"
                      >
                        <option value="MALE">Male (Blue seat indicator)</option>
                        <option value="FEMALE">Female (Pink seat indicator)</option>
                        <option value="OTHER">Other</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-[#d6e6e3] pt-5">
                <h3 className="font-display text-sm font-bold text-[#172b2a]">
                  Booking contact details
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Primary contact name"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="h-10 rounded-lg border border-[#d6e6e3] px-3 text-sm"
                  />
                  <input
                    type="tel"
                    placeholder="Mobile number"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="h-10 rounded-lg border border-[#d6e6e3] px-3 text-sm"
                  />
                  <input
                    type="email"
                    placeholder="Email address (ticket delivery)"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="h-10 rounded-lg border border-[#d6e6e3] px-3 text-sm"
                  />
                  <input
                    type="tel"
                    placeholder="Emergency contact (optional)"
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    className="h-10 rounded-lg border border-[#d6e6e3] px-3 text-sm"
                  />
                </div>
                <label className="mt-3 flex items-start gap-2.5 text-xs text-[#526867]">
                  <input
                    type="checkbox"
                    checked={whatsappOptIn}
                    onChange={(e) => setWhatsappOptIn(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#cbd6d5] accent-[#13bda6]"
                  />
                  <span>
                    Send my ticket and booking updates to this number on WhatsApp. This is optional.
                  </span>
                </label>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#526867]">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#cbd6d5] accent-[#13bda6]"
                />
                <span>
                  I agree to the booking terms and Alankar Travels cancellation policy. Passenger
                  personal information is kept private and never shown on the public seat map.
                </span>
              </label>
            </div>
          )}

          {step === 'PAYMENT' && pendingOrder && (
            <div className="rounded-2xl border border-[#d6e6e3] bg-white p-6">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0e9683]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {pendingOrder.keyId
                  ? `Razorpay ${pendingOrder.mode === 'LIVE' ? 'Live' : 'Test'} Checkout`
                  : 'Sandbox Payment Simulation'}
              </div>
              <h2 className="mt-2 font-display text-2xl font-bold text-[#172b2a]">
                Complete payment for PNR {pendingOrder.pnr}
              </h2>
              <p className="mt-2 text-sm text-[#526867]">
                Order ID <span className="font-mono text-[#172b2a]">{pendingOrder.orderId}</span> ·
                Server-calculated amount{' '}
                <span className="font-bold text-[#172b2a] tabular-nums">
                  {formatINR(pendingOrder.totalAmount)}
                </span>
              </p>

              <div className="mt-6 rounded-xl border border-[#d6e6e3] bg-[#eaf7f4]/50 p-4 text-xs leading-relaxed text-[#526867]">
                {pendingOrder.keyId
                  ? `Complete payment securely in Razorpay ${pendingOrder.mode === 'LIVE' ? 'Live' : 'Test'} Checkout.`
                  : 'No Razorpay API keys are configured. Use the simulation controls below to test booking confirmation and seat-lock release.'}
              </div>

              {pendingOrder.keyId ? (
                <button
                  type="button"
                  disabled={processingPay}
                  onClick={() => void handleRazorpayCheckout()}
                  className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#13bda6] px-5 text-sm font-semibold text-white hover:bg-[#0e9683] disabled:opacity-60 cursor-pointer"
                >
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  {processingPay ? 'Opening secure checkout…' : 'Pay with Razorpay'}
                </button>
              ) : (
                <>
                  <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={processingPay}
                      onClick={() => void handleSandboxPayment('SUCCESS', 'UPI')}
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#13bda6] px-5 text-sm font-semibold text-white hover:bg-[#0e9683] disabled:opacity-60 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Confirm Test Payment (UPI)
                    </button>
                    <button
                      type="button"
                      disabled={processingPay}
                      onClick={() => void handleSandboxPayment('SUCCESS', 'CARD')}
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#172b2a] px-5 text-sm font-semibold text-white hover:bg-[#0e9683] disabled:opacity-60 cursor-pointer"
                    >
                      <CreditCard className="h-4 w-4" aria-hidden="true" />
                      Confirm Test Payment (Card)
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={processingPay}
                    onClick={() => void handleSandboxPayment('FAILED', 'UPI')}
                    className="mt-3 w-full rounded-xl border border-red-200 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                  >
                    Simulate Failed Payment (Releases Seat Lock)
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right sticky summary */}
        <aside className="space-y-5 lg:col-span-5 lg:sticky lg:top-24">
          <div className="rounded-2xl border border-[#d6e6e3] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#172b2a]">Fare Summary</h2>

            <div className="mt-4 space-y-2.5 border-b border-[#eaf7f4] pb-4 text-sm">
              <div className="flex justify-between text-[#526867]">
                <span>Selected seats ({selectedSeats.length})</span>
                <span className="font-mono font-semibold text-[#172b2a]">
                  {selectedSeats.length > 0
                    ? selectedSeats.map((s) => s.seatNumber).join(', ')
                    : 'None'}
                </span>
              </div>
              <div className="flex justify-between text-[#526867]">
                <span>Base ticket fare</span>
                <span className="font-medium text-[#172b2a] tabular-nums">
                  {formatINR(baseFare)}
                </span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-[#0e9683]">
                  <span>Discount ({appliedCoupon?.code})</span>
                  <span className="font-medium tabular-nums">-{formatINR(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#526867]">
                <span>GST ({taxRate}%)</span>
                <span className="font-medium text-[#172b2a] tabular-nums">
                  {formatINR(taxAmount)}
                </span>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between">
              <span className="font-display text-base font-bold text-[#172b2a]">
                Total Payable
              </span>
              <span className="font-display text-2xl font-bold text-[#172b2a] tabular-nums">
                {formatINR(totalAmount)}
              </span>
            </div>

            {/* Promo code */}
            {step !== 'PAYMENT' && selectedSeats.length > 0 && (
              <div className="mt-5 border-t border-[#eaf7f4] pt-4">
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#526867]">
                  <Tag className="h-3.5 w-3.5 text-[#0e9683]" aria-hidden="true" />
                  Promo code (try FIRST100 or SURAT10)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter code"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    className="h-9 flex-1 rounded-lg border border-[#d6e6e3] px-3 text-xs font-mono uppercase"
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyCoupon()}
                    className="h-9 rounded-lg border border-[#13bda6] px-3 text-xs font-semibold text-[#0e9683] hover:bg-[#eaf7f4] cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
                {couponMsg && <p className="mt-1.5 text-[11px] text-[#0e9683]">{couponMsg}</p>}
              </div>
            )}

            {step === 'SEATS' && (
              <button
                type="button"
                disabled={selectedSeats.length === 0}
                onClick={proceedToDetails}
                className="mt-6 h-12 w-full rounded-xl bg-[#13bda6] text-sm font-semibold text-white transition-colors hover:bg-[#0e9683] disabled:opacity-50 cursor-pointer"
              >
                Continue to Passenger Details
              </button>
            )}

            {step === 'DETAILS' && (
              <button
                type="button"
                disabled={processingPay}
                onClick={() => void handleInitiateCheckout()}
                className="mt-6 h-12 w-full rounded-xl bg-[#13bda6] text-sm font-semibold text-white transition-colors hover:bg-[#0e9683] disabled:opacity-50 cursor-pointer"
              >
                {processingPay ? 'Preparing Checkout...' : 'Proceed to Payment'}
              </button>
            )}
          </div>

          {/* Cancellation policy snapshot */}
          <div className="rounded-2xl border border-[#d6e6e3] bg-[#eaf7f4]/40 p-5">
            <h3 className="font-display text-sm font-bold text-[#172b2a]">Cancellation Policy</h3>
            <ul className="mt-3 space-y-2 text-xs text-[#526867]">
              {detail.cancellationPolicies.map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <span>{p.label}</span>
                  <span className="font-semibold text-[#172b2a] tabular-nums">
                    {p.refundPercent}% refund
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
