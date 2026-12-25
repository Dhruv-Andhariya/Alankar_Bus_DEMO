import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';

export function MyBookingsPage() {
  const navigate = useNavigate();
  const [pnrInput, setPnrInput] = useState('');
  const [contactInput, setContactInput] = useState('');

  const handleLookup = (e: FormEvent) => {
    e.preventDefault();
    if (!pnrInput.trim() || !contactInput.trim()) return;
    navigate(
      `/ticket/${encodeURIComponent(pnrInput.trim().toUpperCase())}?contact=${encodeURIComponent(
        contactInput.trim(),
      )}`,
    );
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-[#d6e6e3] pb-6">
        <p className="text-xs font-medium text-[#0e9683]">Guest bookings</p>
        <h1 className="mt-1 font-display text-3xl font-bold text-[#172b2a]">Tickets & PNR</h1>
        <p className="mt-2 text-sm text-[#526867]">
          No customer account is needed. Use your PNR and the email address or mobile number used
          for booking to retrieve your ticket.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleLookup}
          className="space-y-3 rounded-2xl border border-[#d6e6e3] bg-white p-5 lg:col-span-5"
        >
          <h2 className="font-display text-base font-bold text-[#172b2a]">Retrieve your ticket</h2>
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

        <aside className="rounded-2xl border border-[#d6e6e3] bg-[#eaf7f4]/40 p-6 lg:col-span-7">
          <h2 className="font-display text-lg font-bold text-[#172b2a]">Booking without sign-in</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#526867]">
            After payment is confirmed, we send a ticket link to your booking email. If you opted in
            to WhatsApp updates, we send the link there too. You can also retrieve the ticket here
            using your PNR and booking email or mobile number.
          </p>
          <Link
            to="/routes"
            className="mt-5 inline-flex rounded-xl bg-[#172b2a] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0e9683]"
          >
            Browse routes
          </Link>
        </aside>
      </div>
    </main>
  );
}
