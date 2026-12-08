/* On-device 6x6 puzzle generation, ported from crossword_engine.py /
 * crossword_fill.c with GRID=6.
 *
 * The important 6x6 constraint: with a 3..5 letter vocabulary, a six-cell
 * row cannot hold two slots (3 + block + 3 = 7 cells). Every row therefore
 * contains exactly one 3..5 letter across word, and column runs shorter
 * than 3 are "unchecked" cells that are still part of their across word.
 * That is precisely the firmware's rule 2 (every letter cell belongs to at
 * least one slot). The curated PATTERNS bank below satisfies all firmware
 * pattern rules, including no two-letter runs, connectivity, full coverage
 * and at least 8 slots.
 *
 * Fill is a bitset-free MRV backtracker with forward checking. The
 * vocabulary is tiny (197 words), so plain arrays are faster than bitsets
 * and keep this file dependency-free and testable under Node.
 */

import { PATTERNS } from '../data/patterns.js';
import { WORDS } from '../data/lexicon.js';
import { mulberry32, shuffle } from './rng.js';

export const GRID = 6;
export const MIN_LEN = 3;
export const MAX_LEN = 5;
const NODE_BUDGET = 120000;
const RESTARTS = 8;

export const DIR_ACROSS = 'A';
export const DIR_DOWN = 'D';

/* ------------------------------------------------------------ layout --- */

function runsInRow(blocked, r) {
  const cells = [];
  for (let c = 0; c < GRID; c++) cells.push(blocked[r * GRID + c] ? 1 : 0);
  const runs = [];
  let start = -1;
  for (let i = 0; i <= GRID; i++) {
    const v = i < GRID ? cells[i] : 1;
    if (v === 0 && start < 0) start = i;
    else if (v === 1 && start >= 0) {
      runs.push({ start, len: i - start });
      start = -1;
    }
  }
  return runs;
}

function runsInCol(blocked, c) {
  const runs = [];
  let start = -1;
  for (let i = 0; i <= GRID; i++) {
    const v = i < GRID ? blocked[i * GRID + c] : 1;
    if (v === 0 && start < 0) start = i;
    else if (v === 1 && start >= 0) {
      runs.push({ start, len: i - start });
      start = -1;
    }
  }
  return runs;
}

/* Build the immutable slot/cell layout for one pattern. */
export function buildLayout(pattern) {
  const blocked = new Uint8Array(GRID * GRID).fill(1);
  pattern.rows.forEach(([a, b], r) => {
    for (let c = a; c <= b; c++) blocked[r * GRID + c] = 0;
  });

  const slots = [];
  for (let r = 0; r < GRID; r++) {
    for (const run of runsInRow(blocked, r)) {
      if (run.len < MIN_LEN || run.len > MAX_LEN) continue;
      const cells = [];
      for (let p = 0; p < run.len; p++) cells.push(r * GRID + run.start + p);
      slots.push({
        id: slots.length,
        dir: DIR_ACROSS,
        row: r,
        col: run.start,
        len: run.len,
        cells,
        crossings: [],
        number: 0,
      });
    }
  }
  for (let c = 0; c < GRID; c++) {
    for (const run of runsInCol(blocked, c)) {
      if (run.len < MIN_LEN || run.len > MAX_LEN) continue;
      const cells = [];
      for (let p = 0; p < run.len; p++) cells.push((run.start + p) * GRID + c);
      slots.push({
        id: slots.length,
        dir: DIR_DOWN,
        row: run.start,
        col: c,
        len: run.len,
        cells,
        crossings: [],
        number: 0,
      });
    }
  }

  /* Crossword numbering, row-major over start cells. */
  const numbers = new Array(GRID * GRID).fill(0);
  let next = 0;
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const idx = r * GRID + c;
      if (blocked[idx]) continue;
      const startsAcross =
        runsInRow(blocked, r).some((run) => run.start === c && run.len >= MIN_LEN);
      const startsDown =
        runsInCol(blocked, c).some((run) => run.start === r && run.len >= MIN_LEN);
      if (startsAcross || startsDown) numbers[idx] = ++next;
    }
  }

  const cells = [];
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const idx = r * GRID + c;
      cells.push({
        index: idx,
        row: r,
        col: c,
        blocked: !!blocked[idx],
        across: null,
        down: null,
        acrossPos: -1,
        downPos: -1,
        number: numbers[idx],
        answer: null,
      });
    }
  }

  const owner = new Map();
  for (const slot of slots) {
    slot.number = numbers[slot.cells[0]];
    slot.cells.forEach((idx, p) => {
      const cell = cells[idx];
      if (slot.dir === DIR_ACROSS) {
        cell.across = slot.id;
        cell.acrossPos = p;
      } else {
        cell.down = slot.id;
        cell.downPos = p;
      }
      if (!owner.has(idx)) owner.set(idx, []);
      owner.get(idx).push({ slot: slot.id, pos: p });
    });
  }
  for (const [idx, list] of owner) {
    if (list.length !== 2) continue;
    const [a, b] = list;
    slots[a.slot].crossings.push({ pos: a.pos, slot: b.slot, otherPos: b.pos });
    slots[b.slot].crossings.push({ pos: b.pos, slot: a.slot, otherPos: a.pos });
    cells[idx].crossing = true;
  }

  return { blocked, slots, cells, patternRows: pattern.rows };
}

