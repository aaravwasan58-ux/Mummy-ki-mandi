import React, { useState } from 'react';
import { PurchasedItem } from '../game/types';

interface CookingModalProps {
  purchases: Record<string, PurchasedItem>;
  onStageChange: (stage: number, stirBoost: number) => void;
  onSizzle: () => void;
  onStir: () => void;
  onSuccess: () => void;
  onBackToMandi: () => void;
  onNewTrip: () => void;
}

const STEPS = [
  { label: 'Heat Oil & Flame', icon: '🔥', action: 'Light Gas & Pour Oil' },
  { label: 'Add Tadka & Masala', icon: '🌶️', action: 'Drop Tadka & Spices' },
  { label: 'Toss Fresh Sabzi', icon: '🥬', action: 'Add Basket Ingredients' },
  { label: 'Stir & Simmer', icon: '🥄', action: 'Stir Kadhai' },
  { label: 'Garnish & Serve', icon: '🍽️', action: 'Add Dhaniya & Serve!' },
];

export const CookingModal: React.FC<CookingModalProps> = ({
  purchases,
  onStageChange,
  onSizzle,
  onStir,
  onSuccess,
  onBackToMandi,
  onNewTrip,
}) => {
  const [stage, setStage] = useState(0); // 0..4 active, 5 = served!
  const [stirs, setStirs] = useState(0);
  const totalStirsNeeded = 4;

  const hasSabzi = Boolean(purchases['ramesh-sabzi']);
  const hasPaneer = Boolean(purchases['kiran-dairy']);
  const hasMasala = Boolean(purchases['gupta-masala']);
  const hasGhee = Boolean(purchases['sharma-general']);
  const hasRice = Boolean(purchases['sharma-anaaj']);
  const boughtList = Object.values(purchases);
  const totalSaved = boughtList.reduce((sum, p) => sum + (p.basePrice - p.paid), 0);

  const dishName =
    hasPaneer && hasMasala && hasGhee && hasRice
      ? 'Royal Shahi Paneer Thali'
      : hasPaneer && hasSabzi
      ? 'Kadhai Paneer & Mix Sabzi'
      : hasSabzi && hasMasala
      ? 'Desi Masala Mix Sabzi'
      : hasPaneer
      ? 'Malai Paneer Bhurji'
      : boughtList.length > 0
      ? 'Home-Style Ghar Ki Sabzi'
      : 'Simple Jeera Aloo Tadka';

  const stars = Math.min(
    5,
    3 +
      (hasSabzi ? 0.5 : 0) +
      (hasMasala ? 0.5 : 0) +
      (hasPaneer ? 0.5 : 0) +
      (hasGhee ? 0.5 : 0) +
      (boughtList.length >= 6 ? 0.5 : 0)
  );
  const fullStars = Math.round(stars);

  const handleAdvance = () => {
    if (stage === 0) {
      onSizzle();
      setStage(1);
      onStageChange(1, 0);
    } else if (stage === 1) {
      onSizzle();
      setStage(2);
      onStageChange(2, 0);
    } else if (stage === 2) {
      onSizzle();
      setStage(3);
      onStageChange(3, 0);
    } else if (stage === 3) {
      const nextStirs = stirs + 1;
      setStirs(nextStirs);
      onStir();
      onStageChange(3, nextStirs);
      if (nextStirs >= totalStirsNeeded) {
        setStage(4);
        onStageChange(4, nextStirs);
      }
    } else if (stage === 4) {
      onSuccess();
      setStage(5);
      onStageChange(5, totalStirsNeeded);
    }
  };

  const handleCookAgain = () => {
    setStage(0);
    setStirs(0);
    onStageChange(0, 0);
  };

  const stepMeta = STEPS[Math.min(stage, STEPS.length - 1)];

  const statusCopy = [
    hasGhee ? 'Heat the iron kadhai & melt Munna’s Shuddh Desi Ghee!' : 'Light the gas stove and warm up the kadhai with oil.',
    hasMasala ? 'Sizzle jeera with Gupta Ji’s fragrant Garam Masala!' : 'Drop jeera, haldi, and pantry spices for rich aroma.',
    hasSabzi || hasPaneer
      ? `Toss in ${[hasSabzi ? 'fresh veggies' : '', hasPaneer ? 'malai paneer' : ''].filter(Boolean).join(' & ')} from your thaila!`
      : 'Toss your fresh basket items into the hot masala tadka.',
    `Stir the kadhai slowly so it cooks evenly (${stirs}/${totalStirsNeeded} stirs).`,
    'Top with fresh dhaniya leaves and plate it steaming hot!',
  ][Math.min(stage, 4)];

  return (
    <div
      className="safe-sides safe-bottom fixed inset-x-0 bottom-0 z-30 flex items-end justify-center p-2 sm:p-3"
      style={{
        background:
          'linear-gradient(to top, rgba(18, 12, 8, 0.88) 0%, rgba(18, 12, 8, 0.25) 68%, transparent 100%)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Home Kitchen — Cook Sabzi"
    >
      <div className="w-full max-w-5xl rounded-2xl border border-amber-300/35 bg-[#231915]/95 p-3 text-amber-50 shadow-2xl sm:p-4">
        {stage < 5 ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-center sm:gap-3">
            {/* Column 1: Kitchen header & live guidance */}
            <div className="flex flex-col gap-1.5 sm:col-span-4 sm:border-r sm:border-white/10 sm:pr-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/25 text-2xl">
                  {stepMeta.icon}
                </span>
                <div className="min-w-0">
                  <h2 className="truncate font-[var(--font-display)] text-base font-bold leading-tight text-amber-200 sm:text-lg">
                    Sharma Niwas Kitchen
                  </h2>
                  <p className="truncate text-[11px] text-amber-100/75">
                    Step {stage + 1} of 5 · {stepMeta.label}
                  </p>
                </div>
              </div>
              <p className="rounded-xl border border-amber-200/20 bg-black/30 px-3 py-2 text-xs leading-relaxed text-amber-50">
                {statusCopy}
              </p>
            </div>

            {/* Column 2: Basket ingredients & simmering progress */}
            <div className="flex flex-col gap-2 sm:col-span-5 sm:border-r sm:border-white/10 sm:pr-3">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {STEPS.map((s, idx) => (
                  <div
                    key={s.label}
                    className={`flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold ${
                      idx < stage
                        ? 'border-emerald-400/50 bg-emerald-600/30 text-emerald-200'
                        : idx === stage
                        ? 'border-amber-300 bg-amber-500 text-slate-950'
                        : 'border-white/10 bg-white/5 text-amber-100/45'
                    }`}
                  >
                    <span>{idx < stage ? '✓' : s.icon}</span>
                    <span className="hidden md:inline">{s.label.split(' ')[0]}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-14 overflow-y-auto no-scrollbar">
                {boughtList.length > 0 ? (
                  boughtList.slice(0, 8).map((item) => (
                    <span
                      key={item.vendorId}
                      className="rounded-md border border-amber-300/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-100"
                    >
                      {item.emoji} {item.item}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-amber-100/65">
                    Using home pantry basics (go shop for extra flavor!)
                  </span>
                )}
              </div>

              {stage === 3 && (
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-emerald-400 transition-all duration-200"
                    style={{ width: `${(stirs / totalStirsNeeded) * 100}%` }}
                  />
                </div>
              )}
            </div>

            {/* Column 3: Cooking action & Back */}
            <div className="flex flex-col gap-1.5 sm:col-span-3">
              <button
                type="button"
                onClick={handleAdvance}
                className="min-h-[44px] w-full rounded-xl bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 shadow-lg transition hover:bg-amber-400 active:scale-[0.97] sm:text-sm"
              >
                {stage === 3 ? `🥄 Stir Kadhai (${stirs}/${totalStirsNeeded})` : stepMeta.action}
              </button>
              <button
                type="button"
                onClick={onBackToMandi}
                className="min-h-[34px] w-full rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-white/15"
              >
                Back Outside
              </button>
            </div>
          </div>
        ) : (
          /* Served! Hot Sabzi celebration bar */
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <div className="flex items-center gap-3 text-left">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/25 text-3xl">
                🍲
              </span>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  Garma-Garam Ready! {'⭐'.repeat(fullStars)}
                </div>
                <h2 className="font-[var(--font-display)] text-lg font-extrabold text-amber-200 sm:text-xl">
                  {dishName}
                </h2>
                <p className="text-xs text-amber-100/80 tabular-nums">
                  {boughtList.length} fresh item{boughtList.length === 1 ? '' : 's'} used · Saved ₹
                  {totalSaved.toLocaleString('en-IN')} at the market!
                </p>
              </div>
            </div>

            <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">
              <button
                type="button"
                onClick={handleCookAgain}
                className="flex-1 whitespace-nowrap rounded-xl border border-amber-300/40 bg-amber-500/20 px-3.5 py-2.5 text-xs font-bold text-amber-100 transition hover:bg-amber-500/30 sm:flex-none"
              >
                Cook Again
              </button>
              <button
                type="button"
                onClick={onBackToMandi}
                className="flex-1 whitespace-nowrap rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-500 sm:flex-none"
              >
                Back to Mandi
              </button>
              <button
                type="button"
                onClick={onNewTrip}
                className="flex-1 whitespace-nowrap rounded-xl bg-amber-500 px-3.5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 sm:flex-none"
              >
                New Trip
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
