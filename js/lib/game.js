/* Game state and checking logic, independent of the DOM.
 *
 * One physical board cell maps to one crossword cell. A cell can belong to
 * an across slot, a down slot, or both. Letters placed by the user live in
 * `letters`; they are never overwritten by the game, so a wrong entry stays
 * stored (and is spoken as "not correct") until the user replaces it.
 */

import { GRID } from './geometry.js';

export const A = 'A';
export const D = 'D';

export function createState(puzzle) {
  return {
    puzzle,
    letters: new Array(GRID * GRID).fill(''),
    selected: null,
    dir: null,
    mistakes: 0,
    checks: 0,
    hints: 0,
    startedAt: Date.now(),
    completedAt: null,
    lastSlotId: null,
  };
}

export function indexOf(row, col) {
  return row * GRID + col;
}

export function slotAt(state, index, dir) {
  const cell = state.puzzle.cells[index];
  if (!cell || cell.blocked) return null;
  const id = dir === D ? cell.down : cell.across;
  if (id == null) return null;
  return state.puzzle.slots[id] || null;
}

export function slotsAt(state, index) {
  const cell = state.puzzle.cells[index];
  const out = [];
  if (!cell || cell.blocked) return out;
  if (cell.across != null) out.push(state.puzzle.slots[cell.across]);
  if (cell.down != null) out.push(state.puzzle.slots[cell.down]);
  return out;
}

export function activeSlot(state) {
  if (state.selected == null || !state.dir) return null;
  return slotAt(state, state.selected, state.dir);
}

export function selectCell(state, row, col, preferredDir = null) {
  const index = indexOf(row, col);
  const cell = state.puzzle.cells[index];
  if (!cell || cell.blocked) return { ok: false, reason: 'blocked', cell };
  const options = slotsAt(state, index);
  if (!options.length) return { ok: false, reason: 'no-slot', cell };

  let dir = preferredDir;
  if (dir && !options.some((slot) => slot.dir === dir)) dir = null;
  if (!dir && state.dir && options.some((slot) => slot.dir === state.dir)) dir = state.dir;
  if (!dir) dir = options[0].dir;

  state.selected = index;
  state.dir = dir;
  const slot = slotAt(state, index, dir);
  state.lastSlotId = slot.id;
  return { ok: true, cell, slot, dir };
}

export function selectSlot(state, slotId, position = null) {
  const slot = state.puzzle.slots[slotId];
  if (!slot) return { ok: false, reason: 'no-slot' };
  state.selected = slot.cells[position == null ? 0 : position];
  state.dir = slot.dir;
  state.lastSlotId = slot.id;
  return { ok: true, slot, cell: state.puzzle.cells[state.selected] };
}

export function deselect(state) {
  state.selected = null;
  state.dir = null;
}

export function positionInSlot(slot, index) {
  return slot.cells.indexOf(index);
}

export function nextCellInSlot(state, slot, index, step = 1) {
  const pos = positionInSlot(slot, index);
  if (pos < 0) return null;
  const target = pos + step;
  if (target < 0 || target >= slot.len) return null;
  return slot.cells[target];
}

/* First cell after `pos` that is not already correctly filled, else the
   last cell of the slot. Keeps the cursor inside the word and avoids
   skipping over letters supplied by crossings. */
function nextUnsolvedInSlot(state, slot, pos) {
  for (let p = pos + 1; p < slot.len; p++) {
    const idx = slot.cells[p];
    if (state.letters[idx] !== slot.word[p]) return idx;
  }
  return slot.cells[slot.len - 1];
}

export function placeLetter(state, letter) {
  if (state.selected == null || !state.dir) return { ok: false, reason: 'no-selection' };
  const index = state.selected;
  const cell = state.puzzle.cells[index];
  const slot = slotAt(state, index, state.dir);
  if (!slot) return { ok: false, reason: 'no-slot' };
  const ch = String(letter).toUpperCase().slice(0, 1);
  if (!/^[A-Z]$/.test(ch)) return { ok: false, reason: 'bad-letter' };

  const previous = state.letters[index];
  state.letters[index] = ch;
  const correct = ch === cell.answer;
  if (!correct && previous !== ch) state.mistakes += 1;

  const pos = positionInSlot(slot, index);
  const wordComplete = slot.cells.every((idx, p) => state.letters[idx] === slot.word[p]);
  const puzzleComplete = isSolved(state);

  if (correct && !puzzleComplete) {
    const next = nextUnsolvedInSlot(state, slot, pos);
    if (next != null) state.selected = next;
  }
  if (puzzleComplete && !state.completedAt) state.completedAt = Date.now();

  return {
    ok: true,
    correct,
    letter: ch,
    previous,
    cell,
    slot,
    position: pos,
    wordComplete,
    puzzleComplete,
    next: state.selected,
  };
}

