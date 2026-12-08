import test from 'node:test';
import assert from 'node:assert/strict';
import { Listener } from '../js/lib/speech.js';

test('speech input waits for mic release before returning final text', async () => {
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const previousWindow = globalThis.window;
  let recognition;
  class FakeRecognition {
    constructor() {
      recognition = this;
    }
    start() {}
    stop() {
      this.onend();
    }
    abort() {}
  }

  globalThis.window = { SpeechRecognition: FakeRecognition };
  try {
    const listener = new Listener({ asrLang: 'en-US' });
    let finalResult;
    assert.equal(listener.start({ onFinal: (result) => { finalResult = result; } }), true);
    assert.equal(recognition.continuous, true);

    recognition.onresult({
      resultIndex: 0,
      results: [{ isFinal: true, length: 1, 0: { transcript: 'C' } }],
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(finalResult, undefined);

    listener.stop();
    await new Promise((resolve) => setTimeout(resolve, 90));
    assert.deepEqual(finalResult, { text: 'C', alternatives: ['C'] });
  } finally {
    if (hadWindow) globalThis.window = previousWindow;
    else delete globalThis.window;
  }
});

test('recognition handlers are ready before the microphone starts', async () => {
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const previousWindow = globalThis.window;
  class ImmediateRecognition {
    start() {
      this.onresult({
        resultIndex: 0,
        results: [{ isFinal: true, length: 1, 0: { transcript: 'Charlie' } }],
      });
    }
    stop() {
      this.onend();
    }
    abort() {}
  }

  globalThis.window = { SpeechRecognition: ImmediateRecognition };
  try {
    const listener = new Listener({ asrLang: 'en-IN' });
    let finalResult;
    assert.equal(listener.start({ onFinal: (result) => { finalResult = result; } }), true);
    listener.stop();
    await new Promise((resolve) => setTimeout(resolve, 90));
    assert.deepEqual(finalResult, {
      text: 'Charlie',
      alternatives: ['Charlie'],
    });
  } finally {
    if (hadWindow) globalThis.window = previousWindow;
    else delete globalThis.window;
  }
});

test('aborting a short MIC press discards its recognition result', async () => {
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const previousWindow = globalThis.window;
  class AbortRecognition {
    start() {}
    abort() {
      this.onerror({ error: 'aborted' });
    }
    stop() {}
  }

  globalThis.window = { SpeechRecognition: AbortRecognition };
  try {
    const listener = new Listener({ asrLang: 'en-IN' });
    let finalResult;
    assert.equal(listener.start({ onFinal: (result) => { finalResult = result; } }), true);
    listener.abort();
    await new Promise((resolve) => setTimeout(resolve, 90));
    assert.equal(finalResult, undefined);
  } finally {
    if (hadWindow) globalThis.window = previousWindow;
    else delete globalThis.window;
  }
});

test('an interim transcript is used when Chrome never sends a final result', async () => {
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const previousWindow = globalThis.window;
  let recognition;
  class InterimRecognition {
    constructor() {
      recognition = this;
    }
    start() {}
    stop() {
      this.onend();
    }
    abort() {}
  }

  globalThis.window = { SpeechRecognition: InterimRecognition };
  try {
    const listener = new Listener({ asrLang: 'en-US' });
    let finalResult;
    assert.equal(listener.start({ onFinal: (result) => { finalResult = result; } }), true);
    recognition.onresult({
      resultIndex: 0,
      results: [{
        isFinal: false,
        length: 2,
        0: { transcript: 'delta three' },
        1: { transcript: 'delta tree' },
      }],
    });
    listener.stop();
    await new Promise((resolve) => setTimeout(resolve, 120));
    assert.deepEqual(finalResult, {
      text: 'delta three',
      alternatives: ['delta three', 'delta tree'],
    });
  } finally {
    if (hadWindow) globalThis.window = previousWindow;
    else delete globalThis.window;
  }
});

test('the on-device engine is preferred and its language pack is installed', async () => {
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const previousWindow = globalThis.window;
  let installed = false;
  class LocalRecognition {
    static available({ processLocally }) {
      if (!processLocally) return Promise.resolve('available');
      return Promise.resolve(installed ? 'available' : 'downloadable');
    }
    static install() {
      installed = true;
      return Promise.resolve(true);
    }
  }

  globalThis.window = { SpeechRecognition: LocalRecognition };
  try {
    const inspected = await Listener.inspect('en-US');
    assert.deepEqual(inspected, { engine: 'none', state: 'downloadable' });
    const prepared = await Listener.prepare('en-US', { install: true });
    assert.deepEqual(prepared, { engine: 'local', state: 'available' });

    let recognition;
    class TrackedRecognition extends LocalRecognition {
      constructor() {
        super();
        recognition = this;
        this.processLocally = false;
      }
      start() {}
      stop() {}
      abort() {}
    }
    globalThis.window.SpeechRecognition = TrackedRecognition;
    const listener = new Listener({ asrLang: 'en-US' });
    listener.engine = 'local';
    assert.equal(listener.start({}), true);
    assert.equal(recognition.processLocally, true);
    listener.abort();
  } finally {
    if (hadWindow) globalThis.window = previousWindow;
    else delete globalThis.window;
  }
});

test('reports denied microphone access instead of waiting for speech', async () => {
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const previousWindow = globalThis.window;
  class PermissionRecognition {
    start() {}
    abort() {}
    stop() {}
  }

  globalThis.window = {
    SpeechRecognition: PermissionRecognition,
    navigator: { permissions: { query: async () => ({ state: 'denied' }) } },
  };
  try {
    const listener = new Listener({ asrLang: 'en-IN' });
    const errors = [];
    assert.equal(listener.start({ onError: (error) => errors.push(error) }), true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(listener.active, false);
    assert.deepEqual(errors, [{
      error: 'not-allowed',
      message: 'Microphone access is blocked for this site. Open its Site settings in Chrome, set Microphone to Allow, then reload.',
    }]);
  } finally {
    if (hadWindow) globalThis.window = previousWindow;
    else delete globalThis.window;
  }
});
