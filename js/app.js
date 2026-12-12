import {
  CALIBRATION_BAR_MM,
  HARDWARE,
  buttonRect,
  cellWindow,
  coordName,
  fitScale,
  scaleForZoom,
} from './lib/geometry.js';
import { generate, hydrate, puzzleRef, validatePuzzle } from './lib/generator.js';
import {
  A,
  D,
  activeSlot,
  checkBoard,
  createState,
  deselect,
  elapsedMs,
  formatDuration,
  indexOf,
  moveSlot,
  placeLetter,
  placeWord,
  progress,
  selectCell,
  selectSlot,
  slotAt,
} from './lib/game.js';
import { SoundKit } from './lib/audio.js';
import { Listener, Narrator } from './lib/speech.js';
import { parseUtterance } from './lib/voice.js';
import { LANGUAGES, clueText, micErrorText, normalizeLang, t } from './lib/i18n.js';
import {
  clearGame,
  loadGame,
  loadSettings,
  recordCompletion,
  saveGame,
  saveSettings,
} from './lib/storage.js';
import { randomSeed } from './lib/rng.js';

const $ = (selector) => document.querySelector(selector);
const grid = $('#grid');
const plate = $('#plate');
const buttons = $('#buttons');
const live = $('#live');
const operator = $('#operator');
const debug = $('#debug');

const settings = loadSettings();
settings.speechLang = normalizeLang(settings.speechLang);
const sound = new SoundKit(settings);
const narrator = new Narrator(settings);
const listener = new Listener(settings);

let state;
let completionRecorded = false;
let pendingNewPuzzleUntil = 0;
let baseScale = settings.pxPerMm;
let baseDpr = Number(settings.scaleDpr) || window.devicePixelRatio || 1;
let baseViewportScale = Number(settings.scaleViewport) || 1;
let alignTimer = null;

function viewportScale() {
  const scale = window.visualViewport?.scale;
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

function persistSettings() {
  if (!saveSettings(settings)) {
    console.error('Unable to save tactile crossword settings.');
    live.textContent = 'Settings could not be saved on this device.';
    return false;
  }
  return true;
}

function setBaseScale(value, calibrate = false) {
  baseScale = Number(value);
  if (!Number.isFinite(baseScale) || baseScale <= 0) return;
  if (calibrate) {
    baseDpr = window.devicePixelRatio || 1;
    baseViewportScale = viewportScale();
    settings.scaleDpr = baseDpr;
    settings.scaleViewport = baseViewportScale;
  }
  settings.pxPerMm = baseScale;
  applyScale();
  updateCalibrationReadout();
}

function effectiveScale() {
  const currentDpr = window.devicePixelRatio || 1;
  return scaleForZoom(
    baseScale,
    baseDpr,
    currentDpr,
    baseViewportScale,
    viewportScale()
  );
}

function applyScale() {
  if (!Number.isFinite(baseScale) || baseScale <= 0) return;
  document.documentElement.style.setProperty('--u', `${effectiveScale()}px`);
  updateCalibrationReadout();
}

if (!Number.isFinite(Number(baseScale)) || Number(baseScale) <= 0) {
  baseScale = fitScale(window.innerWidth, window.innerHeight, 24);
  baseDpr = window.devicePixelRatio || 1;
  baseViewportScale = viewportScale();
  settings.pxPerMm = baseScale;
  settings.scaleDpr = baseDpr;
  settings.scaleViewport = baseViewportScale;
  persistSettings();
}
applyScale();

/* Spoken text in the chosen output language (see lib/i18n.js). */
const say = (key, ...args) => t(settings.speechLang, key, ...args);
const dirWord = (dir) => say(dir === A ? 'across' : 'down');

function speak(text, interrupt = false) {
  const message = String(text || '').trim();
  if (!message) return;
  live.textContent = '';
  requestAnimationFrame(() => { live.textContent = message; });
  narrator.speak(message, { interrupt });
}

function showError(message, error = null) {
  if (error) console.error(message, error);
  sound.error();
  speak(message, true);
}

function saveGameState() {
  if (!state) return;
  const saved = saveGame({
    ref: puzzleRef(state.puzzle),
    letters: state.letters,
    selected: state.selected,
    dir: state.dir,
    lastSlotId: state.lastSlotId,
    mistakes: state.mistakes,
    checks: state.checks,
    hints: state.hints,
    startedAt: state.startedAt,
    completedAt: state.completedAt,
  });
  if (!saved) {
    console.error('Unable to save tactile crossword progress.');
    live.textContent = 'Puzzle progress could not be saved on this device.';
  }
}

function createPuzzle(seed = randomSeed()) {
  const puzzle = generate(seed);
  const errors = validatePuzzle(puzzle);
  if (errors.length) throw new Error(errors.join('; '));
  state = createState(puzzle);
  completionRecorded = false;
  render();
  updatePuzzleInfo();
  saveGameState();
  return puzzle;
}

function restoreGame() {
  const saved = loadGame();
  if (saved) {
    try {
      const puzzle = hydrate(saved.ref);
      if (validatePuzzle(puzzle).length || saved.letters.some((letter) =>
        letter !== '' && !/^[A-Z]$/.test(letter))) {
        throw new Error('Saved puzzle data is invalid.');
      }
      state = createState(puzzle);
      state.letters = saved.letters.slice();
      state.selected = Number.isInteger(saved.selected) ? saved.selected : null;
      state.dir = saved.dir === A || saved.dir === D ? saved.dir : null;
      state.lastSlotId = Number.isInteger(saved.lastSlotId) ? saved.lastSlotId : null;
      state.mistakes = Number(saved.mistakes) || 0;
      state.checks = Number(saved.checks) || 0;
      state.hints = Number(saved.hints) || 0;
      state.startedAt = Number(saved.startedAt) || Date.now();
      state.completedAt = Number(saved.completedAt) || null;
      completionRecorded = !!state.completedAt;
      render();
      updatePuzzleInfo();
      return;
    } catch (error) {
      console.warn('Saved crossword could not be restored; starting a new puzzle.', error);
      clearGame();
      live.textContent = 'The saved puzzle was invalid. A new puzzle has started.';
    }
  }
  createPuzzle();
}

function setMm(element, rect) {
  element.style.left = `calc(${rect.x} * var(--u))`;
  element.style.top = `calc(${rect.y} * var(--u))`;
  element.style.width = `calc(${rect.width} * var(--u))`;
  element.style.height = `calc(${rect.height} * var(--u))`;
}

function buildCells() {
  grid.setAttribute('aria-rowcount', String(HARDWARE.grid.rows));
  grid.setAttribute('aria-colcount', String(HARDWARE.grid.cols));
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < HARDWARE.grid.rows * HARDWARE.grid.cols; i++) {
    const row = Math.floor(i / HARDWARE.grid.cols);
    const col = i % HARDWARE.grid.cols;
    const cell = document.createElement('button');
    cell.className = 'cell';
    cell.type = 'button';
    cell.dataset.index = String(i);
    cell.setAttribute('role', 'gridcell');
    const rect = cellWindow(HARDWARE.grid.rows - row - 1, col);
    setMm(cell, rect);
    cell.innerHTML = '<span class="cell-num"></span><span class="cell-letter"></span><span class="cell-sub"></span>';
    fragment.append(cell);
  }
  grid.replaceChildren(fragment);

  HARDWARE.screws.forEach((screw, i) => {
    const node = document.querySelector(`[data-screw="${i}"]`);
    const d = 3.12;
    setMm(node, { x: screw.cx - d / 2, y: screw.cy - d / 2, width: d, height: d });
  });
}

