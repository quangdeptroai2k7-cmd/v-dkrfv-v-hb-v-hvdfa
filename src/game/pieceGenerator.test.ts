import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeBoard,
  findSolvableSequence,
  generateSmartTray,
  getDifficultyProfile,
  scoreCandidateTrio,
  verifyTrioSolvableExhaustive,
} from './pieceGenerator';
import { cloneBoard, createEmptyBoard, createTrayPiece, placePieceAndClear } from './rules';
import { PIECE_LIBRARY } from './shapes';
import { BOARD_SIZE, type BoardGrid, type PieceShape, type TrayPiece } from './types';

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function shapeById(id: string): PieceShape {
  const found = PIECE_LIBRARY.find((s) => s.id === id);
  assert.ok(found, `Expected shape ${id} to exist`);
  return found;
}

function buildBoard(rows: string[]): BoardGrid {
  const board = createEmptyBoard();
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (rows[r][c] === '#') board[r][c] = 'sky';
    }
  }
  return board;
}

function replaySolutionWithRealRules(
  board: BoardGrid,
  shapes: [PieceShape, PieceShape, PieceShape],
  solution: NonNullable<ReturnType<typeof verifyTrioSolvableExhaustive>>
): void {
  let simBoard = cloneBoard(board);
  let totalCleared = 0;
  for (let i = 0; i < 3; i++) {
    const step = solution.steps[i];
    assert.equal(step.shapeIndex, solution.order[i]);
    const piece: TrayPiece = createTrayPiece(shapes[step.shapeIndex], true, i + 1);
    const outcome = placePieceAndClear(simBoard, piece, step.r, step.c, 0);
    assert.ok(
      outcome,
      `Step ${i} (${piece.shape.id} at ${step.r},${step.c}) must be valid under real rules`
    );
    assert.equal(
      outcome.score.linesCleared,
      step.clearedLines,
      `Step ${i} cleared lines from bitboard must match rules.ts`
    );
    totalCleared += outcome.score.linesCleared;
    simBoard = outcome.board;
  }
  assert.equal(totalCleared, solution.totalLinesCleared);
}

function assertTrayFullySolvableAndImmutable(
  board: BoardGrid,
  label: string,
  trials: number,
  scores: number[]
): void {
  const originalSnapshot = JSON.stringify(board);
  const rng = makeRng(4219);

  for (let t = 0; t < trials; t++) {
    const score = scores[t % scores.length];
    const tray = generateSmartTray(board, createTrayPiece, {
      score,
      rng,
      idStart: t * 10 + 1,
    });

    assert.equal(tray.length, 3, `[${label} #${t}] must deal 3 pieces`);
    const nonNull = tray.filter((p): p is TrayPiece => p !== null);
    assert.equal(nonNull.length, 3, `[${label} #${t}] all 3 pieces must be non-null`);

    const shapes = [nonNull[0].shape, nonNull[1].shape, nonNull[2].shape] as [
      PieceShape,
      PieceShape,
      PieceShape,
    ];
    const solution = verifyTrioSolvableExhaustive(board, shapes);
    assert.ok(
      solution,
      `[${label} #${t} score=${score}] trio [${shapes.map((s) => s.id).join(', ')}] must have a valid 3-move sequential order`
    );

    // Cross-check bitboard solution against real rules.ts placement & clearing
    replaySolutionWithRealRules(board, shapes, solution);

    // Real board must remain strictly untouched
    assert.equal(JSON.stringify(board), originalSnapshot, `[${label}] board must not be mutated`);
  }
}

test('Scenario 1: Empty & lightly filled boards always yield diverse solvable trios', () => {
  const empty = createEmptyBoard();
  assertTrayFullySolvableAndImmutable(empty, 'empty', 20, [0, 300, 900]);

  const sparse = buildBoard([
    '........',
    '.##.....',
    '.#......',
    '........',
    '.....#..',
    '....###.',
    '........',
    '........',
  ]);
  assertTrayFullySolvableAndImmutable(sparse, 'sparse', 20, [0, 250, 800]);
});

test('Scenario 2: Nearly full board with narrow clear corridors always yields solvable trios', () => {
  const nearFull = buildBoard([
    '#######.',
    '######.#',
    '#####.##',
    '####.###',
    '###.####',
    '##.#####',
    '#.######',
    '.#######',
  ]);
  assertTrayFullySolvableAndImmutable(nearFull, 'nearFull', 20, [0, 300, 1200]);
});

test('Scenario 3: Fragmented board with many small isolated holes always yields solvable trios', () => {
  const fragmented = buildBoard([
    '.#.#.#.#',
    '#.#.#.#.',
    '.#.#.#.#',
    '#.#.#.#.',
    '.#.#.#.#',
    '#.#.#.#.',
    '.#.#.#.#',
    '#.#.#.#.',
  ]);
  const analysis = analyzeBoard(fragmented);
  assert.ok(analysis.isolatedEmptyCount >= 20, 'Should detect many isolated empty cells');
  assertTrayFullySolvableAndImmutable(fragmented, 'fragmented', 20, [0, 300, 1000]);
});

