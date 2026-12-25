import { generateSmartTray } from './pieceGenerator';
import { PIECE_LIBRARY, TOTAL_SHAPE_WEIGHT } from './shapes';
import {
  BOARD_SIZE,
  type BoardGrid,
  type CellCoord,
  type ClearPreview,
  type ColorId,
  type PieceShape,
  type PlacementOutcome,
  type ScoreBreakdown,
  type TrayPiece,
} from './types';

export function createEmptyBoard(): BoardGrid {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null)
  );
}

export function cloneBoard(board: BoardGrid): BoardGrid {
  return board.map((row) => row.slice());
}

export function isBoardEmpty(board: BoardGrid): boolean {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] !== null) return false;
    }
  }
  return true;
}

export function canPlacePiece(
  board: BoardGrid,
  shape: PieceShape,
  anchorRow: number,
  anchorCol: number
): boolean {
  for (let r = 0; r < shape.rows; r++) {
    for (let c = 0; c < shape.cols; c++) {
      if (shape.matrix[r][c] !== 1) continue;
      const br = anchorRow + r;
      const bc = anchorCol + c;
      if (br < 0 || br >= BOARD_SIZE || bc < 0 || bc >= BOARD_SIZE) {
        return false;
      }
      if (board[br][bc] !== null) {
        return false;
      }
    }
  }
  return true;
}

export function getValidPlacements(board: BoardGrid, shape: PieceShape): CellCoord[] {
  const valid: CellCoord[] = [];
  for (let r = 0; r <= BOARD_SIZE - shape.rows; r++) {
    for (let c = 0; c <= BOARD_SIZE - shape.cols; c++) {
      if (canPlacePiece(board, shape, r, c)) {
        valid.push({ r, c });
      }
    }
  }
  return valid;
}

export function hasAnyPlacementForShape(board: BoardGrid, shape: PieceShape): boolean {
  for (let r = 0; r <= BOARD_SIZE - shape.rows; r++) {
    for (let c = 0; c <= BOARD_SIZE - shape.cols; c++) {
      if (canPlacePiece(board, shape, r, c)) {
        return true;
      }
    }
  }
  return false;
}

export function findPreviewClearLines(
  board: BoardGrid,
  shape: PieceShape,
  anchorRow: number,
  anchorCol: number
): ClearPreview {
  if (!canPlacePiece(board, shape, anchorRow, anchorCol)) {
    return { rows: [], cols: [] };
  }

  const temp = cloneBoard(board);
  for (let r = 0; r < shape.rows; r++) {
    for (let c = 0; c < shape.cols; c++) {
      if (shape.matrix[r][c] === 1) {
        temp[anchorRow + r][anchorCol + c] = shape.color;
      }
    }
  }

  const rows: number[] = [];
  const cols: number[] = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    let full = true;
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (temp[r][c] === null) {
        full = false;
        break;
      }
    }
    if (full) rows.push(r);
  }

  for (let c = 0; c < BOARD_SIZE; c++) {
    let full = true;
    for (let r = 0; r < BOARD_SIZE; r++) {
      if (temp[r][c] === null) {
        full = false;
        break;
      }
    }
    if (full) cols.push(c);
  }

  return { rows, cols };
}

/**
 * Calculate score for a single move:
 * - +1 per placed cell
 * - +10 per cleared row or column
 * - Multi-line simultaneous combo bonus: (k * (k - 1)) * 5  (2 lines: +10 bonus -> 30 total; 3 lines: +30 -> 60; 4 lines: +60 -> 100)
 * - Consecutive clear streak bonus: (streak - 1) * 10 when clearing lines back-to-back
 * - All-clear bonus: +100 when clearing the entire board
 */
export function calculateMoveScore(
  cellCount: number,
  linesCleared: number,
  previousStreak: number,
  isAllClear: boolean
): ScoreBreakdown {
  const cellPoints = cellCount;
  const linePoints = linesCleared * 10;
  const comboBonus = linesCleared >= 2 ? linesCleared * (linesCleared - 1) * 5 : 0;
  const newStreak = linesCleared > 0 ? previousStreak + 1 : 0;
  const streakBonus = linesCleared > 0 && newStreak >= 2 ? (newStreak - 1) * 10 : 0;
  const allClearBonus = isAllClear && linesCleared > 0 ? 100 : 0;

  return {
    cellPoints,
    linePoints,
    comboBonus,
    streakBonus,
    allClearBonus,
    totalPoints: cellPoints + linePoints + comboBonus + streakBonus + allClearBonus,
    linesCleared,
    newStreak,
    isAllClear: isAllClear && linesCleared > 0,
  };
}