function iconSvg(id) {
  const paths = {
    clue: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3M8 22h8"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    deselect: '<path d="m6 6 12 12M18 6 6 18"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[id]}</svg>`;
}

function buildHardwareButtons() {
  buttons.replaceChildren();
  for (const spec of HARDWARE.buttons) {
    const button = document.createElement('button');
    button.id = `btn-${spec.id}`;
    button.type = 'button';
    button.className = `hwbtn hwbtn--${spec.shape} hwbtn--${spec.id}`;
    button.dataset.action = spec.id;
    button.setAttribute('aria-label', spec.aria);
    setMm(button, buttonRect(spec));
    button.innerHTML = `${iconSvg(spec.id)}<span class="hwbtn-label">${spec.label}</span>`;
    buttons.append(button);
  }
}

function currentCellLabel(cell) {
  const coord = coordName(cell.row, cell.col);
  if (cell.blocked) return `${coord}, blocked cell`;
  const slot = state.dir ? slotAt(state, cell.index, state.dir) : null;
  const clue = slot ? `, ${slot.number} ${slot.dir === A ? 'across' : 'down'}, ${slot.len} letters` : '';
  const letter = state.letters[cell.index];
  const value = letter
    ? `, ${letter}, ${letter === cell.answer ? 'correct' : 'incorrect'}`
    : ', empty';
  return `${coord}${clue}${value}${state.selected === cell.index ? ', selected' : ''}`;
}

function render() {
  if (!state) return;
  for (const node of grid.children) {
    const i = Number(node.dataset.index);
    const cell = state.puzzle.cells[i];
    const letterNode = node.querySelector('.cell-letter');
    const numNode = node.querySelector('.cell-num');
    const subNode = node.querySelector('.cell-sub');
    node.className = 'cell';
    node.removeAttribute('aria-pressed');
    node.classList.toggle('is-block', cell.blocked);
    node.classList.toggle('is-selected', state.selected === i);
    const letter = state.letters[i];
    node.classList.toggle('has-letter', !!letter);
    node.classList.toggle('is-correct', !!letter && letter === cell.answer);
    node.classList.toggle('is-wrong', !!letter && letter !== cell.answer);
    letterNode.textContent = letter;
    numNode.textContent = cell.number || '';
    subNode.textContent = '';
    node.disabled = cell.blocked;
    node.setAttribute('aria-label', currentCellLabel(cell));
    node.setAttribute('aria-pressed', state.selected === i ? 'true' : 'false');
  }
}

function selectAt(row, col, preferredDir = null) {
  const index = indexOf(row, col);
  const cell = state.puzzle.cells[index];
  if (preferredDir && !cell?.blocked && !slotAt(state, index, preferredDir)) {
    speak(say('noClueAtCell', dirWord(preferredDir)));
    return false;
  }
  const result = selectCell(state, row, col, preferredDir);
  if (!result.ok) {
    sound.error();
    speak(result.reason === 'blocked' ? say('blockedCell') : say('noClueStarts'));
    return false;
  }
  render();
  sound.select();
  announceClue(result.slot);
  saveGameState();
  return true;
}

function announceClue(slot = activeSlot(state)) {
  if (!slot) {
    speak(say('selectLetterCell'));
    return;
  }
  speak(say('clueIntro', slot.number, dirWord(slot.dir), slot.len, clueText(slot, settings.speechLang)));
}

function placementFeedback(result) {
  if (!result.ok) {
    speak(result.reason === 'no-selection' ? say('selectCellFirst') : say('letterNotEntered'));
    return;
  }
  if (result.correct) {
    sound.correct();
    speak(say('letterCorrect', result.letter));
  } else {
    sound.wrong();
    speak(say('letterWrong', result.letter));
  }
  recordPuzzleCompletion(result);
  render();
  saveGameState();
}

function recordPuzzleCompletion(result) {
  if (result.puzzleComplete && !completionRecorded) {
    completionRecorded = true;
    const duration = elapsedMs(state);
    recordCompletion(duration);
    sound.complete();
    speak(say('complete', formatDuration(duration)), true);
  }
}

function placeSpokenLetter(letter) {
  if (state.selected == null) {
    speak(say('selectThenAnswerOrLetter'));
    return;
  }
  const selected = state.selected;
  const result = placeLetter(state, letter);
  if (result.ok) state.selected = selected;
  placementFeedback(result);
}

function placeSpokenWord(word) {
  const result = placeWord(state, word);
  if (!result.ok) {
    if (result.reason === 'no-selection') {
      speak(say('selectClueThenAnswer'));
    } else if (result.reason === 'wrong-length') {
      speak(say('wrongLength', result.expected, result.actual));
    } else {
      speak(say('answerFailed'));
    }
    return;
  }

  if (result.wrong === 0) {
    sound.correct();
    speak(say('wordAllCorrect', result.word, result.total));
  } else {
    sound.wrong();
    speak(say('wordSomeCorrect', result.word, result.correct, result.total));
  }
  recordPuzzleCompletion(result);
  render();
  saveGameState();
}

function statusSummary() {
  const p = progress(state);
  let wrong = 0;
  for (const cell of state.puzzle.cells) {
    if (!cell.blocked && state.letters[cell.index] && state.letters[cell.index] !== cell.answer) wrong++;
  }
  return say('status', p.correct, p.total, wrong, p.total - p.correct - wrong);
}

function checkCurrentBoard() {
  const result = checkBoard(state);
  render();
  sound.check();
  if (result.solved) speak(say('solved', formatDuration(elapsedMs(state))), true);
  else speak(say('checkResult', result.correct, result.wrong, result.empty, result.openSlots.length));
  saveGameState();
}

grid.addEventListener('click', (event) => {
  const node = event.target.closest('.cell');
  if (!node) return;
  const index = Number(node.dataset.index);
  const cell = state.puzzle.cells[index];
  if (!cell || cell.blocked) {
    speak(say('blockedCell'));
    return;
  }
  selectAt(cell.row, cell.col);
});

function stopListening() {
  if (listener.active) {
    const status = $('#mic-result');
    if (status) status.textContent = 'Finishing…';
    listener.stop();
    return;
  }
  document.querySelector('#btn-clue')?.classList.remove('is-listening');
}

function cancelListening() {
  listener.abort();
  document.querySelector('#btn-clue')?.classList.remove('is-listening');
}

/* ---------------------------------------------------------------- speech
 * Recogniser readiness. Chrome may run speech recognition on-device without
 * its language pack installed, in which case it opens the microphone, hears
 * speech, and never returns a word. Resolve that once and show the state in
 * setup instead of failing silently on every MIC press. */
const speechState = {
  mode: 'checking',
  engine: 'unknown',
  state: 'unknown',
  inspecting: false,
  installing: false,
};

function setMicStatus(text) {
  const status = $('#mic-result');
  if (status) status.textContent = text;
}

function updateSpeechStatus() {
  const el = $('#asr-status');
  if (el) {
    switch (speechState.mode) {
      case 'ready-local':
        el.textContent = 'On-device speech recognition is ready. Hold MIC while speaking, then release to send.';
        break;
      case 'ready-remote':
        el.textContent = 'Speech recognition is ready. Hold MIC while speaking, then release to send.';
        break;
      case 'downloading':
        el.textContent = 'Downloading the on-device speech model. This one-time download can take a few minutes; keep this page open.';
        break;
      case 'needs-download':
        el.textContent = 'Voice input needs the on-device speech model. Press “Download speech model” and wait for it to finish, or hold MIC to start it.';
        break;
      case 'failed':
        el.textContent = 'The on-device speech model could not be prepared. Check the connection and try “Download speech model” again.';
        break;
      case 'unavailable':
        el.textContent = 'Speech recognition is not available for this language in this browser.';
        break;
      case 'unsupported':
        el.textContent = 'Speech recognition is not available in this browser. Voice-only letter entry will not work here.';
        break;
      default:
        el.textContent = 'Checking speech recognition…';
    }
  }
  const prepare = $('#mic-prepare');
  if (prepare) {
    prepare.hidden = !['needs-download', 'failed', 'unknown'].includes(speechState.mode);
    prepare.disabled = speechState.installing;
    prepare.textContent = speechState.installing ? 'Downloading…' : 'Download speech model';
  }
}

function applySpeechState(result) {
  speechState.engine = result.engine;
  speechState.state = result.state;
  if (result.engine === 'local') {
    speechState.mode = 'ready-local';
    listener.engine = 'local';
    if (!settings.asrModelReady) {
      settings.asrModelReady = true;
      persistSettings();
    }
  } else if (result.engine === 'remote') {
    speechState.mode = 'ready-remote';
    listener.engine = 'remote';
  } else if (result.state === 'downloadable' || result.state === 'downloading') {
    speechState.mode = 'needs-download';
    listener.engine = 'auto';
  } else if (result.state === 'failed') {
    speechState.mode = 'failed';
    listener.engine = 'auto';
  } else {
    speechState.mode = 'unavailable';
    listener.engine = 'auto';
  }
  updateSpeechStatus();
}

async function inspectSpeechModel() {
  if (!Listener.supported) {
    speechState.mode = 'unsupported';
    updateSpeechStatus();
    return speechState;
  }
  if (speechState.inspecting) return speechState;
  speechState.inspecting = true;
  try {
    applySpeechState(await Listener.inspect(settings.asrLang));
  } catch (error) {
    console.warn('Speech recognition state could not be read.', error);
    applySpeechState({ engine: 'remote', state: 'unknown' });
  } finally {
    speechState.inspecting = false;
  }
  return speechState;
}

async function prepareSpeechModel() {
  if (!Listener.supported || speechState.installing) return speechState;
  if (!Listener.installable) return speechState;
  speechState.installing = true;
  speechState.mode = 'downloading';
  updateSpeechStatus();
  try {
    applySpeechState(await Listener.prepare(settings.asrLang, { install: true }));
  } catch (error) {
    console.warn('Speech model download failed.', error);
    applySpeechState({ engine: 'none', state: 'failed' });
  } finally {
    speechState.installing = false;
    updateSpeechStatus();
  }
  if (speechState.mode === 'ready-local') {
    setMicStatus('The speech model is ready. Hold MIC while speaking, then release.');
    speak(say('modelReady'));
  }
  return speechState;
}

function speechReady() {
  return speechState.mode === 'ready-local' || speechState.mode === 'ready-remote';
}

/* Live input level for the microphone check. It shows whether audio reaches
   the browser at all, independent of what the recogniser does with it. */
let micMeter = null;

function setMeterText(text) {
  const el = $('#mic-level-text');
  if (el) el.textContent = text;
}

function stopMicMeter() {
  if (!micMeter) return;
  try {
    micMeter.stop();
  } catch (error) {
    /* no-op */
  }
  micMeter = null;
  const fill = $('#mic-level-fill');
  if (fill) fill.style.width = '0%';
  $('#mic-level')?.setAttribute('aria-valuenow', '0');
}

async function startMicMeter() {
  const box = $('#mic-check');
  if (box) box.hidden = false;
  stopMicMeter();
  if (!navigator.mediaDevices?.getUserMedia) {
    setMeterText('This browser cannot open the microphone.');
    return false;
  }
  setMeterText('Opening the microphone…');
  try {
    let timedOut = false;
    const opening = navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      if (timedOut) {
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }
      return stream;
    });
    const stream = await Promise.race([
      opening,
      new Promise((resolve) => setTimeout(() => {
        timedOut = true;
        resolve(null);
      }, 8000)),
    ]);
    if (!stream) {
      setMeterText('The microphone did not open. Check this site’s microphone permission and the Windows input device.');
      return false;
    }
    const track = stream.getAudioTracks()[0];
    setMeterText(`Microphone open: ${track?.label || 'default input'}. Speak and watch the bar.`);
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) {
      stream.getTracks().forEach((t) => t.stop());
      setMeterText('Audio analysis is not available in this browser.');
      return false;
    }
    const ctx = new Ctx();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch (error) {
        /* no-op */
      }
    }
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.5;
    /* The analyser only processes while it is part of a live graph. Route it
       through a silent gain node so nothing is played back into the speakers. */
    const silent = ctx.createGain();
    silent.gain.value = 0;
    source.connect(analyser);
    analyser.connect(silent);
    silent.connect(ctx.destination);
    const data = new Float32Array(analyser.fftSize);
    /* A timer, not requestAnimationFrame: rAF is throttled when the window is
       occluded, and a frozen bar would look like a dead microphone. */
    const tick = () => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const value of data) sum += value * value;
      const rms = Math.sqrt(sum / data.length);
      const level = Math.min(100, Math.round(rms * 320));
      const fill = $('#mic-level-fill');
      if (fill) fill.style.width = `${level}%`;
      $('#mic-level')?.setAttribute('aria-valuenow', String(level));
    };
    tick();
    const timer = setInterval(tick, 100);
    micMeter = {
      stop() {
        clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close().catch(() => {});
      },
    };
    return true;
  } catch (error) {
    const name = error?.name || 'Error';
    setMeterText(name === 'NotAllowedError'
      ? 'Microphone access is blocked. Allow the microphone for this site in Chrome, then test again.'
      : name === 'NotFoundError'
        ? 'No microphone was found. Connect or enable one in Windows sound settings.'
        : `The microphone could not be opened (${name}).`);
    return false;
  }
}

