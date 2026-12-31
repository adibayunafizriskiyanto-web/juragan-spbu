import { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  DollarSign,
  Fuel,
  Target,
  TrendingUp,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  EMPLOYEE_ROLES,
  formatLiter,
  formatRupiah,
  FUEL_ORDER,
  FUEL_SPECS,
  MISSIONS,
  POM_TIER_INFO,
  SPBU_LEVELS,
  STRATEGY_MULTIPLIERS,
  UPGRADE_DEFS,
} from '../game/storage';
import { EmployeeRole, FuelType, HudSnapshot, PriceStrategy, UpgradeId } from '../game/types';

export type ComputerTab = 'overview' | 'stock' | 'pricing' | 'upgrades' | 'staff' | 'missions';

interface ComputerModalProps {
  snap: HudSnapshot;
  initialTab: ComputerTab;
  onClose: () => void;
  onOrderTruck: (fuel: FuelType, liters: number) => { ok: boolean; message: string };
  onSetStrategy: (strategy: PriceStrategy) => void;
  onAdjustPrice: (fuel: FuelType, price: number) => void;
  onBuyUpgrade: (id: UpgradeId) => { ok: boolean; message: string };
  onHireEmployee: (role: EmployeeRole) => { ok: boolean; message: string };
  onToggleShift: (id: string) => void;
  onFireEmployee: (id: string) => void;
  onClaimMission: (id: string) => void;
}

