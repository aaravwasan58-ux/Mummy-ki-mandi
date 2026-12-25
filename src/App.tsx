/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, RotateCw } from 'lucide-react';
import { BargainModal } from './components/BargainModal';
import { CookingModal } from './components/CookingModal';
import { EnterPage } from './components/EnterPage';
import { HomeBookingBar } from './components/HomeBookingBar';
import { ListModal } from './components/ListModal';
import { RideBar } from './components/RideBar';
import { VictoryBanner } from './components/VictoryBanner';
import { VirtualJoystick } from './components/VirtualJoystick';
import { MandiEngine } from './game/MandiEngine';
import {
  HudSnapshot,
  PurchasedItem,
  TIME_LABELS,
  VendorConfig,
  WEATHER_LABELS,
} from './game/types';
import { STARTING_CASH, VENDORS } from './game/vendors';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  cash: STARTING_CASH,
  boughtCount: 0,
  totalVendors: VENDORS.length,
  timeMode: 'auto',
  weatherMode: 'auto',
  thirdPerson: false,
  muted: false,
  nearVendorId: null,
  nearVendorName: null,
  nearVendorItem: null,
  nearVendorEmoji: null,
  nearVendorBought: false,
  drivingVehicleType: null,
  nearVehicleType: null,
  hint: 'Drag to look • WASD / Stick to move • F to drive vehicles',
  speedKmh: 0,
  chatter: null,
  activePeriodLabel: 'Morning',
  activeWeatherLabel: 'Sunny',
  rideProgress: 0,
  rideVehicleLabel: 'Auto-Rickshaw',
  rideFare: 0,
  zoneLabel: 'Home Street',
};

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MandiEngine | null>(null);
  const flashTimeoutRef = useRef<number | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [flashOn, setFlashOn] = useState(false);
  const [activeVendor, setActiveVendor] = useState<VendorConfig | null>(null);
  const [listMode, setListMode] = useState<'list' | 'thaila' | null>(null);
  const [purchases, setPurchases] = useState<Record<string, PurchasedItem>>({});
  const [vendorOffers, setVendorOffers] = useState<Record<string, number>>({});
  const [showControls, setShowControls] = useState(true);
  const [victoryDismissed, setVictoryDismissed] = useState(false);
  const [rotateDismissed, setRotateDismissed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const anyModalOpen = activeVendor !== null || listMode !== null;
  const allBought = Object.keys(purchases).length === VENDORS.length;
  const showVictory = allBought && !victoryDismissed && !anyModalOpen && hud.phase !== 'cook';

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new MandiEngine(el, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onTalk: (vendor) => setActiveVendor(vendor),
      onLightningFlash: () => {
        setFlashOn(true);
        if (flashTimeoutRef.current) window.clearTimeout(flashTimeoutRef.current);
        flashTimeoutRef.current = window.setTimeout(() => setFlashOn(false), 110);
      },
    });
    engineRef.current = engine;

    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);

    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      if (flashTimeoutRef.current) window.clearTimeout(flashTimeoutRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const toggleLandscapeFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        if (orientation && typeof orientation.lock === 'function') {
          await orientation.lock('landscape').catch(() => {});
        }
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser/iframe may block fullscreen or orientation lock — silently ignore
    }
  };

  useEffect(() => {
    engineRef.current?.setModalOpen(anyModalOpen || showVictory);
  }, [anyModalOpen, showVictory]);

  const handleBuy = (vendor: VendorConfig, price: number, boughtFromName?: string) => {
    setPurchases((prev) => ({
      ...prev,
      [vendor.id]: {
        vendorId: vendor.id,
        item: vendor.item,
        emoji: vendor.emoji,
        paid: price,
        basePrice: vendor.basePrice,
        boughtFromName,
      },
    }));
    engineRef.current?.applyPurchase(vendor.id, price);
    setActiveVendor(null);
  };

  const handleRivalSteal = (stubborn: VendorConfig, rival: VendorConfig, price: number) => {
    setPurchases((prev) => ({
      ...prev,
      [stubborn.id]: {
        vendorId: stubborn.id,
        item: stubborn.item,
        emoji: stubborn.emoji,
        paid: price,
        basePrice: stubborn.basePrice,
        boughtFromName: rival.name,
      },
    }));
    engineRef.current?.applyPurchase(stubborn.id, price);
    engineRef.current?.announceRivalSteal(stubborn, rival, price);
    setActiveVendor(null);
  };

  const pickRivalVendor = (vendor: VendorConfig | null): VendorConfig | undefined => {
    if (!vendor) return undefined;
    const candidates = VENDORS.filter((v) => v.id !== vendor.id);
    candidates.sort(
      (a, b) =>
        Math.hypot(a.x - vendor.x, a.z - vendor.z) -
        Math.hypot(b.x - vendor.x, b.z - vendor.z)
    );
    return candidates[0];
  };

  const handlePlayAgain = () => {
    setPurchases({});
    setVendorOffers({});
    setVictoryDismissed(false);
    setActiveVendor(null);
    setListMode(null);
    engineRef.current?.resetGame();
  };

  const handleWalkAway = (vendor: VendorConfig, lastPrice: number) => {
    const sweetPrice = Math.max(15, Math.min(lastPrice, Math.round((vendor.minPrice * 0.72) / 5) * 5));
    const finalShout = lastPrice > sweetPrice ? Math.max(sweetPrice, lastPrice - 15) : lastPrice;
    setVendorOffers((prev) => ({ ...prev, [vendor.id]: finalShout }));
    setActiveVendor(null);
    engineRef.current?.announceWalkAway(vendor, finalShout);
  };

  const timeIcon =
    hud.activePeriodLabel === 'Night'
      ? '🌙'
      : hud.activePeriodLabel === 'Sunset'
      ? '🌇'
      : hud.activePeriodLabel === 'Afternoon'
      ? '☀️'
      : '🌅';

  const weatherIcon =
    hud.activeWeatherLabel === 'Storm'
      ? '⛈️'
      : hud.activeWeatherLabel === 'Rain'
      ? '🌧️'
      : hud.activeWeatherLabel === 'Hazy'
      ? '🌫️'
      : '☀️';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#1a2234]">
      {/* Dedicated Three.js mount container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Lightning flash overlay */}
      <div
        id="flash"
        className="pointer-events-none fixed inset-0 z-20 bg-[#eef6ff] transition-opacity duration-100 ease-out"
        style={{ opacity: flashOn ? 0.58 : 0 }}
      />

      {/* 1st-person center crosshair */}
      {hud.phase === 'play' && !hud.thirdPerson && !hud.drivingVehicleType && !anyModalOpen && !showVictory && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
          <div className="h-2.5 w-2.5 rounded-full border-2 border-white/85 bg-amber-300/60" />
        </div>
      )}

      {/* Top HUD Bar — single horizontal row with horizontal scroll fallback for narrow phones */}
      <header className="safe-top safe-sides pointer-events-none fixed left-0 right-0 top-0 z-10 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        {/* Left group: brand title + cash + environment toggles */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div className="hud-surface flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold tracking-tight whitespace-nowrap shrink-0 sm:h-10 sm:gap-2 sm:rounded-xl sm:px-3.5 sm:text-sm">
            <span aria-hidden="true">🛒</span>
            <span className="font-[var(--font-display)]">Mummy Ki Mandi</span>
            <span aria-hidden="true" className="text-white/30">·</span>
            <span id="cash" className="font-mono text-amber-300 tabular-nums">
              ₹{hud.cash.toLocaleString('en-IN')}
            </span>
          </div>

          <button
            id="timeBtn"
            type="button"
            onClick={() => engineRef.current?.cycleTime()}
            className="hud-surface hud-btn flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap shrink-0 sm:h-10 sm:gap-1.5 sm:rounded-xl sm:px-3 sm:text-xs"
          >
            <span aria-hidden="true">{timeIcon}</span>
            <span>{TIME_LABELS[hud.timeMode]}</span>
          </button>

          <button
            id="weatherBtn"
            type="button"
            onClick={() => engineRef.current?.cycleWeather()}
            className="hud-surface hud-btn flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap shrink-0 sm:h-10 sm:gap-1.5 sm:rounded-xl sm:px-3 sm:text-xs"
          >
            <span aria-hidden="true">{weatherIcon}</span>
            <span>{WEATHER_LABELS[hud.weatherMode]}</span>
          </button>
        </div>

        {/* Right group: view, bag, list, audio, landscape fullscreen */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            id="viewBtn"
            type="button"
            onClick={() => engineRef.current?.toggleView()}
            className="hud-surface hud-btn flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap shrink-0 sm:h-10 sm:gap-1.5 sm:rounded-xl sm:px-3 sm:text-xs"
          >
            <span aria-hidden="true">{hud.thirdPerson ? '🧍' : '👁️'}</span>
            <span>{hud.thirdPerson ? '3rd' : '1st'}</span>
          </button>

          <button
            id="thailaBtn"
            type="button"
            onClick={() => {
              engineRef.current?.audio.playClick();
              setListMode('thaila');
            }}
            className="hud-surface hud-btn flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap shrink-0 tabular-nums sm:h-10 sm:gap-1.5 sm:rounded-xl sm:px-3 sm:text-xs"
          >
            <span aria-hidden="true">🛍️</span>
            <span>{hud.boughtCount}/{hud.totalVendors}</span>
          </button>

          <button
            id="listBtn"
            type="button"
            onClick={() => {
              engineRef.current?.audio.playClick();
              setListMode('list');
            }}
            className="hud-surface hud-btn flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap shrink-0 tabular-nums sm:h-10 sm:gap-1.5 sm:rounded-xl sm:px-3 sm:text-xs"
          >
            <span aria-hidden="true">📋</span>
            <span>List</span>
          </button>

          <button
            id="muteBtn"
            type="button"
            onClick={() => engineRef.current?.toggleMute()}
            aria-label={hud.muted ? 'Unmute sound' : 'Mute sound'}
            className="hud-surface hud-btn flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap shrink-0 sm:h-10 sm:rounded-xl sm:px-3 sm:text-xs"
          >
            <span aria-hidden="true">{hud.muted ? '🔇' : '🔊'}</span>
          </button>

          <button
            type="button"
            onClick={toggleLandscapeFullscreen}
            aria-label="Toggle horizontal fullscreen"
            title="Fullscreen Landscape"
            className="hud-surface hud-btn flex h-8 w-8 items-center justify-center rounded-lg whitespace-nowrap shrink-0 sm:h-10 sm:w-10 sm:rounded-xl"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <Maximize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
          </button>
        </div>
      </header>

      {/* Compact Zone Quick-Jump Strip inside header when playing */}
      {hud.phase === 'play' && !anyModalOpen && !showVictory && (
        <div className="safe-sides pointer-events-none fixed left-0 top-10 z-10 flex items-center gap-1 sm:top-13">
          {(['home', 'mandi', 'kiryana'] as const).map((z) => {
            const label = z === 'home' ? 'Home' : z === 'mandi' ? 'Mandi' : 'Kiryana';
            const active =
              (z === 'home' && hud.zoneLabel === 'Home Street') ||
              (z === 'mandi' && hud.zoneLabel === 'Sabzi Mandi') ||
              (z === 'kiryana' && hud.zoneLabel === 'Kiryana Colony');
            return (
              <button
                key={z}
                type="button"
                onClick={() => engineRef.current?.goToZone(z)}
                className={`pointer-events-auto rounded-lg border px-2 py-1 text-[10px] font-bold transition whitespace-nowrap sm:px-2.5 sm:text-[11px] ${
                  active
                    ? 'border-amber-300/70 bg-amber-500 text-slate-950'
                    : 'border-white/15 bg-[#181c26]/80 text-slate-200 hover:bg-[#2a3142]'
                }`}
              >
                {label}
              </button>
            );
          })}
          {Object.keys(purchases).length > 0 && (
            <button
              type="button"
              onClick={() => {
                setVictoryDismissed(true);
                engineRef.current?.startCooking();
              }}
              className="pointer-events-auto rounded-lg border border-emerald-300/60 bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white shadow transition hover:bg-emerald-500 whitespace-nowrap sm:text-[11px]"
            >
              🍳 Cook Sabzi
            </button>
          )}
        </div>
      )}

      {/* Subtle dismissible rotate-phone suggestion shown only in narrow portrait mode */}
      {hud.phase !== 'title' && !rotateDismissed && !anyModalOpen && !showVictory && (
        <div className="rotate-prompt fixed inset-x-4 top-14 z-20 items-center justify-between gap-2 rounded-xl border border-amber-300/40 bg-[#181c26]/92 px-3 py-2 text-xs text-amber-100 shadow-lg">
          <div className="flex items-center gap-2">
            <RotateCw className="h-4 w-4 shrink-0 text-amber-300" />
            <span>Turn your phone horizontally for the best view!</span>
          </div>
          <button
            type="button"
            onClick={() => setRotateDismissed(true)}
            className="rounded-md bg-white/10 px-2 py-1 text-[11px] font-semibold text-white"
          >
            OK
          </button>
        </div>
      )}

      {/* Ambient vendor chatter line (top-center below header) */}
      {hud.chatter && !anyModalOpen && !showVictory && (
        <div className="pointer-events-none fixed left-1/2 top-11 z-10 max-w-[min(560px,90vw)] -translate-x-1/2 rounded-xl border border-amber-300/30 bg-[#181c26]/88 px-3.5 py-1.5 text-center text-[11px] font-medium text-amber-100 shadow-lg sm:top-14 sm:text-xs">
          {hud.chatter}
        </div>
      )}

      {/* Driving speedometer (appears only when inside a vehicle) */}
      {hud.drivingVehicleType && !anyModalOpen && (
        <div className="safe-sides pointer-events-none fixed right-2 top-11 z-10 rounded-xl border border-amber-300/35 bg-[#181c26]/88 px-3 py-1.5 text-right tabular-nums shadow-lg sm:top-14">
          <div className="text-[10px] font-medium uppercase tracking-wider text-slate-300">
            {hud.drivingVehicleType}
          </div>
          <div className="font-mono text-lg font-bold leading-none text-amber-300 sm:text-2xl">
            {hud.speedKmh} <span className="font-sans text-[10px] text-slate-300">km/h</span>
          </div>
        </div>
      )}

      {/* Bottom-left: Steering buttons (when driving) OR Virtual Joystick (when walking) */}
      {hud.phase === 'play' && !anyModalOpen && !showVictory && (
        <div className="safe-bottom safe-sides fixed bottom-0 left-0 z-10 flex items-end gap-2">
          {hud.drivingVehicleType ? (
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                aria-label="Steer Left"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.setDriveSteer(-1);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setDriveSteer(0);
                }}
                onPointerCancel={() => engineRef.current?.setDriveSteer(0)}
                className="hud-surface hud-btn flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-bold shadow-lg active:bg-amber-500 active:text-slate-950 sm:h-16 sm:w-16"
              >
                ◀
              </button>
              <button
                type="button"
                aria-label="Steer Right"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.setDriveSteer(1);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setDriveSteer(0);
                }}
                onPointerCancel={() => engineRef.current?.setDriveSteer(0)}
                className="hud-surface hud-btn flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-bold shadow-lg active:bg-amber-500 active:text-slate-950 sm:h-16 sm:w-16"
              >
                ▶
              </button>
            </div>
          ) : (
            <VirtualJoystick onChange={(x, y) => engineRef.current?.setJoystick(x, y)} />
          )}
        </div>
      )}

      {/* Bottom-right: Touch Gas & Brake/Reverse pedals when driving */}
      {hud.phase === 'play' && !anyModalOpen && !showVictory && hud.drivingVehicleType && (
        <div className="safe-bottom safe-sides pointer-events-auto fixed bottom-0 right-0 z-10 flex items-end gap-2">
          <button
            type="button"
            aria-label="Brake or Reverse"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              engineRef.current?.setDrivePedal(-1);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              engineRef.current?.setDrivePedal(0);
            }}
            onPointerCancel={() => engineRef.current?.setDrivePedal(0)}
            className="flex h-14 w-16 flex-col items-center justify-center rounded-2xl border-2 border-rose-300/60 bg-rose-700/90 text-[11px] font-bold text-white shadow-lg active:scale-95 active:bg-rose-600 sm:h-16 sm:w-20"
          >
            <span>REV</span>
            <span className="text-[10px] opacity-80">BRAKE</span>
          </button>
          <button
            type="button"
            aria-label="Accelerate Gas"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              engineRef.current?.setDrivePedal(1);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              engineRef.current?.setDrivePedal(0);
            }}
            onPointerCancel={() => engineRef.current?.setDrivePedal(0)}
            className="flex h-16 w-16 flex-col items-center justify-center rounded-2xl border-2 border-emerald-300/70 bg-emerald-600/95 text-xs font-extrabold text-white shadow-lg active:scale-95 active:bg-emerald-500 sm:h-20 sm:w-20"
          >
            <span>GAS</span>
            <span className="text-[10px] opacity-85">GO ▲</span>
          </button>
        </div>
      )}

      {/* Contextual action buttons & collapsible bottom hint dock */}
      {hud.phase === 'play' && !anyModalOpen && !showVictory && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-10 flex w-[min(640px,calc(100vw-140px))] -translate-x-1/2 flex-col items-center gap-2">
          {/* Dynamic action row: Face Stall / Talk / Drive / Horn */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {!hud.drivingVehicleType && hud.nearVendorId && !hud.nearVendorBought && (
              <button
                type="button"
                onClick={() => engineRef.current?.talk()}
                className="hud-btn flex h-11 items-center gap-2 rounded-xl border border-amber-200/50 bg-amber-500 px-5 text-sm font-bold text-slate-950 shadow-lg hover:bg-amber-400"
              >
                <span aria-hidden="true">{hud.nearVendorEmoji}</span>
                <span>Talk to {hud.nearVendorName} (E)</span>
              </button>
            )}

            {!hud.drivingVehicleType && hud.nearVendorId && (
              <button
                id="faceBtn"
                type="button"
                onClick={() => engineRef.current?.faceNearestStall()}
                className="hud-btn flex h-11 items-center gap-1.5 rounded-xl border border-emerald-300/40 bg-[#286247] px-4 text-xs font-bold text-white shadow-lg hover:bg-[#317958]"
              >
                <span aria-hidden="true">🎯</span>
                <span>Face Stall</span>
              </button>
            )}

            {(hud.drivingVehicleType || hud.nearVehicleType) && (
              <button
                id="driveBtn"
                type="button"
                onClick={() => engineRef.current?.toggleDrive()}
                className="hud-btn flex h-11 items-center gap-1.5 rounded-xl border border-orange-300/40 bg-[#c34c2d] px-4 text-xs font-bold text-white shadow-lg hover:bg-[#d65a38]"
              >
                <span aria-hidden="true">{hud.drivingVehicleType ? '🚪' : '🚗'}</span>
                <span>
                  {hud.drivingVehicleType ? 'Exit Vehicle (F)' : `Drive ${hud.nearVehicleType} (F)`}
                </span>
              </button>
            )}

            {hud.drivingVehicleType && (
              <button
                type="button"
                onClick={() => engineRef.current?.triggerHorn()}
                className="hud-surface hud-btn flex h-11 items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-amber-200 shadow-lg"
              >
                <span aria-hidden="true">📢</span>
                <span>Horn (H)</span>
              </button>
            )}
          </div>

          {/* Collapsible hint dock */}
          <div className="pointer-events-auto flex flex-col items-center">
            <button
              type="button"
              onClick={() => setShowControls((s) => !s)}
              className="mb-1 rounded-t-lg border border-b-0 border-white/15 bg-[#181c26]/80 px-3 py-0.5 text-[11px] font-medium text-slate-300 hover:text-white"
            >
              {showControls ? '▾ Hide Controls' : '▴ Show Controls'}
            </button>
            {showControls && (
              <div className="hud-surface rounded-xl px-4 py-2 text-center text-xs font-medium text-slate-100 shadow-lg">
                {hud.hint}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Enter / Title Page with fierce Mummy combat artwork */}
      {hud.phase === 'title' && (
        <EnterPage
          muted={hud.muted}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onPlay={() => engineRef.current?.enterHome()}
        />
      )}

      {/* Home ride-booking scene bar */}
      {hud.phase === 'home' && !anyModalOpen && (
        <HomeBookingBar
          cash={hud.cash}
          onSelectRide={(opt) => engineRef.current?.startRide(opt)}
        />
      )}

      {/* Live scenic ride progress bar with Skip & Pay option */}
      {hud.phase === 'ride' && (
        <RideBar
          vehicleLabel={hud.rideVehicleLabel}
          progress={hud.rideProgress}
          fare={hud.rideFare}
          onSkip={() => engineRef.current?.skipRide()}
        />
      )}

      {/* Home Kitchen Sabzi Cooking mini-game */}
      {hud.phase === 'cook' && !anyModalOpen && (
        <CookingModal
          purchases={purchases}
          onStageChange={(stage, stirBoost) => engineRef.current?.setCookStage(stage, stirBoost)}
          onSizzle={() => engineRef.current?.audio.playSizzle()}
          onStir={() => engineRef.current?.audio.playStir()}
          onSuccess={() => engineRef.current?.audio.playVictory()}
          onBackToMandi={() => engineRef.current?.exitCookingToMandi()}
          onNewTrip={handlePlayAgain}
        />
      )}

      {/* Bargaining modal */}
      {activeVendor && (
        <BargainModal
          vendor={activeVendor}
          rivalVendor={pickRivalVendor(activeVendor)}
          cash={hud.cash}
          rememberedPrice={vendorOffers[activeVendor.id]}
          onBuy={handleBuy}
          onRivalSteal={handleRivalSteal}
          onRejectSound={() => engineRef.current?.audio.playReject()}
          onCallBackSound={() => engineRef.current?.audio.playCallBack()}
          onClickSound={() => engineRef.current?.audio.playClick()}
          onWalkAway={handleWalkAway}
        />
      )}

      {/* Shopping list / Thaila modal */}
      {listMode && (
        <ListModal
          mode={listMode}
          vendors={VENDORS}
          purchases={purchases}
          cash={hud.cash}
          onClose={() => {
            engineRef.current?.audio.playClick();
            setListMode(null);
          }}
        />
      )}

      {/* Victory banner */}
      {showVictory && (
        <VictoryBanner
          purchases={purchases}
          cash={hud.cash}
          onCookHome={() => {
            setVictoryDismissed(true);
            engineRef.current?.startCooking();
          }}
          onPlayAgain={handlePlayAgain}
        />
      )}
    </div>
  );
}