function startListening({ testOnly = false } = {}) {
  sound.unlock();
  narrator.stop();
  /* Speech recognition must own the microphone alone; a concurrent level
     meter leaves it with silence on some capture devices. */
  stopMicMeter();
  const status = $('#mic-result');
  if (!Listener.supported) {
    status.textContent = 'Speech recognition is not available in this browser.';
    speak(say('voiceUnsupported'));
    return false;
  }
  if (!speechReady()) {
    const message = speechState.mode === 'downloading'
      ? 'The speech model is still downloading. Wait for it to finish, then hold MIC again.'
      : 'Voice input is not ready yet. Download the on-device speech model first, then try again.';
    status.textContent = message;
    speak(speechState.mode === 'downloading' ? say('modelDownloading') : say('modelNotReady'));
    if (['needs-download', 'failed', 'unknown', 'checking'].includes(speechState.mode)) {
      prepareSpeechModel();
    }
    return false;
  }
  $('#btn-clue')?.classList.add('is-listening');
  status.textContent = 'Listening…';
  sound.listening();
  let recognitionError = false;
  const started = listener.start({
    onPartial: (text) => {
      status.textContent = text ? `Hearing: ${text}` : 'Listening…';
    },
    onError: ({ error, message }) => {
      recognitionError = true;
      if (message) {
        status.textContent = message;
        speak(micErrorText(settings.speechLang, error) || message);
      }
      stopMicMeter();
      $('#btn-clue')?.classList.remove('is-listening');
    },
    onFinal: ({ text, alternatives }) => {
      stopMicMeter();
      $('#btn-clue')?.classList.remove('is-listening');
      if (!text && recognitionError) return;
      status.textContent = text ? `Heard: ${text}` : 'No speech recognized.';
      if (!text) {
        speak(say('heardNothing'));
        return;
      }
      if (testOnly) {
        speak(say('micWorks', text));
        return;
      }
      const selectedContext = { selected: state.selected != null };
      const commands = [text, ...alternatives]
        .map((candidate) => parseUtterance(candidate, selectedContext));
      const primary = commands[0];
      /* A language switch wins over any letter or word reading of the same audio. */
      const languageCommand = commands.find((command) => command.intent === 'language');
      if (languageCommand) {
        executeVoice(languageCommand);
        return;
      }

      if (state.selected != null) {
        const wordCommand = commands.find((command) =>
          command.intent === 'enterWord' && !command.coord);
        if (wordCommand) {
          placeSpokenWord(wordCommand.word);
          return;
        }
        if (primary.intent === 'enterLetter' && !primary.coord) {
          placeSpokenLetter(primary.letter);
          return;
        }
        if (primary.intent === 'enterLetter' && primary.coord) {
          speak(say('speakLetterOnly'));
          return;
        }
        if (!['unknown', 'enterLetter', 'enterWord'].includes(primary.intent)) {
          executeVoice(primary);
          return;
        }
        const letterCommand = commands.find((command) =>
          command.intent === 'enterLetter' && !command.coord);
        if (letterCommand) {
          placeSpokenLetter(letterCommand.letter);
          return;
        }
        if (commands.some((command) => command.intent === 'enterWord')) {
          speak(say('selectClueThenAnswer'));
          return;
        }
      } else {
        const command = commands.find((candidate) =>
          candidate.intent !== 'unknown' && candidate.intent !== 'enterLetter' && candidate.intent !== 'enterWord');
        if (command) {
          executeVoice(command);
          return;
        }
        if (commands.some((candidate) =>
          candidate.intent === 'enterLetter' || candidate.intent === 'enterWord')) {
          speak(say('selectClueThenAnswer'));
          return;
        }
      }

      if (state.selected == null) {
        speak(say('notUnderstoodCell'));
      } else {
        speak(say('notUnderstoodAnswer'));
      }
    },
  });
  if (!started) {
    $('#btn-clue')?.classList.remove('is-listening');
    status.textContent = 'Could not start speech recognition. Check microphone permission and try again.';
  }
  return started;
}

