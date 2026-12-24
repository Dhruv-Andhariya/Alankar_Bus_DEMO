import { useMemo, useState } from 'react';
import { formatINR, type SeatMapItem, type SeatVisualState } from '../shared/types.ts';

interface SeatMapProps {
  seats: SeatMapItem[];
  hasUpperDeck: boolean;
  lowerRows: number;
  lowerCols: number;
  upperRows: number;
  upperCols: number;
  selectedSeatIds: string[];
  onToggleSeat: (seat: SeatMapItem) => void;
  busySeatId?: string | null;
}

const STATE_STYLES: Record<
  SeatVisualState,
  { bg: string; border: string; text: string; label: string }
> = {
  AVAILABLE: {
    bg: 'bg-[#eef2f2] hover:bg-[#dce6e5]',
    border: 'border-[#cbd6d5]',
    text: 'text-[#172b2a]',
    label: 'Available',
  },
  SELECTED: {
    bg: 'bg-[#13bda6]',
    border: 'border-[#0e9683]',
    text: 'text-white',
    label: 'Selected by you',
  },
  LOCKED: {
    bg: 'bg-[#fef3c7]',
    border: 'border-[#f59e0b]',
    text: 'text-[#92400e]',
    label: 'Temporarily locked',
  },
  BOOKED_FEMALE: {
    bg: 'bg-[#fce7f3]',
    border: 'border-[#ec4899]',
    text: 'text-[#9d174d]',
    label: 'Booked by female',
  },
  BOOKED_MALE: {
    bg: 'bg-[#dbeafe]',
    border: 'border-[#3b82f6]',
    text: 'text-[#1e40af]',
    label: 'Booked by male',
  },
};

