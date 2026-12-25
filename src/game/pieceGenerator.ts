import { PIECE_LIBRARY } from './shapes';
import {
  BOARD_SIZE,
  type BoardGrid,
  type PieceShape,
  type TrayPiece,
} from './types';

export type DifficultyTier = 'easy' | 'medium' | 'hard';

export interface DifficultyProfile {
  tier: DifficultyTier;
  targetAvgCells: number;
  smallBoost: number;
  mediumBoost: number;
  largeBoost: number;
  complexPenalty: number;
  clearWeight: number;
  flexibilityWeight: number;
  spaceWeight: number;
  synergyWeight: number;
}

export interface BoardAnalysis {
  emptyCount: number;
  filledCount: number;
  fillRatio: number;
  rowFillCounts: number[];
  colFillCounts: number[];
  nearCompleteRows: number[];
  nearCompleteCols: number[];
  isolatedEmptyCount: number;
  regionCount: number;
  maxRegionSize: number;
  placementCounts: Map<string, number>;
  immediateClearMax: Map<string, number>;
  fittingShapes: PieceShape[];
}

export interface SimulatedStep {
  shapeIndex: number;
  shapeId: string;
  r: number;
  c: number;
  clearedLines: number;
}

export interface SolvabilityResult {
  order: [number, number, number];
  steps: [SimulatedStep, SimulatedStep, SimulatedStep];
  totalLinesCleared: number;
  finalLo: number;
  finalHi: number;
  finalEmptyCount: number;
  finalIsolatedEmpty: number;
}

export interface DealOptions {
  score?: number;
  rng?: () => number;
  idStart?: number;
  maxCandidates?: number;
  maxAttempts?: number;
  maxSearchNodes?: number;
}

// ---------------------------------------------------------------------------
// 32-bit Split Bitboard (lo = rows 0..3, hi = rows 4..7)
// Zero heap allocations and zero mutations to the real BoardGrid.
// ---------------------------------------------------------------------------

interface PlacementMask {
  r: number;
  c: number;
  lo: number;
  hi: number;
}

const ROW_MASKS_LO: number[] = [
  0x000000ff,
  0x0000ff00,
  0x00ff0000,
  0xff000000 | 0,
];

const ROW_MASKS_HI: number[] = [
  0x000000ff,
  0x0000ff00,
  0x00ff0000,
  0xff000000 | 0,
];

// Each column spans 1 bit in each of the 4 rows of lo and 4 rows of hi
const COL_MASKS: number[] = Array.from({ length: BOARD_SIZE }, (_, c) => {
  const b = 1 << c;
  return (b | (b << 8) | (b << 16) | (b << 24)) | 0;
});

const PRECOMPUTED_PLACEMENTS = new Map<string, PlacementMask[]>();

for (const shape of PIECE_LIBRARY) {
  const list: PlacementMask[] = [];
  for (let ar = 0; ar <= BOARD_SIZE - shape.rows; ar++) {
    for (let ac = 0; ac <= BOARD_SIZE - shape.cols; ac++) {
      let lo = 0;
      let hi = 0;
      for (let r = 0; r < shape.rows; r++) {
        for (let c = 0; c < shape.cols; c++) {
          if (shape.matrix[r][c] !== 1) continue;
          const br = ar + r;
          const bc = ac + c;
          if (br < 4) {
            lo |= 1 << (br * 8 + bc);
          } else {
            hi |= 1 << ((br - 4) * 8 + bc);
          }
        }
      }
      list.push({ r: ar, c: ac, lo: lo | 0, hi: hi | 0 });
    }
  }
  PRECOMPUTED_PLACEMENTS.set(shape.id, list);
}

function getPlacementsForShape(shape: PieceShape): PlacementMask[] {
  const cached = PRECOMPUTED_PLACEMENTS.get(shape.id);
  if (cached) return cached;

  // Safe fallback for any custom shape passed by tests
  const list: PlacementMask[] = [];
  for (let ar = 0; ar <= BOARD_SIZE - shape.rows; ar++) {
    for (let ac = 0; ac <= BOARD_SIZE - shape.cols; ac++) {
      let lo = 0;
      let hi = 0;
      for (let r = 0; r < shape.rows; r++) {
        for (let c = 0; c < shape.cols; c++) {
          if (shape.matrix[r][c] !== 1) continue;
          const br = ar + r;
          const bc = ac + c;
          if (br < 4) {
            lo |= 1 << (br * 8 + bc);
          } else {
            hi |= 1 << ((br - 4) * 8 + bc);
          }
        }
      }
      list.push({ r: ar, c: ac, lo: lo | 0, hi: hi | 0 });
    }
  }
  return list;
}

