import React from 'react';
import { RideOption } from '../game/types';
import { AUTO_RIDE_FARE } from '../game/vendors';

interface HomeBookingBarProps {
  cash: number;
  onSelectRide: (option: RideOption) => void;
}

export const HomeBookingBar: React.FC<HomeBookingBarProps> = ({ cash, onSelectRide }) => {
  const canAffordAuto = cash >= AUTO_RIDE_FARE;

  const options: { id: RideOption; emoji: string; title: string; meta: string; accent: string; disabled?: boolean }[] = [
    {
      id: 'auto',
      emoji: '🛺',
      title: 'Book Auto',
      meta: `₹${AUTO_RIDE_FARE} fare`,
      accent: 'border-amber-300/60 bg-amber-500 text-slate-950 hover:bg-amber-400',
      disabled: !canAffordAuto,
    },
    {
      id: 'car',
      emoji: '🚗',
      title: 'Family Car',
      meta: 'Free drive',
      accent: 'border-rose-300/45 bg-rose-700/90 text-white hover:bg-rose-600',
    },
    {
      id: 'scooter',
      emoji: '🛵',
      title: 'Scooter',
      meta: 'Free ride',
      accent: 'border-sky-300/45 bg-sky-700/90 text-white hover:bg-sky-600',
    },
    {
      id: 'walk',
      emoji: '🚶‍♀️',
      title: 'Walk',
      meta: 'Free stroll',
      accent: 'border-white/25 bg-slate-800/90 text-white hover:bg-slate-700',
    },
  ];

  return (
    <div className="safe-sides safe-bottom fixed inset-x-0 bottom-0 z-20 flex justify-center p-2 sm:p-3">
      <div className="w-full max-w-4xl rounded-2xl border border-amber-200/30 bg-[#181c26]/92 p-3 text-white shadow-2xl">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-[var(--font-display)] text-sm font-bold text-amber-300 sm:text-base">
            Mummy’s Home · Head to Sabzi Mandi
          </div>
          <div className="text-slate-300">
            Choose a ride — enjoy it or skip anytime
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={opt.disabled}
              onClick={() => onSelectRide(opt.id)}
              className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-left transition active:scale-[0.97] ${
                opt.disabled
                  ? 'cursor-not-allowed border-white/10 bg-slate-800/50 text-slate-500'
                  : opt.accent
              }`}
            >
              <span className="text-xl" aria-hidden="true">{opt.emoji}</span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-xs font-extrabold sm:text-sm">{opt.title}</span>
                <span className="block truncate text-[10px] opacity-85 tabular-nums">{opt.meta}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
