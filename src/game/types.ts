export const BOARD_SIZE = 8;

export type ColorId =
  | 'coral'
  | 'amber'
  | 'gold'
  | 'emerald'
  | 'sky'
  | 'indigo'
  | 'plum'
  | 'teal';

export interface BlockPalette {
  id: ColorId;
  main: string;
  light: string;
  dark: string;
  rim: string;
  glow: string;
}

export interface CellCoord {
  r: number;
  c: number;
}

export interface PieceShape {
  id: string;
  name: string;
  matrix: number[][];
  rows: number;
  cols: number;
  cellCount: number;
  weight: number;
  color: ColorId;
}

export interface TrayPiece {
  instanceId: number;
  shape: PieceShape;
  color: ColorId;
  canPlace: boolean;
}

export type BoardCell = ColorId | null;
export type BoardGrid = BoardCell[][];

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export interface ScoreBreakdown {
  cellPoints: number;
  linePoints: number;
  comboBonus: number;
  streakBonus: number;
  allClearBonus: number;
  totalPoints: number;
  linesCleared: number;
  newStreak: number;
  isAllClear: boolean;
}

export interface ClearPreview {
  rows: number[];
  cols: number[];
}

export interface PlacementOutcome {
  board: BoardGrid;
  placedCells: CellCoord[];
  clearedRows: number[];
  clearedCols: number[];
  clearedCells: Array<{ r: number; c: number; color: ColorId }>;
  score: ScoreBreakdown;
}

export interface GameStats {
  score: number;
  bestScore: number;
  linesCleared: number;
  maxCombo: number;
  streak: number;
  moves: number;
  isNewBest: boolean;
}
