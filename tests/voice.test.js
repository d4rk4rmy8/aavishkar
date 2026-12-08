import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUtterance } from '../js/lib/voice.js';

test('a single spoken letter is accepted only when a cell is selected', () => {
  assert.deepEqual(parseUtterance('C', { selected: true }), {
    intent: 'enterLetter',
    letter: 'C',
    text: 'c',
  });
  assert.equal(parseUtterance('C', { selected: false }).intent, 'unknown');
  assert.equal(parseUtterance('C three', { selected: false }).intent, 'select');
});

test('phonetic alphabet words map to their spoken letters', () => {
  const examples = [
    ['alpha', 'A'], ['bravo', 'B'], ['charlie', 'C'], ['delta', 'D'],
    ['echo', 'E'], ['foxtrot', 'F'], ['golf', 'G'], ['hotel', 'H'],
    ['india', 'I'], ['juliet', 'J'], ['kilo', 'K'], ['lima', 'L'],
    ['mike', 'M'], ['november', 'N'], ['oscar', 'O'], ['papa', 'P'],
    ['quebec', 'Q'], ['romeo', 'R'], ['sierra', 'S'], ['tango', 'T'],
    ['uniform', 'U'], ['victor', 'V'], ['whiskey', 'W'], ['xray', 'X'],
    ['yankee', 'Y'], ['zulu', 'Z'],
  ];
  for (const [spoken, letter] of examples) {
    const result = parseUtterance(spoken, { selected: true });
    assert.equal(result.intent, 'enterLetter', spoken);
    assert.equal(result.letter, letter, spoken);
  }
});

test('a whole answer is recognized only for a selected clue', () => {
  assert.deepEqual(parseUtterance('cat', { selected: true }), {
    intent: 'enterWord',
    word: 'CAT',
    text: 'cat',
  });
  assert.equal(parseUtterance('cat', { selected: false }).intent, 'unknown');
  assert.deepEqual(parseUtterance('answer is jump', { selected: true }), {
    intent: 'enterWord',
    word: 'JUMP',
    text: 'answer is jump',
  });
});
