/* Short non-speech cues and haptics. Blind solvers get most information
   from the narrator, but earcons make selection, correct placement and
   completion recognisable without listening to every word. */

export class SoundKit {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.master = null;
    this.unlocked = false;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      try {
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.18;
        this.master.connect(this.ctx.destination);
      } catch (err) {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this.unlocked = true;
  }

  get enabled() {
    return !!this.settings.sound;
  }

  tone({ freq, to, dur = 0.09, type = 'sine', gain = 0.5, delay = 0 }) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (to && to !== freq) osc.frequency.exponentialRampToValueAtTime(to, now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  vibrate(pattern) {
    if (!this.settings.haptics) return;
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch (err) {
        /* no-op */
      }
    }
  }

  select() {
    this.tone({ freq: 520, to: 660, dur: 0.055, type: 'sine', gain: 0.35 });
    this.vibrate(12);
  }

  key() {
    this.tone({ freq: 740, dur: 0.045, type: 'triangle', gain: 0.3 });
    this.vibrate(8);
  }

  listening() {
    this.tone({ freq: 880, to: 1040, dur: 0.08, type: 'sine', gain: 0.35 });
    this.vibrate([0, 25, 60, 25]);
  }

  correct() {
    this.tone({ freq: 660, to: 880, dur: 0.1, type: 'sine', gain: 0.4 });
    this.tone({ freq: 1320, dur: 0.09, type: 'sine', gain: 0.22, delay: 0.08 });
    this.vibrate(18);
  }

  wrong() {
    this.tone({ freq: 190, to: 130, dur: 0.16, type: 'sawtooth', gain: 0.28 });
    this.vibrate([0, 40, 40, 40]);
  }

  check() {
    this.tone({ freq: 440, to: 550, dur: 0.07, type: 'triangle', gain: 0.3 });
  }

  open() {
    this.tone({ freq: 420, to: 600, dur: 0.07, type: 'sine', gain: 0.3 });
  }

  close() {
    this.tone({ freq: 600, to: 420, dur: 0.07, type: 'sine', gain: 0.3 });
  }

  complete() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      this.tone({ freq, dur: 0.22, type: 'sine', gain: 0.4, delay: i * 0.13 });
    });
    this.vibrate([0, 40, 70, 40, 70, 80]);
  }

  error() {
    this.tone({ freq: 220, dur: 0.18, type: 'square', gain: 0.2 });
  }
}