function runNewPuzzleCommand() {
  const now = Date.now();
  if (now > pendingNewPuzzleUntil) {
    pendingNewPuzzleUntil = now + 8000;
    speak(say('newPuzzleConfirm'));
    return;
  }
  pendingNewPuzzleUntil = 0;
  try {
    createPuzzle();
    speak(say('newPuzzleReady'));
  } catch (error) {
    showError(say('newPuzzleFailed'), error);
  }
}

function readRow(row) {
  const letters = [];
  for (let col = 0; col < HARDWARE.grid.cols; col++) {
    const cell = state.puzzle.cells[indexOf(row, col)];
    letters.push(cell.blocked ? say('blocked') : state.letters[cell.index] || say('blank'));
  }
  speak(say('readRow', String.fromCharCode(65 + row), letters.join(', ')));
}

function readBoard() {
  speak(state.puzzle.cells
    .filter((_, index) => index % HARDWARE.grid.cols === 0)
    .map((cell) => {
      const row = cell.row;
      const letters = state.puzzle.cells.slice(row * HARDWARE.grid.cols, (row + 1) * HARDWARE.grid.cols)
        .map((item) => item.blocked ? say('blocked') : state.letters[item.index] || say('blank'));
      return say('readBoardRow', String.fromCharCode(65 + row), letters.join(', '));
    })
    .join(' '));
}

