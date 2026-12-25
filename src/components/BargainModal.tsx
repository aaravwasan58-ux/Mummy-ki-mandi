import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { VendorConfig } from '../game/types';

interface BargainModalProps {
  vendor: VendorConfig;
  rivalVendor?: VendorConfig;
  cash: number;
  rememberedPrice?: number;
  onBuy: (vendor: VendorConfig, price: number, boughtFromName?: string) => void;
  onRivalSteal: (stubborn: VendorConfig, rival: VendorConfig, price: number) => void;
  onRejectSound: () => void;
  onCallBackSound: () => void;
  onClickSound: () => void;
  onWalkAway: (vendor: VendorConfig, lastPrice: number) => void;
}

const WALK_AWAY_LINES_1 = [
  'Arre ruko ruko Bhen ji! Jaate kahan ho? Aapke liye aur kam kar diya!',
  'Suno toh Bhen ji! Khali haath mat jaao, bhaav aur tod diya maine!',
  'Are wah, naraz ho gayin Bhen ji? Ruko, ek special rate laga raha hoon!',
];

const WALK_AWAY_LINES_2 = [
  'Arey bas bas Bhen ji, aap jeet gayin! Yeh meri kharid se bhi kam rate hai!',
  'Pakka last rate Bhen ji! Ab isse neeche dukaan band karni padegi — ruko le jaao!',
  'Toba toba Bhen ji, aap jaisi bargain queen nahi dekhi! Le jaao, aakhri daam!',
];

