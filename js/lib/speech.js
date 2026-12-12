/* Speech output and input use the Web Speech APIs.
 *
 * Input changed in recent Chrome: the browser may perform recognition
 * on-device, and until its language pack is installed it captures audio but
 * never returns a transcript. Listener.prepare() resolves that state and
 * installs/downloads the pack; start() then asks for local processing when it
 * is available.
 *
 * Chrome also does not always promote an utterance to a final result,
 * especially when the microphone is released quickly. The listener therefore
 * keeps interim hypotheses and falls back to the best one when no final
 * arrives. For a blind solver this is the difference between "nothing was
 * heard" and a usable answer.
 */

const HOLD_LIMIT_MS = 30000;   // longest single MIC hold before auto-submit
const FINAL_GRACE_MS = 1800;   // wait for a final after stop() once text exists
const LATE_RESULT_MS = 2400;   // extra listening after release when there is no text yet
const FINISH_DELAY_MS = 80;    // let the last result event settle before callback
const AVAILABLE_TIMEOUT_MS = 6000;

const SPEECH_LANG_TAGS = { en: 'en-US', hi: 'hi-IN', mr: 'mr-IN' };

function settle(promise, ms, fallback) {
  return Promise.race([
    Promise.resolve(promise).catch(() => fallback),
    new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

function joinText(a, b) {
  const left = String(a || '').trim();
  const right = String(b || '').trim();
  if (!left) return right;
  if (!right) return left;
  return `${left} ${right}`;
}

export class Narrator {
  constructor(settings) {
    this.settings = settings;
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.voices = [];
    this.queue = [];
    this.speaking = false;
    this.lastText = '';
    this.current = null;
    this.onchange = null;
    if (this.synth) {
      this.refreshVoices();
      if (typeof this.synth.addEventListener === 'function') {
        this.synth.addEventListener('voiceschanged', () => this.refreshVoices());
      } else {
        this.synth.onvoiceschanged = () => this.refreshVoices();
      }
    }
  }

  get supported() {
    return !!this.synth;
  }

  refreshVoices() {
    if (!this.synth) return;
    this.voices = this.synth.getVoices() || [];
    if (this.onchange) this.onchange(this.voices);
  }

  /* Spoken-output language: 'en' (default), 'hi' or 'mr'. */
  get lang() {
    const lang = this.settings.speechLang;
    return lang === 'hi' || lang === 'mr' ? lang : 'en';
  }

  pickVoice(lang = this.lang) {
    if (!this.voices.length) return null;
    if (lang !== 'en') return this.pickIndianVoice(lang);
    const wanted = this.settings.ttsVoice;
    if (wanted) {
      const found = this.voices.find((v) => v.voiceURI === wanted || v.name === wanted);
      if (found) return found;
    }
    const english = this.voices.filter((v) => /^en[-_]/i.test(v.lang));
    const local = english.filter((v) => v.localService);
    const pool = local.length ? local : english.length ? english : this.voices;
    const preferred = pool.find((v) => /female|samantha|google uk english female|google us english/i.test(v.name));
    return preferred || pool[0] || null;
  }

  /* Hindi or Marathi voice. Marathi voices are rare, so Marathi falls back to
     a Hindi voice, which reads the same Devanagari script. */
  pickIndianVoice(lang) {
    const byPrefix = (prefix) => this.voices.filter((v) => new RegExp(`^${prefix}([-_]|$)`, 'i').test(v.lang));
    let pool = byPrefix(lang);
    if (!pool.length && lang === 'mr') pool = byPrefix('hi');
    if (!pool.length) return null;
    const wanted = this.settings.ttsVoice;
    if (wanted) {
      const found = pool.find((v) => v.voiceURI === wanted || v.name === wanted);
      if (found) return found;
    }
    const local = pool.filter((v) => v.localService);
    return (local.length ? local : pool)[0] || null;
  }

  speak(text, options = {}) {
    if (!this.synth || !text) return;
    const clean = String(text).replace(/\s+/g, ' ').trim();
    if (!clean) return;
    this.lastText = clean;
    if (options.interrupt) this.stop();
    this.queue.push({ text: clean, lang: this.lang });
    if (!this.speaking) this.drain();
  }

  drain() {
    if (!this.synth) return;
    if (this.speaking) return;
    const item = this.queue.shift();
    if (!item) return;
    const utter = new SpeechSynthesisUtterance(item.text);
    const voice = this.pickVoice(item.lang);
    if (voice) utter.voice = voice;
    utter.lang = voice ? voice.lang : SPEECH_LANG_TAGS[item.lang] || 'en-US';
    utter.rate = this.settings.ttsRate ?? 0.95;
    utter.pitch = this.settings.ttsPitch ?? 1;
    utter.volume = 1;
    this.speaking = true;
    this.current = utter;
    const done = () => {
      this.speaking = false;
      this.current = null;
      this.drain();
    };
    utter.onend = done;
    utter.onerror = done;
    this.synth.speak(utter);
  }

  repeat() {
    if (this.lastText) this.speak(this.lastText, { interrupt: true });
  }

  stop() {
    this.queue.length = 0;
    if (this.synth) {
      try {
        this.synth.cancel();
      } catch (err) {
        /* no-op */
      }
    }
    this.speaking = false;
    this.current = null;
  }
}

function recognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export class Listener {
  static get supported() {
    return !!recognitionCtor();
  }

  static get installable() {
    const Ctor = recognitionCtor();
    return typeof Ctor?.install === 'function';
  }

  /* Report what the browser can do without starting a download.
   * Returns { engine: 'local'|'remote'|'none', state }. */
  static async inspect(lang = 'en-US') {
    const Ctor = recognitionCtor();
    if (!Ctor) return { engine: 'none', state: 'unsupported' };
    if (typeof Ctor.available !== 'function') return { engine: 'remote', state: 'legacy' };
    let local = null;
    try {
      local = await settle(Ctor.available({ langs: [lang], processLocally: true }), AVAILABLE_TIMEOUT_MS, null);
    } catch (err) {
      local = null;
    }
    if (local === 'available') return { engine: 'local', state: 'available' };
    if (local === 'downloading') return { engine: 'none', state: 'downloading' };
    if (local === 'downloadable') return { engine: 'none', state: 'downloadable' };
    try {
      const remote = await settle(Ctor.available({ langs: [lang] }), AVAILABLE_TIMEOUT_MS, null);
      if (remote === 'available') return { engine: 'remote', state: 'available' };
      if (remote === 'unavailable') return { engine: 'none', state: 'unavailable' };
    } catch (err) {
      /* fall through */
    }
    return { engine: 'remote', state: 'unknown' };
  }

  /* Resolve the engine, optionally downloading the on-device language pack.
   * Resolves when the download has finished (which can take minutes). */
  static async prepare(lang = 'en-US', { install = false } = {}) {
    const Ctor = recognitionCtor();
    if (!Ctor) return { engine: 'none', state: 'unsupported' };
    if (typeof Ctor.available !== 'function') return { engine: 'remote', state: 'legacy' };
    const first = await Listener.inspect(lang);
    if (first.engine === 'local' || first.engine === 'remote') return first;
    if (!install || typeof Ctor.install !== 'function') return first;
    if (first.state !== 'downloadable' && first.state !== 'downloading') return first;
    try {
      const downloaded = await Ctor.install({ langs: [lang], processLocally: true });
      if (!downloaded) return { engine: 'none', state: 'failed' };
    } catch (err) {
      return { engine: 'none', state: 'failed' };
    }
    const after = await Listener.inspect(lang);
    if (after.engine === 'local') return after;
    return { engine: after.engine, state: after.state === 'downloadable' ? 'failed' : after.state };
  }

  constructor(settings) {
    this.settings = settings;
    this.recognition = null;
    this.active = false;
    this.finalText = '';
    this.keptText = '';
    this.interimText = '';
    this.alternatives = [];
    this.interimAlternatives = [];
    this.timer = null;
    this.finishTimer = null;
    this.waitTimer = null;
    this.handlers = {};
    this.stopRequested = false;
    this.finished = false;
    this.permissionStatus = null;
    this.permissionChangeHandler = null;
    this.engine = 'auto';
    this.restarts = 0;
  }

  bestText() {
    return joinText(joinText(this.keptText, this.finalText), this.interimText);
  }

  start(handlers = {}) {
    if (!Listener.supported) return false;
    if (this.active) this.abort();
    this.clearTimers();
    this.clearPermissionListener();
    const Ctor = recognitionCtor();
    const rec = new Ctor();
    this.recognition = rec;
    this.handlers = handlers;
    this.finalText = '';
    this.keptText = '';
    this.interimText = '';
    this.alternatives = [];
    this.interimAlternatives = [];
    this.stopRequested = false;
    this.finished = false;
    this.active = true;
    this.restarts = 0;
    this.finishDelay = 0;
    this.abortedByUs = false;
    rec.lang = this.settings.asrLang || 'en-US';
    if (this.engine === 'local') {
      try {
        rec.processLocally = true;
      } catch (err) {
        /* older browsers expose no such property */
      }
    }
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.onresult = (event) => {
      if (this.finished) return;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || '';
        if (result.isFinal) {
          this.finalText = joinText(this.finalText, transcript);
          for (let k = 0; k < result.length; k++) {
            const alternative = result[k]?.transcript;
            if (alternative) this.alternatives.push(alternative);
          }
        } else {
          interim = joinText(interim, transcript);
          for (let k = 0; k < result.length; k++) {
            const alternative = result[k]?.transcript;
            if (alternative) this.interimAlternatives.push(alternative);
          }
        }
      }
      if (interim) {
        this.interimText = interim;
      } else if (this.finalText) {
        /* A final result replaced the interim hypothesis. */
        this.interimText = '';
      }
      handlers.onPartial?.(this.bestText());
      if (this.stopRequested && this.finalText.trim()) {
        this.scheduleFinish(FINISH_DELAY_MS);
      }
    };
    rec.onerror = (event) => {
      if (this.finished) return;
      const error = event.error || 'unknown';
      if (error === 'aborted' && this.abortedByUs) return;
      this.active = false;
      this.clearTimers();
      this.clearPermissionListener();
      handlers.onError?.({ error, message: this.messageFor(error) });
      this.abort();
    };
    rec.onnomatch = () => {
      /* "Speech heard but nothing matched" can arrive mid-hold, so only let
         it end the session once the MIC button has been released. */
      if (this.finished || !this.stopRequested) return;
      if (this.bestText().trim()) this.scheduleFinish(FINISH_DELAY_MS);
    };
    rec.onend = () => {
      if (!this.active || this.finished) return;
      this.clearTimers();
      if (this.stopRequested) {
        this.scheduleFinish(FINISH_DELAY_MS);
        return;
      }
      /* Chrome ends a session after silence; keep listening while held. */
      if (this.restarts >= 4) {
        this.stop();
        return;
      }
      this.restarts += 1;
      if (this.interimText) {
        this.keptText = joinText(this.keptText, this.interimText);
        this.interimText = '';
      }
      setTimeout(() => {
        if (!this.active || this.stopRequested || this.finished) return;
        try {
          rec.start();
          this.timer = setTimeout(() => this.stop(), HOLD_LIMIT_MS);
        } catch (err) {
          this.stop();
        }
      }, 250);
    };
    try {
      rec.start();
    } catch (err) {
      this.active = false;
      handlers.onError?.({ error: 'start-failed', message: String(err) });
      this.recognition = null;
      return false;
    }
    this.timer = setTimeout(() => this.stop(), HOLD_LIMIT_MS);
    this.watchPermission(rec, handlers);
    return true;
  }

  watchPermission(rec, handlers) {
    const permissions = window.navigator?.permissions;
    if (!permissions?.query) return;
    Promise.resolve()
      .then(() => permissions.query({ name: 'microphone' }))
      .then((permission) => {
        const check = () => {
          if (permission.state !== 'denied' || !this.active || this.recognition !== rec) return;
          this.active = false;
          this.clearTimers();
          this.clearPermissionListener();
          handlers.onError?.({ error: 'not-allowed', message: this.messageFor('not-allowed') });
          this.abort();
        };
        this.permissionStatus = permission;
        this.permissionChangeHandler = check;
        permission.addEventListener?.('change', check);
        check();
      })
      .catch((error) => console.warn('Unable to check microphone permission.', error));
  }

  clearPermissionListener() {
    if (this.permissionStatus && this.permissionChangeHandler) {
      this.permissionStatus.removeEventListener?.('change', this.permissionChangeHandler);
    }
    this.permissionStatus = null;
    this.permissionChangeHandler = null;
  }

  messageFor(error) {
    switch (error) {
      case 'not-allowed':
      case 'service-not-allowed':
        return 'Microphone access is blocked for this site. Open its Site settings in Chrome, set Microphone to Allow, then reload.';
      case 'no-speech':
        return 'No speech came through. Check microphone access and the recognition language, then say the complete answer clearly.';
      case 'network':
        return 'Speech recognition needs a network connection. Check the connection and try again.';
      case 'audio-capture':
        return 'No microphone was found. Connect a microphone and try again.';
      case 'language-not-supported':
        return 'This recognition language is not available. Choose another language in setup.';
      case 'aborted':
        return '';
      default:
        return 'Speech recognition stopped. Hold the MIC button and try again.';
    }
  }

  /* Ask recognition to finalise. Chrome delivers a final result before onend
     when it has one; anything else falls back to the last interim. */
  stop() {
    this.clearTimers();
    if (!this.active || this.finished || this.stopRequested) return;
    this.stopRequested = true;
    const requestStop = () => {
      try {
        this.recognition?.stop();
      } catch (err) {
        /* no-op */
      }
    };
    if (this.bestText().trim()) {
      this.scheduleFinish(FINAL_GRACE_MS);
      requestStop();
      return;
    }
    /* Nothing recognised yet: keep the microphone open briefly, because the
       recognition service may still be working on the audio. */
    this.waitTimer = setTimeout(() => {
      this.waitTimer = null;
      requestStop();
      this.scheduleFinish(FINAL_GRACE_MS);
    }, LATE_RESULT_MS);
  }

  scheduleFinish(delay) {
    if (this.finished) return;
    if (this.finishTimer) {
      if (delay >= this.finishDelay) return;
      clearTimeout(this.finishTimer);
    }
    this.finishDelay = delay;
    this.finishTimer = setTimeout(() => {
      this.finishTimer = null;
      this.finish();
    }, delay);
  }

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.active = false;
    this.clearTimers();
    this.clearPermissionListener();
    const rec = this.recognition;
    this.recognition = null;
    this.abortedByUs = true;
    try {
      rec?.abort();
    } catch (err) {
      /* no-op */
    }
    const handlers = this.handlers;
    this.handlers = {};
    const text = this.bestText().trim().replace(/\s+/g, ' ');
    const alternatives = this.alternatives.length
      ? this.alternatives
      : this.interimAlternatives.length
        ? this.interimAlternatives
        : text
          ? [text]
          : [];
    handlers.onFinal?.({ text, alternatives });
  }

  abort() {
    this.clearTimers();
    this.abortedByUs = true;
    this.stopRequested = true;
    this.active = false;
    this.finished = true;
    this.clearPermissionListener();
    this.finalText = '';
    this.keptText = '';
    this.interimText = '';
    this.alternatives = [];
    this.interimAlternatives = [];
    this.handlers = {};
    const rec = this.recognition;
    this.recognition = null;
    try {
      rec?.abort();
    } catch (err) {
      /* no-op */
    }
    this.abortedByUs = false;
  }

  clearTimers() {
    for (const key of ['timer', 'finishTimer', 'waitTimer']) {
      if (this[key]) {
        clearTimeout(this[key]);
        this[key] = null;
      }
    }
  }
}