/* Same facts as describeCell() in game.js, in the spoken language. */
function whereSummary() {
  const index = state.selected;
  if (index == null) return say('whereNone');
  const cell = state.puzzle.cells[index];
  if (!cell || cell.blocked) return say('whereBlocked');
  const base = say('whereCell', String.fromCharCode(65 + cell.row), cell.col + 1);
  const slot = state.dir ? slotAt(state, index, state.dir) : null;
  if (!slot) return base;
  const pos = slot.cells.indexOf(index);
  return `${base} ${say('whereSlot', slot.number, dirWord(slot.dir), pos + 1, slot.len)}`;
}

function setSpeechLanguage(lang) {
  settings.speechLang = normalizeLang(lang);
  persistSettings();
  const select = $('#set-speech-language');
  if (select) select.value = settings.speechLang;
  speak(say('languageChanged'), true);
}

function executeVoice(command) {
  if (command.intent !== 'newPuzzle') pendingNewPuzzleUntil = 0;
  switch (command.intent) {
    case 'select':
      selectAt(command.coord.row, command.coord.col, command.dir);
      break;
    case 'enterLetter':
      if (command.coord) {
        speak(say('selectThenAnswerOrLetter'));
      } else placeSpokenLetter(command.letter);
      break;
    case 'enterWord':
      placeSpokenWord(command.word);
      break;
    case 'slot': {
      const slot = state.puzzle.slots.find((item) => item.number === command.number && item.dir === command.dir);
      if (!slot) speak(say('noSuchClue', command.number, dirWord(command.dir)));
      else {
        selectSlot(state, slot.id);
        render();
        announceClue(slot);
      }
      break;
    }
    case 'direction':
      if (state.selected == null) speak(say('selectCellFirst'));
      else {
        const cell = state.puzzle.cells[state.selected];
        selectAt(cell.row, cell.col, command.dir);
      }
      break;
    case 'check':
      checkCurrentBoard();
      break;
    case 'deselect':
      deselect(state);
      render();
      sound.close();
      speak(say('selectionCleared'));
      break;
    case 'repeat':
      narrator.repeat();
      break;
    case 'newPuzzle':
      runNewPuzzleCommand();
      break;
    case 'help':
      speak(say('help'));
      break;
    case 'status':
      speak(statusSummary());
      break;
    case 'where':
      speak(whereSummary());
      break;
    case 'nextSlot':
    case 'prevSlot': {
      const next = moveSlot(state, command.intent === 'nextSlot' ? 1 : -1);
      if (next) {
        render();
        announceClue(next);
      }
      break;
    }
    case 'readBoard':
      readBoard();
      break;
    case 'readRow':
      readRow(command.row);
      break;
    case 'language':
      setSpeechLanguage(command.lang);
      break;
    default:
      speak(say('notUnderstoodHelp'));
  }
}

