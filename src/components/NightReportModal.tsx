import { formatLiter, formatRupiah } from '../game/storage';
import { NightReportData } from '../game/types';

interface NightReportModalProps {
  report: NightReportData;
  onContinue: () => void;
}

export function NightReportModal({ report, onContinue }: NightReportModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.84)' }}
    >
      <div className="w-full max-w-md rounded-lg border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="border-b border-slate-800 pb-3">
          <div className="text-xs font-semibold text-amber-300">Laporan Keuangan Malam</div>
          <h2 className="font-display text-2xl font-bold text-white">
            Akhir {report.dayName}, Hari {report.dayNumber}
          </h2>
        </div>

        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-400">Penjualan BBM ({formatLiter(report.stats.litersSold)})</dt>
            <dd className="font-mono-num text-emerald-300">{formatRupiah(report.stats.fuelRevenue)}</dd>
          </div>
          {report.stats.alfaminoRevenue > 0 && (
            <div className="flex justify-between">
              <dt className="text-slate-400">Pendapatan Alfamino</dt>
              <dd className="font-mono-num text-emerald-300">{formatRupiah(report.stats.alfaminoRevenue)}</dd>
            </div>
          )}
          {report.stats.carWashRevenue > 0 && (
            <div className="flex justify-between">
              <dt className="text-slate-400">Pendapatan Cuci Steam</dt>
              <dd className="font-mono-num text-emerald-300">{formatRupiah(report.stats.carWashRevenue)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-slate-400">Pembelian Truk BBM</dt>
            <dd className="font-mono-num text-rose-300">-{formatRupiah(report.stats.fuelCost)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-400">Gaji Karyawan</dt>
            <dd className="font-mono-num text-rose-300">-{formatRupiah(report.stats.salaryCost)}</dd>
          </div>
          <div className="flex justify-between border-t border-slate-800 pt-2.5 font-bold">
            <dt className="text-white">Laba / Rugi Hari Ini</dt>
            <dd className={`font-mono-num ${report.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {formatRupiah(report.netProfit)}
            </dd>
          </div>
          <div className="flex justify-between text-xs text-slate-400">
            <dt>Pelanggan Dilayani / Pergi</dt>
            <dd className="font-mono-num">
              {report.stats.customersServed} / {report.stats.customersLost}
            </dd>
          </div>
        </dl>

        <div className="mt-4 rounded-md border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
          <div className="font-semibold text-white">Info Pasar Besok ({report.nextDayName})</div>
          <div className="mt-1 font-mono-num text-slate-400">
            Harga Beli Pertalight: {formatRupiah(report.nextBuyPrice)}/L · Pasar {formatRupiah(report.nextMarketPrice)}/L
          </div>
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="mt-5 min-h-[46px] w-full cursor-pointer rounded-md bg-[#e11d2a] font-display text-sm font-bold text-white transition-colors hover:bg-[#c81823]"
        >
          Lanjut ke Hari {report.dayNumber + 1}
        </button>
      </div>
    </div>
  );
}
