import { formatRupiah } from '../game/storage';

interface PauseModalProps {
  mode: 'paused' | 'gameover';
  cash: number;
  dayNumber: number;
  customersServed: number;
  onResume: () => void;
  onRestart: () => void;
}

export function PauseModal({
  mode,
  cash,
  dayNumber,
  customersServed,
  onResume,
  onRestart,
}: PauseModalProps) {
  const isOver = mode === 'gameover';
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.82)' }}
    >
      <div className="w-full max-w-sm rounded-lg border border-slate-700 bg-slate-900 p-6 text-center text-slate-100 shadow-2xl">
        <h2 className="font-display text-2xl font-bold text-white">
          {isOver ? 'SPBU Bangkrut' : 'Permainan Dijeda'}
        </h2>
        <p className="mt-2 text-xs text-slate-300">
          {isOver
            ? 'Modal & stok BBM habis. Coba atur harga jual dan pesan truk BBM lebih awal.'
            : 'Progres permainan otomatis tersimpan di perangkat ini.'}
        </p>

        <div className="mt-4 flex justify-center gap-6 border-y border-slate-800 py-3 text-xs">
          <div>
            <div className="text-slate-400">Hari</div>
            <div className="font-mono-num font-bold text-white">{dayNumber}</div>
          </div>
          <div>
            <div className="text-slate-400">Saldo</div>
            <div className="font-mono-num font-bold text-emerald-300">{formatRupiah(cash)}</div>
          </div>
          <div>
            <div className="text-slate-400">Pelanggan</div>
            <div className="font-mono-num font-bold text-sky-300">{customersServed}</div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          {!isOver && (
            <button
              type="button"
              onClick={onResume}
              className="min-h-[46px] w-full cursor-pointer rounded-md bg-[#e11d2a] font-display text-sm font-bold text-white hover:bg-[#c81823]"
            >
              Lanjutkan
            </button>
          )}
          <button
            type="button"
            onClick={onRestart}
            className={`min-h-[46px] w-full cursor-pointer rounded-md text-sm font-semibold ${
              isOver
                ? 'bg-[#e11d2a] font-bold text-white hover:bg-[#c81823]'
                : 'border border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            {isOver ? 'Mulai Ulang SPBU' : 'Reset & Mulai Baru'}
          </button>
        </div>
      </div>
    </div>
  );
}