function onHardwareButton(event) {
  const button = event.currentTarget;
  const action = button.dataset.action;
  sound.unlock();
  if (action === 'check') checkCurrentBoard();
  else if (action === 'deselect') executeVoice({ intent: 'deselect' });
  else if (action === 'clue') {
    if (state.selected == null && state.puzzle.slots.length) {
      selectSlot(state, state.puzzle.slots[0].id);
      render();
    }
    announceClue();
  }
}

let holdConsumed = false;
let micCaptureStarted = false;
let micPressStartedAt = 0;

document.addEventListener('keydown', (event) => {
  if (event.target.matches('input, textarea, select, [contenteditable="true"]')) return;
  if (!operator.hidden && event.key === 'Escape') {
    closeSetup();
    return;
  }
  if (event.target.closest('.operator') || event.target.matches('button:not(.cell)')) return;
  if (event.key === 'Enter' && event.target.matches('.cell')) return;
  if (event.key === 'Escape') {
    executeVoice({ intent: 'deselect' });
    return;
  }
  if (event.key === 'Enter') {
    if (state.selected == null) speak(say('selectLetterCell'));
    else announceClue();
    return;
  }
  if (state.selected != null &&
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    const delta = event.key === 'ArrowUp' ? -HARDWARE.grid.cols
      : event.key === 'ArrowDown' ? HARDWARE.grid.cols
        : event.key === 'ArrowLeft' ? -1 : 1;
    let index = state.selected + delta;
    while (index >= 0 && index < state.puzzle.cells.length && state.puzzle.cells[index].blocked) index += delta;
    if (index >= 0 && index < state.puzzle.cells.length) {
      const cell = state.puzzle.cells[index];
      selectAt(cell.row, cell.col, state.dir);
    }
  }
});

function previewSvg() {
  const { width, height } = HARDWARE.plate;
  const windows = [];
  for (let row = 0; row < HARDWARE.grid.rows; row++) {
    for (let col = 0; col < HARDWARE.grid.cols; col++) {
      const rect = cellWindow(row, col);
      windows.push(`<rect x="${rect.x}" y="${rect.y}" width="${rect.width}" height="${rect.height}" rx="1.2" fill="#33ff88" fill-opacity=".08" stroke="#33ff88" stroke-width=".55"/>`);
    }
  }
  const buttonMarks = HARDWARE.buttons.map((button) => {
    const r = buttonRect(button);
    return `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="${button.shape === 'circle' ? r.width / 2 : 1.5}" fill="#ef3f43" fill-opacity=".3" stroke="#ef3f43" stroke-width=".6"/>`;
  });
  const screws = HARDWARE.screws.map(({ cx, cy }) => `<circle cx="${cx}" cy="${cy}" r="1.56" fill="#888"/>`);
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Six-by-six frame aperture alignment preview"><rect width="${width}" height="${height}" rx="6.5" fill="#ef8a27"/><g transform="translate(0 ${height}) scale(1 -1)">${windows.join('')}${buttonMarks.join('')}${screws.join('')}</g></svg>`;
}

$('#op-preview-plate').innerHTML = previewSvg();
$('#hardware-diagram').innerHTML = previewSvg();

function updatePuzzleInfo() {
  if (!state) return;
  const across = state.puzzle.slots.filter((slot) => slot.dir === A).length;
  const down = state.puzzle.slots.filter((slot) => slot.dir === D).length;
  $('#pz-info').textContent = [
    `Seed: ${state.puzzle.seed}`,
    `Pattern: ${state.puzzle.patternIndex + 1}`,
    `Slots: ${state.puzzle.slots.length} (${across} across, ${down} down)`,
    `Letters: ${state.puzzle.cells.filter((cell) => !cell.blocked).length}`,
    ...state.puzzle.slots.map((slot) => `${slot.number}${slot.dir === A ? 'A' : 'D'} ${slot.len} letters: ${slot.clue}`),
  ].join('\n');
}

