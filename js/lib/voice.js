/* Voice command parser.
 *
 * The board is for blind and low-vision solvers, so recognition has to be
 * forgiving: "D3", "delta three", "dee 3", "row D column three" and
 * "column 3 row D" must all resolve to the same cell. Recognition errors
 * are handled by returning several alternatives from the ASR layer and
 * letting the caller try each parse.
 *
 * Intents:
 *   select       { coord, dir? }
 *   enterLetter  { letter, coord? }
 *   enterWord    { word, coord? }
 *   slot         { number, dir }         e.g. "clue 4 across"
 *   check | deselect | repeat | newPuzzle | help | status | where
 *   direction    { dir }
 *   nextSlot | prevSlot
 *   readBoard | readRow { row }
 *   language     { lang }               e.g. "change language to Hindi"
 *   unknown
 */

import { detectLanguageRequest } from './i18n.js';

const LETTER_NAMES = {
  ay: 'a', aye: 'a', bee: 'b', be: 'b', cee: 'c', see: 'c', sea: 'c',
  dee: 'd', ee: 'e', eff: 'f', ef: 'f', gee: 'g', aitch: 'h', haitch: 'h',
  eye: 'i', jay: 'j', kay: 'k', ell: 'l', el: 'l', em: 'm', en: 'n',
  oh: 'o', owe: 'o', pee: 'p', pea: 'p', cue: 'q', queue: 'q', are: 'r',
  ar: 'r', ess: 's', es: 's', tee: 't', tea: 't', you: 'u', vee: 'v',
  ex: 'x', why: 'y', wye: 'y', zee: 'z', zed: 'z',
};

const NATO = {
  alpha: 'a', alfa: 'a', bravo: 'b', charlie: 'c', delta: 'd', echo: 'e',
  foxtrot: 'f', golf: 'g', hotel: 'h', india: 'i', juliet: 'j', juliett: 'j',
  kilo: 'k', lima: 'l', mike: 'm', november: 'n', oscar: 'o', papa: 'p',
  quebec: 'q', romeo: 'r', sierra: 's', tango: 't', uniform: 'u',
  victor: 'v', whiskey: 'w', whisky: 'w', xray: 'x', yankee: 'y', zulu: 'z',
};

const NUMBER_WORDS = {
  zero: 0, oh: 0, one: 1, won: 1, two: 2, to: 2, too: 2, three: 3,
  tree: 3, four: 4, for: 4, five: 5, six: 6, seven: 7, eight: 8, ate: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12,
};

const FILLERS = new Set(['row', 'column', 'col', 'cell', 'the', 'at', 'is', 'in']);

