import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Clock, SlidersHorizontal } from 'lucide-react';
import { SearchPanel, getTodayISO } from '../components/SearchPanel.tsx';
import { formatINR, type CitySummary, type TripSearchResult } from '../shared/types.ts';

type SortKey = 'departure' | 'arrival' | 'price' | 'seats';

export function SearchResultsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const from = searchParams.get('from') || 'bhavnagar';
  const to = searchParams.get('to') || 'surat';
  const date = searchParams.get('date') || getTodayISO();
  const passengers = Number(searchParams.get('passengers') || 1);

  const [cities, setCities] = useState<CitySummary[]>([]);
  const [trips, setTrips] = useState<TripSearchResult[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sortBy, setSortBy] = useState<SortKey>('departure');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'SLEEPER' | 'SEATER' | 'SEATER_SLEEPER'>('ALL');
  const [timeSlot, setTimeSlot] = useState<'ALL' | 'MORNING' | 'EVENING'>('ALL');

  useEffect(() => {
    fetch('/api/public/cities')
      .then((r) => r.json())
      .then((d) => setCities(d.cities ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setNotice(null);

    const params = new URLSearchParams({
      from,
      to,
      date,
      passengers: String(passengers),
    });

    fetch(`/api/public/trips/search?${params.toString()}`)
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'Search failed.');
        return data;
      })
      .then((data) => {
        if (!active) return;
        setTrips(data.trips ?? []);
        if (data.message) setNotice(data.message);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to fetch buses.');
        setTrips([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [from, to, date, passengers]);

  const filteredTrips = useMemo(() => {
    let list = [...trips];
    if (typeFilter !== 'ALL') {
      list = list.filter((t) => t.layoutKind === typeFilter);
    }
    if (timeSlot === 'MORNING') {
      list = list.filter((t) => Number(t.departureTime.split(':')[0]) < 15);
    } else if (timeSlot === 'EVENING') {
      list = list.filter((t) => Number(t.departureTime.split(':')[0]) >= 15);
    }
    list.sort((a, b) => {
      if (sortBy === 'price') return a.startingFare - b.startingFare;
      if (sortBy === 'seats') return b.availableSeats - a.availableSeats;
      if (sortBy === 'arrival') return a.arrivalTime.localeCompare(b.arrivalTime);
      return a.departureTime.localeCompare(b.departureTime);
    });
    return list;
  }, [trips, typeFilter, timeSlot, sortBy]);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <SearchPanel
        cities={cities}
        initialFrom={from}
        initialTo={to}
        initialDate={date}
        initialPassengers={passengers}
        compact
      />

      {/* Filter & Sort Bar */}
      <div className="mt-8 flex flex-col gap-4 border-b border-[#d6e6e3] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#172b2a] capitalize">
            {from.replace(/-/g, ' ')} → {to.replace(/-/g, ' ')}
          </h1>
          <p className="mt-0.5 text-xs text-[#526867] tabular-nums">
            {date} · {filteredTrips.length} scheduled demonstration service
            {filteredTrips.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 rounded-xl bg-[#eaf7f4] p-1">
            {(['ALL', 'SLEEPER', 'SEATER', 'SEATER_SLEEPER'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTypeFilter(k)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  typeFilter === k
                    ? 'bg-white text-[#172b2a] shadow-sm'
                    : 'text-[#526867] hover:text-[#172b2a]'
                }`}
              >
                {k === 'ALL'
                  ? 'All Types'
                  : k === 'SEATER_SLEEPER'
                    ? 'Combo'
                    : k === 'SLEEPER'
                      ? 'Sleeper'
                      : 'Seater'}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter departure time"
            value={timeSlot}
            onChange={(e) => setTimeSlot(e.target.value as 'ALL' | 'MORNING' | 'EVENING')}
            className="h-9 rounded-xl border border-[#d6e6e3] bg-white px-3 text-xs font-medium text-[#172b2a]"
          >
            <option value="ALL">Any departure</option>
            <option value="MORNING">Before 3:00 PM</option>
            <option value="EVENING">After 3:00 PM</option>
          </select>

          <div className="inline-flex items-center gap-2">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#526867]" aria-hidden="true" />
            <select
              aria-label="Sort trips"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="h-9 rounded-xl border border-[#d6e6e3] bg-white px-3 text-xs font-medium text-[#172b2a]"
            >
              <option value="departure">Sort: Departure</option>
              <option value="arrival">Sort: Arrival</option>
              <option value="price">Sort: Lowest fare</option>
              <option value="seats">Sort: Most seats</option>
            </select>
          </div>
        </div>
      </div>

      {/* Results */}
      <div className="mt-6 space-y-5">
        {loading ? (
          [1, 2, 3].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-[#eaf7f4]" />
          ))
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
            {error}
          </div>
        ) : filteredTrips.length === 0 ? (
          <div className="rounded-2xl border border-[#d6e6e3] bg-[#eaf7f4]/40 p-10 text-center">
            <h2 className="font-display text-lg font-bold text-[#172b2a]">
              No scheduled buses found
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#526867]">
              {notice ||
                'Try switching to Bhavnagar → Surat, Surat → Bhavnagar, Bhavnagar → Mumbai, or choosing a date within the next 7 days.'}
            </p>
          </div>
        ) : (
          filteredTrips.map((trip) => (
            <article
              key={trip.tripId}
              className="grid grid-cols-1 gap-5 rounded-2xl border border-[#d6e6e3] bg-white p-5 transition-colors hover:border-[#13bda6] lg:grid-cols-12 lg:items-center"
            >
              {/* Bus image + identity */}
              <div className="flex items-start gap-4 lg:col-span-4">
                <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-[#eaf7f4]">
                  {trip.busImageUrl ? (
                    <img
                      src={trip.busImageUrl}
                      alt={trip.busName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#0e9683]">Alankar Travels</p>
                  <h2 className="mt-0.5 truncate font-display text-base font-bold text-[#172b2a]">
                    {trip.busName}
                  </h2>
                  <p className="text-xs text-[#526867]">{trip.busTypeName}</p>
                  <p className="mt-1.5 text-[11px] text-[#526867] truncate">
                    {trip.amenities.slice(0, 3).join(' · ')}
                  </p>
                </div>
              </div>

              {/* Timings & stops */}
              <div className="grid grid-cols-3 items-center gap-2 lg:col-span-4">
                <div>
                  <p className="font-mono text-lg font-semibold text-[#172b2a] tabular-nums">
                    {trip.departureTime}
                  </p>
                  <p className="text-xs text-[#526867] truncate">{trip.fromCity.name}</p>
                </div>
                <div className="flex flex-col items-center text-center">
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#526867] tabular-nums">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {trip.durationLabel}
                  </span>
                  <div className="mt-1 h-px w-full bg-[#cbd6d5]" />
                  {trip.bypassCities.length > 0 && (
                    <span className="mt-1 text-[10px] text-[#7c908f] truncate max-w-full">
                      via bypass
                    </span>
                  )}
                </div>
                <div className="text-right">
                  <p className="font-mono text-lg font-semibold text-[#172b2a] tabular-nums">
                    {trip.arrivalTime}
                    {trip.arrivalDayOffset > 0 && (
                      <sup className="ml-0.5 text-[10px] text-[#0e9683]">+1</sup>
                    )}
                  </p>
                  <p className="text-xs text-[#526867] truncate">{trip.toCity.name}</p>
                </div>
              </div>

              {/* Price & CTA */}
              <div className="flex items-center justify-between gap-4 border-t border-[#eaf7f4] pt-4 lg:col-span-4 lg:justify-end lg:border-t-0 lg:pt-0">
                <div className="text-left lg:text-right">
                  <p className="text-xs text-[#526867] tabular-nums">
                    {trip.availableSeats} of {trip.totalSeats} seats left
                  </p>
                  <p className="font-display text-xl font-bold text-[#172b2a] tabular-nums">
                    {formatINR(trip.startingFare)}
                  </p>
                  <p className="text-[11px] text-[#526867]">onwards · excl. tax</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/trips/${trip.tripId}?fromCityId=${trip.fromCity.id}&toCityId=${trip.toCity.id}&fromOrder=${trip.fromCity.stopOrder}&toOrder=${trip.toCity.stopOrder}`,
                    )
                  }
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#13bda6] px-5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#0e9683] cursor-pointer"
                >
                  Select Seats
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </main>
  );
}