function updateCalibrationReadout() {
  const scaleInput = $('#calib-scale');
  const displayedScale = effectiveScale();
  const value = `${displayedScale.toFixed(3)} px/mm`;
  scaleInput.value = String(displayedScale);
  $('#calib-value').textContent = value;
  const ruler = $('#ruler');
  ruler.style.width = `calc(${CALIBRATION_BAR_MM} * var(--u))`;
}

function updatePosition() {
  plate.style.setProperty('--ox', Number(settings.offsetXmm) || 0);
  plate.style.setProperty('--oy', Number(settings.offsetYmm) || 0);
  $('#calib-offx').value = String(settings.offsetXmm || 0);
  $('#calib-offy').value = String(settings.offsetYmm || 0);
}

function renderOperatorOptions() {
  $('#set-rate').value = String(settings.ttsRate);
  $('#rate-value').textContent = Number(settings.ttsRate).toFixed(2);
  $('#set-sound').checked = !!settings.sound;
  $('#set-haptics').checked = !!settings.haptics;
  document.body.classList.toggle('no-frame', !settings.showFrame);
  document.body.classList.toggle('high-contrast', !!settings.highContrast);
  document.body.classList.toggle('reduced-motion', !!settings.reducedMotion);
}

function populateVoices(voices = narrator.voices) {
  const select = $('#set-voice');
  const selected = settings.ttsVoice;
  select.replaceChildren(new Option('Automatic voice', ''));
  for (const voice of voices) {
    const option = new Option(`${voice.name} (${voice.lang})`, voice.voiceURI || voice.name);
    select.append(option);
  }
  select.value = selected;
  if (select.value !== selected) {
    select.value = '';
    settings.ttsVoice = '';
  }
}
narrator.onchange = populateVoices;
populateVoices();
renderOperatorOptions();
updateCalibrationReadout();
updatePosition();

function activateTab(name) {
  document.querySelectorAll('.tab').forEach((tab) => {
    const active = tab.dataset.tab === name;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('is-active', panel.dataset.panel === name);
  });
}
document.querySelectorAll('.tab').forEach((tab) => {
  tab.setAttribute('role', 'tab');
  tab.addEventListener('click', () => activateTab(tab.dataset.tab));
});

function openSetup() {
  operator.hidden = false;
  activateTab('calibration');
  $('#op-close').focus();
  sound.open();
}
function closeSetup() {
  operator.hidden = true;
  $('#operator-toggle').focus();
  sound.close();
}
$('#operator-toggle').addEventListener('click', openSetup);
$('#op-close').addEventListener('click', closeSetup);
$('#operator-toggle').addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeSetup();
});

$('#calib-scale').addEventListener('input', (event) => {
  baseScale = Number(event.target.value);
  baseDpr = window.devicePixelRatio || 1;
  baseViewportScale = viewportScale();
  applyScale();
  updateCalibrationReadout();
});
$('#calib-minus').addEventListener('click', () => {
  setBaseScale(Math.max(1, effectiveScale() - 0.05), true);
});
$('#calib-plus').addEventListener('click', () => {
  setBaseScale(Math.min(12, effectiveScale() + 0.05), true);
});
$('#calib-fit').addEventListener('click', () => {
  setBaseScale(fitScale(window.innerWidth, window.innerHeight, 24), true);
});
$('#calib-save').addEventListener('click', () => {
  settings.pxPerMm = baseScale;
  settings.scaleDpr = baseDpr;
  settings.scaleViewport = baseViewportScale;
  if (persistSettings()) speak(say('scaleSaved'));
});
for (const axis of ['x', 'y']) {
  $(`#calib-off${axis}`).addEventListener('change', (event) => {
    const value = Number(event.target.value);
    if (!Number.isFinite(value)) {
      event.target.value = String(settings[`offset${axis.toUpperCase()}mm`] || 0);
      return;
    }
    settings[`offset${axis.toUpperCase()}mm`] = value;
    updatePosition();
    persistSettings();
  });
}
$('#calib-test').addEventListener('click', () => {
  plate.classList.add('align-test');
  if (alignTimer) clearTimeout(alignTimer);
  alignTimer = setTimeout(() => plate.classList.remove('align-test'), 4500);
  speak(say('alignTest'));
});

$('#set-rate').addEventListener('input', (event) => {
  settings.ttsRate = Number(event.target.value);
  $('#rate-value').textContent = settings.ttsRate.toFixed(2);
  persistSettings();
});
$('#set-voice').addEventListener('change', (event) => {
  settings.ttsVoice = event.target.value;
  persistSettings();
});
const speechLanguageSelect = $('#set-speech-language');
if (speechLanguageSelect) {
  speechLanguageSelect.replaceChildren(...Object.entries(LANGUAGES)
    .map(([code, info]) => new Option(code === 'en' ? info.name : `${info.name} (${info.native})`, code)));
  speechLanguageSelect.value = settings.speechLang;
  speechLanguageSelect.addEventListener('change', (event) => {
    sound.unlock();
    setSpeechLanguage(event.target.value);
  });
}
for (const [id, key] of [
  ['set-sound', 'sound'],
  ['set-haptics', 'haptics'],
]) {
  $(`#${id}`).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    persistSettings();
  });
}
$('#test-speak').addEventListener('click', () => {
  sound.unlock();
  speak(say('testVoice'));
});
$('#mic-test').addEventListener('click', async () => {
  /* Two steps, because this machine's microphone array feeds only one
     capture at a time: first check the level, then check recognition. */
  if (micMeter) {
    stopMicMeter();
    if (!Listener.supported) return;
    if (!speechReady()) await inspectSpeechModel();
    if (!speechReady()) {
      setMicStatus('Preparing the speech model…');
      await prepareSpeechModel();
    }
    if (speechReady()) startListening({ testOnly: true });
    return;
  }
  if (!speechReady()) inspectSpeechModel();
  const opened = await startMicMeter();
  if (opened) {
    setMicStatus('Microphone open. Speak now — the bar should move. Click Test microphone again to test recognition.');
  } else {
    setMicStatus('The microphone could not be opened. Check the message under the level bar and this site’s microphone permission.');
  }
});
$('#mic-stop').addEventListener('click', () => {
  stopListening();
  stopMicMeter();
});
$('#mic-prepare').addEventListener('click', () => {
  prepareSpeechModel();
});
$('#asr-status').textContent = Listener.supported
  ? 'Checking speech recognition…'
  : 'Speech recognition is not available in this browser. Voice-only letter entry will not work here.';