export function boardToBitboard(board: BoardGrid): { lo: number; hi: number } {
  let lo = 0;
  let hi = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] === null) continue;
      if (r < 4) {
        lo |= 1 << (r * 8 + c);
      } else {
        hi |= 1 << ((r - 4) * 8 + c);
      }
    }
  }
  return { lo: lo | 0, hi: hi | 0 };
}

function popcount32(x: number): number {
  let v = x | 0;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function countFilledBits(lo: number, hi: number): number {
  return popcount32(lo) + popcount32(hi);
}

interface BitClearResult {
  lo: number;
  hi: number;
  clearedLines: number;
}

function applyPlaceAndClearBits(
  lo: number,
  hi: number,
  mLo: number,
  mHi: number
): BitClearResult {
  const placedLo = (lo | mLo) | 0;
  const placedHi = (hi | mHi) | 0;
  let clearLo = 0;
  let clearHi = 0;
  let clearedLines = 0;

  for (let r = 0; r < 4; r++) {
    const mask = ROW_MASKS_LO[r];
    if ((placedLo & mask) === mask) {
      clearLo |= mask;
      clearedLines++;
    }
  }

  for (let r = 0; r < 4; r++) {
    const mask = ROW_MASKS_HI[r];
    if ((placedHi & mask) === mask) {
      clearHi |= mask;
      clearedLines++;
    }
  }

  for (let c = 0; c < BOARD_SIZE; c++) {
    const mask = COL_MASKS[c];
    if ((placedLo & mask) === mask && (placedHi & mask) === mask) {
      clearLo |= mask;
      clearHi |= mask;
      clearedLines++;
    }
  }

  return {
    lo: (placedLo & ~clearLo) | 0,
    hi: (placedHi & ~clearHi) | 0,
    clearedLines,
  };
}

function countIsolatedEmptyBits(lo: number, hi: number): number {
  let isolated = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const filled =
        r < 4 ? ((lo >>> (r * 8 + c)) & 1) === 1 : ((hi >>> ((r - 4) * 8 + c)) & 1) === 1;
      if (filled) continue;

      let emptyNeighbors = 0;
      if (r > 0) {
        const up = r - 1;
        const f = up < 4 ? ((lo >>> (up * 8 + c)) & 1) === 1 : ((hi >>> ((up - 4) * 8 + c)) & 1) === 1;
        if (!f) emptyNeighbors++;
      }
      if (r < BOARD_SIZE - 1) {
        const dn = r + 1;
        const f = dn < 4 ? ((lo >>> (dn * 8 + c)) & 1) === 1 : ((hi >>> ((dn - 4) * 8 + c)) & 1) === 1;
        if (!f) emptyNeighbors++;
      }
      if (c > 0) {
        const f = r < 4 ? ((lo >>> (r * 8 + c - 1)) & 1) === 1 : ((hi >>> ((r - 4) * 8 + c - 1)) & 1) === 1;
        if (!f) emptyNeighbors++;
      }
      if (c < BOARD_SIZE - 1) {
        const f = r < 4 ? ((lo >>> (r * 8 + c + 1)) & 1) === 1 : ((hi >>> ((r - 4) * 8 + c + 1)) & 1) === 1;
        if (!f) emptyNeighbors++;
      }

      if (emptyNeighbors <= 1) isolated++;
    }
  }
  return isolated;
}

// ---------------------------------------------------------------------------
// Shape Categorization & Adaptive Difficulty
// ---------------------------------------------------------------------------

type ShapeCategory = 'small' | 'line' | 'square' | 'corner' | 'complex';

function getShapeCategory(shape: PieceShape): ShapeCategory {
  if (shape.cellCount <= 2) return 'small';
  if (shape.rows === 1 || shape.cols === 1) return 'line';
  if (shape.id === 'sq_2x2' || shape.id === 'sq_3x3' || shape.id === 'rect_2x3' || shape.id === 'rect_3x2') {
    return 'square';
  }
  if (shape.id.startsWith('tri_l') || shape.id.startsWith('big_l')) return 'corner';
  return 'complex';
}

function getShapeDifficultyScore(shape: PieceShape): number {
  const cat = getShapeCategory(shape);
  let diff = shape.cellCount;
  if (cat === 'complex') diff += 1.4;
  if (cat === 'corner') diff += 0.6;
  if (shape.rows >= 3 && shape.cols >= 3) diff += 1.5;
  if (shape.rows === 5 || shape.cols === 5) diff += 1.2;
  return diff;
}

