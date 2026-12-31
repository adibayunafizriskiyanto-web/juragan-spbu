import { useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Cloud,
  CloudLightning,
  CloudRain,
  Eye,
  FastForward,
  Fuel,
  Monitor,
  Package,
  Pause,
  Sun,
  Trash2,
  Truck,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { formatLiter, formatRupiah, formatRupiahShort, FUEL_ORDER, FUEL_SPECS, POM_TIER_INFO } from '../game/storage';
import { HudSnapshot } from '../game/types';

interface HudOverlayProps {
  snap: HudSnapshot;
  onToggleCamera: () => void;
  onCycleSpeed: () => void;
  onToggleMute: () => void;
  onOpenComputer: (tab?: 'overview' | 'stock') => void;
  onPause: () => void;
  onInteract: () => void;
  onJoystick: (x: number, y: number) => void;
}

export function HudOverlay({
  snap,
  onToggleCamera,
  onCycleSpeed,
  onToggleMute,
  onOpenComputer,
  onPause,
  onInteract,
  onJoystick,
}: HudOverlayProps) {
  const [dockOpen, setDockOpen] = useState(true);
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyActiveId = useRef<number | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    onJoystick(dx / maxR, dy / maxR);
  };

  const resetJoystick = () => {
    joyActiveId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    onJoystick(0, 0);
  };

  const WeatherIcon =
    snap.weather === 'cerah'
      ? Sun
      : snap.weather === 'mendung'
      ? Cloud
      : snap.weather === 'hujan'
      ? CloudRain
      : CloudLightning;

  const weatherLabel =
    snap.weather === 'cerah'
      ? 'Cerah'
      : snap.weather === 'mendung'
      ? 'Mendung'
      : snap.weather === 'hujan'
      ? 'Hujan'
      : 'Badai';

  const hasLowFuel = snap.lowFuelAlerts.length > 0 || snap.emptyFuelAlerts.length > 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-4">
      {/* Floating world-projected payment/liter callouts */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {snap.callouts.map((c) => (
          <div
            key={c.id}
            style={{
              transform: `translate(${c.x}px, ${c.y}px) translate(-50%, -100%)`,
              opacity: c.opacity,
            }}
            className="absolute top-0 left-0 text-center"
          >
            <div
              className={`font-mono-num text-sm font-bold drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] sm:text-base ${
                c.tone === 'qris'
                  ? 'text-sky-300'
                  : c.tone === 'cash'
                  ? 'text-emerald-300'
                  : c.tone === 'fuel'
                  ? 'text-amber-300'
                  : 'text-rose-400'
              }`}
            >
              {c.text}
            </div>
            {c.subtext && (
              <div className="text-[11px] font-semibold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                {c.subtext}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Top Perimeter Bar (low height, solid rgba without backdrop-blur) */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left: Cash, Level, Time/Weather + First-time cleanup checklist */}
        <div className="flex flex-col items-start gap-2">
          <div
            className="pointer-events-auto rounded-md border border-slate-700/80 px-3 py-2 text-slate-100 shadow-lg"
            style={{ backgroundColor: 'rgba(10, 18, 34, 0.88)' }}
          >
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono-num text-base font-bold text-emerald-400 sm:text-lg">
                {formatRupiah(snap.cash)}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-300 sm:text-xs">
              <span className="font-semibold text-white">
                {POM_TIER_INFO[snap.pomTier].name}
              </span>
              <span className="text-[10px] font-medium text-sky-300">
                ({POM_TIER_INFO[snap.pomTier].buyers})
              </span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-mono-num font-semibold text-amber-300">
                Trust Lv.{snap.level}
              </span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-mono-num text-amber-200">★ {snap.reputation.toFixed(1)}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>
                {snap.dayName}, Hari {snap.dayNumber}
              </span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-mono-num text-sky-300">
                {snap.timeText} {snap.timePeriod}
              </span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="inline-flex items-center gap-1 text-slate-200">
                <WeatherIcon className="h-3.5 w-3.5 text-amber-300" />
                {weatherLabel}
              </span>
            </div>
          </div>

          {!snap.onboardingDone && (
            <div
              className="pointer-events-auto w-[min(78vw,270px)] rounded-md border border-amber-500/60 px-3 py-2 text-xs text-slate-100 shadow-lg"
              style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
            >
              <div className="mb-1.5 font-display text-[11px] font-bold tracking-wide text-amber-300 uppercase">
                Persiapan Buka SPBU
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  {snap.cleanedBoxCount >= snap.totalBoxCount ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-amber-300" />
                  )}
                  <span
                    className={`flex-1 ${
                      snap.cleanedBoxCount >= snap.totalBoxCount ? 'text-slate-400 line-through' : 'text-slate-100'
                    }`}
                  >
                    Buang kotak berserakan
                  </span>
                  <span className="font-mono-num text-[11px] font-bold text-amber-300">
                    {snap.cleanedBoxCount}/{snap.totalBoxCount}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {snap.dispenserRepaired ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-rose-400" />
                  )}
                  <span
                    className={`flex-1 ${snap.dispenserRepaired ? 'text-slate-400 line-through' : 'text-slate-100'}`}
                  >
                    Perbaiki Dispenser #1
                  </span>
                  <span className="rounded bg-emerald-600/25 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    Gratis
                  </span>
                </div>
                {snap.isHoldingBox && (
                  <div className="border-t border-slate-700/80 pt-1 text-[11px] font-semibold text-amber-300">
                    Bawa kotak ke Tempat Sampah hijau →
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Top-Right: Compact action controls */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => onOpenComputer('overview')}
            className="flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-md border border-red-500/60 bg-[#e11d2a] px-3 py-2 text-xs font-bold text-white shadow-md transition-colors hover:bg-[#c81823]"
            title="Komputer Manajemen"
          >
            <Monitor className="h-4 w-4" />
            <span className="hidden sm:inline">Komputer</span>
          </button>

          <button
            type="button"
            onClick={onToggleCamera}
            className="flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-md border border-slate-700/80 px-2.5 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-800"
            style={{ backgroundColor: 'rgba(10, 18, 34, 0.88)' }}
            title="Ganti Kamera (C)"
          >
            <Eye className="h-4 w-4 text-sky-300" />
            <span className="hidden md:inline">
              {snap.cameraMode === 'first_person' ? 'FP' : 'TP'}
            </span>
          </button>

          <button
            type="button"
            onClick={onCycleSpeed}
            className="flex min-h-[42px] cursor-pointer items-center gap-1 rounded-md border border-slate-700/80 px-2.5 py-2 font-mono-num text-xs font-bold text-amber-300 transition-colors hover:bg-slate-800"
            style={{ backgroundColor: 'rgba(10, 18, 34, 0.88)' }}
            title="Kecepatan Waktu"
          >
            <FastForward className="h-3.5 w-3.5" />
            {snap.timeSpeed}x
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="flex min-h-[42px] min-w-[42px] cursor-pointer items-center justify-center rounded-md border border-slate-700/80 text-slate-100 transition-colors hover:bg-slate-800"
            style={{ backgroundColor: 'rgba(10, 18, 34, 0.88)' }}
            title={snap.muted ? 'Nyalakan Suara' : 'Bisukan'}
          >
            {snap.muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-emerald-300" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            className="flex min-h-[42px] min-w-[42px] cursor-pointer items-center justify-center rounded-md border border-slate-700/80 text-slate-100 transition-colors hover:bg-slate-800"
            style={{ backgroundColor: 'rgba(10, 18, 34, 0.88)' }}
            title="Jeda (Esc)"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Subtle Toast Stack (top-center, non-blocking) */}
      <div className="pointer-events-none fixed top-20 left-1/2 z-20 flex w-[min(92vw,420px)] -translate-x-1/2 flex-col items-center gap-1.5">
        {snap.vehicleStatus.truckActive && snap.vehicleStatus.truckStateLabel && (
          <div
            className="flex items-center gap-2 rounded-md border border-amber-400/60 px-3 py-1.5 text-xs font-semibold text-amber-200 shadow"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
          >
            <Truck className="h-4 w-4 text-amber-300" />
            <span>{snap.vehicleStatus.truckStateLabel}</span>
          </div>
        )}
        {snap.toasts.map((t) => (
          <div
            key={t.id}
            className={`w-full rounded-md border px-3 py-2 text-center shadow-lg ${
              t.tone === 'error'
                ? 'border-rose-500/80 text-rose-100'
                : t.tone === 'warning'
                ? 'border-amber-500/80 text-amber-100'
                : t.tone === 'success'
                ? 'border-emerald-500/80 text-emerald-100'
                : 'border-sky-500/70 text-slate-100'
            }`}
            style={{ backgroundColor: 'rgba(10, 18, 34, 0.92)' }}
          >
            <div className="text-xs font-semibold">{t.text}</div>
            {t.subtext && <div className="text-[11px] text-slate-300">{t.subtext}</div>}
          </div>
        ))}
      </div>

      {/* Bottom Area: Mobile Touch Joystick + Contextual Action + Collapsible Tank Dock */}
      <div className="relative flex items-end justify-between gap-2">
        {/* Left bottom: Touch-friendly virtual joystick (visible on touch/mobile & small screens) */}
        <div
          ref={joyBaseRef}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            joyActiveId.current = e.pointerId;
            updateJoystick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (joyActiveId.current === e.pointerId) {
              e.stopPropagation();
              updateJoystick(e.clientX, e.clientY);
            }
          }}
          onPointerUp={(e) => {
            if (joyActiveId.current === e.pointerId) {
              e.stopPropagation();
              resetJoystick();
            }
          }}
          onPointerCancel={resetJoystick}
          className="pointer-events-auto relative flex h-24 w-24 shrink-0 touch-none items-center justify-center rounded-full border border-slate-400/40 sm:h-28 sm:w-28 lg:opacity-65 lg:hover:opacity-100"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.58)' }}
          aria-label="Joystick Gerak"
        >
          <div className="h-10 w-10 rounded-full border border-slate-300/30" />
          <div
            className="pointer-events-none absolute h-10 w-10 rounded-full border border-white/70 bg-white/30 shadow sm:h-11 sm:w-11"
            style={{
              transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
            }}
          />
        </div>

        {/* Center bottom: Contextual interaction prompt + collapsible fuel stock dock */}
        <div className="pointer-events-auto flex max-w-[min(540px,70vw)] flex-col items-center gap-2">
          {snap.activePrompt && (
            <button
              type="button"
              onClick={onInteract}
              className="relative flex min-h-[46px] cursor-pointer items-center gap-3 overflow-hidden rounded-md border border-sky-400/70 px-4 py-2 text-left text-white shadow-xl transition-transform active:scale-[0.98]"
              style={{ backgroundColor: 'rgba(12, 24, 48, 0.94)' }}
            >
              {snap.activePrompt.kind === 'trash_box' ? (
                <Package className="h-5 w-5 shrink-0 text-amber-300" />
              ) : snap.activePrompt.kind === 'trash_bin' ? (
                <Trash2 className="h-5 w-5 shrink-0 text-emerald-400" />
              ) : snap.activePrompt.kind === 'repair_dispenser' ? (
                <Wrench className="h-5 w-5 shrink-0 text-sky-300" />
              ) : (
                <Fuel className="h-5 w-5 shrink-0 text-amber-300" />
              )}
              <div className="min-w-0">
                <div className="truncate text-xs font-bold sm:text-sm">{snap.activePrompt.label}</div>
                <div className="truncate text-[11px] text-slate-300">{snap.activePrompt.sublabel}</div>
              </div>
              <span className="shrink-0 rounded bg-[#e11d2a] px-2.5 py-1 text-[11px] font-bold text-white">
                {snap.activePrompt.actionText}
              </span>
              {typeof snap.activePrompt.progress === 'number' && snap.activePrompt.progress > 0 && (
                <div className="absolute right-0 bottom-0 left-0 h-1 bg-slate-800">
                  <div
                    className="h-full bg-emerald-400 transition-[width] duration-75"
                    style={{ width: `${Math.min(100, Math.round(snap.activePrompt.progress * 100))}%` }}
                  />
                </div>
              )}
            </button>
          )}

          {/* Collapsible Fuel Tank Dock */}
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              className="flex cursor-pointer items-center gap-1 rounded-t-md border border-b-0 border-slate-700/80 px-3 py-0.5 text-[11px] font-medium text-slate-300 hover:text-white"
              style={{ backgroundColor: 'rgba(10, 18, 34, 0.9)' }}
            >
              {hasLowFuel && <span className="font-bold text-rose-400">Stok Menipis ·</span>}
              <span>Tangki BBM</span>
              {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            </button>

            {dockOpen && (
              <div
                onClick={() => onOpenComputer('stock')}
                className="flex cursor-pointer flex-wrap items-center justify-center gap-x-4 gap-y-1.5 rounded-md rounded-t-none border border-slate-700/80 px-3.5 py-2 shadow-lg hover:border-slate-500"
                style={{ backgroundColor: 'rgba(10, 18, 34, 0.9)' }}
                title="Klik untuk buka stok & pesan truk BBM"
              >
                {FUEL_ORDER.map((id) => {
                  const spec = FUEL_SPECS[id];
                  const t = snap.tanks[id];
                  const pct = Math.round((t.stock / Math.max(1, t.capacity)) * 100);
                  const low = pct <= 20;
                  return (
                    <div key={id} className="min-w-[92px] sm:min-w-[116px]">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-200">{spec.shortLabel === 'DX' ? 'Dex' : spec.label}</span>
                        <span
                          className={`font-mono-num font-bold ${
                            t.stock <= 0.5 ? 'text-rose-400' : low ? 'text-amber-300' : 'text-slate-300'
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>
                      <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                        <div
                          className="h-full transition-[width] duration-200"
                          style={{
                            width: `${Math.max(0, Math.min(100, pct))}%`,
                            backgroundColor: low ? '#ef4444' : spec.color,
                          }}
                        />
                      </div>
                      <div className="mt-0.5 font-mono-num text-[10px] text-slate-400">
                        {formatLiter(t.stock)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right bottom: Compact mobile action button & daily stats summary */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div
            className="hidden rounded-md border border-slate-700/80 px-2.5 py-1.5 text-right text-[11px] sm:block"
            style={{ backgroundColor: 'rgba(10, 18, 34, 0.85)' }}
          >
            <div className="text-slate-400">Omzet Hari Ini</div>
            <div className="font-mono-num font-bold text-emerald-300">
              {formatRupiahShort(
                snap.todayStats.fuelRevenue +
                  snap.todayStats.alfaminoRevenue +
                  snap.todayStats.carWashRevenue,
              )}
            </div>
            <div className="text-[10px] text-slate-400">
              {snap.todayStats.customersServed} dilayani · {snap.vehicleStatus.waitingCount} antre
            </div>
          </div>

          <button
            type="button"
            onClick={() => (snap.activePrompt ? onInteract() : onOpenComputer('stock'))}
            className="flex h-14 w-14 shrink-0 cursor-pointer flex-col items-center justify-center rounded-full border border-white/40 bg-[#e11d2a] text-[10px] font-bold text-white shadow-lg transition-transform active:scale-95 sm:hidden"
          >
            {snap.activePrompt?.kind === 'trash_box' ? (
              <Package className="mb-0.5 h-5 w-5" />
            ) : snap.activePrompt?.kind === 'trash_bin' ? (
              <Trash2 className="mb-0.5 h-5 w-5" />
            ) : snap.activePrompt?.kind === 'repair_dispenser' ? (
              <Wrench className="mb-0.5 h-5 w-5" />
            ) : (
              <Fuel className="mb-0.5 h-5 w-5" />
            )}
            {snap.activePrompt ? 'Aksi' : 'Stok'}
          </button>
        </div>
      </div>
    </div>
  );
}
