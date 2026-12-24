import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, MapPin } from 'lucide-react';
import { getTodayISO } from '../components/SearchPanel.tsx';
import { formatINR, type CitySummary } from '../shared/types.ts';

interface RouteDetail {
  id: string;
  code: string;
  name: string;
  originCity: CitySummary | null;
  destinationCity: CitySummary | null;
  distanceKm: number | null;
  durationLabel: string;
  allowSegmentBooking: boolean;
  isPrimary: boolean;
  notes: string;
  startingFare: number | null;
  bypassCities: string[];
  stops: Array<{
    id: string;
    cityName: string;
    stopOrder: number;
    isBypass: boolean;
    allowBoarding: boolean;
    allowDropping: boolean;
  }>;
}

const DEST_IMAGES: Record<string, string> = {
  surat: '/src/assets/images/dest_surat_skyline_1798102976257.jpg',
  mumbai: '/src/assets/images/dest_mumbai_coast_1798102977140.jpg',
  bhavnagar: '/src/assets/images/dest_bhavnagar_palitana_1798102978287.jpg',
};

export function RoutesPage() {
  const navigate = useNavigate();
  const [routes, setRoutes] = useState<RouteDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/public/routes')
      .then((r) => r.json())
      .then((data) => setRoutes(data.routes ?? []))
      .catch(() => setError('Unable to load route catalog.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[#0e9683]">Routes & Destinations</p>
        <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#172b2a] sm:text-4xl">
          Company-configured corridors
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#526867]">
          Explore services operated out of Bhavnagar, Palitana, Surat, and Mumbai. Pass-through
          highway bypass locations are listed transparently and cannot be booked as passenger
          terminals.
        </p>
      </div>

      {error && (
        <div className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-2xl bg-[#eaf7f4]" />
          ))}
        </div>
      ) : (
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {routes.map((r) => {
            const img =
              DEST_IMAGES[r.destinationCity?.slug || ''] ||
              DEST_IMAGES.surat;
            return (
              <article
                key={r.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-[#d6e6e3] bg-white"
              >
                <div className="aspect-[16/9] w-full overflow-hidden bg-[#eaf7f4]">
                  <img
                    src={img}
                    alt={`${r.name} corridor`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-1 flex-col p-6">
                  <div className="flex items-center justify-between gap-3 text-xs text-[#526867]">
                    <span className="font-mono">{r.code}</span>
                    <span>
                      {r.isPrimary ? 'Primary route' : r.allowSegmentBooking ? 'Segment booking enabled' : 'Point-to-point'}
                    </span>
                  </div>
                  <h2 className="mt-1.5 font-display text-2xl font-bold text-[#172b2a]">
                    {r.name}
                  </h2>
                  <p className="mt-2 text-sm text-[#526867] leading-relaxed">{r.notes}</p>

                  {/* Stop sequence */}
                  <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-[#eaf7f4] pt-4 text-xs">
                    {r.stops.map((s, idx) => (
                      <span key={s.id} className="inline-flex items-center gap-1.5">
                        <span
                          className={
                            s.isBypass
                              ? 'text-[#7c908f] line-through decoration-dotted'
                              : 'font-medium text-[#172b2a]'
                          }
                          title={
                            s.isBypass
                              ? 'Highway bypass — not a bookable terminal'
                              : `${s.allowBoarding ? 'Boarding' : ''}${
                                  s.allowBoarding && s.allowDropping ? ' / ' : ''
                                }${s.allowDropping ? 'Dropping' : ''}`
                          }
                        >
                          {s.cityName}
                          {s.isBypass ? ' (bypass)' : ''}
                        </span>
                        {idx < r.stops.length - 1 && (
                          <span className="text-[#cbd6d5]" aria-hidden="true">
                            →
                          </span>
                        )}
                      </span>
                    ))}
                  </div>

                  <div className="mt-auto flex items-end justify-between border-t border-[#d6e6e3] pt-5 mt-5">
                    <div>
                      <p className="text-xs text-[#526867]">
                        Est. {r.durationLabel} · {r.distanceKm ? `${r.distanceKm} km` : 'Demo'}
                      </p>
                      <p className="mt-0.5 font-display text-xl font-bold text-[#172b2a] tabular-nums">
                        {r.startingFare !== null ? `From ${formatINR(r.startingFare)}` : 'Fare pending'}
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
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#13bda6] px-4 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#0e9683] cursor-pointer"
                    >
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      Explore / Book
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
