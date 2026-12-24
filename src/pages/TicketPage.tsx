import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Printer, XCircle } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatINR } from '../shared/types.ts';

interface TicketDetail {
  booking: {
    id: string;
    pnr: string;
    status: string;
    fromCity: string;
    toCity: string;
    boardingPoint: { name: string; address: string; landmark: string } | null;
    droppingPoint: { name: string; address: string; landmark: string } | null;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    baseFare: number;
    taxAmount: number;
    discountAmount: number;
    totalAmount: number;
    couponCode: string | null;
    cancelReason: string | null;
  };
  trip: {
    tripCode: string;
    journeyDate: string;
    departureTime: string;
    arrivalTime: string;
    routeName: string;
    busName: string;
    busTypeName: string;
    isDemo: boolean;
  };
  passengers: Array<{
    id: string;
    fullName: string;
    age: number;
    gender: string;
    seatNumber: string;
  }>;
  payments: Array<{
    orderId: string;
    paymentId: string | null;
    amount: number;
    method: string;
    mode: string;
    status: string;
  }>;
  refunds: Array<{
    refundRef: string;
    amount: number;
    cancellationCharge: number;
    refundPercent: number;
    status: string;
  }>;
  qrDataUrl: string | null;
}

export function TicketPage() {
  const { pnr } = useParams<{ pnr: string }>();
  const [searchParams] = useSearchParams();
  const initialContact = searchParams.get('contact') || '';

  const [contactInput, setContactInput] = useState(initialContact);
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCancel, setShowCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelMsg, setCancelMsg] = useState<string | null>(null);

  const loadTicket = async (contact: string) => {
    if (!pnr) return;
    setLoading(true);
    setError(null);
    try {
      const url = `/api/bookings/pnr/${encodeURIComponent(pnr)}${
        contact ? `?contact=${encodeURIComponent(contact)}` : ''
      }`;
      const resp = await authFetch(url);
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'Unable to load ticket.');
        setTicket(null);
      } else {
        setTicket(data);
      }
    } catch {
      setError('Unable to fetch ticket right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTicket(initialContact);
  }, [pnr]);

  const handleCancel = async () => {
    if (!ticket || !cancelReason.trim()) return;
    setCancelling(true);
    setCancelMsg(null);
    try {
      const resp = await authFetch(`/api/bookings/${ticket.booking.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: cancelReason.trim(),
          contact: contactInput || ticket.booking.contactEmail,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setCancelMsg(data.error || 'Cancellation failed.');
      } else {
        setCancelMsg(
          `Booking cancelled. Refund of ${formatINR(data.refundAmount)} (${data.refundPercent}%) queued. Cancellation charge: ${formatINR(data.cancellationCharge)}.`,
        );
        setShowCancel(false);
        await loadTicket(contactInput || ticket.booking.contactEmail);
      }
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12">
        <div className="h-96 animate-pulse rounded-2xl bg-[#eaf7f4]" />
      </main>
    );
  }

  if (error || !ticket) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <div className="rounded-2xl border border-[#d6e6e3] bg-white p-8 text-center">
          <h1 className="font-display text-xl font-bold text-[#172b2a]">Verify Booking Access</h1>
          <p className="mt-2 text-sm text-[#526867]">
            {error || 'Enter the email address or mobile number used during booking.'}
          </p>
          <div className="mt-5 flex gap-2">
            <input
              type="text"
              placeholder="Email or mobile number"
              value={contactInput}
              onChange={(e) => setContactInput(e.target.value)}
              className="h-10 flex-1 rounded-lg border border-[#d6e6e3] px-3 text-sm"
            />
            <button
              type="button"
              onClick={() => void loadTicket(contactInput)}
              className="h-10 rounded-lg bg-[#13bda6] px-4 text-xs font-semibold text-white cursor-pointer"
            >
              View Ticket
            </button>
          </div>
        </div>
      </main>
    );
  }

  const latestPayment = ticket.payments[0];

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#0e9683]">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          <span>
            {ticket.booking.status === 'CONFIRMED'
              ? 'Booking Confirmed'
              : `Status: ${ticket.booking.status}`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#172b2a] px-4 text-xs font-semibold text-white hover:bg-[#13bda6] cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print / Save PDF
          </button>
          {ticket.booking.status === 'CONFIRMED' && (
            <button
              type="button"
              onClick={() => setShowCancel((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel Ticket
            </button>
          )}
        </div>
      </div>

      {cancelMsg && (
        <div className="no-print mb-4 rounded-xl border border-[#13bda6]/40 bg-[#eaf7f4] p-4 text-xs font-medium text-[#172b2a]">
          {cancelMsg}
        </div>
      )}

      {showCancel && (
        <div className="no-print mb-5 rounded-xl border border-red-200 bg-red-50/70 p-4 space-y-3">
          <p className="text-xs font-semibold text-red-900">Request booking cancellation</p>
          <input
            type="text"
            placeholder="Reason for cancellation (e.g., change of travel plan)"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            className="h-10 w-full rounded-lg border border-red-200 bg-white px-3 text-sm"
          />
          <button
            type="button"
            disabled={cancelling || !cancelReason.trim()}
            onClick={() => void handleCancel()}
            className="rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
          >
            {cancelling ? 'Processing...' : 'Confirm Cancellation'}
          </button>
        </div>
      )}

      {/* Printable E-Ticket */}
      <article className="print-ticket overflow-hidden rounded-2xl border border-[#d6e6e3] bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#172b2a] px-6 py-5 text-white">
          <div>
            <p className="font-display text-xl font-bold tracking-tight">Alankar Travels</p>
            <p className="text-xs text-[#bdefe8]">
              Electronic Boarding Pass {ticket.trip.isDemo ? '· Demonstration' : ''}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-white/70">PNR Reference</p>
            <p className="font-mono text-xl font-bold tracking-wider text-[#bdefe8]">
              {ticket.booking.pnr}
            </p>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-12 items-center">
            <div className="sm:col-span-8 space-y-3">
              <div>
                <p className="text-xs text-[#526867]">Route & Coach</p>
                <p className="font-display text-lg font-bold text-[#172b2a]">
                  {ticket.booking.fromCity} → {ticket.booking.toCity}
                </p>
                <p className="text-xs text-[#526867]">
                  {ticket.trip.busName} · {ticket.trip.busTypeName}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-[#526867]">Departure</p>
                  <p className="font-mono font-semibold text-[#172b2a] tabular-nums">
                    {ticket.trip.journeyDate} · {ticket.trip.departureTime}
                  </p>
                  <p className="text-xs text-[#526867]">{ticket.booking.boardingPoint?.name}</p>
                </div>
                <div>
                  <p className="text-xs text-[#526867]">Arrival</p>
                  <p className="font-mono font-semibold text-[#172b2a] tabular-nums">
                    {ticket.trip.arrivalTime}
                  </p>
                  <p className="text-xs text-[#526867]">{ticket.booking.droppingPoint?.name}</p>
                </div>
              </div>
            </div>

            {ticket.qrDataUrl && (
              <div className="flex flex-col items-center sm:col-span-4">
                <img
                  src={ticket.qrDataUrl}
                  alt={`QR verification code for PNR ${ticket.booking.pnr}`}
                  className="h-32 w-32 rounded-lg border border-[#d6e6e3] p-1"
                />
                <p className="mt-1.5 text-[11px] text-[#526867]">Show at boarding point</p>
              </div>
            )}
          </div>

          <div className="border-t border-[#eaf7f4] pt-5">
            <h2 className="text-xs font-semibold text-[#172b2a]">Passenger Manifest</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#d6e6e3] text-xs text-[#526867]">
                    <th className="py-2 font-medium">Passenger</th>
                    <th className="py-2 font-medium">Age</th>
                    <th className="py-2 font-medium">Gender</th>
                    <th className="py-2 text-right font-medium">Seat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eaf7f4]">
                  {ticket.passengers.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 font-medium text-[#172b2a]">{p.fullName}</td>
                      <td className="py-2.5 text-[#526867] tabular-nums">{p.age}</td>
                      <td className="py-2.5 text-[#526867]">{p.gender}</td>
                      <td className="py-2.5 text-right font-mono font-semibold text-[#172b2a]">
                        {p.seatNumber}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-[#eaf7f4] pt-5 text-xs sm:grid-cols-2">
            <div>
              <p className="font-semibold text-[#172b2a]">Payment Summary</p>
              <p className="mt-1 text-[#526867]">
                Base fare: {formatINR(ticket.booking.baseFare)} · GST:{' '}
                {formatINR(ticket.booking.taxAmount)} · Discount:{' '}
                {formatINR(ticket.booking.discountAmount)}
              </p>
              <p className="mt-1 font-display text-base font-bold text-[#172b2a] tabular-nums">
                Paid: {formatINR(ticket.booking.totalAmount)}
              </p>
              {latestPayment && (
                <p className="mt-1 font-mono text-[11px] text-[#526867]">
                  {latestPayment.mode} · {latestPayment.method} · {latestPayment.status}
                </p>
              )}
            </div>
            <div className="sm:text-right">
              <p className="font-semibold text-[#172b2a]">Contact on Booking</p>
              <p className="mt-1 text-[#526867]">{ticket.booking.contactName}</p>
              <p className="text-[#526867]">{ticket.booking.contactEmail}</p>
              <p className="text-[#526867] tabular-nums">{ticket.booking.contactPhone}</p>
            </div>
          </div>

          {ticket.refunds.length > 0 && (
            <div className="border-t border-[#eaf7f4] pt-4 text-xs">
              <p className="font-semibold text-[#172b2a]">Refund Status</p>
              {ticket.refunds.map((r) => (
                <p key={r.refundRef} className="mt-1 text-[#526867]">
                  Ref {r.refundRef} · Refund: {formatINR(r.amount)} ({r.refundPercent}%) · Charge:{' '}
                  {formatINR(r.cancellationCharge)} · Status: {r.status}
                </p>
              ))}
            </div>
          )}
        </div>
      </article>
    </main>
  );
}
