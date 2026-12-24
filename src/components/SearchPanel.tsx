import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Calendar, MapPin, Search, Users } from 'lucide-react';
import type { CitySummary } from '../shared/types.ts';

interface SearchPanelProps {
  cities: CitySummary[];
  initialFrom?: string;
  initialTo?: string;
  initialDate?: string;
  initialPassengers?: number;
  compact?: boolean;
}

export function getTodayISO(): string {
  const d = new Date();
  const tzOffset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tzOffset).toISOString().slice(0, 10);
}

export function SearchPanel({
  cities,
  initialFrom,
  initialTo,
  initialDate,
  initialPassengers = 1,
  compact = false,
}: SearchPanelProps) {
  const navigate = useNavigate();
  const [fromSlug, setFromSlug] = useState(initialFrom || 'bhavnagar');
  const [toSlug, setToSlug] = useState(initialTo || 'surat');
  const [journeyDate, setJourneyDate] = useState(initialDate || getTodayISO());
  const [returnDate, setReturnDate] = useState('');
  const [passengers, setPassengers] = useState(initialPassengers);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialFrom) setFromSlug(initialFrom);
    if (initialTo) setToSlug(initialTo);
    if (initialDate) setJourneyDate(initialDate);
  }, [initialFrom, initialTo, initialDate]);

  const selectableCities = cities.filter((c) => !c.isDefaultBypass);
  const bypassCities = cities.filter((c) => c.isDefaultBypass);

  const handleSwap = () => {
    setFromSlug(toSlug);
    setToSlug(fromSlug);
    setError(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!fromSlug || !toSlug) {
      setError('Select both origin and destination cities.');
      return;
    }
    if (fromSlug === toSlug) {
      setError('Origin and destination must be different cities.');
      return;
    }
    if (!journeyDate) {
      setError('Select a journey date.');
      return;
    }
    const params = new URLSearchParams({
      from: fromSlug,
      to: toSlug,
      date: journeyDate,
      passengers: String(passengers),
    });
    if (returnDate) params.set('returnDate', returnDate);
    navigate(`/search?${params.toString()}`);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-2xl bg-white shadow-[0_18px_45px_-20px_rgba(23,43,42,0.22)] ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-7'
      }`}
    >
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
        {/* Origin */}
        <div className="lg:col-span-3">
          <label
            htmlFor="search-from"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#526867]"
          >
            <MapPin className="h-3.5 w-3.5 text-[#0e9683]" aria-hidden="true" />
            From
          </label>
          <select
            id="search-from"
            value={fromSlug}
            onChange={(e) => setFromSlug(e.target.value)}
            className="h-11 w-full rounded-xl border border-[#d6e6e3] bg-[#eaf7f4]/40 px-3 text-sm font-medium text-[#172b2a] focus:border-[#13bda6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#13bda6]/25"
          >
            <optgroup label="Configured Passenger Terminals">
              {selectableCities.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </optgroup>
            {bypassCities.length > 0 && (
              <optgroup label="Pass-through Bypass (Not Bookable)">
                {bypassCities.map((c) => (
                  <option key={c.id} value={c.slug} disabled>
                    {c.name} — Bypass only
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        {/* Swap button */}
        <div className="flex justify-center lg:col-span-1 lg:pb-1">
          <button
            type="button"
            onClick={handleSwap}
            aria-label="Swap origin and destination"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#d6e6e3] bg-white text-[#172b2a] transition-colors hover:border-[#13bda6] hover:bg-[#eaf7f4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#13bda6] cursor-pointer"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Destination */}
        <div className="lg:col-span-3">
          <label
            htmlFor="search-to"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#526867]"
          >
            <MapPin className="h-3.5 w-3.5 text-[#0e9683]" aria-hidden="true" />
            To
          </label>
          <select
            id="search-to"
            value={toSlug}
            onChange={(e) => setToSlug(e.target.value)}
            className="h-11 w-full rounded-xl border border-[#d6e6e3] bg-[#eaf7f4]/40 px-3 text-sm font-medium text-[#172b2a] focus:border-[#13bda6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#13bda6]/25"
          >
            <optgroup label="Configured Passenger Terminals">
              {selectableCities.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </optgroup>
            {bypassCities.length > 0 && (
              <optgroup label="Pass-through Bypass (Not Bookable)">
                {bypassCities.map((c) => (
                  <option key={c.id} value={c.slug} disabled>
                    {c.name} — Bypass only
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        {/* Journey Date */}
        <div className="lg:col-span-2">
          <label
            htmlFor="search-date"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#526867]"
          >
            <Calendar className="h-3.5 w-3.5 text-[#0e9683]" aria-hidden="true" />
            Journey date
          </label>
          <input
            id="search-date"
            type="date"
            min={getTodayISO()}
            value={journeyDate}
            onChange={(e) => setJourneyDate(e.target.value)}
            className="h-11 w-full rounded-xl border border-[#d6e6e3] bg-[#eaf7f4]/40 px-3 text-sm font-medium text-[#172b2a] tabular-nums focus:border-[#13bda6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#13bda6]/25"
          />
        </div>

        {/* Passengers */}
        <div className="lg:col-span-1">
          <label
            htmlFor="search-passengers"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#526867]"
          >
            <Users className="h-3.5 w-3.5 text-[#0e9683]" aria-hidden="true" />
            Guests
          </label>
          <select
            id="search-passengers"
            value={passengers}
            onChange={(e) => setPassengers(Number(e.target.value))}
            className="h-11 w-full rounded-xl border border-[#d6e6e3] bg-[#eaf7f4]/40 px-2.5 text-sm font-medium text-[#172b2a] tabular-nums focus:border-[#13bda6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#13bda6]/25"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        {/* Submit */}
        <div className="lg:col-span-2">
          <button
            type="submit"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#13bda6] px-5 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#0e9683] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#172b2a] cursor-pointer"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            Search Buses
          </button>
        </div>
      </div>

      {!compact && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#eaf7f4] pt-3 text-xs text-[#526867]">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2">
              <span>Optional return:</span>
              <input
                type="date"
                min={journeyDate || getTodayISO()}
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className="rounded-lg border border-[#d6e6e3] px-2 py-1 text-xs text-[#172b2a] tabular-nums focus:border-[#13bda6] focus:outline-none"
              />
            </label>
          </div>
          <span>Vadodara, Bharuch, and Ankleshwar are highway bypass points on Bhavnagar–Surat trips.</span>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