export function getDifficultyProfile(score = 0): DifficultyProfile {
  if (score < 150) {
    return {
      tier: 'easy',
      targetAvgCells: 3.1,
      smallBoost: 1.35,
      mediumBoost: 1.15,
      largeBoost: 0.55,
      complexPenalty: 8,
      clearWeight: 30,
      flexibilityWeight: 18,
      spaceWeight: 14,
      synergyWeight: 20,
    };
  }
  if (score < 600) {
    return {
      tier: 'medium',
      targetAvgCells: 3.7,
      smallBoost: 1.0,
      mediumBoost: 1.2,
      largeBoost: 0.9,
      complexPenalty: 2,
      clearWeight: 26,
      flexibilityWeight: 14,
      spaceWeight: 12,
      synergyWeight: 22,
    };
  }
  return {
    tier: 'hard',
    targetAvgCells: 4.3,
    smallBoost: 0.8,
    mediumBoost: 1.1,
    largeBoost: 1.22,
    complexPenalty: 0,
    clearWeight: 24,
    flexibilityWeight: 12,
    spaceWeight: 11,
    synergyWeight: 20,
  };
}

// ---------------------------------------------------------------------------
// 1. Board Analysis
// ---------------------------------------------------------------------------

export function analyzeBoard(board: BoardGrid): BoardAnalysis {
  const rowFillCounts = new Array<number>(BOARD_SIZE).fill(0);
  const colFillCounts = new Array<number>(BOARD_SIZE).fill(0);
  let filledCount = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] !== null) {
        filledCount++;
        rowFillCounts[r]++;
        colFillCounts[c]++;
      }
    }
  }

  const nearCompleteRows: number[] = [];
  const nearCompleteCols: number[] = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    if (rowFillCounts[i] >= 5 && rowFillCounts[i] < BOARD_SIZE) nearCompleteRows.push(i);
    if (colFillCounts[i] >= 5 && colFillCounts[i] < BOARD_SIZE) nearCompleteCols.push(i);
  }

  const { lo, hi } = boardToBitboard(board);
  const isolatedEmptyCount = countIsolatedEmptyBits(lo, hi);

  // Connected empty component analysis (BFS with fixed flat arrays)
  const visited = new Uint8Array(BOARD_SIZE * BOARD_SIZE);
  const queue = new Int8Array(BOARD_SIZE * BOARD_SIZE);
  let regionCount = 0;
  let maxRegionSize = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = r * BOARD_SIZE + c;
      if (board[r][c] !== null || visited[idx]) continue;

      regionCount++;
      let head = 0;
      let tail = 0;
      queue[tail++] = idx;
      visited[idx] = 1;

      while (head < tail) {
        const cur = queue[head++];
        const cr = (cur / BOARD_SIZE) | 0;
        const cc = cur % BOARD_SIZE;

        if (cr > 0) {
          const ni = cur - BOARD_SIZE;
          if (!visited[ni] && board[cr - 1][cc] === null) {
            visited[ni] = 1;
            queue[tail++] = ni;
          }
        }
        if (cr < BOARD_SIZE - 1) {
          const ni = cur + BOARD_SIZE;
          if (!visited[ni] && board[cr + 1][cc] === null) {
            visited[ni] = 1;
            queue[tail++] = ni;
          }
        }
        if (cc > 0) {
          const ni = cur - 1;
          if (!visited[ni] && board[cr][cc - 1] === null) {
            visited[ni] = 1;
            queue[tail++] = ni;
          }
        }
        if (cc < BOARD_SIZE - 1) {
          const ni = cur + 1;
          if (!visited[ni] && board[cr][cc + 1] === null) {
            visited[ni] = 1;
            queue[tail++] = ni;
          }
        }
      }

      if (tail > maxRegionSize) maxRegionSize = tail;
    }
  }

  const placementCounts = new Map<string, number>();
  const immediateClearMax = new Map<string, number>();
  const fittingShapes: PieceShape[] = [];

  for (const shape of PIECE_LIBRARY) {
    const masks = getPlacementsForShape(shape);
    let count = 0;
    let bestClear = 0;
    for (let i = 0; i < masks.length; i++) {
      const m = masks[i];
      if ((lo & m.lo) === 0 && (hi & m.hi) === 0) {
        count++;
        if (nearCompleteRows.length > 0 || nearCompleteCols.length > 0) {
          const res = applyPlaceAndClearBits(lo, hi, m.lo, m.hi);
          if (res.clearedLines > bestClear) bestClear = res.clearedLines;
        }
      }
    }
    placementCounts.set(shape.id, count);
    immediateClearMax.set(shape.id, bestClear);
    if (count > 0) fittingShapes.push(shape);
  }

  const emptyCount = BOARD_SIZE * BOARD_SIZE - filledCount;
  return {
    emptyCount,
    filledCount,
    fillRatio: filledCount / (BOARD_SIZE * BOARD_SIZE),
    rowFillCounts,
    colFillCounts,
    nearCompleteRows,
    nearCompleteCols,
    isolatedEmptyCount,
    regionCount,
    maxRegionSize,
    placementCounts,
    immediateClearMax,
    fittingShapes,
  };
}