export function ComputerModal({
  snap,
  initialTab,
  onClose,
  onOrderTruck,
  onSetStrategy,
  onAdjustPrice,
  onBuyUpgrade,
  onHireEmployee,
  onToggleShift,
  onFireEmployee,
  onClaimMission,
}: ComputerModalProps) {
  const [tab, setTab] = useState<ComputerTab>(initialTab);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [selectedFuel, setSelectedFuel] = useState<FuelType>('pertalight');
  const [orderLiters, setOrderLiters] = useState<number>(8000);

  const showMsg = (res: { ok: boolean; message: string }) => {
    setFeedback({ ok: res.ok, text: res.message });
    window.setTimeout(() => setFeedback(null), 3500);
  };

  const todayIncome =
    snap.todayStats.fuelRevenue +
    snap.todayStats.alfaminoRevenue +
    snap.todayStats.carWashRevenue;
  const todayExpense =
    snap.todayStats.fuelCost +
    snap.todayStats.salaryCost +
    snap.todayStats.upgradeCost;
  const todayProfit = todayIncome - todayExpense;

  const nextLevel = SPBU_LEVELS.find((l) => l.level === snap.level + 1);
  const orderCost = Math.round(orderLiters * snap.buyPrices[selectedFuel]);
  const selectedTank = snap.tanks[selectedFuel];
  const spaceAvailable = Math.max(0, Math.round(selectedTank.capacity - selectedTank.stock));

  const tabs: { id: ComputerTab; label: string; icon: typeof Fuel }[] = [
    { id: 'overview', label: 'Keuangan', icon: DollarSign },
    { id: 'stock', label: 'Stok & Truk', icon: Truck },
    { id: 'pricing', label: 'Harga BBM', icon: TrendingUp },
    { id: 'upgrades', label: 'Upgrade', icon: Building2 },
    { id: 'staff', label: 'Karyawan', icon: Users },
    { id: 'missions', label: 'Misi', icon: Target },
  ];

  // Sparkline SVG points for daily price history
  const history = snap.priceHistory;
  const minP = Math.min(...history.map((h) => h.buyPrice)) - 400;
  const maxP = Math.max(...history.map((h) => h.marketPrice)) + 400;
  const span = Math.max(1000, maxP - minP);
  const chartW = 340;
  const chartH = 88;
  const toPt = (idx: number, val: number) => {
    const x = history.length === 1 ? chartW / 2 : (idx / (history.length - 1)) * (chartW - 24) + 12;
    const y = chartH - 12 - ((val - minP) / span) * (chartH - 24);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };

  const getMissionProgress = (id: string) => {
    if (id === 'first_customer' || id === 'serve_10') return snap.totalCustomersServed;
    if (id === 'order_truck') return snap.ordersCompleted;
    if (id === 'hire_staff') return snap.employees.length;
    if (id === 'open_alfamino') return snap.upgrades.includes('alfamino') ? 1 : 0;
    if (id === 'reach_level_5') return snap.level;
    return 0;
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-2 sm:p-5"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.78)' }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        {/* Header bar */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#0f2b5c] px-4 py-3 sm:px-6">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
              Komputer Manajemen SPBU Pertamino
            </h2>
            <p className="text-xs text-sky-200">
              {snap.dayName}, Hari {snap.dayNumber} · {snap.timeText} {snap.timePeriod} · {POM_TIER_INFO[snap.pomTier].name} (Pembeli: {POM_TIER_INFO[snap.pomTier].buyers}) · Trust Lv.{snap.level}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-md bg-slate-900/40 text-slate-100 transition-colors hover:bg-red-600"
            aria-label="Tutup Komputer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation tabs */}
        <div className="flex overflow-x-auto border-b border-slate-800 bg-slate-950/60 px-2 pt-2 sm:px-4">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            const alert = t.id === 'stock' && (snap.lowFuelAlerts.length > 0 || snap.emptyFuelAlerts.length > 0);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
                  active
                    ? 'border-[#e11d2a] bg-slate-900 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className={`h-4 w-4 ${alert ? 'text-amber-400' : ''}`} />
                {t.label}
                {alert && <span className="text-[10px] font-bold text-rose-400">!</span>}
              </button>
            );
          })}
        </div>

        {/* Feedback banner */}
        {feedback && (
          <div
            className={`border-b px-4 py-2 text-xs font-semibold sm:px-6 ${
              feedback.ok
                ? 'border-emerald-700/60 bg-emerald-950/80 text-emerald-200'
                : 'border-rose-700/60 bg-rose-950/80 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Content body */}
        <div className="spbu-scroll flex-1 overflow-y-auto p-4 sm:p-6">
          {/* TAB 1: OVERVIEW / KEUANGAN */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="text-xs text-slate-400">Saldo Saat Ini</div>
                  <div className="mt-1 font-mono-num text-base font-bold text-emerald-400 sm:text-lg">
                    {formatRupiah(snap.cash)}
                  </div>
                </div>
                <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="text-xs text-slate-400">Pendapatan Hari Ini</div>
                  <div className="mt-1 font-mono-num text-base font-bold text-sky-300 sm:text-lg">
                    {formatRupiah(todayIncome)}
                  </div>
                </div>
                <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="text-xs text-slate-400">Pengeluaran Hari Ini</div>
                  <div className="mt-1 font-mono-num text-base font-bold text-rose-300 sm:text-lg">
                    {formatRupiah(todayExpense)}
                  </div>
                </div>
                <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="text-xs text-slate-400">Keuntungan Bersih</div>
                  <div
                    className={`mt-1 font-mono-num text-base font-bold sm:text-lg ${
                      todayProfit >= 0 ? 'text-emerald-300' : 'text-rose-400'
                    }`}
                  >
                    {formatRupiah(todayProfit)}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-md border border-slate-800 bg-slate-950/40 p-4">
                  <h3 className="font-display text-sm font-bold text-white">Statistik Operasional Hari Ini</h3>
                  <dl className="mt-3 space-y-2 text-xs">
                    <div className="flex justify-between border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Pelanggan Dilayani</dt>
                      <dd className="font-mono-num font-bold text-white">{snap.todayStats.customersServed}</dd>
                    </div>
                    <div className="flex justify-between border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Pelanggan Pergi (Antre/Habis)</dt>
                      <dd className="font-mono-num font-bold text-rose-300">{snap.todayStats.customersLost}</dd>
                    </div>
                    <div className="flex justify-between border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Pembayaran QRIS / Tunai</dt>
                      <dd className="font-mono-num text-slate-200">
                        {snap.todayStats.qrisCount} / {snap.todayStats.cashCount}
                      </dd>
                    </div>
                    <div className="flex justify-between border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">BBM Terjual</dt>
                      <dd className="font-mono-num text-amber-300">{formatLiter(snap.todayStats.litersSold)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">Reputasi SPBU</dt>
                      <dd className="font-mono-num font-bold text-amber-300">★ {snap.reputation.toFixed(2)} / 5.00</dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-md border border-slate-800 bg-slate-950/40 p-4">
                  <h3 className="font-display text-sm font-bold text-white">Ringkasan Stok & Level</h3>
                  <div className="mt-3 space-y-2.5">
                    {FUEL_ORDER.map((id) => {
                      const t = snap.tanks[id];
                      const pct = Math.round((t.stock / Math.max(1, t.capacity)) * 100);
                      return (
                        <div key={id}>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-200">{FUEL_SPECS[id].label}</span>
                            <span className="font-mono-num text-slate-300">
                              {formatLiter(t.stock)} / {formatLiter(t.capacity)} ({pct}%)
                            </span>
                          </div>
                          <div className="mt-1 h-2 overflow-hidden rounded-sm bg-slate-800">
                            <div
                              className="h-full"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: pct <= 20 ? '#ef4444' : FUEL_SPECS[id].color,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {nextLevel && (
                    <div className="mt-4 border-t border-slate-800 pt-3 text-xs text-slate-300">
                      <div className="font-semibold text-white">
                        Target Trust Lv.{nextLevel.level}: {nextLevel.name}
                      </div>
                      <div className="mt-1 font-mono-num text-[11px] text-slate-400">
                        Omzet {formatRupiah(snap.totalRevenue)} / {formatRupiah(nextLevel.minRevenue)} ·{' '}
                        {snap.totalCustomersServed}/{nextLevel.minCustomers} pelanggan · ★ {snap.reputation.toFixed(1)}/{nextLevel.minReputation}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: STOK & PESAN TRUK BBM */}
          {tab === 'stock' && (
            <div className="space-y-6">
              {(snap.lowFuelAlerts.length > 0 || snap.emptyFuelAlerts.length > 0) && (
                <div className="flex items-start gap-2.5 rounded-md border border-amber-500/70 bg-amber-950/50 p-3 text-xs text-amber-100">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    <div className="font-bold">Peringatan Tangki BBM</div>
                    <p className="mt-0.5 text-amber-200/90">
                      BBM tidak terisi otomatis. Segera pesan truk tangki Pertamino dan tunggu kedatangan dari jalan raya (2 jam waktu game).
                    </p>
                  </div>
                </div>
              )}

              {/* 3 Underground Tanks */}
              <div className="grid gap-3 sm:grid-cols-3">
                {FUEL_ORDER.map((id) => {
                  const spec = FUEL_SPECS[id];
                  const t = snap.tanks[id];
                  const pct = Math.round((t.stock / Math.max(1, t.capacity)) * 100);
                  const low = pct <= 20;
                  const active = selectedFuel === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedFuel(id)}
                      className={`cursor-pointer rounded-md border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-sky-400 bg-slate-800/80'
                          : 'border-slate-800 bg-slate-950/50 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold text-white">{spec.label}</span>
                        <span
                          className={`font-mono-num text-xs font-bold ${
                            low ? 'text-rose-400' : 'text-emerald-300'
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>
                      <div className="mt-2 h-3 overflow-hidden rounded-sm bg-slate-900">
                        <div
                          className="h-full"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: low ? '#ef4444' : spec.color,
                          }}
                        />
                      </div>
                      <div className="mt-2 font-mono-num text-xs text-slate-300">
                        {formatLiter(t.stock)} / {formatLiter(t.capacity)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        Harga beli: {formatRupiah(snap.buyPrices[id])}/L
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Fuel Delivery Order Form */}
              <div className="rounded-md border border-slate-700 bg-slate-950/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      Pesan Truk BBM — {FUEL_SPECS[selectedFuel].label}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Ruang kosong tangki: <span className="font-mono-num text-slate-200">{formatLiter(spaceAvailable)}</span> · Estimasi tiba: 2 jam waktu game
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {[2000, 4000, 8000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setOrderLiters(amt)}
                        className={`min-h-[38px] cursor-pointer rounded px-3 font-mono-num text-xs font-bold transition-colors ${
                          orderLiters === amt
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {amt === 8000 ? '1 Truk (8.000L)' : `${amt / 1000}rb L`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-4">
                  <div>
                    <div className="text-xs text-slate-400">Total Biaya Pembelian</div>
                    <div className="font-mono-num text-xl font-bold text-amber-300">
                      {formatRupiah(orderCost)}
                    </div>
                    <div className="font-mono-num text-[11px] text-slate-400">
                      {formatLiter(orderLiters)} × {formatRupiah(snap.buyPrices[selectedFuel])}/L
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => showMsg(onOrderTruck(selectedFuel, orderLiters))}
                    className="flex min-h-[46px] cursor-pointer items-center gap-2 rounded-md bg-[#e11d2a] px-6 py-2.5 text-sm font-bold text-white shadow transition-colors hover:bg-[#c81823]"
                  >
                    <Truck className="h-4 w-4" />
                    Pesan Truk BBM
                  </button>
                </div>
              </div>

              {/* Active Delivery Orders */}
              <div>
                <h4 className="mb-2 text-xs font-semibold text-slate-400">Pengiriman Berjalan</h4>
                {snap.activeOrders.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada truk BBM yang sedang dalam perjalanan.</p>
                ) : (
                  <div className="space-y-2">
                    {snap.activeOrders.map((o) => (
                      <div
                        key={o.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-bold text-white">
                            {FUEL_SPECS[o.fuelType].label} · {formatLiter(o.liters)}
                          </span>
                          <span className="ml-2 font-mono-num text-slate-400">#{o.id}</span>
                        </div>
                        <div className="font-mono-num font-semibold text-amber-300">
                          {o.status === 'perjalanan'
                            ? `Tiba dalam ${o.etaGameMin} mnt game`
                            : o.status === 'datang'
                            ? 'Masuk area SPBU'
                            : `Bongkar muat ${Math.round(o.unloadProgress * 100)}%`}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: HARGA BBM & DINAMIKA PASAR */}
          {tab === 'pricing' && (
            <div className="space-y-6">
              <div>
                <h3 className="mb-2 font-display text-sm font-bold text-white">Strategi Penentuan Harga</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(['kemurahan', 'normal', 'kemahalan'] as PriceStrategy[]).map((s) => {
                    const meta = STRATEGY_MULTIPLIERS[s];
                    const active = snap.priceStrategy === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => onSetStrategy(s)}
                        className={`cursor-pointer rounded-md border p-3.5 text-left transition-colors ${
                          active
                            ? 'border-[#e11d2a] bg-slate-800 text-white'
                            : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="font-display text-sm font-bold">{meta.label}</div>
                        <p className="mt-1 text-xs text-slate-400">{meta.desc}</p>
                        <div className="mt-2 font-mono-num text-[11px] text-sky-300">
                          Trafik {Math.round(meta.trafficFactor * 100)}% · {meta.delta >= 0 ? `+${meta.delta}` : meta.delta}/L
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Per-fuel manual slider */}
              <div className="space-y-3">
                {FUEL_ORDER.map((id) => {
                  const buy = snap.buyPrices[id];
                  const mkt = snap.marketPrices[id];
                  const sell = snap.sellPrices[id];
                  const margin = sell - buy;
                  return (
                    <div key={id} className="rounded-md border border-slate-800 bg-slate-950/50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-display text-sm font-bold text-white">
                            {FUEL_SPECS[id].label}
                          </div>
                          <div className="font-mono-num text-[11px] text-slate-400">
                            Beli {formatRupiah(buy)} · Pasar {formatRupiah(mkt)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono-num text-lg font-bold text-amber-300">
                            {formatRupiah(sell)}/L
                          </div>
                          <div
                            className={`font-mono-num text-[11px] font-semibold ${
                              margin >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            Margin {margin >= 0 ? `+${formatRupiah(margin)}` : formatRupiah(margin)}/L
                          </div>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={buy - 400}
                        max={mkt + 2400}
                        step={100}
                        value={sell}
                        onChange={(e) => onAdjustPrice(id, Number(e.target.value))}
                        className="mt-3 w-full cursor-pointer accent-[#e11d2a]"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Daily Market Price History Chart (SVG) */}
              <div className="rounded-md border border-slate-800 bg-slate-950/50 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="font-display text-sm font-bold text-white">
                    Grafik Fluktuasi Harga Pertalight
                  </h4>
                  <div className="flex gap-3 text-[11px]">
                    <span className="text-sky-300">Garis Biru: Pasar</span>
                    <span className="text-amber-300">Garis Kuning: Beli</span>
                  </div>
                </div>
                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-24 w-full">
                  <polyline
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="2.5"
                    points={history.map((h, i) => toPt(i, h.marketPrice)).join(' ')}
                  />
                  <polyline
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="2.5"
                    strokeDasharray="4 3"
                    points={history.map((h, i) => toPt(i, h.buyPrice)).join(' ')}
                  />
                  {history.map((h, i) => {
                    const [x, y] = toPt(i, h.marketPrice).split(',');
                    return <circle key={h.dayNumber} cx={x} cy={y} r="3.5" fill="#38bdf8" />;
                  })}
                </svg>
                <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] sm:grid-cols-6">
                  {history.map((h) => (
                    <div key={h.dayNumber} className="text-center text-slate-400">
                      <div className="font-semibold text-slate-200">{h.dayName}</div>
                      <div className="font-mono-num">{formatRupiah(h.marketPrice)}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: UPGRADE SPBU */}
          {tab === 'upgrades' && (
            <div className="space-y-5">
              {/* Highlighted 3-Tier POM Bensin Upgrade Roadmap */}
              <div className="rounded-md border border-slate-700 bg-slate-950/75 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-white">
                      Upgrade Tingkat POM Bensin
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Tingkatkan level Trust kamu untuk membuka bangunan POM lebih besar &amp; jenis pembeli baru.
                    </p>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-amber-300">
                    Trust Lv.{snap.level} / 8
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {([1, 2, 3] as const).map((tier) => {
                    const info = POM_TIER_INFO[tier];
                    const def = info.upgradeId ? UPGRADE_DEFS.find((x) => x.id === info.upgradeId) : undefined;
                    const active = snap.pomTier === tier;
                    const unlocked = snap.pomTier >= tier;
                    const trustLocked = snap.level < info.trustReq;
                    const prereqLocked = Boolean(def?.requiresUpgrade && !snap.upgrades.includes(def.requiresUpgrade));
                    const canBuy = Boolean(def && !unlocked && !trustLocked && !prereqLocked && snap.cash >= def.cost);
                    return (
                      <div
                        key={tier}
                        className={`flex flex-col justify-between rounded-md border p-3 ${
                          active
                            ? 'border-emerald-500/80 bg-emerald-950/30'
                            : unlocked
                            ? 'border-emerald-800/60 bg-slate-900/70'
                            : 'border-slate-700/80 bg-slate-900/50'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-num text-[11px] font-bold text-sky-300">
                              Level {tier}
                            </span>
                            <span className="font-mono-num text-[10px] font-semibold text-amber-300">
                              Trust Lv.{info.trustReq}+
                            </span>
                          </div>
                          <div className="mt-1 font-display text-sm font-bold text-white">{info.name}</div>
                          <div className="mt-0.5 text-[11px] text-slate-300">
                            Pembeli: <span className="font-semibold text-white">{info.buyers}</span>
                          </div>
                        </div>
                        <div className="mt-3 border-t border-slate-800 pt-2">
                          {active ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                              <Check className="h-3.5 w-3.5" /> Aktif
                            </span>
                          ) : unlocked ? (
                            <span className="text-xs font-semibold text-emerald-300">Terlewati</span>
                          ) : def ? (
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono-num text-xs font-bold text-amber-300">
                                {formatRupiah(def.cost)}
                              </span>
                              <button
                                type="button"
                                disabled={trustLocked || prereqLocked}
                                onClick={() => showMsg(onBuyUpgrade(def.id))}
                                className={`min-h-[34px] rounded px-3 text-[11px] font-bold transition-colors ${
                                  trustLocked || prereqLocked
                                    ? 'cursor-not-allowed bg-slate-800 text-slate-500'
                                    : canBuy
                                    ? 'cursor-pointer bg-[#e11d2a] text-white hover:bg-[#c81823]'
                                    : 'cursor-pointer bg-slate-700 text-slate-200 hover:bg-slate-600'
                                }`}
                              >
                                {trustLocked ? `Trust ${info.trustReq}` : prereqLocked ? 'Terkunci' : 'Upgrade'}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Additional Facilities & Upgrades */}
              <div className="grid gap-3 sm:grid-cols-2">
                {[...UPGRADE_DEFS]
                  .filter((u) => u.id !== 'pom_biasa' && u.id !== 'pom_besar')
                  .sort((a, b) => a.requiredLevel - b.requiredLevel || a.cost - b.cost)
                  .map((u) => {
                    const owned = snap.upgrades.includes(u.id);
                    const levelLocked = snap.level < u.requiredLevel;
                    const prereqLocked = Boolean(u.requiresUpgrade && !snap.upgrades.includes(u.requiresUpgrade));
                    const locked = levelLocked || prereqLocked;
                    const canAfford = snap.cash >= u.cost;
                    return (
                      <div
                        key={u.id}
                        className={`flex flex-col justify-between rounded-md border p-4 ${
                          owned
                            ? 'border-emerald-700/60 bg-emerald-950/25'
                            : 'border-slate-800 bg-slate-950/50'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-display text-sm font-bold text-white">{u.name}</h4>
                            <span className="shrink-0 font-mono-num text-[11px] font-semibold text-sky-300">
                              Trust Lv.{u.requiredLevel} · {u.category}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-400">{u.description}</p>
                        </div>
                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                          <span className="font-mono-num text-sm font-bold text-amber-300">
                            {formatRupiah(u.cost)}
                          </span>
                          {owned ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                              <Check className="h-4 w-4" /> Terpasang
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => showMsg(onBuyUpgrade(u.id))}
                              className={`min-h-[38px] rounded px-4 text-xs font-bold transition-colors ${
                                locked
                                  ? 'cursor-not-allowed bg-slate-800 text-slate-500'
                                  : canAfford
                                  ? 'cursor-pointer bg-[#e11d2a] text-white hover:bg-[#c81823]'
                                  : 'cursor-pointer bg-slate-700 text-slate-200 hover:bg-slate-600'
                              }`}
                            >
                              {levelLocked
                                ? `Butuh Trust ${u.requiredLevel}`
                                : prereqLocked
                                ? 'Terkunci'
                                : 'Beli'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* TAB 5: KARYAWAN */}
          {tab === 'staff' && (
            <div className="space-y-6">
              {snap.level < 5 && (
                <div className="rounded-md border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs text-amber-200">
                  <div className="font-display font-bold text-amber-300">
                    Rekrutmen Karyawan Terbuka di Trust Level 5 (Modern)
                  </div>
                  <div className="mt-0.5 text-amber-200/85">
                    Level Trust saat ini: <span className="font-mono-num font-bold">Trust Lv.{snap.level} / 8</span>. Layani pelanggan untuk naik ke Trust Lv.5 dan mulai merekrut petugas.
                  </div>
                </div>
              )}
              <div>
                <h3 className="mb-2 font-display text-sm font-bold text-white">Rekrut Karyawan Baru</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {EMPLOYEE_ROLES.map((r) => {
                    const count = snap.employees.filter((e) => e.role === r.role).length;
                    const full = count >= r.maxCount;
                    const locked = snap.level < r.requiredLevel;
                    return (
                      <div key={r.role} className="rounded-md border border-slate-800 bg-slate-950/50 p-3.5">
                        <div className="flex items-center justify-between">
                          <span className="font-display text-sm font-bold text-white">{r.name}</span>
                          <span className="font-mono-num text-xs text-slate-400">
                            {count}/{r.maxCount}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">{r.description}</p>
                        <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-2.5 text-xs">
                          <div className="font-mono-num text-slate-300">
                            <div>Rekrut: {formatRupiah(r.hireCost)}</div>
                            <div className="text-[11px] text-slate-400">
                              Gaji: {formatRupiah(r.dailySalary)}/hari
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={full || locked}
                            onClick={() => showMsg(onHireEmployee(r.role))}
                            className={`min-h-[38px] rounded px-4 text-xs font-bold ${
                              full || locked
                                ? 'cursor-not-allowed bg-slate-800 text-slate-500'
                                : 'cursor-pointer bg-sky-600 text-white hover:bg-sky-500'
                            }`}
                          >
                            {locked ? `Trust ${r.requiredLevel}` : full ? 'Penuh' : 'Rekrut'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="mb-2 font-display text-sm font-bold text-white">
                  Daftar Karyawan & Pengaturan Shift ({snap.employees.length})
                </h3>
                {snap.employees.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {snap.level < 5
                      ? 'Belum ada karyawan. Capai SPBU Level 5 untuk mulai merekrut petugas.'
                      : 'Belum ada karyawan. Rekrut Petugas Pompa untuk melayani otomatis.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {snap.employees.map((e) => {
                      const roleName = EMPLOYEE_ROLES.find((r) => r.role === e.role)?.name || e.role;
                      return (
                        <div
                          key={e.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <div className="font-bold text-white">{e.name}</div>
                            <div className="text-slate-400">
                              {roleName} · Gaji {formatRupiah(e.dailySalary)}/hari
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onToggleShift(e.id)}
                              className={`min-h-[34px] cursor-pointer rounded px-3 font-semibold ${
                                e.onShift
                                  ? 'bg-emerald-700 text-white hover:bg-emerald-600'
                                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                              }`}
                            >
                              {e.onShift ? 'Shift Aktif' : 'Libur'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onFireEmployee(e.id)}
                              className="min-h-[34px] cursor-pointer rounded bg-slate-800 px-2.5 text-rose-300 hover:bg-rose-950"
                            >
                              Berhentikan
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: MISI UTAMA */}
          {tab === 'missions' && (
            <div className="space-y-3">
              {MISSIONS.map((m) => {
                const prog = Math.min(m.target, getMissionProgress(m.id));
                const done = prog >= m.target;
                const claimed = snap.claimedMissions.includes(m.id);
                return (
                  <div
                    key={m.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-md border p-4 ${
                      claimed
                        ? 'border-emerald-800/60 bg-emerald-950/20'
                        : 'border-slate-800 bg-slate-950/50'
                    }`}
                  >
                    <div>
                      <div className="font-display text-sm font-bold text-white">{m.title}</div>
                      <p className="mt-0.5 text-xs text-slate-400">{m.description}</p>
                      <div className="mt-1.5 font-mono-num text-xs text-sky-300">
                        Progres: {prog}/{m.target} · Hadiah {formatRupiah(m.reward)}
                      </div>
                    </div>
                    {claimed ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                        <Check className="h-4 w-4" /> Diklaim
                      </span>
                    ) : done ? (
                      <button
                        type="button"
                        onClick={() => onClaimMission(m.id)}
                        className="min-h-[38px] cursor-pointer rounded bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-500"
                      >
                        Klaim Bonus
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500">Berjalan</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