inspectSpeechModel();
/* Chrome hides whether a language pack is installed until install() has been
   called, so quietly re-check only when this app prepared it before. */
if (settings.asrModelReady && Listener.installable) {
  prepareSpeechModel();
}
$('#set-asr-language').value = settings.asrLang;
if (!$('#set-asr-language').value) {
  settings.asrLang = 'en-US';
  $('#set-asr-language').value = settings.asrLang;
}
$('#set-asr-language').addEventListener('change', (event) => {
  settings.asrLang = event.target.value;
  persistSettings();
  listener.abort();
  speechState.mode = 'checking';
  updateSpeechStatus();
  inspectSpeechModel();
});

$('#pz-new').addEventListener('click', () => {
  try {
    createPuzzle();
    speak(say('newPuzzleReady'));
  } catch (error) {
    showError(say('newPuzzleFailed'), error);
  }
});
$('#pz-seed-go').addEventListener('click', () => {
  const raw = $('#pz-seed').value.trim();
  const seed = raw ? Number(raw) >>> 0 : randomSeed();
  if (raw && !/^\d+$/.test(raw)) {
    speak(say('seedInvalid'));
    return;
  }
  try {
    createPuzzle(seed);
    speak(say('seedGenerated', seed));
  } catch (error) {
    showError(say('seedFailed'), error);
  }
});
$('#pz-selftest').addEventListener('click', async () => {
  const result = $('#pz-selftest-result');
  result.textContent = 'Testing 30 fresh puzzles…';
  let passed = 0;
  const failures = [];
  for (let i = 0; i < 30; i++) {
    try {
      const puzzle = generate(randomSeed());
      const errors = validatePuzzle(puzzle);
      if (errors.length) failures.push(`${puzzle.seed}: ${errors.join(', ')}`);
      else passed++;
    } catch (error) {
      failures.push(String(error));
    }
    if (i % 5 === 4) {
      result.textContent = `Checked ${i + 1}/30…`;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  result.textContent = failures.length
    ? `${passed}/30 passed\n${failures.join('\n')}`
    : '30/30 passed. All generated puzzles have valid crossings, complete coverage and clues.';
});

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch (error) {
    showError(say('fullscreenFailed'), error);
  }
}
$('#op-fullscreen').addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  $('#op-fullscreen').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';
  applyScale();
});

window.addEventListener('resize', applyScale);
window.visualViewport?.addEventListener('resize', applyScale);
window.visualViewport?.addEventListener('scroll', applyScale);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    saveGameState();
    narrator.stop();
  }
});
window.addEventListener('beforeunload', saveGameState);

if (new URLSearchParams(location.search).has('setup')) openSetup();
if (new URLSearchParams(location.search).has('debug')) document.body.classList.add('show-debug');
if (new URLSearchParams(location.search).has('kiosk')) document.body.classList.add('kiosk');
debug.textContent = `Scale ${baseScale.toFixed(3)} px/mm · frame ${HARDWARE.plate.width} × ${HARDWARE.plate.height} mm`;

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch((error) => {
    console.error('Offline app cache could not be registered.', error);
  });
}

buildCells();
buildHardwareButtons();
restoreGame();
updateCalibrationReadout();
updatePosition();
renderOperatorOptions();

for (const button of buttons.children) {
  button.addEventListener('click', (event) => {
    if (holdConsumed) {
      holdConsumed = false;
      event.preventDefault();
      return;
    }
    onHardwareButton(event);
  });
  if (button.dataset.action !== 'clue') continue;
  button.addEventListener('pointerdown', (event) => {
    holdConsumed = false;
    micPressStartedAt = Date.now();
    /* Keep delivering the release to the button even if the finger slides
       off the printed opening while the solver is speaking. */
    try {
      button.setPointerCapture?.(event.pointerId);
    } catch (error) {
      /* no-op */
    }
    micCaptureStarted = startListening();
  });
}

function releaseMic(event) {
  if (!micCaptureStarted) return;
  micCaptureStarted = false;
  if (event.type === 'pointercancel') {
    cancelListening();
    holdConsumed = true;
    return;
  }
  if (Date.now() - micPressStartedAt < 200) {
    cancelListening();
    holdConsumed = false;
    $('#mic-result').textContent = 'Tap MIC to hear the clue. Press and hold it while speaking the complete answer, then release to submit.';
    return;
  }
  holdConsumed = true;
  stopListening();
}
window.addEventListener('pointerup', releaseMic);
window.addEventListener('pointercancel', releaseMic);