// ---------------------------------------------------------------------------
// 2. Exact Sequential 3-Piece Solvability Solver (Backtracking + Bitboard)
// ---------------------------------------------------------------------------

const PERMUTATIONS_3: Array<[number, number, number]> = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

function getUniquePermutations(shapes: [PieceShape, PieceShape, PieceShape]): Array<[number, number, number]> {
  const seen = new Set<string>();
  const unique: Array<[number, number, number]> = [];
  for (const perm of PERMUTATIONS_3) {
    const key = `${shapes[perm[0]].id}|${shapes[perm[1]].id}|${shapes[perm[2]].id}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(perm);
    }
  }
  return unique;
}

interface CandidateMove {
  r: number;
  c: number;
  nextLo: number;
  nextHi: number;
  clearedLines: number;
}

function getOrderedMoves(
  lo: number,
  hi: number,
  shape: PieceShape,
  maxBranch: number
): CandidateMove[] {
  const masks = getPlacementsForShape(shape);
  const clearing: CandidateMove[] = [];
  const regular: CandidateMove[] = [];

  for (let i = 0; i < masks.length; i++) {
    const m = masks[i];
    if ((lo & m.lo) !== 0 || (hi & m.hi) !== 0) continue;

    const res = applyPlaceAndClearBits(lo, hi, m.lo, m.hi);
    const move: CandidateMove = {
      r: m.r,
      c: m.c,
      nextLo: res.lo,
      nextHi: res.hi,
      clearedLines: res.clearedLines,
    };

    if (res.clearedLines > 0) {
      clearing.push(move);
    } else if (regular.length < maxBranch) {
      regular.push(move);
    }
  }

  if (clearing.length === 0) {
    return regular;
  }

  // Sort clearing moves highest line clear first
  clearing.sort((a, b) => b.clearedLines - a.clearedLines);
  const combined = clearing.slice(0, maxBranch);
  if (combined.length < maxBranch) {
    const needed = maxBranch - combined.length;
    for (let i = 0; i < regular.length && i < needed; i++) {
      combined.push(regular[i]);
    }
  }
  return combined;
}

/**
 * Simulates all unique placement orders of 3 pieces, including row & column
 * clears after every placement. Uses 32-bit bitboards and a strict node budget
 * so the real board is never mutated and search never freezes.
 */
export function findSolvableSequence(
  board: BoardGrid,
  shapes: [PieceShape, PieceShape, PieceShape],
  maxSearchNodes = 4000
): SolvabilityResult | null {
  const { lo: startLo, hi: startHi } = boardToBitboard(board);
  const perms = getUniquePermutations(shapes);
  const perDepthBranch = [14, 12, 1];
  let nodes = 0;

  let bestResult: SolvabilityResult | null = null;
  let bestScore = -Infinity;
  const maxSolutionsToCompare = 4;
  let foundCount = 0;

  // Deduplicate explored (depth, lo, hi) within each permutation
  for (const perm of perms) {
    if (nodes >= maxSearchNodes) break;

    const visited = new Set<string>();
    const chosen: SimulatedStep[] = [];

    const dfs = (depth: number, lo: number, hi: number, linesSoFar: number): boolean => {
      if (nodes >= maxSearchNodes) return false;
      nodes++;

      const shapeIndex = perm[depth];
      const shape = shapes[shapeIndex];

      if (depth === 2) {
        // Fast check: we only need the single best valid placement for the 3rd piece
        const masks = getPlacementsForShape(shape);
        let bestMove: CandidateMove | null = null;
        for (let i = 0; i < masks.length; i++) {
          const m = masks[i];
          if ((lo & m.lo) !== 0 || (hi & m.hi) !== 0) continue;
          const res = applyPlaceAndClearBits(lo, hi, m.lo, m.hi);
          if (!bestMove || res.clearedLines > bestMove.clearedLines) {
            bestMove = {
              r: m.r,
              c: m.c,
              nextLo: res.lo,
              nextHi: res.hi,
              clearedLines: res.clearedLines,
            };
            if (bestMove.clearedLines >= 2) break;
          }
        }
        if (!bestMove) return false;

        const step2: SimulatedStep = {
          shapeIndex,
          shapeId: shape.id,
          r: bestMove.r,
          c: bestMove.c,
          clearedLines: bestMove.clearedLines,
        };
        const totalLines = linesSoFar + bestMove.clearedLines;
        const emptyCount = BOARD_SIZE * BOARD_SIZE - countFilledBits(bestMove.nextLo, bestMove.nextHi);
        const isolated = countIsolatedEmptyBits(bestMove.nextLo, bestMove.nextHi);
        const quality = totalLines * 40 + emptyCount - isolated * 1.5;

        if (quality > bestScore) {
          bestScore = quality;
          bestResult = {
            order: perm,
            steps: [chosen[0], chosen[1], step2],
            totalLinesCleared: totalLines,
            finalLo: bestMove.nextLo,
            finalHi: bestMove.nextHi,
            finalEmptyCount: emptyCount,
            finalIsolatedEmpty: isolated,
          };
        }

        foundCount++;
        return foundCount >= maxSolutionsToCompare || totalLines > 0;
      }

      const stateKey = `${depth}:${lo}:${hi}`;
      if (visited.has(stateKey)) return false;
      visited.add(stateKey);

      const moves = getOrderedMoves(lo, hi, shape, perDepthBranch[depth]);
      for (let i = 0; i < moves.length; i++) {
        const mv = moves[i];
        chosen[depth] = {
          shapeIndex,
          shapeId: shape.id,
          r: mv.r,
          c: mv.c,
          clearedLines: mv.clearedLines,
        };
        const done = dfs(depth + 1, mv.nextLo, mv.nextHi, linesSoFar + mv.clearedLines);
        if (done) return true;
        if (nodes >= maxSearchNodes) return false;
      }

      return false;
    };

    dfs(0, startLo, startHi, 0);
    // If we already found a strong line-clearing valid sequence, return immediately for crisp perf
    if (bestResult && (bestResult as SolvabilityResult).totalLinesCleared > 0) {
      return bestResult;
    }
    if (foundCount >= maxSolutionsToCompare) {
      return bestResult;
    }
  }

  return bestResult;
}

/**
 * Exhaustive single-shape check without branch pruning for exact verification in tests
 * or tight endgames where every single pocket matters.
 */
export function verifyTrioSolvableExhaustive(
  board: BoardGrid,
  shapes: [PieceShape, PieceShape, PieceShape],
  maxNodes = 25000
): SolvabilityResult | null {
  const { lo: startLo, hi: startHi } = boardToBitboard(board);
  const perms = getUniquePermutations(shapes);
  let nodes = 0;

  for (const perm of perms) {
    const visited = new Set<string>();
    const chosen: SimulatedStep[] = [];

    const dfs = (depth: number, lo: number, hi: number, linesSoFar: number): SolvabilityResult | null => {
      if (nodes >= maxNodes) return null;
      nodes++;

      const shapeIndex = perm[depth];
      const shape = shapes[shapeIndex];
      const masks = getPlacementsForShape(shape);

      if (depth === 2) {
        for (let i = 0; i < masks.length; i++) {
          const m = masks[i];
          if ((lo & m.lo) !== 0 || (hi & m.hi) !== 0) continue;
          const res = applyPlaceAndClearBits(lo, hi, m.lo, m.hi);
          const step2: SimulatedStep = {
            shapeIndex,
            shapeId: shape.id,
            r: m.r,
            c: m.c,
            clearedLines: res.clearedLines,
          };
          return {
            order: perm,
            steps: [chosen[0], chosen[1], step2],
            totalLinesCleared: linesSoFar + res.clearedLines,
            finalLo: res.lo,
            finalHi: res.hi,
            finalEmptyCount: BOARD_SIZE * BOARD_SIZE - countFilledBits(res.lo, res.hi),
            finalIsolatedEmpty: countIsolatedEmptyBits(res.lo, res.hi),
          };
        }
        return null;
      }

      const key = `${depth}:${lo}:${hi}`;
      if (visited.has(key)) return null;
      visited.add(key);

      // Put clearing moves first without dropping any valid move
      const clearing: CandidateMove[] = [];
      const regular: CandidateMove[] = [];
      for (let i = 0; i < masks.length; i++) {
        const m = masks[i];
        if ((lo & m.lo) !== 0 || (hi & m.hi) !== 0) continue;
        const res = applyPlaceAndClearBits(lo, hi, m.lo, m.hi);
        const mv: CandidateMove = {
          r: m.r,
          c: m.c,
          nextLo: res.lo,
          nextHi: res.hi,
          clearedLines: res.clearedLines,
        };
        if (res.clearedLines > 0) clearing.push(mv);
        else regular.push(mv);
      }

      const allMoves = clearing.length > 0 ? clearing.concat(regular) : regular;
      for (let i = 0; i < allMoves.length; i++) {
        const mv = allMoves[i];
        chosen[depth] = {
          shapeIndex,
          shapeId: shape.id,
          r: mv.r,
          c: mv.c,
          clearedLines: mv.clearedLines,
        };
        const found = dfs(depth + 1, mv.nextLo, mv.nextHi, linesSoFar + mv.clearedLines);
        if (found) return found;
        if (nodes >= maxNodes) return null;
      }

      return null;
    };

    const result = dfs(0, startLo, startHi, 0);
    if (result) return result;
  }

  return null;
}

// ---------------------------------------------------------------------------
// 3. Trio Quality Scoring
// ---------------------------------------------------------------------------

export function scoreCandidateTrio(
  analysis: BoardAnalysis,
  shapes: [PieceShape, PieceShape, PieceShape],
  solution: SolvabilityResult,
  profile: DifficultyProfile
): number {
  let score = 0;

  // 1) Line-clear capability (actual simulated clears + near-complete line alignment)
  score += Math.min(4, solution.totalLinesCleared) * profile.clearWeight;

  let immediateClearSum = 0;
  let totalPlacements = 0;
  let minPlacements = Infinity;
  let totalCells = 0;
  let complexCount = 0;
  const categories = new Set<ShapeCategory>();
  const uniqueIds = new Set<string>();

  for (const s of shapes) {
    const immClear = analysis.immediateClearMax.get(s.id) ?? 0;
    immediateClearSum += immClear;

    const pCount = analysis.placementCounts.get(s.id) ?? 0;
    totalPlacements += pCount;
    if (pCount < minPlacements) minPlacements = pCount;

    totalCells += s.cellCount;
    const cat = getShapeCategory(s);
    categories.add(cat);
    uniqueIds.add(s.id);
    if (cat === 'complex') complexCount++;

    // Reward directional alignment with near-complete rows & columns
    if (analysis.nearCompleteRows.length > 0 && s.rows === 1 && s.cols >= 2) {
      score += 7;
    }
    if (analysis.nearCompleteCols.length > 0 && s.cols === 1 && s.rows >= 2) {
      score += 7;
    }
    // Reward gap-filling small pieces when isolated pockets or crowded board exist
    if (s.cellCount <= 2 && (analysis.isolatedEmptyCount >= 2 || analysis.fillRatio > 0.5)) {
      score += 10;
    }
    if (s.cellCount <= 3 && analysis.fillRatio > 0.65) {
      score += 8;
    }
  }

  score += Math.min(4, immediateClearSum) * 8;

  // 2) Placement flexibility (log scale rewards generous agency without drowning other signals)
  const avgPlacements = totalPlacements / 3;
  score += Math.log2(1 + avgPlacements) * (profile.flexibilityWeight * 0.45);
  if (minPlacements >= 1) {
    score += Math.min(12, minPlacements * 1.5);
  } else {
    // At least one shape depends on clearing a line first — still valid, slight realism bump
    score += analysis.fillRatio < 0.55 ? -6 : 4;
  }

  // 3) Inter-piece compatibility & variety
  if (uniqueIds.size === 3) score += profile.synergyWeight;
  else if (uniqueIds.size === 2) score -= 12;
  else score -= 40;

  if (categories.size === 3) score += 14;
  else if (categories.size === 2) score += 8;
  else score -= 10;

  const hasHorizontal = shapes.some((s) => s.cols > s.rows);
  const hasVertical = shapes.some((s) => s.rows > s.cols);
  if (hasHorizontal && hasVertical) score += 9;

  // Avoid overly rigid heavy trios (e.g. 3 giant shapes in one hand)
  const heavyCount = shapes.filter((s) => s.cellCount >= 5).length;
  if (heavyCount >= 3) score -= 35;
  else if (heavyCount === 2) score -= analysis.fillRatio > 0.45 ? 18 : 6;

  // 4) Adaptive difficulty matching
  const avgCells = totalCells / 3;
  const cellDelta = Math.abs(avgCells - profile.targetAvgCells);
  score -= cellDelta * 8;
  if (complexCount >= 2) score -= profile.complexPenalty;

  // 5) Space preservation on the post-trio simulated board
  const deltaEmpty = solution.finalEmptyCount - analysis.emptyCount;
  score += deltaEmpty * (profile.spaceWeight * 0.08);
  score += (solution.finalEmptyCount / 64) * profile.spaceWeight;
  const isolatedDelta = solution.finalIsolatedEmpty - analysis.isolatedEmptyCount;
  score -= Math.max(0, isolatedDelta) * 4.5;

  return score;
}

// ---------------------------------------------------------------------------
// 4. Context-Aware Weighted Sampling & Constructive Guaranteed Fallback
// ---------------------------------------------------------------------------

function buildSamplingPool(
  analysis: BoardAnalysis,
  profile: DifficultyProfile
): Array<{ shape: PieceShape; weight: number }> {
  const pool: Array<{ shape: PieceShape; weight: number }> = [];

  for (const shape of PIECE_LIBRARY) {
    const pCount = analysis.placementCounts.get(shape.id) ?? 0;
    const immClear = analysis.immediateClearMax.get(shape.id) ?? 0;
    const cat = getShapeCategory(shape);
    const diff = getShapeDifficultyScore(shape);

    let w = shape.weight;

    // Adaptive difficulty multiplier
    if (cat === 'small') w *= profile.smallBoost;
    else if (shape.cellCount <= 4) w *= profile.mediumBoost;
    else w *= profile.largeBoost;

    // Board-state awareness
    if (pCount === 0) {
      // Allow unplaced shapes occasionally ONLY if board has near-complete lines to open space
      if (analysis.nearCompleteRows.length > 0 || analysis.nearCompleteCols.length > 0) {
        w *= 0.14;
      } else {
        w *= 0.02;
      }
    } else {
      // Reward shapes with healthy fit & clear potential
      w *= 0.9 + Math.min(0.65, Math.log2(1 + pCount) * 0.14);
      if (immClear > 0) {
        w *= 1 + Math.min(1.1, immClear * 0.45);
      }
    }

    // Match crowded boards gently with smaller/easier connectors
    if (analysis.fillRatio > 0.62) {
      if (shape.cellCount <= 2) w *= 2.4;
      else if (shape.cellCount === 3) w *= 1.5;
      else if (diff >= 5.5) w *= 0.45;
    } else if (analysis.fillRatio > 0.45) {
      if (shape.cellCount <= 3) w *= 1.3;
    }

    // Match near-complete row/col orientation
    if (analysis.nearCompleteRows.length > 0 && shape.rows === 1 && shape.cols >= 2) {
      w *= 1.35;
    }
    if (analysis.nearCompleteCols.length > 0 && shape.cols === 1 && shape.rows >= 2) {
      w *= 1.35;
    }

    if (w > 0.05) {
      pool.push({ shape, weight: w });
    }
  }

  return pool;
}

function pickFromPool(
  pool: Array<{ shape: PieceShape; weight: number }>,
  rng: () => number
): PieceShape {
  let total = 0;
  for (let i = 0; i < pool.length; i++) total += pool[i].weight;
  if (total <= 0) return PIECE_LIBRARY[0];

  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= pool[i].weight;
    if (roll <= 0) return pool[i].shape;
  }
  return pool[pool.length - 1].shape;
}

function pickBestFittingShapesOnBits(
  lo: number,
  hi: number,
  rng: () => number
): Array<{ shape: PieceShape; move: CandidateMove }> {
  const candidates: Array<{ shape: PieceShape; move: CandidateMove; priority: number }> = [];

  for (const shape of PIECE_LIBRARY) {
    const masks = getPlacementsForShape(shape);
    let bestClearMove: CandidateMove | null = null;
    let firstRegularMove: CandidateMove | null = null;
    let fitCount = 0;

    for (let i = 0; i < masks.length; i++) {
      const m = masks[i];
      if ((lo & m.lo) !== 0 || (hi & m.hi) !== 0) continue;
      fitCount++;
      const res = applyPlaceAndClearBits(lo, hi, m.lo, m.hi);
      if (res.clearedLines > 0) {
        if (!bestClearMove || res.clearedLines > bestClearMove.clearedLines) {
          bestClearMove = {
            r: m.r,
            c: m.c,
            nextLo: res.lo,
            nextHi: res.hi,
            clearedLines: res.clearedLines,
          };
        }
      } else if (!firstRegularMove) {
        firstRegularMove = {
          r: m.r,
          c: m.c,
          nextLo: res.lo,
          nextHi: res.hi,
          clearedLines: 0,
        };
      }
    }

    if (fitCount === 0) continue;
    const chosenMove = bestClearMove ?? firstRegularMove;
    if (!chosenMove) continue;

    // Strongly favor clearing lines and varied shapes
    const priority =
      chosenMove.clearedLines * 100 +
      Math.min(18, fitCount) * 1.2 +
      (shape.cellCount <= 3 ? 6 : 0) +
      rng() * 4;

    candidates.push({ shape, move: chosenMove, priority });
  }

  candidates.sort((a, b) => b.priority - a.priority);
  return candidates.map(({ shape, move }) => ({ shape, move }));
}

/**
 * Constructive fallback for very tight / complex boards: directly simulates
 * step 1 -> clear -> step 2 -> clear -> step 3 so the resulting trio is
 * mathematically guaranteed to have at least one valid 3-move order.
 */
function buildGuaranteedSolvableTrio(
  board: BoardGrid,
  rng: () => number
): [PieceShape, PieceShape, PieceShape] | null {
  const { lo: startLo, hi: startHi } = boardToBitboard(board);
  const step0 = pickBestFittingShapesOnBits(startLo, startHi, rng).slice(0, 8);

  for (const c0 of step0) {
    const step1 = pickBestFittingShapesOnBits(c0.move.nextLo, c0.move.nextHi, rng).slice(0, 8);
    for (const c1 of step1) {
      const step2 = pickBestFittingShapesOnBits(c1.move.nextLo, c1.move.nextHi, rng).slice(0, 4);
      if (step2.length > 0) {
        const picked = [c0.shape, c1.shape, step2[0].shape] as [PieceShape, PieceShape, PieceShape];
        // Shuffle display order so players still solve which piece goes first!
        for (let i = picked.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          const tmp = picked[i];
          picked[i] = picked[j];
          picked[j] = tmp;
        }
        return picked;
      }
    }
  }

  return null;
}

function toTrayPieces(
  shapes: [PieceShape, PieceShape, PieceShape],
  analysis: BoardAnalysis,
  createPiece: (shape: PieceShape, canPlace: boolean, instanceId?: number) => TrayPiece,
  idStart?: number
): Array<TrayPiece | null> {
  return shapes.map((shape, idx) =>
    createPiece(
      shape,
      (analysis.placementCounts.get(shape.id) ?? 0) > 0,
      idStart !== undefined ? idStart + idx : undefined
    )
  );
}

/**
 * Generates an intelligent, fair, sequentially-solvable set of 3 pieces
 * tailored to the current 8x8 board state and player score.
 */
export function generateSmartTray(
  board: BoardGrid,
  createPiece: (shape: PieceShape, canPlace: boolean, instanceId?: number) => TrayPiece,
  options: DealOptions = {}
): Array<TrayPiece | null> {
  const {
    score = 0,
    rng = Math.random,
    idStart,
    maxCandidates = 18,
    maxAttempts = 72,
    maxSearchNodes = 3500,
  } = options;

  const analysis = analyzeBoard(board);
  const profile = getDifficultyProfile(score);

  // Completely full locked board (zero shapes fit at all) — avoid infinite loops
  if (analysis.fittingShapes.length === 0) {
    const fallbackShapes: [PieceShape, PieceShape, PieceShape] = [
      PIECE_LIBRARY[0],
      PIECE_LIBRARY[1],
      PIECE_LIBRARY[3],
    ];
    return toTrayPieces(fallbackShapes, analysis, createPiece, idStart);
  }

  const pool = buildSamplingPool(analysis, profile);
  const evaluated: Array<{
    shapes: [PieceShape, PieceShape, PieceShape];
    quality: number;
  }> = [];
  const seenTrios = new Set<string>();

  for (let attempt = 0; attempt < maxAttempts && evaluated.length < maxCandidates; attempt++) {
    const s0 = pickFromPool(pool, rng);
    const s1 = pickFromPool(pool, rng);
    const s2 = pickFromPool(pool, rng);

    // Never deal 3 identical shapes in one set
    if (s0.id === s1.id && s1.id === s2.id) continue;

    // Require at least one shape that can legally be placed on the initial board
    const fit0 = (analysis.placementCounts.get(s0.id) ?? 0) > 0;
    const fit1 = (analysis.placementCounts.get(s1.id) ?? 0) > 0;
    const fit2 = (analysis.placementCounts.get(s2.id) ?? 0) > 0;
    if (!fit0 && !fit1 && !fit2) continue;

    // Deduplicate identical unordered sets
    const sortedKey = [s0.id, s1.id, s2.id].sort().join('|');
    if (seenTrios.has(sortedKey)) continue;
    seenTrios.add(sortedKey);

    const shapes: [PieceShape, PieceShape, PieceShape] = [s0, s1, s2];
    const solution = findSolvableSequence(board, shapes, maxSearchNodes);
    if (!solution) continue;

    const quality = scoreCandidateTrio(analysis, shapes, solution, profile);
    evaluated.push({ shapes, quality });
  }

  if (evaluated.length > 0) {
    evaluated.sort((a, b) => b.quality - a.quality);
    // Pick among the top few high-scoring solvable sets for natural replay variety
    const topK = Math.min(4, evaluated.length);
    const weights = evaluated.slice(0, topK).map((_, i) => topK - i + 0.5);
    let totalW = 0;
    for (const w of weights) totalW += w;
    let roll = rng() * totalW;
    let chosenIndex = 0;
    for (let i = 0; i < weights.length; i++) {
      roll -= weights[i];
      if (roll <= 0) {
        chosenIndex = i;
        break;
      }
    }
    return toTrayPieces(evaluated[chosenIndex].shapes, analysis, createPiece, idStart);
  }

  // Guaranteed constructive fallback for ultra-tight boards
  const guaranteed = buildGuaranteedSolvableTrio(board, rng);
  if (guaranteed) {
    return toTrayPieces(guaranteed, analysis, createPiece, idStart);
  }

  // Absolute last-resort safe return (prevents infinite loops on degenerate boards)
  const safeFit = analysis.fittingShapes[0];
  const fallback: [PieceShape, PieceShape, PieceShape] = [
    safeFit,
    analysis.fittingShapes[Math.min(1, analysis.fittingShapes.length - 1)],
    safeFit,
  ];
  return toTrayPieces(fallback, analysis, createPiece, idStart);
}
