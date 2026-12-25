import React from 'react';
import { Check, X } from 'lucide-react';
import { PurchasedItem, VendorConfig } from '../game/types';
import { STARTING_CASH } from '../game/vendors';

interface ListModalProps {
  mode: 'list' | 'thaila';
  vendors: VendorConfig[];
  purchases: Record<string, PurchasedItem>;
  cash: number;
  onClose: () => void;
}

export const ListModal: React.FC<ListModalProps> = ({
  mode,
  vendors,
  purchases,
  cash,
  onClose,
}) => {
  const boughtList = Object.values(purchases);
  const totalSaved = boughtList.reduce((acc, item) => acc + (item.basePrice - item.paid), 0);
  const totalSpent = STARTING_CASH - cash;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ background: 'rgba(10, 14, 24, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'thaila' ? 'Mummy’s Thaila' : 'Shopping List'}
    >
      <div className="flex max-h-[76vh] w-full max-w-3xl flex-col rounded-2xl border border-white/15 bg-[#1b2232] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h2 className="font-[var(--font-display)] text-xl font-bold text-white">
              {mode === 'thaila' ? 'Mummy’s Thaila' : 'Mandi Shopping List'}
            </h2>
            <p className="text-xs text-slate-300 tabular-nums">
              {boughtList.length} of {vendors.length} items bought · Saved ₹{totalSaved}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close list"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3.5">
          {mode === 'thaila' && boughtList.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-300">
              Your thaila is empty. Walk up to any stall and press <strong>Talk</strong> or <strong>E</strong> to bargain!
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(mode === 'thaila' ? vendors.filter((v) => purchases[v.id]) : vendors).map((v) => {
                const p = purchases[v.id];
                const sideLabel = v.side === -1 ? 'Left lane' : 'Right lane';
                return (
                  <li
                    key={v.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/45 px-3 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs ${
                          p
                            ? 'border-emerald-400/50 bg-emerald-600/30 text-emerald-200'
                            : 'border-white/20 bg-white/5 text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-lg shrink-0">{v.emoji}</span>
                      <div className="min-w-0">
                        <p className={`truncate font-medium ${p ? 'text-slate-300 line-through' : 'text-white'}`}>
                          {v.item}
                        </p>
                        <p className="truncate text-xs text-slate-400">
                          {p?.boughtFromName ? `${p.boughtFromName} (stole deal)` : v.name} · {v.zone === 'kiryana' ? 'Kiryana Colony' : 'Sabzi Mandi'} · {sideLabel}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono text-xs tabular-nums">
                      {p ? (
                        <>
                          <div className="font-bold text-emerald-300">₹{p.paid}</div>
                          {p.basePrice - p.paid > 0 && (
                            <div className="text-[11px] text-slate-400">saved ₹{p.basePrice - p.paid}</div>
                          )}
                        </>
                      ) : (
                        <span className="text-amber-300">~₹{v.basePrice}</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/10 px-5 py-3 text-xs text-slate-300 tabular-nums">
          <span>Spent: ₹{totalSpent.toLocaleString('en-IN')}</span>
          <span className="font-semibold text-amber-300">Left: ₹{cash.toLocaleString('en-IN')}</span>
        </div>
      </div>
    </div>
  );
};