/* --------------------------------------------------------------- fill --- */

const WORDS_BY_LENGTH = new Map();
for (let i = 0; i < WORDS.length; i++) {
  const len = WORDS[i][0].length;
  if (!WORDS_BY_LENGTH.has(len)) WORDS_BY_LENGTH.set(len, []);
  WORDS_BY_LENGTH.get(len).push(i);
}

const ABORT = Symbol('node-budget');

export function fillLayout(layout, rng, nodeBudget = NODE_BUDGET) {
  const slots = layout.slots;
  const n = slots.length;
  const assign = new Int16Array(n).fill(-1);
  const used = new Set();
  const dom = slots.map((slot) => (WORDS_BY_LENGTH.get(slot.len) || []).slice());
  let nodes = 0;

  function solve() {
    if (++nodes > nodeBudget) throw ABORT;
    let best = -1;
    let bestCount = Infinity;
    for (let i = 0; i < n; i++) {
      if (assign[i] >= 0) continue;
      let count = 0;
      for (const w of dom[i]) if (!used.has(w)) count++;
      if (count === 0) return false;
      if (count < bestCount) {
        bestCount = count;
        best = i;
      }
    }
    if (best < 0) return true;

    const candidates = [];
    for (const w of dom[best]) if (!used.has(w)) candidates.push(w);
    shuffle(rng, candidates);

    for (const wordId of candidates) {
      const word = WORDS[wordId][0];
      const saved = [];
      let ok = true;
      for (const cross of slots[best].crossings) {
        const j = cross.slot;
        if (assign[j] >= 0) continue;
        const ch = word[cross.pos];
        saved.push([j, dom[j]]);
        const narrowed = dom[j].filter((otherId) => WORDS[otherId][0][cross.otherPos] === ch);
        if (narrowed.length === 0) {
          ok = false;
          break;
        }
        dom[j] = narrowed;
      }
      if (ok) {
        assign[best] = wordId;
        used.add(wordId);
        if (solve()) return true;
        used.delete(wordId);
        assign[best] = -1;
      }
      for (const [j, old] of saved) dom[j] = old;
    }
    return false;
  }

  try {
    return solve() ? assign : null;
  } catch (err) {
    if (err === ABORT) return null;
    throw err;
  }
}

/* ---------------------------------------------------------- material --- */

function clueFor(wordId, cluePick) {
  const entry = WORDS[wordId];
  const clue = cluePick === 1 ? entry[2] : entry[1];
  return clue && clue.length ? clue : entry[1];
}

