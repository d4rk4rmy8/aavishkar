import test from 'node:test';
import assert from 'node:assert/strict';
import { WORDS } from '../js/data/lexicon.js';
import { CLUES_HI } from '../js/data/clues-hi.js';
import { CLUES_MR } from '../js/data/clues-mr.js';
import { clueText, detectLanguageRequest, micErrorText, t } from '../js/lib/i18n.js';
import { parseUtterance } from '../js/lib/voice.js';

test('every word has two Hindi and two Marathi clues', () => {
  for (const [word] of WORDS) {
    for (const [name, table] of [['hi', CLUES_HI], ['mr', CLUES_MR]]) {
      const entry = table[word];
      assert.ok(Array.isArray(entry) && entry.length === 2, `${name} ${word}`);
      assert.ok(entry.every((clue) => typeof clue === 'string' && clue.trim()), `${name} ${word}`);
    }
  }
  assert.equal(Object.keys(CLUES_HI).length, WORDS.length);
  assert.equal(Object.keys(CLUES_MR).length, WORDS.length);
});

test('clueText follows the same clue pick as the generator', () => {
  const slot = { word: 'CAT', cluePick: 1, clue: 'It purrs when you stroke it and likes to chase mice.' };
  assert.equal(clueText(slot, 'en'), slot.clue);
  assert.equal(clueText(slot, 'hi'), CLUES_HI.CAT[1]);
  assert.equal(clueText({ ...slot, cluePick: 2 }, 'mr'), CLUES_MR.CAT[0]);
  assert.equal(clueText({ word: 'NOPE', cluePick: 1, clue: 'fallback' }, 'hi'), 'fallback');
});

test('English messages are unchanged and other languages translate', () => {
  assert.equal(t('en', 'clueIntro', 4, 'across', 3, 'A pet.'), 'Number 4, across, 3 letters. A pet.');
  assert.equal(t('en', 'selectionCleared'), 'Selection cleared.');
  assert.notEqual(t('hi', 'selectionCleared'), 'Selection cleared.');
  assert.notEqual(t('mr', 'selectionCleared'), t('hi', 'selectionCleared'));
  assert.equal(t('xx', 'selectionCleared'), 'Selection cleared.');
  assert.equal(micErrorText('en', 'aborted'), '');
  assert.ok(micErrorText('hi', 'network'));
});

test('spoken language requests are recognised', () => {
  for (const [text, lang] of [
    ['change language to Hindi', 'hi'], ['Hindi', 'hi'], ['speak in marathi', 'mr'],
    ['switch to English', 'en'], ['हिंदी', 'hi'], ['मराठी में बोलो', 'mr'], ['इंग्लिश', 'en'],
  ]) {
    assert.equal(detectLanguageRequest(text), lang, text);
    assert.deepEqual(parseUtterance(text, { selected: true }).intent, 'language', text);
    assert.equal(parseUtterance(text).lang, lang, text);
  }
  assert.equal(detectLanguageRequest('C three'), null);
  assert.equal(parseUtterance('cat', { selected: true }).intent, 'enterWord');
});
