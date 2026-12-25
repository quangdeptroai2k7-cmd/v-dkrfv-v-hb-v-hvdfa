import { Play, RotateCcw, Trophy } from 'lucide-react';
import type { GameStats } from '../game/types';

function KuboEmblem() {
  return (
    <svg
      width="220"
      height="78"
      viewBox="0 0 220 78"
      className="select-none"
      role="img"
      aria-label="KUBO"
    >
      <defs>
        <linearGradient id="kubo-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7DD3FC" />
          <stop offset="50%" stopColor="#0EA5E9" />
          <stop offset="100%" stopColor="#0369A1" />
        </linearGradient>
        <linearGradient id="kubo-coral" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FDA4AF" />
          <stop offset="50%" stopColor="#F43F5E" />
          <stop offset="100%" stopColor="#BE123C" />
        </linearGradient>
        <linearGradient id="kubo-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="50%" stopColor="#EAB308" />
          <stop offset="100%" stopColor="#A16207" />
        </linearGradient>
        <linearGradient id="kubo-emerald" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="50%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
      </defs>

      {/* Stylized interlocking 2x2 block mark on the left */}
      <g transform="translate(8, 10)">
        <rect x="0" y="0" width="26" height="26" rx="6" fill="url(#kubo-sky)" />
        <rect x="5" y="4" width="16" height="4" rx="2" fill="rgba(255,255,255,0.42)" />
        <rect x="30" y="0" width="26" height="26" rx="6" fill="url(#kubo-coral)" />
        <rect x="35" y="4" width="16" height="4" rx="2" fill="rgba(255,255,255,0.42)" />
        <rect x="0" y="30" width="26" height="26" rx="6" fill="url(#kubo-gold)" />
        <rect x="5" y="34" width="16" height="4" rx="2" fill="rgba(255,255,255,0.42)" />
        <rect x="30" y="30" width="26" height="26" rx="6" fill="url(#kubo-emerald)" />
        <rect x="35" y="34" width="16" height="4" rx="2" fill="rgba(255,255,255,0.42)" />
      </g>

      <text
        x="78"
        y="53"
        fill="#F8FAFC"
        fontFamily="Outfit, Be Vietnam Pro, sans-serif"
        fontSize="46"
        fontWeight="800"
        letterSpacing="2"
      >
        KUBO
      </text>
    </svg>
  );
}

interface TitleOverlayProps {
  bestScore: number;
  onStart: () => void;
}

export function TitleOverlay({ bestScore, onStart }: TitleOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex flex-col items-center justify-between px-6 py-8 sm:py-12"
      style={{ backgroundColor: 'rgba(8, 13, 24, 0.62)' }}
    >
      <div className="h-4" aria-hidden="true" />

      <div className="animate-modal-pop flex flex-col items-center text-center max-w-sm w-full">
        <KuboEmblem />
        <p className="mt-3 text-base text-slate-300 leading-relaxed">
          Kéo và thả các khối vào lưới 8×8 để xóa hàng, tạo combo và chinh phục kỷ lục.
        </p>

        {bestScore > 0 && (
          <div className="mt-5 flex items-center gap-2 text-sm text-amber-300 font-semibold tabular-nums">
            <Trophy className="w-4 h-4" aria-hidden="true" />
            <span>Kỷ lục: {bestScore.toLocaleString('vi-VN')}</span>
          </div>
        )}

        <button
          type="button"
          data-start="true"
          onClick={onStart}
          className="mt-7 inline-flex items-center justify-center gap-2.5 px-9 py-3.5 rounded-2xl bg-sky-500 hover:bg-sky-400 active:scale-95 text-slate-950 font-display font-bold text-lg shadow-lg shadow-sky-500/25 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 whitespace-nowrap"
        >
          <Play className="w-5 h-5 fill-current" aria-hidden="true" />
          Chơi ngay
        </button>
      </div>

      <p className="text-xs text-slate-400 tracking-wide text-center">
        Kéo thả để đặt khối · R Chơi lại · P Tạm dừng · M Âm thanh
      </p>
    </div>
  );
}

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onHome: () => void;
}

export function PauseModal({ onResume, onRestart, onHome }: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-5"
      style={{ backgroundColor: 'rgba(7, 12, 22, 0.78)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <div className="animate-modal-pop w-full max-w-xs rounded-3xl bg-[#141e33] border border-slate-700/60 p-7 text-center shadow-2xl">
        <h2 id="pause-title" className="font-display text-2xl font-bold text-slate-50">
          Tạm dừng
        </h2>
        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={onResume}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 active:scale-[0.98] text-slate-950 font-bold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            Tiếp tục
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-[0.98] text-slate-100 font-semibold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Chơi lại
          </button>
          <button
            type="button"
            onClick={onHome}
            className="w-full px-5 py-2.5 rounded-xl text-sm text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 transition-colors cursor-pointer"
          >
            Màn hình chính
          </button>
        </div>
      </div>
    </div>
  );
}

interface GameOverModalProps {
  stats: GameStats;
  onRestart: () => void;
}

export function GameOverModal({ stats, onRestart }: GameOverModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-5"
      style={{ backgroundColor: 'rgba(7, 12, 22, 0.82)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-title"
    >
      <div className="animate-modal-pop w-full max-w-sm rounded-3xl bg-[#141e33] border border-slate-700/60 p-7 text-center shadow-2xl">
        <h2 id="gameover-title" className="font-display text-2xl font-bold text-slate-50">
          Hết nước đi
        </h2>

        {stats.isNewBest && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-amber-300">
            <Trophy className="w-4 h-4" aria-hidden="true" />
            Kỷ lục mới!
          </p>
        )}

        <div className="mt-5">
          <div className="text-xs font-medium text-slate-400">Điểm đạt được</div>
          <div className="mt-1 font-display text-5xl font-extrabold text-white tabular-nums tracking-tight">
            {stats.score.toLocaleString('vi-VN')}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2 pt-5 border-t border-slate-700/60">
          <div>
            <div className="text-xs text-slate-400">Kỷ lục</div>
            <div className="mt-1 font-display text-xl font-bold text-amber-300 tabular-nums">
              {stats.bestScore.toLocaleString('vi-VN')}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Hàng xóa</div>
            <div className="mt-1 font-display text-xl font-bold text-sky-300 tabular-nums">
              {stats.linesCleared}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Combo max</div>
            <div className="mt-1 font-display text-xl font-bold text-emerald-300 tabular-nums">
              {stats.maxCombo > 0 ? `×${stats.maxCombo}` : '—'}
            </div>
          </div>
        </div>

        <button
          type="button"
          data-start="true"
          onClick={onRestart}
          className="mt-7 w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-sky-500 hover:bg-sky-400 active:scale-[0.98] text-slate-950 font-display font-bold text-base shadow-lg shadow-sky-500/25 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 whitespace-nowrap"
        >
          <RotateCcw className="w-5 h-5" aria-hidden="true" />
          Chơi lại
        </button>
      </div>
    </div>
  );
}