export function placePieceAndClear(
  board: BoardGrid,
  piece: TrayPiece,
  anchorRow: number,
  anchorCol: number,
  previousStreak: number
): PlacementOutcome | null {
  if (!canPlacePiece(board, piece.shape, anchorRow, anchorCol)) {
    return null;
  }

  const nextBoard = cloneBoard(board);
  const placedCells: CellCoord[] = [];

  for (let r = 0; r < piece.shape.rows; r++) {
    for (let c = 0; c < piece.shape.cols; c++) {
      if (piece.shape.matrix[r][c] === 1) {
        const br = anchorRow + r;
        const bc = anchorCol + c;
        nextBoard[br][bc] = piece.color;
        placedCells.push({ r: br, c: bc });
      }
    }
  }

  const clearedRows: number[] = [];
  const clearedCols: number[] = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    if (nextBoard[r].every((cell) => cell !== null)) {
      clearedRows.push(r);
    }
  }

  for (let c = 0; c < BOARD_SIZE; c++) {
    let full = true;
    for (let r = 0; r < BOARD_SIZE; r++) {
      if (nextBoard[r][c] === null) {
        full = false;
        break;
      }
    }
    if (full) clearedCols.push(c);
  }

  const clearedKeySet = new Set<string>();
  const clearedCells: Array<{ r: number; c: number; color: ColorId }> = [];

  for (const r of clearedRows) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const key = `${r},${c}`;
      if (!clearedKeySet.has(key) && nextBoard[r][c] !== null) {
        clearedKeySet.add(key);
        clearedCells.push({ r, c, color: nextBoard[r][c] as ColorId });
      }
    }
  }

  for (const c of clearedCols) {
    for (let r = 0; r < BOARD_SIZE; r++) {
      const key = `${r},${c}`;
      if (!clearedKeySet.has(key) && nextBoard[r][c] !== null) {
        clearedKeySet.add(key);
        clearedCells.push({ r, c, color: nextBoard[r][c] as ColorId });
      }
    }
  }

  for (const cell of clearedCells) {
    nextBoard[cell.r][cell.c] = null;
  }

  const linesCleared = clearedRows.length + clearedCols.length;
  const allClear = linesCleared > 0 && isBoardEmpty(nextBoard);
  const score = calculateMoveScore(piece.shape.cellCount, linesCleared, previousStreak, allClear);

  return {
    board: nextBoard,
    placedCells,
    clearedRows,
    clearedCols,
    clearedCells,
    score,
  };
}

export function refreshTrayPlayability(
  board: BoardGrid,
  tray: Array<TrayPiece | null>
): Array<TrayPiece | null> {
  return tray.map((item) => {
    if (!item) return null;
    return {
      ...item,
      canPlace: hasAnyPlacementForShape(board, item.shape),
    };
  });
}

export function checkHasAnyValidMove(
  board: BoardGrid,
  tray: Array<TrayPiece | null>
): boolean {
  for (const item of tray) {
    if (item && hasAnyPlacementForShape(board, item.shape)) {
      return true;
    }
  }
  return false;
}

export function pickWeightedShape(rng: () => number = Math.random): PieceShape {
  let roll = rng() * TOTAL_SHAPE_WEIGHT;
  for (const shape of PIECE_LIBRARY) {
    roll -= shape.weight;
    if (roll <= 0) return shape;
  }
  return PIECE_LIBRARY[0];
}

let nextInstanceCounter = 1;

export function createTrayPiece(shape: PieceShape, canPlace = true, instanceId?: number): TrayPiece {
  return {
    instanceId: instanceId ?? nextInstanceCounter++,
    shape,
    color: shape.color,
    canPlace,
  };
}

/**
 * Deals 3 smart, fair, sequentially-solvable pieces tailored to the current
 * board state and adaptive difficulty score. Never mutates `board`.
 */
export function dealTray(
  board: BoardGrid,
  rng: () => number = Math.random,
  idStart?: number,
  score = 0
): Array<TrayPiece | null> {
  return generateSmartTray(board, createTrayPiece, {
    score,
    rng,
    idStart,
  });
}