export function placeWord(state, word) {
  if (state.selected == null || !state.dir) return { ok: false, reason: 'no-selection' };
  const answer = String(word).trim().toUpperCase();
  if (!/^[A-Z]+$/.test(answer)) return { ok: false, reason: 'bad-word' };
  const slot = activeSlot(state);
  if (!slot) return { ok: false, reason: 'no-slot' };
  if (answer.length !== slot.len) {
    return { ok: false, reason: 'wrong-length', expected: slot.len, actual: answer.length };
  }
  if (slot.cells.length !== slot.len ||
      slot.cells.some((index) => slotAt(state, index, slot.dir)?.id !== slot.id)) {
    return { ok: false, reason: 'no-slot' };
  }

  const selected = state.selected;
  let correct = 0;
  let puzzleComplete = false;
  for (let position = 0; position < slot.len; position++) {
    state.selected = slot.cells[position];
    const result = placeLetter(state, answer[position]);
    if (!result.ok) {
      state.selected = selected;
      return result;
    }
    if (result.correct) correct++;
    puzzleComplete ||= result.puzzleComplete;
  }
  state.selected = selected;
  return {
    ok: true,
    word: answer,
    slot,
    correct,
    wrong: slot.len - correct,
    total: slot.len,
    puzzleComplete,
  };
}

export function clearSelected(state) {
  if (state.selected == null) return { ok: false, reason: 'no-selection' };
  const previous = state.letters[state.selected];
  state.letters[state.selected] = '';
  return { ok: true, previous, index: state.selected };
}

export function isSolved(state) {
  for (const cell of state.puzzle.cells) {
    if (cell.blocked) continue;
    if (state.letters[cell.index] !== cell.answer) return false;
  }
  return true;
}

/* Move to the next/previous clue in numbering order (across before down
   for equal numbers). Returns the selected slot. */
export function moveSlot(state, step = 1) {
  const ordered = state.puzzle.slots
    .slice()
    .sort((a, b) => a.number - b.number || (a.dir === A ? -1 : 1) - (b.dir === A ? -1 : 1));
  if (!ordered.length) return null;
  let pos = ordered.findIndex((slot) => slot.id === state.lastSlotId);
  if (pos < 0) pos = 0;
  else {
    pos = (pos + step + ordered.length) % ordered.length;
  }
  const slot = ordered[pos];
  selectSlot(state, slot.id);
  return slot;
}

export function checkBoard(state) {
  let correct = 0;
  let wrong = 0;
  let empty = 0;
  let total = 0;
  for (const cell of state.puzzle.cells) {
    if (cell.blocked) continue;
    total++;
    const ch = state.letters[cell.index];
    if (!ch) empty++;
    else if (ch === cell.answer) correct++;
    else wrong++;
  }
  const slots = state.puzzle.slots.map((slot) => {
    let c = 0;
    let w = 0;
    let e = 0;
    for (let p = 0; p < slot.len; p++) {
      const ch = state.letters[slot.cells[p]];
      if (!ch) e++;
      else if (ch === slot.word[p]) c++;
      else w++;
    }
    return { slot, correct: c, wrong: w, empty: e, complete: c === slot.len };
  });
  state.checks += 1;
  return {
    correct,
    wrong,
    empty,
    total,
    slots,
    solved: correct === total,
    openSlots: slots.filter((s) => !s.complete),
  };
}

export function progress(state) {
  let correct = 0;
  let total = 0;
  for (const cell of state.puzzle.cells) {
    if (cell.blocked) continue;
    total++;
    if (state.letters[cell.index] === cell.answer) correct++;
  }
  return { correct, total };
}

export function describeCell(state, index = state.selected, dir = state.dir) {
  if (index == null) return 'No cell selected.';
  const cell = state.puzzle.cells[index];
  if (!cell || cell.blocked) return 'Blocked cell.';
  const pos = cell.dir === dir || dir === D ? cell.downPos : cell.acrossPos;
  const slot = dir ? slotAt(state, index, dir) : null;
  const base = `Row ${String.fromCharCode(65 + cell.row)}, column ${cell.col + 1}.`;
  if (!slot) return base;
  const p = positionInSlot(slot, index);
  return `${base} ${slot.number} ${slot.dir === A ? 'across' : 'down'}, letter ${p + 1} of ${slot.len}.`;
}

export function elapsedMs(state) {
  const end = state.completedAt || Date.now();
  return Math.max(0, end - state.startedAt);
}

export function formatDuration(ms) {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