export const BargainModal: React.FC<BargainModalProps> = ({
  vendor,
  rivalVendor,
  cash,
  rememberedPrice,
  onBuy,
  onRivalSteal,
  onRejectSound,
  onCallBackSound,
  onClickSound,
  onWalkAway,
}) => {
  // Secret deep rock-bottom price lower than the normal minimum!
  const startAsk = rememberedPrice ? Math.min(vendor.basePrice, rememberedPrice) : vendor.basePrice;
  const rockBottom = Math.min(startAsk, Math.max(20, Math.round((vendor.minPrice * 0.72) / 5) * 5));
  const baseFloor = Math.min(vendor.minPrice, startAsk);
  const sliderMin = Math.min(startAsk, Math.max(15, Math.round((vendor.basePrice * 0.35) / 5) * 5));

  const [currentAsk, setCurrentAsk] = useState(startAsk);
  const [offer, setOffer] = useState(
    rememberedPrice
      ? Math.max(sliderMin, Math.min(startAsk, rememberedPrice))
      : Math.max(sliderMin, Math.round((vendor.basePrice * 0.65) / 5) * 5)
  );
  const [patience, setPatience] = useState(5);
  const [vendorLine, setVendorLine] = useState(
    rememberedPrice
      ? `Arre waapas aa gayin Bhen ji! Wada kiya tha na — ₹${startAsk} mein le jaao!`
      : vendor.greeting
  );
  const [acceptedPrice, setAcceptedPrice] = useState<number | null>(null);
  const [mood, setMood] = useState<'neutral' | 'happy' | 'firm' | 'angry' | 'callback'>('neutral');
  const [walkAwayCount, setWalkAwayCount] = useState(0);
  const [calledBack, setCalledBack] = useState(false);
  const [usedRivalTactic, setUsedRivalTactic] = useState(false);
  const [usedRegularTactic, setUsedRegularTactic] = useState(false);
  const [offerRounds, setOfferRounds] = useState(0);
  const [rivalOfferPrice, setRivalOfferPrice] = useState<number | null>(null);

  const canAfford = (price: number) => cash >= price;

  const quickOffers = useMemo(
    () => [
      { label: '-50%', val: Math.max(sliderMin, Math.round((vendor.basePrice * 0.5) / 5) * 5) },
      { label: '-40%', val: Math.max(sliderMin, Math.round((vendor.basePrice * 0.6) / 5) * 5) },
      { label: '-25%', val: Math.max(sliderMin, Math.round((vendor.basePrice * 0.75) / 5) * 5) },
      { label: '-15%', val: Math.max(sliderMin, Math.round((vendor.basePrice * 0.85) / 5) * 5) },
    ],
    [sliderMin, vendor.basePrice]
  );

  const sliderMax = Math.max(sliderMin, currentAsk);

  const lowerAskTo = (proposed: number) => Math.max(15, Math.min(currentAsk, Math.round(proposed / 5) * 5));

  const applyOffer = (bidRaw: number) => {
    onClickSound();
    setCalledBack(false);
    const bid = Math.min(bidRaw, currentAsk);

    // Effective floor can NEVER exceed the vendor's current asking price (fixes price jump on return!)
    const rawFloor =
      walkAwayCount >= 2
        ? rockBottom
        : walkAwayCount === 1
        ? Math.min(baseFloor, Math.round((baseFloor + rockBottom) / 2 / 5) * 5)
        : baseFloor;
    const effectiveFloor = Math.min(currentAsk, rawFloor);

    if (bid >= Math.min(vendor.fairPrice, currentAsk) && walkAwayCount === 0) {
      const deal = lowerAskTo(bid);
      setAcceptedPrice(deal);
      setCurrentAsk(deal);
      setOffer(deal);
      setVendorLine(vendor.acceptLine);
      setMood('happy');
      return;
    }

    const nextRound = offerRounds + 1;
    setOfferRounds(nextRound);

    // Trigger a Rival Shopkeeper calling out with an even LOWER price when this vendor stays stubborn!
    const maybeTriggerRival = (askAfter: number) => {
      if (!rivalVendor) return;
      if (rivalOfferPrice !== null && rivalOfferPrice >= askAfter) {
        setRivalOfferPrice(null);
        return;
      }
      if (rivalOfferPrice === null && (nextRound >= 2 || patience <= 3)) {
        const steal = Math.max(15, Math.min(askAfter - 10, Math.round((askAfter * 0.78) / 5) * 5));
        if (steal < askAfter - 5 && steal >= 15) {
          onCallBackSound();
          setRivalOfferPrice(steal);
        }
      }
    };

    if (bid >= effectiveFloor) {
      const gap = currentAsk - bid;
      if (gap <= 20) {
        const deal = lowerAskTo(bid);
        setAcceptedPrice(deal);
        setCurrentAsk(deal);
        setOffer(deal);
        setVendorLine(vendor.acceptLine);
        setMood('happy');
      } else {
        const proposed = Math.max(effectiveFloor, (bid + currentAsk * 0.85) / 1.85);
        const counter = Math.min(currentAsk - 5 >= effectiveFloor ? currentAsk - 5 : currentAsk, lowerAskTo(proposed));
        setCurrentAsk(counter);
        setOffer((prev) => Math.min(prev, counter));
        setPatience((p) => Math.max(1, p - 1));
        setVendorLine(`${vendor.flatterLine} (Counter: ₹${counter})`);
        setMood('firm');
        maybeTriggerRival(counter);
      }
      return;
    }

    // Bid is super aggressive — vendor still chips the price down a little while complaining!
    onRejectSound();
    const nextPatience = Math.max(0, patience - 1);
    setPatience(nextPatience);
    const chipped = lowerAskTo(Math.max(effectiveFloor, currentAsk - 15));
    setCurrentAsk(chipped);
    setOffer((prev) => Math.min(prev, chipped));

    if (nextPatience === 0) {
      setVendorLine(`${vendor.angryLine} (Try walking away to test my heart! ₹${chipped})`);
      setMood('angry');
    } else {
      setVendorLine(`${vendor.firmLine} (Dropped to ₹${chipped})`);
      setMood('firm');
    }
    maybeTriggerRival(chipped);
  };

  const handleRivalStallTactic = () => {
    if (usedRivalTactic || acceptedPrice !== null) return;
    onClickSound();
    setUsedRivalTactic(true);
    setCalledBack(false);
    const drop = lowerAskTo(Math.max(rockBottom, currentAsk * 0.84));
    setCurrentAsk(drop);
    setOffer((prev) => Math.min(prev, drop));
    if (rivalOfferPrice !== null && rivalOfferPrice >= drop) setRivalOfferPrice(null);
    setVendorLine(`Arre Bhen ji, woh pados wala purana maal bech raha hai! Mera dekho — ab ₹${drop} le lo!`);
    setMood('firm');
  };

  const handleRegularCustomerTactic = () => {
    if (usedRegularTactic || acceptedPrice !== null) return;
    onClickSound();
    setUsedRegularTactic(true);
    setCalledBack(false);
    setPatience((p) => Math.min(5, p + 2));
    const drop = lowerAskTo(Math.max(rockBottom, currentAsk - 20));
    setCurrentAsk(drop);
    setOffer((prev) => Math.min(prev, drop));
    if (rivalOfferPrice !== null && rivalOfferPrice >= drop) setRivalOfferPrice(null);
    setVendorLine(`Aap toh ghar jaisi customer ho Bhen ji! Patience badh gaya aur rate bhi: ₹${drop}!`);
    setMood('happy');
  };

  const handleWalkAwayAttempt = () => {
    // If vendor already accepted or Mummy already triggered both dramatic callbacks, let her leave
    if (acceptedPrice !== null || walkAwayCount >= 2) {
      onWalkAway(vendor, currentAsk);
      return;
    }

    onCallBackSound();
    const nextCount = walkAwayCount + 1;
    setWalkAwayCount(nextCount);
    setCalledBack(true);
    setMood('callback');

    if (nextCount === 1) {
      const targetDrop = Math.max(rockBottom, Math.min(currentAsk - 20, baseFloor * 0.9));
      const newPrice = lowerAskTo(targetDrop);
      setCurrentAsk(newPrice);
      setOffer(newPrice);
      setPatience((p) => Math.max(2, p));
      if (rivalOfferPrice !== null && rivalOfferPrice >= newPrice) setRivalOfferPrice(null);
      const line = WALK_AWAY_LINES_1[Math.floor(vendor.z) % WALK_AWAY_LINES_1.length];
      setVendorLine(`${line} (₹${newPrice}!)`);
    } else {
      // Second walk-away bluff triggers the secret rock-bottom wholesale deal!
      const finalLow = lowerAskTo(Math.min(currentAsk - 10, rockBottom));
      setCurrentAsk(finalLow);
      setOffer(finalLow);
      setAcceptedPrice(finalLow);
      setRivalOfferPrice(null);
      const line = WALK_AWAY_LINES_2[Math.floor(vendor.z) % WALK_AWAY_LINES_2.length];
      setVendorLine(`${line} (Final: ₹${finalLow}!)`);
    }
  };

  const finalDealPrice = acceptedPrice ?? currentAsk;
  const savings = Math.max(0, vendor.basePrice - finalDealPrice);
  const discountPct = Math.round((savings / vendor.basePrice) * 100);

  return (
    <div
      className="safe-sides safe-bottom fixed inset-x-0 bottom-0 z-30 flex items-end justify-center p-2 sm:p-3"
      style={{ background: 'linear-gradient(to top, rgba(10, 14, 24, 0.85) 0%, rgba(10, 14, 24, 0.25) 65%, transparent 100%)' }}
      role="dialog"
      aria-modal="true"
      aria-label={`Bargain with ${vendor.name}`}
    >
      <div className="w-full max-w-5xl rounded-2xl border border-amber-200/30 bg-[#1b2232]/96 p-3 text-slate-100 shadow-2xl sm:p-4">
        {/* Horizontal 3-column layout so the 3D market stays open above even on horizontal phones */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-center sm:gap-3">
          {/* Column 1: Vendor Identity & Speech */}
          <div className="flex flex-col gap-1.5 sm:col-span-4 sm:border-r sm:border-white/10 sm:pr-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-xl">
                  {vendor.emoji}
                </span>
                <div className="min-w-0">
                  <h2 className="truncate font-[var(--font-display)] text-lg font-bold leading-tight text-white">
                    {vendor.name}
                  </h2>
                  <p className="truncate text-xs text-slate-300 tabular-nums">
                    {vendor.item} · {vendor.quantity} · Ask ₹{vendor.basePrice}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleWalkAwayAttempt}
                aria-label="Walk away"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition hover:bg-white/15 md:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              className={`rounded-xl border px-3 py-2 text-xs leading-relaxed sm:text-sm ${
                mood === 'callback'
                  ? 'border-amber-300/70 bg-amber-500/20 text-amber-50 font-medium'
                  : mood === 'happy'
                  ? 'border-emerald-400/45 bg-emerald-950/55 text-emerald-100'
                  : mood === 'angry'
                  ? 'border-rose-400/45 bg-rose-950/55 text-rose-100'
                  : 'border-white/15 bg-slate-900/70 text-amber-50'
              }`}
            >
              {calledBack && (
                <div className="mb-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-300">
                  {vendor.name} calls from behind!
                </div>
              )}
              “{vendorLine}”
            </div>

            {rivalVendor && rivalOfferPrice !== null && rivalOfferPrice < currentAsk && acceptedPrice === null && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-300/60 bg-sky-900/55 px-2.5 py-2 text-[11px] text-sky-50">
                <div className="min-w-0 leading-snug">
                  <strong className="text-amber-300">{rivalVendor.emoji} {rivalVendor.name} calls out:</strong>{' '}
                  “Chhodo isko Bhen ji! Mere paas <span className="font-mono font-bold text-emerald-300 tabular-nums">₹{rivalOfferPrice}</span>!”
                </div>
                <button
                  type="button"
                  disabled={!canAfford(rivalOfferPrice)}
                  onClick={() => onRivalSteal(vendor, rivalVendor, rivalOfferPrice)}
                  className="shrink-0 whitespace-nowrap rounded-lg bg-sky-400 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-950 transition hover:bg-sky-300 active:scale-95 tabular-nums disabled:bg-slate-600 disabled:text-slate-300"
                >
                  Buy ₹{rivalOfferPrice}
                </button>
              </div>
            )}
          </div>

          {/* Column 2: Offer Slider, Quick % Chips & Mummy Tactics */}
          <div className="flex flex-col gap-1.5 sm:col-span-5 sm:border-r sm:border-white/10 sm:pr-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span>Patience:</span>
                <span className="flex gap-1" aria-label={`Patience ${patience} of 5`}>
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <span
                      key={idx}
                      className={`h-2.5 w-3.5 rounded-sm ${idx < patience ? 'bg-amber-400' : 'bg-slate-700'}`}
                    />
                  ))}
                </span>
              </div>
              <div className="text-xs font-semibold text-white tabular-nums">
                Offer:{' '}
                <span className="font-mono text-base text-amber-300">₹{offer}</span>
              </div>
            </div>

            {acceptedPrice === null ? (
              <>
                <input
                  id="mummy-offer-slider"
                  type="range"
                  min={sliderMin}
                  max={sliderMax}
                  step={5}
                  value={Math.min(offer, sliderMax)}
                  onChange={(e) => setOffer(Number(e.target.value))}
                  className="bargain-slider w-full"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  {quickOffers.map((q) => {
                    const overAsk = q.val > currentAsk;
                    return (
                      <button
                        key={q.label}
                        type="button"
                        disabled={overAsk}
                        onClick={() => {
                          onClickSound();
                          setOffer(Math.min(q.val, sliderMax));
                        }}
                        className={`flex-1 min-w-[70px] whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs font-medium transition tabular-nums ${
                          overAsk
                            ? 'cursor-not-allowed border-white/5 bg-white/5 text-slate-500'
                            : 'border-white/15 bg-white/5 text-slate-100 hover:bg-white/15'
                        }`}
                      >
                        {q.label} · ₹{q.val}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={usedRivalTactic}
                    onClick={handleRivalStallTactic}
                    className={`flex-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      usedRivalTactic
                        ? 'cursor-not-allowed border-white/10 bg-white/5 text-slate-500'
                        : 'border-sky-300/35 bg-sky-500/15 text-sky-100 hover:bg-sky-500/25'
                    }`}
                  >
                    “Next stall is cheaper!”
                  </button>
                  <button
                    type="button"
                    disabled={usedRegularTactic}
                    onClick={handleRegularCustomerTactic}
                    className={`flex-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      usedRegularTactic
                        ? 'cursor-not-allowed border-white/10 bg-white/5 text-slate-500'
                        : 'border-emerald-300/35 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
                    }`}
                  >
                    “I’m a regular customer!”
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/40 px-4 py-3 text-center text-sm font-medium text-emerald-100">
                Deal locked at <strong className="font-mono text-base text-amber-300 tabular-nums">₹{acceptedPrice}</strong>
                {savings > 0 && (
                  <span className="ml-2 text-emerald-300 tabular-nums">({discountPct}% off!)</span>
                )}
              </div>
            )}
          </div>

          {/* Column 3: Price Readout & Horizontal Actions */}
          <div className="flex flex-col gap-1.5 sm:col-span-3">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400">Deal Price</div>
                <div className="font-mono text-2xl font-bold leading-tight text-amber-300 tabular-nums">
                  ₹{finalDealPrice}
                </div>
              </div>
              <div className="text-right text-xs tabular-nums">
                {savings > 0 && (
                  <div className="font-semibold text-emerald-300">Save ₹{savings} ({discountPct}%)</div>
                )}
                <div className="text-slate-400">Purse: ₹{cash.toLocaleString('en-IN')}</div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {acceptedPrice === null && (
                <button
                  type="button"
                  onClick={() => applyOffer(offer)}
                  className="flex-1 min-h-[40px] whitespace-nowrap rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400 active:scale-[0.98]"
                >
                  Offer ₹{offer}
                </button>
              )}
              <button
                type="button"
                disabled={!canAfford(finalDealPrice)}
                onClick={() => onBuy(vendor, finalDealPrice)}
                className={`flex-1 min-h-[40px] whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold transition active:scale-[0.98] tabular-nums ${
                  canAfford(finalDealPrice)
                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                    : 'cursor-not-allowed bg-slate-700 text-slate-400'
                }`}
              >
                Buy ₹{finalDealPrice}
              </button>
            </div>

            <button
              type="button"
              onClick={handleWalkAwayAttempt}
              className="min-h-[34px] w-full whitespace-nowrap rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-rose-500/20 hover:border-rose-300/40 hover:text-rose-100"
            >
              {acceptedPrice !== null
                ? 'Leave Stall'
                : walkAwayCount === 0
                ? 'Walk Away (Bluff!)'
                : walkAwayCount === 1
                ? 'Still Walk Away!'
                : 'Actually Walk Away'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