export function normalize(text) {
  return String(text)
    .toLowerCase()
    .replace(/[.,!?;:'"()\[\]{}]/g, ' ')
    .replace(/[-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function preprocess(text) {
  let s = normalize(text);
  s = s
    .replace(/\bdouble\s+(?:you|u)\b/g, ' w ')
    .replace(/\bx\s+ray\b/g, ' x ')
    .replace(/\bex\s+ray\b/g, ' x ')
    .replace(/\bzed\b/g, ' z ')
    .replace(/\bzee\b/g, ' z ')
    .replace(/\bgee\b/g, ' g ');
  let tokens = s.split(' ').filter(Boolean);
  const out = [];
  for (const token of tokens) {
    const m = /^([a-f])([1-6])$/.exec(token);
    if (m) {
      out.push(m[1], m[2]);
      continue;
    }
    if (LETTER_NAMES[token]) {
      out.push(LETTER_NAMES[token]);
      continue;
    }
    if (NATO[token]) {
      out.push(NATO[token]);
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, token)) {
      out.push(String(NUMBER_WORDS[token]));
      continue;
    }
    out.push(token);
  }
  return { text: s, tokens: out };
}

const isLetter = (t) => /^[a-f]$/.test(t);
const isCellDigit = (t) => /^[1-6]$/.test(t);
const isAnyLetter = (t) => /^[a-z]$/.test(t);

function takeCoord(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === 'row') {
      const a = tokens[i + 1];
      const b = tokens[i + 2];
      const c = tokens[i + 3];
      if (isLetter(a) && b === 'column' && isCellDigit(c)) {
        return { coord: { row: a.charCodeAt(0) - 97, col: Number(c) - 1 }, used: [i, i + 1, i + 2, i + 3] };
      }
      if (isLetter(a) && b === 'col' && isCellDigit(c)) {
        return { coord: { row: a.charCodeAt(0) - 97, col: Number(c) - 1 }, used: [i, i + 1, i + 2, i + 3] };
      }
    }
    if (tokens[i] === 'column' || tokens[i] === 'col') {
      const a = tokens[i + 1];
      const b = tokens[i + 2];
      const c = tokens[i + 3];
      if (isCellDigit(a) && b === 'row' && isLetter(c)) {
        return { coord: { row: c.charCodeAt(0) - 97, col: Number(a) - 1 }, used: [i, i + 1, i + 2, i + 3] };
      }
    }
    if (isLetter(tokens[i]) && isCellDigit(tokens[i + 1])) {
      return { coord: { row: tokens[i].charCodeAt(0) - 97, col: Number(tokens[i + 1]) - 1 }, used: [i, i + 1] };
    }
    if (isCellDigit(tokens[i]) && tokens[i + 1] === 'column' && isCellDigit(tokens[i + 2])) {
      // "3 column 2" is ambiguous; ignore rather than guess.
    }
  }
  return null;
}

function removeIndices(tokens, indices) {
  return tokens.filter((_, i) => !indices.includes(i));
}

function command(text) {
  const has = (re) => re.test(text);

  if (has(/\b(new|fresh|another)\s+(puzzle|crossword)\b/) || has(/\b(start|begin)\s+(over|again)\b/) ||
      has(/\breset\s+(the\s+)?(puzzle|board)\b/)) {
    return { intent: 'newPuzzle' };
  }
  if (has(/\b(help|instructions|what can i say|commands|how do i play)\b/)) return { intent: 'help' };
  if (has(/\b(read|say)\s+(the\s+)?(whole\s+)?board\b/) || has(/\bread all\b/)) return { intent: 'readBoard' };
  const rowMatch = /\b(?:read|say)\s+row\s+([a-f])\b/.exec(text);
  if (rowMatch) return { intent: 'readRow', row: rowMatch[1].charCodeAt(0) - 97 };
  if (has(/\b(check|verify|validate)\b/) && !has(/\bcheck\s+(out|in)\b/)) return { intent: 'check' };
  if (has(/\b(deselect|cancel|clear|close|unselect)\b/)) return { intent: 'deselect' };
  if (has(/\b(repeat|again|say that again|what did you say|pardon)\b/)) return { intent: 'repeat' };
  if (has(/\b(status|progress|how am i doing|how many (letters|correct|wrong)|summary)\b/)) return { intent: 'status' };
  if (has(/\b(where am i|what cell|current cell|which cell)\b/)) return { intent: 'where' };
  if (has(/\b(next|another)\s+(clue|word)\b/) || has(/\bnext\b/)) return { intent: 'nextSlot' };
  if (has(/\b(previous|prior|last)\s+(clue|word)\b/) || has(/\bprevious\b/)) return { intent: 'prevSlot' };
  return null;
}

export function parseUtterance(text, context = {}) {
  const { text: normalized, tokens } = preprocess(text);
  if (!normalized) return { intent: 'unknown', text: '', reason: 'empty' };

  /* Spoken-output language switch: "change language to Hindi", "Marathi". */
  const lang = detectLanguageRequest(normalized);
  if (lang) return { intent: 'language', lang, text: normalized };
  const digitText = tokens.join(' ');

  /* Slot by clue number: "four across", "across 4", "clue 4 across". */
  const slotMatch =
    /\b(?:clue\s+)?(\d{1,2})\s+(across|down)\b/.exec(digitText) ||
    /\b(across|down)\s+(\d{1,2})\b/.exec(digitText);
  if (slotMatch) {
    const numberFirst = /^\d/.test(slotMatch[1]);
    const number = Number(numberFirst ? slotMatch[1] : slotMatch[2]);
    const dirWord = numberFirst ? slotMatch[2] : slotMatch[1];
    if (number >= 1 && number <= 99) {
      return { intent: 'slot', number, dir: dirWord === 'across' ? 'A' : 'D', text: normalized };
    }
  }

  const cmd = command(normalized);
  if (cmd) return { ...cmd, text: normalized };

  /* Direction word alone, or with a selected cell. */
  const hasAcross = /\bacross\b/.test(normalized);
  const hasDown = /\bdown\b/.test(normalized);

  const found = takeCoord(tokens);
  if (found) {
    const rest = removeIndices(tokens, found.used).filter((t) => !FILLERS.has(t));
    const withoutDirection = rest.filter((t) => t !== 'across' && t !== 'down');
    const cleaned = withoutDirection.filter((t) => t !== 'letter' && t !== 'the');
    const dir = hasAcross ? 'A' : hasDown ? 'D' : null;

    /* "D3 C", "D3 down C", "D3 letter C" */
    if (cleaned.length === 1 && isAnyLetter(cleaned[0])) {
      return {
        intent: 'enterLetter', coord: found.coord, letter: cleaned[0].toUpperCase(),
        dir, text: normalized,
      };
    }
    /* "D3 C A T" */
    if (cleaned.length >= 3 && cleaned.length <= 5 && cleaned.every(isAnyLetter)) {
      return {
        intent: 'enterWord', coord: found.coord, word: cleaned.join('').toUpperCase(),
        dir, text: normalized,
      };
    }
    return { intent: 'select', coord: found.coord, dir, text: normalized };
  }

  /* "spell cat" / "spell c a t" / "answer is cat" */
  const spellIndex = tokens.findIndex((t) => t === 'spell');
  if (spellIndex >= 0) {
    const letters = tokens.slice(spellIndex + 1).filter((t) => t !== 'the').join('');
    if (/^[a-z]{3,5}$/.test(letters)) {
      return { intent: 'enterWord', word: letters.toUpperCase(), text: normalized };
    }
  }
  const answerMatch = /\b(?:word is|answer is|the answer is)\s+([a-z]{3,5})\b/.exec(normalized);
  if (answerMatch) {
    return { intent: 'enterWord', word: answerMatch[1].toUpperCase(), text: normalized };
  }

  if (context.selected) {
    const letters = tokens.filter(isAnyLetter);
    const prose = tokens.filter((t) => !FILLERS.has(t) && t !== 'letter' && t !== 'the');
    if (letters.length === 1 && prose.length <= 3) {
      return { intent: 'enterLetter', letter: letters[0].toUpperCase(), text: normalized };
    }
    if (prose.length === 1 && /^[a-z]{3,5}$/.test(prose[0])) {
      return { intent: 'enterWord', word: prose[0].toUpperCase(), text: normalized };
    }
  }

  if (hasAcross && !hasDown) return { intent: 'direction', dir: 'A', text: normalized };
  if (hasDown && !hasAcross) return { intent: 'direction', dir: 'D', text: normalized };

  return { intent: 'unknown', text: normalized };
}

/* Words a blind user can say to ask for the current clue again, kept here
   so the app and the tests share the same phrasing. */
export const VOICE_HINTS = [
  'Select a cell to hear its clue, or hold MIC and say a cell such as D three, then release.',
  'After selecting a cell in a clue, hold MIC, say the complete answer, and release to fill the clue.',
  'You can also say a single letter for the highlighted cell. Entered letters remain visible and are confirmed aloud.',
  'Say check, repeat, deselect, or new puzzle.',
];