export function SeatMap({
  seats,
  hasUpperDeck,
  lowerRows,
  lowerCols,
  upperRows,
  upperCols,
  selectedSeatIds,
  onToggleSeat,
  busySeatId,
}: SeatMapProps) {
  const [activeDeck, setActiveDeck] = useState<'LOWER' | 'UPPER'>('LOWER');

  const deckSeats = useMemo(
    () => seats.filter((s) => s.deck === activeDeck),
    [seats, activeDeck],
  );

  const rows = activeDeck === 'LOWER' ? Math.max(lowerRows, 1) : Math.max(upperRows, 1);
  const cols = activeDeck === 'LOWER' ? Math.max(lowerCols, 4) : Math.max(upperCols, 4);

  const seatAt = (r: number, c: number) =>
    deckSeats.find((s) => s.rowIndex === r && s.colIndex === c);

  const legendItems: Array<{ state: SeatVisualState; swatch: string; desc: string }> = [
    { state: 'AVAILABLE', swatch: 'bg-[#eef2f2] border-[#cbd6d5]', desc: 'Available' },
    { state: 'SELECTED', swatch: 'bg-[#13bda6] border-[#0e9683]', desc: 'Selected by you' },
    { state: 'LOCKED', swatch: 'bg-[#fef3c7] border-[#f59e0b]', desc: 'Temporarily locked' },
    { state: 'BOOKED_FEMALE', swatch: 'bg-[#fce7f3] border-[#ec4899]', desc: 'Booked by female' },
    { state: 'BOOKED_MALE', swatch: 'bg-[#dbeafe] border-[#3b82f6]', desc: 'Booked by male' },
  ];

  return (
    <div className="space-y-6">
      {/* Deck Switcher */}
      {hasUpperDeck && (
        <div className="inline-flex rounded-xl bg-[#eaf7f4] p-1">
          {(['LOWER', 'UPPER'] as const).map((deck) => (
            <button
              key={deck}
              type="button"
              onClick={() => setActiveDeck(deck)}
              className={`rounded-lg px-5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeDeck === deck
                  ? 'bg-white text-[#172b2a] shadow-sm'
                  : 'text-[#526867] hover:text-[#172b2a]'
              }`}
            >
              {deck === 'LOWER' ? 'Lower Deck' : 'Upper Deck'}
            </button>
          ))}
        </div>
      )}

      {/* Bus Top-View Cabin */}
      <div className="mx-auto max-w-md rounded-3xl border border-[#d6e6e3] bg-[#f8fbfa] p-5 sm:p-6">
        {/* Front cabin header: Entrance & Driver position */}
        <div className="mb-5 flex items-center justify-between border-b border-dashed border-[#cbd6d5] pb-4">
          <span className="text-xs font-medium text-[#526867]">
            {activeDeck === 'LOWER' ? 'Entrance door' : 'Upper deck climb'}
          </span>
          <div className="flex items-center gap-2 text-xs font-medium text-[#172b2a]">
            <span>Driver</span>
            <svg
              viewBox="0 0 24 24"
              className="h-6 w-6 text-[#526867]"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="2.2" />
              <path d="M12 14.2V21M3.8 10h6M14.2 10h6" />
            </svg>
          </div>
        </div>

        {/* Seat grid */}
        <div
          className="grid gap-2.5"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: rows }).map((_, rIdx) =>
            Array.from({ length: cols }).map((__, cIdx) => {
              const seat = seatAt(rIdx, cIdx);
              if (!seat) {
                return <div key={`aisle-${rIdx}-${cIdx}`} className="h-10" aria-hidden="true" />;
              }

              const effectiveState: SeatVisualState = selectedSeatIds.includes(seat.id)
                ? 'SELECTED'
                : seat.state;
              const style = STATE_STYLES[effectiveState];
              const isDisabled =
                effectiveState === 'BOOKED_FEMALE' ||
                effectiveState === 'BOOKED_MALE' ||
                effectiveState === 'LOCKED' ||
                busySeatId === seat.id;

              const isSleeper = seat.seatKind === 'SLEEPER';

              return (
                <button
                  key={seat.id}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => onToggleSeat(seat)}
                  title={`${seat.seatNumber} · ${seat.seatKind} · ${seat.position} · ${formatINR(seat.fare)} · ${style.label}`}
                  aria-label={`Seat ${seat.seatNumber}, ${seat.seatKind}, ${formatINR(seat.fare)}, ${style.label}`}
                  className={`relative flex flex-col items-center justify-center rounded-xl border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#13bda6] ${
                    isSleeper ? 'h-20' : 'h-12'
                  } ${style.bg} ${style.border} ${style.text} ${
                    isDisabled ? 'cursor-not-allowed opacity-90' : 'cursor-pointer active:scale-[0.97]'
                  }`}
                >
                  {/* Sleeper pillow / seater backrest graphic detail */}
                  {isSleeper ? (
                    <span
                      className={`mb-1 h-1.5 w-6 rounded-full ${
                        effectiveState === 'SELECTED'
                          ? 'bg-white/60'
                          : 'bg-current opacity-25'
                      }`}
                      aria-hidden="true"
                    />
                  ) : null}
                  <span className="font-mono text-xs font-semibold tabular-nums leading-none">
                    {seat.seatNumber}
                  </span>
                  <span
                    className={`mt-1 text-[10px] font-medium tabular-nums leading-none ${
                      effectiveState === 'SELECTED' ? 'text-white/90' : 'opacity-75'
                    }`}
                  >
                    {effectiveState === 'BOOKED_FEMALE'
                      ? 'F'
                      : effectiveState === 'BOOKED_MALE'
                        ? 'M'
                        : effectiveState === 'LOCKED'
                          ? 'Held'
                          : `₹${seat.fare}`}
                  </span>
                </button>
              );
            }),
          )}
        </div>

        <p className="mt-5 text-center text-[11px] text-[#526867]">
          Rear of coach · Public seat map displays only availability and gender color category
        </p>
      </div>

      {/* Exact 5-Category Legend */}
      <div
        aria-label="Seat availability legend"
        className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 border-t border-[#d6e6e3] pt-4"
      >
        {legendItems.map((item) => (
          <div key={item.state} className="inline-flex items-center gap-2 text-xs text-[#172b2a]">
            <span
              className={`h-4 w-4 rounded border ${item.swatch}`}
              aria-hidden="true"
            />
            <span>{item.desc}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
