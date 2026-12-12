/* localStorage wrapper. Every call is defensive: private browsing and some
   kiosk browsers throw on access, and a demo must still run. */

const SETTINGS_KEY = 'tactile-crossword/settings/v1';
const GAME_KEY = 'tactile-crossword/game/v1';
const STATS_KEY = 'tactile-crossword/stats/v1';

export const DEFAULT_SETTINGS = Object.freeze({
  pxPerMm: null,          // initial fit, then fixed until explicitly recalibrated
  scaleDpr: null,
  scaleViewport: 1,
  offsetXmm: 0,
  offsetYmm: 0,
  showFrame: true,
  sound: true,
  haptics: true,
  ttsRate: 0.95,
  ttsPitch: 1,
  ttsVolume: 1,
  ttsVoice: '',
  speechLang: 'en',       // spoken output only: 'en', 'hi' or 'mr'
  asrLang: 'en-US',
  asrModelReady: false,
  autoNextClue: false,
  showNumbers: true,
  highContrast: false,
  reducedMotion: false,
  fullscreen: false,
});

function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch (err) {
    return null;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    return false;
  }
}

function safeRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch (err) {
    /* no-op */
  }
}

export function loadSettings() {
  const raw = safeGet(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch (err) {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  return safeSet(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadGame() {
  const raw = safeGet(GAME_KEY);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || !data.ref || !Array.isArray(data.letters)) return null;
    if (data.letters.length !== 36) return null;
    return data;
  } catch (err) {
    return null;
  }
}

export function saveGame(data) {
  return safeSet(GAME_KEY, JSON.stringify(data));
}

export function clearGame() {
  safeRemove(GAME_KEY);
}

export function loadStats() {
  const raw = safeGet(STATS_KEY);
  if (!raw) return { completed: 0, bestMs: null, totalMs: 0, checks: 0 };
  try {
    return { completed: 0, bestMs: null, totalMs: 0, checks: 0, ...JSON.parse(raw) };
  } catch (err) {
    return { completed: 0, bestMs: null, totalMs: 0, checks: 0 };
  }
}

export function saveStats(stats) {
  return safeSet(STATS_KEY, JSON.stringify(stats));
}

export function recordCompletion(ms) {
  const stats = loadStats();
  stats.completed += 1;
  stats.totalMs += ms;
  if (stats.bestMs == null || ms < stats.bestMs) stats.bestMs = ms;
  saveStats(stats);
  return stats;
}
