import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Pause, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';
import { GameOverModal, PauseModal, TitleOverlay } from './components/GameModals';
import { PiecePreview } from './components/PiecePreview';
import { SoundEngine } from './game/audio';
import { BoardRenderer } from './game/renderer';
import {
  canPlacePiece,
  checkHasAnyValidMove,
  createEmptyBoard,
  dealTray,
  findPreviewClearLines,
  placePieceAndClear,
  refreshTrayPlayability,
} from './game/rules';
import { loadBestScore, loadMutedPref, saveBestScore, saveMutedPref } from './game/storage';
import type { BoardGrid, GamePhase, GameStats, TrayPiece } from './game/types';

interface DragState {
  slotIndex: number;
  piece: TrayPiece;
  pointerId: number;
  pointerType: string;
  clientX: number;
  clientY: number;
  offsetY: number;
  cellSize: number;
  gap: number;
  anchor: { r: number; c: number } | null;
}

const TOUCH_DRAG_OFFSET_Y = -78;

function getInitialPhase(): GamePhase {
  if (typeof window === 'undefined') return 'title';
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1' ? 'playing' : 'title';
}

export default function App() {
  const [phase, setPhase] = useState<GamePhase>(getInitialPhase);
  const [stats, setStats] = useState<GameStats>(() => ({
    score: 0,
    bestScore: loadBestScore(),
    linesCleared: 0,
    maxCombo: 0,
    streak: 0,
    moves: 0,
    isNewBest: false,
  }));
  const [tray, setTray] = useState<Array<TrayPiece | null>>(() => dealTray(createEmptyBoard()));
  const [dealKey, setDealKey] = useState(0);
  const [muted, setMuted] = useState<boolean>(() => loadMutedPref());
  const [scoreBumpKey, setScoreBumpKey] = useState(0);
  const [dragVisual, setDragVisual] = useState<DragState | null>(null);
  const [trayCellSize, setTrayCellSize] = useState(22);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boardWrapRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<BoardRenderer | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const boardRef = useRef<BoardGrid>(createEmptyBoard());
  const phaseRef = useRef<GamePhase>(phase);
  const trayRef = useRef<Array<TrayPiece | null>>(tray);
  const statsRef = useRef<GameStats>(stats);
  const dragRef = useRef<DragState | null>(null);
  const gameOverTimerRef = useRef<number | null>(null);
  const dragOverlayRef = useRef<HTMLDivElement | null>(null);

  // Keep refs synced with state for event listeners & RAF renderer
  useEffect(() => {
    phaseRef.current = phase;
    document.body.dataset.state = phase;
    rendererRef.current?.setState(boardRef.current, phase);
  }, [phase]);

  useEffect(() => {
    trayRef.current = tray;
  }, [tray]);

  useEffect(() => {
    statsRef.current = stats;
  }, [stats]);

  // Initialize SoundEngine once
  useEffect(() => {
    soundRef.current = new SoundEngine(loadMutedPref());
  }, []);

  // Measure responsive tray preview cell size
  useLayoutEffect(() => {
    const updateTraySize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 420 || vh < 680) {
        setTrayCellSize(16);
      } else if (vw < 640 || vh < 760) {
        setTrayCellSize(19);
      } else {
        setTrayCellSize(22);
      }
    };
    updateTraySize();
    window.addEventListener('resize', updateTraySize);
    return () => window.removeEventListener('resize', updateTraySize);
  }, []);

  // Mount Canvas2D renderer once and handle resize cleanly
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new BoardRenderer(canvas);
    rendererRef.current = renderer;
    renderer.setState(boardRef.current, phaseRef.current);
    renderer.start();

    const ro = new ResizeObserver(() => {
      renderer.resize();
    });
    ro.observe(canvas);

    return () => {
      ro.disconnect();
      renderer.destroy();
      rendererRef.current = null;
      if (gameOverTimerRef.current !== null) {
        window.clearTimeout(gameOverTimerRef.current);
        gameOverTimerRef.current = null;
      }
    };
  }, []);

  const clearPendingGameOver = useCallback(() => {
    if (gameOverTimerRef.current !== null) {
      window.clearTimeout(gameOverTimerRef.current);
      gameOverTimerRef.current = null;
    }
  }, []);

  const cancelActiveDrag = useCallback(() => {
    dragRef.current = null;
    setDragVisual(null);
    rendererRef.current?.setDragPreview(null, null, { rows: [], cols: [] });
  }, []);

  const startNewGame = useCallback(() => {
    clearPendingGameOver();
    cancelActiveDrag();
    soundRef.current?.unlock();
    soundRef.current?.playDeal();

    const empty = createEmptyBoard();
    boardRef.current = empty;
    const freshTray = dealTray(empty, Math.random, undefined, 0);
    const best = loadBestScore();

    const nextStats: GameStats = {
      score: 0,
      bestScore: best,
      linesCleared: 0,
      maxCombo: 0,
      streak: 0,
      moves: 0,
      isNewBest: false,
    };

    rendererRef.current?.clearEffects();
    rendererRef.current?.setState(empty, 'playing');

    statsRef.current = nextStats;
    trayRef.current = freshTray;
    setStats(nextStats);
    setTray(freshTray);
    setDealKey((k) => k + 1);
    setPhase('playing');
    document.body.dataset.state = 'playing';

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [cancelActiveDrag, clearPendingGameOver]);

  const handleToggleMute = useCallback(() => {
    const engine = soundRef.current;
    if (!engine) return;
    const next = engine.toggleMute();
    setMuted(next);
    saveMutedPref(next);
  }, []);

  const handleTogglePause = useCallback(() => {
    if (phaseRef.current === 'playing') {
      cancelActiveDrag();
      setPhase('paused');
    } else if (phaseRef.current === 'paused') {
      setPhase('playing');
    }
  }, [cancelActiveDrag]);

  const handleGoHome = useCallback(() => {
    clearPendingGameOver();
    cancelActiveDrag();
    rendererRef.current?.clearEffects();
    setPhase('title');
  }, [cancelActiveDrag, clearPendingGameOver]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const key = e.key.toLowerCase();

      if (phaseRef.current === 'title' && (key === 'enter' || key === ' ')) {
        e.preventDefault();
        startNewGame();
        return;
      }

      if (phaseRef.current === 'gameover' && (key === 'enter' || key === ' ')) {
        e.preventDefault();
        startNewGame();
        return;
      }

      if (key === 'm') {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      if (key === 'r' && (phaseRef.current === 'playing' || phaseRef.current === 'paused' || phaseRef.current === 'gameover')) {
        e.preventDefault();
        startNewGame();
        return;
      }

      if (key === 'p' || key === 'escape') {
        if (phaseRef.current === 'playing' || phaseRef.current === 'paused') {
          e.preventDefault();
          handleTogglePause();
        }
      }
    };

    const onBlur = () => {
      cancelActiveDrag();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
    };
  }, [cancelActiveDrag, handleToggleMute, handleTogglePause, startNewGame]);

  // Apply placement outcome to board, score, tray, FX, and Game Over detection
  const commitPlacement = useCallback(
    (slotIndex: number, anchorRow: number, anchorCol: number) => {
      const piece = trayRef.current[slotIndex];
      if (!piece) return false;

      const outcome = placePieceAndClear(
        boardRef.current,
        piece,
        anchorRow,
        anchorCol,
        statsRef.current.streak
      );
      if (!outcome) return false;

      boardRef.current = outcome.board;
      rendererRef.current?.setState(outcome.board, 'playing');
      rendererRef.current?.triggerPlaceFeedback(
        outcome.placedCells,
        piece.color,
        outcome.score.cellPoints
      );

      if (outcome.score.linesCleared > 0) {
        rendererRef.current?.triggerClearFeedback(
          outcome.clearedCells,
          outcome.clearedRows,
          outcome.clearedCols,
          piece.color,
          outcome.score.totalPoints,
          outcome.score.linesCleared,
          outcome.score.newStreak,
          outcome.score.isAllClear
        );
        soundRef.current?.playClear(
          outcome.score.linesCleared,
          outcome.score.newStreak,
          outcome.score.isAllClear
        );
        try {
          navigator.vibrate?.([16, 24, 24]);
        } catch {
          // Ignore unsupported vibrate
        }
      } else {
        soundRef.current?.playPlace(piece.shape.cellCount);
        try {
          navigator.vibrate?.(10);
        } catch {
          // Ignore unsupported vibrate
        }
      }

      const prev = statsRef.current;
      const newScore = prev.score + outcome.score.totalPoints;
      const isNewBest = newScore > prev.bestScore;
      const nextBest = isNewBest ? newScore : prev.bestScore;
      if (isNewBest) {
        saveBestScore(nextBest);
      }

      const comboLevel = Math.max(outcome.score.linesCleared, outcome.score.newStreak);
      const nextStats: GameStats = {
        score: newScore,
        bestScore: nextBest,
        linesCleared: prev.linesCleared + outcome.score.linesCleared,
        maxCombo: Math.max(prev.maxCombo, comboLevel >= 2 ? comboLevel : 0),
        streak: outcome.score.newStreak,
        moves: prev.moves + 1,
        isNewBest: prev.isNewBest || isNewBest,
      };
      statsRef.current = nextStats;
      setStats(nextStats);
      setScoreBumpKey((k) => k + 1);

      // Update tray; auto-deal 3 new blocks when all 3 are used
      let nextTray: Array<TrayPiece | null> = trayRef.current.map((item, idx) =>
        idx === slotIndex ? null : item
      );
      if (nextTray.every((item) => item === null)) {
        nextTray = dealTray(outcome.board, Math.random, undefined, newScore);
        setDealKey((k) => k + 1);
        window.setTimeout(() => {
          soundRef.current?.playDeal();
        }, 120);
      } else {
        nextTray = refreshTrayPlayability(outcome.board, nextTray);
      }

      trayRef.current = nextTray;
      setTray(nextTray);

      // Check Game Over
      if (!checkHasAnyValidMove(outcome.board, nextTray)) {
        clearPendingGameOver();
        gameOverTimerRef.current = window.setTimeout(() => {
          soundRef.current?.playGameOver();
          setPhase('gameover');
          gameOverTimerRef.current = null;
        }, 480);
      }

      return true;
    },
    [clearPendingGameOver]
  );

  // Global pointer listeners while dragging
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current || e.pointerId !== current.pointerId) return;
      e.preventDefault();

      const pieceCenterX = e.clientX;
      const pieceCenterY = e.clientY + current.offsetY;

      // Update floating piece transform directly for zero-lag 60fps drag
      if (dragOverlayRef.current) {
        dragOverlayRef.current.style.transform = `translate3d(${pieceCenterX}px, ${pieceCenterY}px, 0) translate(-50%, -50%)`;
      }

      const renderer = rendererRef.current;
      if (!renderer) return;

      const candidate = renderer.screenToAnchor(pieceCenterX, pieceCenterY, current.piece);
      if (candidate && canPlacePiece(boardRef.current, current.piece.shape, candidate.r, candidate.c)) {
        current.anchor = candidate;
        const preview = findPreviewClearLines(
          boardRef.current,
          current.piece.shape,
          candidate.r,
          candidate.c
        );
        renderer.setDragPreview(current.piece, candidate, preview);
      } else {
        current.anchor = null;
        renderer.setDragPreview(null, null, { rows: [], cols: [] });
      }
      current.clientX = e.clientX;
      current.clientY = e.clientY;
    };

    const onPointerEnd = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current || e.pointerId !== current.pointerId) return;

      const { slotIndex, anchor } = current;
      dragRef.current = null;
      setDragVisual(null);
      rendererRef.current?.setDragPreview(null, null, { rows: [], cols: [] });

      if (phaseRef.current !== 'playing') return;

      if (anchor) {
        const ok = commitPlacement(slotIndex, anchor.r, anchor.c);
        if (!ok) {
          soundRef.current?.playReject();
        }
      } else {
        soundRef.current?.playReject();
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
    };
  }, [commitPlacement]);

  const handleTrayPointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    slotIndex: number,
    piece: TrayPiece
  ) => {
    if (phaseRef.current !== 'playing' || gameOverTimerRef.current !== null) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.preventDefault();
    soundRef.current?.unlock();
    soundRef.current?.playPickup();

    const renderer = rendererRef.current;
    const metrics = renderer?.getMetrics();
    const cellSize = metrics ? metrics.cellSize : 40;
    const gap = metrics ? metrics.gap : 4;
    const offsetY = e.pointerType === 'touch' ? TOUCH_DRAG_OFFSET_Y : 0;

    const dragState: DragState = {
      slotIndex,
      piece,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      clientX: e.clientX,
      clientY: e.clientY,
      offsetY,
      cellSize,
      gap,
      anchor: null,
    };

    const candidate = renderer?.screenToAnchor(e.clientX, e.clientY + offsetY, piece) ?? null;
    if (candidate && canPlacePiece(boardRef.current, piece.shape, candidate.r, candidate.c)) {
      dragState.anchor = candidate;
      const preview = findPreviewClearLines(boardRef.current, piece.shape, candidate.r, candidate.c);
      renderer?.setDragPreview(piece, candidate, preview);
    }

    dragRef.current = dragState;
    setDragVisual(dragState);
  };

  const activeDraggingSlot = dragVisual?.slotIndex ?? -1;

  return (
    <main className="game-surface relative h-[100dvh] w-full flex flex-col items-center justify-between px-3 sm:px-6 py-3 sm:py-5 overflow-hidden select-none">
      {/* Unified Compact Top HUD */}
      <header
        className={`w-full max-w-[500px] grid grid-cols-[1fr_auto_1fr] items-center gap-2 shrink-0 pt-1 ${
          phase === 'title' ? 'invisible pointer-events-none' : ''
        }`}
      >
        {/* Best Score */}
        <div className="flex flex-col items-start justify-self-start">
          <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
            <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
            Kỷ lục
          </span>
          <span
            data-testid="best-score"
            className="font-display text-xl sm:text-2xl font-bold text-amber-200 tabular-nums leading-tight"
          >
            {stats.bestScore.toLocaleString('vi-VN')}
          </span>
        </div>

        {/* Live Hero Score */}
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Điểm</span>
            {stats.streak >= 2 && (
              <span className="text-sky-300 font-bold tabular-nums">
                · Chuỗi ×{stats.streak}
              </span>
            )}
          </div>
          <span
            key={scoreBumpKey}
            data-testid="current-score"
            className="animate-score-bump font-display text-4xl sm:text-5xl font-extrabold text-white tabular-nums leading-none tracking-tight"
          >
            {stats.score.toLocaleString('vi-VN')}
          </span>
        </div>

        {/* Utility Icon Buttons */}
        <div className="flex items-center justify-end gap-1.5 justify-self-end">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              handleToggleMute();
            }}
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            aria-pressed={muted}
            title={muted ? 'Bật âm thanh (M)' : 'Tắt âm thanh (M)'}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-800/80 hover:bg-slate-700/90 border border-slate-700/60 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 sm:w-[18px] sm:h-[18px]" /> : <Volume2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              handleTogglePause();
            }}
            aria-label="Tạm dừng"
            title="Tạm dừng (P)"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-800/80 hover:bg-slate-700/90 border border-slate-700/60 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              startNewGame();
            }}
            aria-label="Chơi lại"
            title="Chơi lại (R)"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-800/80 hover:bg-slate-700/90 border border-slate-700/60 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>
        </div>
      </header>

      {/* Center 8x8 Canvas Board */}
      <div
        ref={boardWrapRef}
        className="relative flex-1 min-h-0 w-full flex items-center justify-center my-2 sm:my-3"
      >
        <div
          className="relative w-full max-w-[500px] max-h-full aspect-square flex items-center justify-center rounded-[16px] sm:rounded-[21px]"
          style={{ boxShadow: '0 22px 48px -12px rgba(0, 0, 0, 0.65)' }}
        >
          <canvas
            ref={canvasRef}
            data-testid="game-board"
            className="w-full h-full block touch-none"
            aria-label="Bàn cờ xếp hình 8×8"
          />
        </div>
      </div>

      {/* Bottom 3-Piece Tray Dock */}
      <section
        aria-label="Khay 3 khối hình"
        className={`w-full max-w-[500px] h-[118px] sm:h-[138px] shrink-0 grid grid-cols-3 gap-2 sm:gap-3 rounded-2xl bg-[#10182b]/85 border border-slate-800/80 px-2 sm:px-3 py-2 shadow-xl ${
          phase === 'title' ? 'invisible pointer-events-none' : ''
        }`}
      >
        {tray.map((piece, idx) => {
          const isDraggingThis = activeDraggingSlot === idx;
          if (!piece) {
            return (
              <div
                key={`empty-${dealKey}-${idx}`}
                data-testid={`tray-slot-${idx}`}
                data-has-piece="false"
                className="flex items-center justify-center rounded-xl bg-slate-900/35"
                aria-hidden="true"
              />
            );
          }

          return (
            <button
              key={`piece-${piece.instanceId}-${dealKey}`}
              type="button"
              data-testid={`tray-slot-${idx}`}
              data-has-piece="true"
              data-can-place={piece.canPlace ? 'true' : 'false'}
              data-shape-rows={piece.shape.rows}
              data-shape-cols={piece.shape.cols}
              data-cell-count={piece.shape.cellCount}
              aria-label={`Khối ${idx + 1}: ${piece.shape.name} (${piece.shape.cellCount} ô)${piece.canPlace ? '' : ' - không còn chỗ đặt'}`}
              onPointerDown={(e) => handleTrayPointerDown(e, idx, piece)}
              className={`tray-slot relative flex items-center justify-center rounded-xl bg-slate-900/45 hover:bg-slate-800/55 cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-sky-400 ${
                isDraggingThis ? 'invisible pointer-events-none' : 'animate-tray-deal'
              }`}
              style={{ animationDelay: `${idx * 55}ms` }}
            >
              <PiecePreview
                shape={piece.shape}
                color={piece.color}
                cellSize={
                  Math.max(piece.shape.rows, piece.shape.cols) >= 5
                    ? Math.round(trayCellSize * 0.62)
                    : Math.max(piece.shape.rows, piece.shape.cols) >= 4
                      ? Math.round(trayCellSize * 0.78)
                      : Math.max(piece.shape.rows, piece.shape.cols) >= 3
                        ? Math.round(trayCellSize * 0.92)
                        : trayCellSize
                }
                gap={Math.max(2, Math.round(trayCellSize * 0.12))}
                dimmed={!piece.canPlace}
              />
            </button>
          );
        })}
      </section>

      {/* Live Floating Dragged Piece Overlay */}
      {dragVisual && (
        <div
          ref={dragOverlayRef}
          className="fixed left-0 top-0 z-50 pointer-events-none"
          style={{
            transform: `translate3d(${dragVisual.clientX}px, ${dragVisual.clientY + dragVisual.offsetY}px, 0) translate(-50%, -50%)`,
          }}
        >
          <PiecePreview
            shape={dragVisual.piece.shape}
            color={dragVisual.piece.color}
            cellSize={dragVisual.cellSize}
            gap={dragVisual.gap}
          />
        </div>
      )}

      {/* Title Screen Overlay */}
      {phase === 'title' && (
        <TitleOverlay bestScore={stats.bestScore} onStart={startNewGame} />
      )}

      {/* Pause Modal */}
      {phase === 'paused' && (
        <PauseModal
          onResume={handleTogglePause}
          onRestart={startNewGame}
          onHome={handleGoHome}
        />
      )}

      {/* Game Over Modal */}
      {phase === 'gameover' && (
        <GameOverModal stats={stats} onRestart={startNewGame} />
      )}
    </main>
  );
}
