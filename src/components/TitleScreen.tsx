interface TitleScreenProps {
  hasSavedGame: boolean;
  onStart: (continueSave: boolean) => void;
}

export function TitleScreen({ hasSavedGame, onStart }: TitleScreenProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-12">
      {/* Soft top-left directional scrim for crisp readability over live 3D SPBU scene */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(125deg, rgba(9, 17, 34, 0.82) 0%, rgba(9, 17, 34, 0.42) 44%, rgba(9, 17, 34, 0.08) 100%)',
        }}
      />

      <div className="pointer-events-auto max-w-lg pt-4 md:pt-10">
        {/* Bespoke inline SVG title lockup for Juragan SPBU / Pertamino */}
        <svg
          viewBox="0 0 340 96"
          className="mb-3 h-20 w-auto md:h-24"
          aria-label="Juragan SPBU"
          role="img"
        >
          {/* Pertamino-inspired triple slanted ribbon mark */}
          <polygon points="10,72 28,22 46,22 28,72" fill="#0f4c9c" />
          <polygon points="32,72 50,22 68,22 50,72" fill="#6db33f" />
          <polygon points="54,72 67,36 85,36 72,72" fill="#e11d2a" />
          {/* Drop accent */}
          <path d="M78 16 C78 16 88 26 88 32 A10 10 0 0 1 68 32 C68 26 78 16 78 16 Z" fill="#facc15" />

          <text
            x="100"
            y="49"
            fill="#f8fafc"
            fontFamily="Outfit, system-ui, sans-serif"
            fontWeight="800"
            fontSize="42"
            letterSpacing="-0.02em"
          >
            JURAGAN
          </text>
          <text
            x="101"
            y="80"
            fill="#f87171"
            fontFamily="Outfit, system-ui, sans-serif"
            fontWeight="800"
            fontSize="31"
            letterSpacing="0.08em"
          >
            SPBU 3D
          </text>
          <line x1="238" y1="70" x2="328" y2="70" stroke="#facc15" strokeWidth="4" />
        </svg>

        <p className="mb-7 max-w-md text-sm leading-relaxed text-slate-200 md:text-base">
          Bangun SPBU Pertamino dari satu dispenser mini menjadi SPBU modern bintang 5. Kelola stok tangki bawah tanah, pesan truk BBM, atur harga harian, dan rekrut staf.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          {hasSavedGame ? (
            <>
              <button
                type="button"
                onClick={() => onStart(true)}
                className="min-h-[48px] cursor-pointer rounded-md bg-[#e11d2a] px-7 py-3 font-display text-base font-bold text-white shadow-lg transition-transform hover:bg-[#c81823] active:scale-[0.98]"
              >
                Lanjutkan Main
              </button>
              <button
                type="button"
                onClick={() => onStart(false)}
                className="min-h-[48px] cursor-pointer rounded-md border border-slate-500/70 bg-slate-900/90 px-6 py-3 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-800 active:scale-[0.98]"
              >
                Mulai Baru
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onStart(false)}
              className="min-h-[48px] cursor-pointer rounded-md bg-[#e11d2a] px-8 py-3 font-display text-base font-bold text-white shadow-lg transition-transform hover:bg-[#c81823] active:scale-[0.98]"
            >
              Mulai Main
            </button>
          )}
        </div>
      </div>

      {/* Single flat control-hint line at bottom */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
        <span>
          WASD / Joystick Gerak · Geser Layar Lihat · E / Ketuk Interaksi · C Kamera FP/TP · Esc Jeda
        </span>
        <span className="text-slate-400">Pertamino · Alfamino · Progres tersimpan otomatis</span>
      </div>
    </div>
  );
}
