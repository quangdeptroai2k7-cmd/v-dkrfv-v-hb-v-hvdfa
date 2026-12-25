import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMoveScore,
  canPlacePiece,
  checkHasAnyValidMove,
  createEmptyBoard,
  createTrayPiece,
  dealTray,
  findPreviewClearLines,
  placePieceAndClear,
} from './rules';
import { PIECE_LIBRARY } from './shapes';
import { BOARD_SIZE, type PieceShape } from './types';

function shapeById(id: string): PieceShape {
  const found = PIECE_LIBRARY.find((s) => s.id === id);
  assert.ok(found, `Expected shape ${id} to exist`);
  return found;
}

test('createEmptyBoard returns an 8x8 grid of nulls', () => {
  const board = createEmptyBoard();
  assert.equal(board.length, BOARD_SIZE);
  for (const row of board) {
    assert.equal(row.length, BOARD_SIZE);
    assert.ok(row.every((cell) => cell === null));
  }
});

test('canPlacePiece checks bounds and prevents overlap', () => {
  const board = createEmptyBoard();
  const sq2 = shapeById('sq_2x2');

  assert.equal(canPlacePiece(board, sq2, 0, 0), true);
  assert.equal(canPlacePiece(board, sq2, 6, 6), true);
  assert.equal(canPlacePiece(board, sq2, 7, 6), false);
  assert.equal(canPlacePiece(board, sq2, 6, 7), false);
  assert.equal(canPlacePiece(board, sq2, -1, 0), false);

  board[1][1] = 'coral';
  assert.equal(canPlacePiece(board, sq2, 0, 0), false);
  assert.equal(canPlacePiece(board, sq2, 1, 1), false);
  assert.equal(canPlacePiece(board, sq2, 2, 0), true);
});

test('placing a block adds +1 point per cell and rejects invalid overlap', () => {
  const board = createEmptyBoard();
  const tri = createTrayPiece(shapeById('tri_h'), true, 1);

  const outcome = placePieceAndClear(board, tri, 0, 0, 0);
  assert.ok(outcome);
  assert.equal(outcome.score.cellPoints, 3);
  assert.equal(outcome.score.linePoints, 0);
  assert.equal(outcome.score.totalPoints, 3);
  assert.equal(outcome.board[0][0], tri.color);
  assert.equal(outcome.board[0][1], tri.color);
  assert.equal(outcome.board[0][2], tri.color);

  const overlap = placePieceAndClear(outcome.board, tri, 0, 2, 0);
  assert.equal(overlap, null);
});

test('completing one full row clears it and awards +10 line points plus cell points', () => {
  const board = createEmptyBoard();
  for (let c = 0; c < BOARD_SIZE - 1; c++) {
    board[3][c] = 'sky';
  }
  const dot = createTrayPiece(shapeById('dot'), true, 2);

  const preview = findPreviewClearLines(board, dot.shape, 3, 7);
  assert.deepEqual(preview.rows, [3]);
  assert.deepEqual(preview.cols, []);

  const outcome = placePieceAndClear(board, dot, 3, 7, 0);
  assert.ok(outcome);
  assert.deepEqual(outcome.clearedRows, [3]);
  assert.deepEqual(outcome.clearedCols, []);
  assert.equal(outcome.score.cellPoints, 1);
  assert.equal(outcome.score.linePoints, 10);
  assert.equal(outcome.score.comboBonus, 0);
  assert.equal(outcome.score.allClearBonus, 100);
  assert.equal(outcome.score.totalPoints, 111);
  assert.ok(outcome.board[3].every((cell) => cell === null));
});

test('completing a row and column simultaneously clears both with combo bonus', () => {
  const board = createEmptyBoard();
  for (let c = 0; c < BOARD_SIZE; c++) {
    if (c !== 4) board[2][c] = 'emerald';
  }
  for (let r = 0; r < BOARD_SIZE; r++) {
    if (r !== 2) board[r][4] = 'amber';
  }
  // Keep one extra block elsewhere so all-clear does not trigger
  board[7][0] = 'indigo';

  const dot = createTrayPiece(shapeById('dot'), true, 3);
  const preview = findPreviewClearLines(board, dot.shape, 2, 4);
  assert.deepEqual(preview.rows, [2]);
  assert.deepEqual(preview.cols, [4]);

  const outcome = placePieceAndClear(board, dot, 2, 4, 0);
  assert.ok(outcome);
  assert.deepEqual(outcome.clearedRows, [2]);
  assert.deepEqual(outcome.clearedCols, [4]);
  // Intersection cell (2,4) must only be counted once in clearedCells
  assert.equal(outcome.clearedCells.length, 15);
  assert.equal(outcome.score.cellPoints, 1);
  assert.equal(outcome.score.linePoints, 20);
  assert.equal(outcome.score.comboBonus, 10);
  assert.equal(outcome.score.isAllClear, false);
  assert.equal(outcome.score.totalPoints, 31);
  assert.equal(outcome.board[7][0], 'indigo');
  assert.equal(outcome.board[2][4], null);
});

test('calculateMoveScore applies streak bonus on consecutive clears', () => {
  const first = calculateMoveScore(4, 1, 0, false);
  assert.equal(first.newStreak, 1);
  assert.equal(first.streakBonus, 0);
  assert.equal(first.totalPoints, 14);

  const second = calculateMoveScore(4, 1, first.newStreak, false);
  assert.equal(second.newStreak, 2);
  assert.equal(second.streakBonus, 10);
  assert.equal(second.totalPoints, 24);

  const miss = calculateMoveScore(3, 0, second.newStreak, false);
  assert.equal(miss.newStreak, 0);
  assert.equal(miss.streakBonus, 0);
  assert.equal(miss.totalPoints, 3);
});

test('checkHasAnyValidMove triggers Game Over when no remaining tray piece fits', () => {
  const board = createEmptyBoard();
  // Checkerboard leaves zero 2x2 or 1x2 spaces
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if ((r + c) % 2 === 0) board[r][c] = 'plum';
    }
  }

  const bigTray = [
    createTrayPiece(shapeById('domino_h'), false, 10),
    createTrayPiece(shapeById('sq_2x2'), false, 11),
    null,
  ];
  assert.equal(checkHasAnyValidMove(board, bigTray), false);

  const withDot = [
    createTrayPiece(shapeById('sq_2x2'), false, 12),
    createTrayPiece(shapeById('dot'), true, 13),
    null,
  ];
  assert.equal(checkHasAnyValidMove(board, withDot), true);
});

test('dealTray always deals 3 pieces and guarantees at least one playable shape when room exists', () => {
  const board = createEmptyBoard();
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if ((r + c) % 2 === 0) board[r][c] = 'teal';
    }
  }
  let seed = 0.37;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const tray = dealTray(board, rng, 100);
  assert.equal(tray.length, 3);
  assert.ok(tray.every((p) => p !== null));
  assert.equal(checkHasAnyValidMove(board, tray), true);
});