test('Scenario 4: Board with multiple near-complete rows & columns favors clearing combos', () => {
  const nearComplete = buildBoard([
    '#######.',
    '###.####',
    '#####.##',
    '####.###',
    '##.#####',
    '........',
    '####.###',
    '#######.',
  ]);
  const analysis = analyzeBoard(nearComplete);
  assert.ok(analysis.nearCompleteRows.length >= 4, 'Should detect near-complete rows');

  assertTrayFullySolvableAndImmutable(nearComplete, 'nearComplete', 20, [0, 350, 900]);

  // Verify scorer prefers a line-clearing trio over a non-clearing trio
  const profile = getDifficultyProfile(0);
  const clearingShapes: [PieceShape, PieceShape, PieceShape] = [
    shapeById('dot'),
    shapeById('domino_h'),
    shapeById('tri_h'),
  ];
  const awkwardShapes: [PieceShape, PieceShape, PieceShape] = [
    shapeById('sq_3x3'),
    shapeById('five_v'),
    shapeById('big_l1'),
  ];
  const solClear = findSolvableSequence(nearComplete, clearingShapes);
  const solAwkward = findSolvableSequence(nearComplete, awkwardShapes);
  assert.ok(solClear && solClear.totalLinesCleared > 0, 'Clearing trio should clear lines');
  if (solAwkward) {
    assert.ok(
      scoreCandidateTrio(analysis, clearingShapes, solClear, profile) >
        scoreCandidateTrio(analysis, awkwardShapes, solAwkward, profile),
      'Scoring should favor line-clearing synergistic trios'
    );
  }
});

test('Scenario 5: Complex irregular empty pockets always yield solvable trios', () => {
  const complex = buildBoard([
    '##..####',
    '###...##',
    '##.##..#',
    '#..###.#',
    '#.##...#',
    '##...###',
    '###..###',
    '###.##.#',
  ]);
  assertTrayFullySolvableAndImmutable(complex, 'complex', 20, [0, 400, 1100]);
});

test('Sequential solvability detects trios where piece 3 only fits AFTER piece 1 clears a line', () => {
  // Entire board filled with alternating 2x2-blocking walls except row 0 has 1 missing cell
  // and once row 0 clears, a 3-cell horizontal bar fits in row 0 — NO 3x1 horizontal bar fits initially!
  const board = buildBoard([
    '#.#####.', // row 0 needs 2 cells -> clearing row 0 opens 8 cells horizontally!
    '##.##.##',
    '.##.##.#',
    '##.##.##',
    '#.##.##.',
    '.##.##.#',
    '##.##.##',
    '#.##.##.',
  ]);

  const shapes: [PieceShape, PieceShape, PieceShape] = [
    shapeById('tri_h'), // DOES NOT fit anywhere on initial board!
    shapeById('dot'),
    shapeById('dot'),
  ];

  // Confirm tri_h cannot fit on initial board
  const initialAnalysis = analyzeBoard(board);
  assert.equal(initialAnalysis.placementCounts.get('tri_h'), 0);

  // Yet placing dot + dot clears row 0, unlocking space for tri_h!
  const sol = verifyTrioSolvableExhaustive(board, shapes);
  assert.ok(sol, 'Sequential solver must discover that clearing row 0 unlocks tri_h');
  assert.ok(sol.totalLinesCleared >= 1);
  replaySolutionWithRealRules(board, shapes, sol);
});

test('Adaptive difficulty shifts profile cleanly across score tiers', () => {
  const easy = getDifficultyProfile(0);
  const medium = getDifficultyProfile(300);
  const hard = getDifficultyProfile(900);

  assert.equal(easy.tier, 'easy');
  assert.equal(medium.tier, 'medium');
  assert.equal(hard.tier, 'hard');
  assert.ok(easy.targetAvgCells < medium.targetAvgCells);
  assert.ok(medium.targetAvgCells < hard.targetAvgCells);
  assert.ok(easy.smallBoost > hard.smallBoost);
  assert.ok(hard.largeBoost > easy.largeBoost);
});

test('Smart generator never hangs on a completely locked 64/64 board', () => {
  const full = buildBoard([
    '########',
    '########',
    '########',
    '########',
    '########',
    '########',
    '########',
    '########',
  ]);
  const tray = generateSmartTray(full, createTrayPiece, { rng: makeRng(7) });
  assert.equal(tray.length, 3);
  assert.ok(tray.every((p) => p !== null && !p.canPlace));
});

test('Performance: generating 60 smart trays stays fast (< 250ms total)', () => {
  const boards = [
    createEmptyBoard(),
    buildBoard([
      '#######.',
      '######.#',
      '###.####',
      '####.###',
      '........',
      '##.#####',
      '#.######',
      '#####.##',
    ]),
    buildBoard([
      '##..####',
      '###...##',
      '##.##..#',
      '#..###.#',
      '#.##...#',
      '##...###',
      '###..###',
      '###.##.#',
    ]),
  ];
  const rng = makeRng(99);
  const start = performance.now();
  for (let i = 0; i < 60; i++) {
    generateSmartTray(boards[i % boards.length], createTrayPiece, {
      score: i * 15,
      rng,
    });
  }
  const elapsedMs = performance.now() - start;
  assert.ok(elapsedMs < 250, `Expected 60 smart deals under 250ms, got ${elapsedMs.toFixed(1)}ms`);
});
