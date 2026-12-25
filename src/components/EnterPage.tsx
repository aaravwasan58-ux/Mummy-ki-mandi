import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';

interface EnterPageProps {
  muted: boolean;
  onToggleMute: () => void;
  onPlay: () => void;
}

export const EnterPage: React.FC<EnterPageProps> = ({ muted, onToggleMute, onPlay }) => {
  return (
    <div className="fixed inset-0 z-50 flex overflow-hidden bg-[#1a1410]">
      {/* Full-bleed horizontal key art of strict Mummy in belan + chappal combat stance */}
      <img
        src="/src/assets/images/strict_mummy_hero_1798226931221.jpg"
        alt="Strict Indian Mummy holding a belan rolling pin and red chappal slipper in combat mode inside a sunny sabzi mandi"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover object-[72%_28%]"
      />

      {/* Measured left-side scrim for crisp typography legibility */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(95deg, rgba(20, 14, 12, 0.9) 0%, rgba(20, 14, 12, 0.72) 40%, rgba(20, 14, 12, 0.16) 76%, rgba(20, 14, 12, 0.08) 100%)',
        }}
      />

      {/* Discreet top-right sound toggle */}
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={muted ? 'Unmute sound' : 'Mute sound'}
        className="safe-top safe-sides absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-[#181c26]/80 text-white transition hover:bg-[#2a3142]"
      >
        {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </button>

      {/* Left-aligned horizontal title & Play action */}
      <div className="safe-sides relative z-10 flex h-full w-full max-w-xl flex-col justify-center px-6 sm:px-12">
        <p className="text-xs font-semibold tracking-wide text-amber-300 sm:text-sm">
          Sabzi Mandi · Kiryana Colony · Auto Rides
        </p>
        <h1
          className="mt-1.5 font-[var(--font-display)] font-extrabold leading-[1.02] tracking-tight text-white"
          style={{ fontSize: 'clamp(2.2rem, 6vw, 4.4rem)' }}
        >
          Mummy Ki Mandi
        </h1>
        <p className="mt-3 max-w-md text-xs leading-relaxed text-amber-50/90 sm:text-base">
          Grab the thaila, book an auto from home, drive through the bazaar, and bargain hard at 14 stalls and kiryana shops!
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3 sm:mt-7">
          <button
            type="button"
            onClick={onPlay}
            className="min-h-[48px] rounded-2xl bg-amber-500 px-8 py-3 text-base font-extrabold text-slate-950 shadow-xl transition hover:bg-amber-400 active:scale-[0.97] sm:min-h-[54px] sm:px-10 sm:text-lg"
          >
            PLAY
          </button>
          <span className="text-[11px] font-medium text-amber-100/80 sm:text-xs">
            ₹2,600 purse · Best played horizontally
          </span>
        </div>
      </div>
    </div>
  );
};
