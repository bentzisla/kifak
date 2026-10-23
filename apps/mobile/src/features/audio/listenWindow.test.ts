import { describe, expect, it } from 'vitest';

import { LISTEN_TIMING, RECOGNIZER_GATE, RECORDER_GATE, gateLevel, listenStop, markSpeech, openWindow, type GateState } from './listenWindow';

describe('listen window', () => {
  const t0 = 1_000_000;

  it('waits 8 s for a first word, then stops as no-speech', () => {
    const w = openWindow(t0);
    expect(listenStop(w, t0 + 3000)).toBeNull();
    expect(listenStop(w, t0 + 7999)).toBeNull();
    expect(listenStop(w, t0 + 8000)).toBe('no-speech');
  });

  it('after speech, a pause shorter than 2.2 s keeps listening; a longer one stops', () => {
    let w = openWindow(t0);
    w = markSpeech(w, t0 + 6000); // thought for 6 s, then spoke
    expect(listenStop(w, t0 + 8000)).toBeNull(); // past the no-speech wait: speech was heard
    expect(listenStop(w, t0 + 6000 + 2199)).toBeNull();
    w = markSpeech(w, t0 + 8100); // went on after a 2.1 s pause mid-sentence
    expect(listenStop(w, t0 + 10_000)).toBeNull();
    expect(listenStop(w, t0 + 8100 + LISTEN_TIMING.silenceMs)).toBe('silence');
  });

  it('never listens longer than the maximum, even while speech goes on', () => {
    let w = openWindow(t0);
    for (let t = t0; t <= t0 + 16_000; t += 500) w = markSpeech(w, t);
    expect(listenStop(w, t0 + 14_999)).toBeNull();
    expect(listenStop(w, t0 + 15_000)).toBe('max');
  });

  it('a speech mark never moves back in time', () => {
    const w = markSpeech(markSpeech(openWindow(t0), t0 + 5000), t0 + 4000);
    expect(w.lastSpeechAt).toBe(t0 + 5000);
  });

  it('without a known level only the maximum applies', () => {
    const w = openWindow(t0);
    expect(listenStop(w, t0 + 9000, LISTEN_TIMING, false)).toBeNull();
    expect(listenStop(w, t0 + 15_000, LISTEN_TIMING, false)).toBe('max');
  });
});

describe('level gate', () => {
  const feed = (levels: number[], gate = RECOGNIZER_GATE) => {
    let s: GateState = { floor: null };
    return levels.map((l) => {
      const r = gateLevel(gate, s, l);
      s = r.state;
      return r.speech;
    });
  };

  it('quiet room, then a word: only the word is speech', () => {
    expect(feed([-2, -1.5, -2, 6, 8, -1, -2])).toEqual([false, false, false, true, true, false, false]);
  });

  it('a level below the absolute minimum is never speech', () => {
    expect(feed([-2, 0.5])).toEqual([false, false]);
  });

  it('steady noise stops counting as speech after a moment', () => {
    const noisy = feed([-2, ...Array(60).fill(3)]);
    expect(noisy[1]).toBe(true); // the jump from silence looks like speech at first
    expect(noisy.slice(-10).every((x) => !x)).toBe(true);
  });

  it('a first level that is already a word is taken back as soon as it gets quieter', () => {
    expect(feed([7, -2, 7])).toEqual([false, false, true]);
  });

  it('works in dBFS for the recorder', () => {
    expect(feed([-60, -58, -25, -20, -59], RECORDER_GATE)).toEqual([false, false, true, true, false]);
  });

  it('ignores a level that is not a number', () => {
    expect(feed([Number.NaN, -2, 6])).toEqual([false, false, true]);
  });
});
