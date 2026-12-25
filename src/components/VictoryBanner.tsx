import React from 'react';
import { PurchasedItem } from '../game/types';

interface VictoryBannerProps {
  purchases: Record<string, PurchasedItem>;
  cash: number;
  onCookHome: () => void;
  onPlayAgain: () => void;
}

export const VictoryBanner: React.FC<VictoryBannerProps> = ({
  purchases,
  cash,
  onCookHome,
  onPlayAgain,
}) => {
  const list = Object.values(purchases);
  const totalSaved = list.reduce((sum, p) => sum + (p.basePrice - p.paid), 0);
  const title =
    totalSaved >= 450 ? 'Legendary Mandi Queen' : totalSaved >= 250 ? 'Bargain Ustad' : 'Sweet Shopper';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ background: 'rgba(10, 14, 24, 0.78)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Mandi complete"
    >
      <div className="w-full max-w-sm rounded-2xl border border-amber-300/40 bg-[#1b2232] p-6 text-center text-white shadow-2xl">
        <div className="text-4xl">🏆</div>
        <h2 className="mt-2 font-[var(--font-display)] text-2xl font-extrabold text-amber-300">
          Shabash, Mummy Ji!
        </h2>
        <p className="mt-1 text-sm text-slate-200">
          Every single item is in the thaila. Title earned: <strong>{title}</strong>
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-slate-900/60 p-3.5 text-sm tabular-nums">
          <div>
            <div className="text-xs text-slate-400">Cash Left</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-amber-300">
              ₹{cash.toLocaleString('en-IN')}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Bargain Savings</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-emerald-300">
              ₹{totalSaved.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onCookHome}
            className="min-h-[44px] w-full rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-500 active:scale-[0.98]"
          >
            🍳 Go Home &amp; Make Sabzi
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-white/10 px-5 py-2 text-sm font-semibold text-amber-200 transition hover:bg-white/15 active:scale-[0.98]"
          >
            Shop Again
          </button>
        </div>
      </div>
    </div>
  );
};