export function materialize(layout, assign, meta) {
  const puzzle = {
    version: 1,
    seed: meta.seed,
    patternIndex: meta.patternIndex,
    patternRows: layout.patternRows,
    slots: layout.slots.map((slot) => ({
      id: slot.id,
      dir: slot.dir,
      row: slot.row,
      col: slot.col,
      len: slot.len,
      number: slot.number,
      cells: slot.cells.slice(),
      word: WORDS[assign[slot.id]][0],
      wordId: assign[slot.id],
      clue: clueFor(assign[slot.id], meta.cluePicks ? meta.cluePicks[slot.id] : 0),
      cluePick: meta.cluePicks ? meta.cluePicks[slot.id] : 0,
    })),
    cells: layout.cells.map((cell) => ({ ...cell })),
  };
  for (const slot of puzzle.slots) {
    for (let p = 0; p < slot.len; p++) {
      const cell = puzzle.cells[slot.cells[p]];
      if (!cell.answer) cell.answer = slot.word[p];
      cell.answer = slot.word[p];
    }
  }
  for (const cell of puzzle.cells) {
    if (!cell.blocked && !cell.answer) {
      throw new Error(`uncovered letter cell at ${cell.row},${cell.col}`);
    }
  }
  return puzzle;
}

/* --------------------------------------------------------- top-level --- */

export function generate(seed, options = {}) {
  const rng = mulberry32(seed >>> 0);
  const order = shuffle(
    rng,
    PATTERNS.map((_, index) => index)
  );
  const restarts = options.restarts ?? RESTARTS;

  for (const patternIndex of order) {
    const layout = buildLayout(PATTERNS[patternIndex]);
    for (let attempt = 0; attempt < restarts; attempt++) {
      const fillRng = mulberry32((rng() * 0x100000000) >>> 0);
      const assign = fillLayout(layout, fillRng, options.nodeBudget ?? NODE_BUDGET);
      if (!assign) continue;
      const cluePicks = [];
      for (let i = 0; i < layout.slots.length; i++) cluePicks.push(rng() < 0.5 ? 1 : 2);
      return materialize(layout, assign, { seed, patternIndex, cluePicks });
    }
  }
  throw new Error('Could not generate a puzzle; pattern bank or vocabulary changed.');
}

/* Rebuild a saved puzzle exactly, without searching. */
export function hydrate(ref) {
  const pattern = PATTERNS[ref.patternIndex];
  if (!pattern) throw new Error('Unknown pattern index');
  const layout = buildLayout(pattern);
  const assign = Int16Array.from(ref.wordIds);
  if (assign.length !== layout.slots.length) throw new Error('Saved puzzle does not match pattern');
  return materialize(layout, assign, {
    seed: ref.seed,
    patternIndex: ref.patternIndex,
    cluePicks: ref.cluePicks,
  });
}

export function puzzleRef(puzzle) {
  return {
    seed: puzzle.seed,
    patternIndex: puzzle.patternIndex,
    wordIds: puzzle.slots.map((slot) => slot.wordId),
    cluePicks: puzzle.slots.map((slot) => slot.cluePick),
  };
}

/* Structural validation used by tests and by the setup screen self-test. */
export function validatePuzzle(puzzle) {
  const errors = [];
  const seenWords = new Set();
  for (const slot of puzzle.slots) {
    if (!slot.word || slot.word.length !== slot.len) errors.push(`slot ${slot.number}${slot.dir} length`);
    if (seenWords.has(slot.word)) errors.push(`duplicate word ${slot.word}`);
    seenWords.add(slot.word);
    for (let p = 0; p < slot.len; p++) {
      const cell = puzzle.cells[slot.cells[p]];
      if (cell.blocked) errors.push(`slot ${slot.number}${slot.dir} overlaps a block`);
      if (cell.answer !== slot.word[p]) errors.push(`slot ${slot.number}${slot.dir} crossing mismatch`);
    }
    if (!slot.clue) errors.push(`slot ${slot.number}${slot.dir} has no clue`);
  }
  for (const cell of puzzle.cells) {
    if (cell.blocked) continue;
    if (!cell.answer) errors.push(`cell ${cell.row},${cell.col} has no answer`);
    if (cell.across == null && cell.down == null) errors.push(`cell ${cell.row},${cell.col} is not in any slot`);
  }
  return errors;
}
