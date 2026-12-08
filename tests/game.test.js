import test from 'node:test';
import assert from 'node:assert/strict';
import { A, createState, placeWord, selectSlot } from '../js/lib/game.js';

function createSingleSlotPuzzle(word) {
  const cells = Array.from({ length: 36 }, (_, index) => ({
    index,
    row: Math.floor(index / 6),
    col: index % 6,
    blocked: true,
    answer: '',
    across: null,
    down: null,
  }));
  const slot = {
    id: 0,
    number: 1,
    dir: A,
    cells: word.split('').map((_, position) => 7 + position),
    len: word.length,
    word: word.toUpperCase(),
    clue: 'test answer',
  };
  for (let position = 0; position < slot.len; position++) {
    const cell = cells[slot.cells[position]];
    cell.blocked = false;
    cell.answer = slot.word[position];
    cell.across = slot.id;
  }
  return { cells, slots: [slot] };
}

test('a spoken word fills the complete selected clue and preserves the cursor', () => {
  const puzzle = createSingleSlotPuzzle('CAT');
  const state = createState(puzzle);
  selectSlot(state, 0, 1);
  const selected = state.selected;

  const result = placeWord(state, 'cat');

  assert.equal(result.ok, true);
  assert.equal(result.correct, 3);
  assert.equal(result.wrong, 0);
  assert.deepEqual(puzzle.slots[0].cells.map((index) => state.letters[index]), ['C', 'A', 'T']);
  assert.equal(state.selected, selected);
  assert.equal(state.completedAt !== null, true);
});

test('a spoken word with the wrong length does not change the board', () => {
  const puzzle = createSingleSlotPuzzle('JUMP');
  const state = createState(puzzle);
  selectSlot(state, 0, 2);
  const selected = state.selected;

  const result = placeWord(state, 'cat');

  assert.deepEqual(result, { ok: false, reason: 'wrong-length', expected: 4, actual: 3 });
  assert.equal(state.letters.every((letter) => letter === ''), true);
  assert.equal(state.selected, selected);
});

test('a spoken but incorrect answer is entered and counted for feedback', () => {
  const puzzle = createSingleSlotPuzzle('CAT');
  const state = createState(puzzle);
  selectSlot(state, 0);

  const result = placeWord(state, 'CAB');

  assert.equal(result.ok, true);
  assert.equal(result.correct, 2);
  assert.equal(result.wrong, 1);
  assert.deepEqual(puzzle.slots[0].cells.map((index) => state.letters[index]), ['C', 'A', 'B']);
});
