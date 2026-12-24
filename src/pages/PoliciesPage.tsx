import { useEffect, useState } from 'react';

interface PolicySlab {
  id: string;
  label: string;
  refundPercent: number;
  isDemo: boolean;
}

export function PoliciesPage() {
  const [slabs, setSlabs] = useState<PolicySlab[]>([]);

  useEffect(() => {
    fetch('/api/public/policies')
      .then((r) => r.json())
      .then((d) => setSlabs(d.cancellationPolicies ?? []))
      .catch(() => {});
  }, []);

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8 space-y-12">
      <section>
        <p className="text-xs font-medium text-[#0e9683]">Policies</p>
        <h1 className="mt-1 font-display text-3xl font-bold text-[#172b2a]">
          Cancellation & Refund Policy
        </h1>
        <p className="mt-2 text-sm text-[#526867]">
          All refund percentages below are configurable from the Alankar Travels Admin Console.
          Demonstration values are displayed until official company slabs are entered.
        </p>
        <div className="mt-6 divide-y divide-[#d6e6e3] rounded-2xl border border-[#d6e6e3] bg-white">
          {slabs.map((s) => (
            <div key={s.id} className="flex items-center justify-between px-5 py-4 text-sm">
              <span className="text-[#172b2a]">{s.label}</span>
              <span className="font-mono font-semibold text-[#0e9683] tabular-nums">
                {s.refundPercent}% refund
              </span>
            </div>
          ))}
        </div>
      </section>

      <section id="terms" className="border-t border-[#d6e6e3] pt-8">
        <h2 className="font-display text-2xl font-bold text-[#172b2a]">Terms & Conditions</h2>
        <p className="mt-3 text-sm leading-relaxed text-[#526867]">
          Boarding is permitted only at explicitly configured passenger terminals. Pass-through
          highway bypass cities are not guaranteed boarding or dropping locations unless approved by
          Alankar Travels operations. Tickets are confirmed only upon server-verified payment.
        </p>
      </section>

      <section id="privacy" className="border-t border-[#d6e6e3] pt-8">
        <h2 className="font-display text-2xl font-bold text-[#172b2a]">Privacy Policy</h2>
        <p className="mt-3 text-sm leading-relaxed text-[#526867]">
          Passenger names, email addresses, and phone numbers are never returned on public seat map
          or search endpoints. The public seat layout indicates only availability and booked gender
          category (female pink / male blue) to support passenger comfort.
        </p>
      </section>
    </main>
  );
}
