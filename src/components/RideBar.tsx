import React from 'react';

interface RideBarProps {
  vehicleLabel: string;
  progress: number;
  fare: number;
  onSkip: () => void;
}

export const RideBar: React.FC<RideBarProps> = ({ vehicleLabel, progress, fare, onSkip }) => {
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);

  return (
    <div className="safe-sides safe-bottom fixed inset-x-0 bottom-0 z-20 flex justify-center p-2 sm:p-3">
      <div className="flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/35 bg-[#181c26]/92 px-4 py-3 text-white shadow-2xl">
        <div className="min-w-[180px] flex-1">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-amber-300">Riding {vehicleLabel} to Sabzi Mandi</span>
            <span className="font-mono text-slate-200 tabular-nums">{pct}%</span>
          </div>
          <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-700">
            <div
              className="h-full rounded-full bg-amber-400 transition-all duration-150"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onSkip}
          className="min-h-[42px] whitespace-nowrap rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-md transition hover:bg-amber-400 active:scale-[0.97] sm:text-sm tabular-nums"
        >
          {fare > 0 ? `Skip Ride & Pay ₹${fare}` : 'Skip Ride'}
        </button>
      </div>
    </div>
  );
};
