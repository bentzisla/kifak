/**
 * The microphone in the web build (Ben's report 2026-11-07: Chrome on Android showed no mic in a speaking exercise).
 *
 * The phone app asks for the microphone when a speaking exercise opens. The web build did the same through expo-audio, whose
 * web permission call opens `getUserMedia` on mount: a prompt the learner did not ask for, answered "block" or dismissed
 * (Chrome blocks a site after a few dismissals), or one that simply had not been answered yet, and the exercise showed no
 * mic, with no way to ask again. Now the web build only looks at the permission when an exercise opens, never prompts, and
 * shows the mic whenever the browser can record; the prompt comes with the learner's tap on the mic (`requestWebMic`).
 * A blocked microphone shows a line saying how to allow it, and the self-check buttons, so the exercise is never stuck.
 *
 * One state for the app session, shared by every exercise: a denial on one exercise is not asked again on the next, and a
 * change the learner makes in the site settings (Chrome reports it through the permission's `change` event) shows at once.
 */

/** What the web build can do with the microphone. */
export type WebMicState =
  /** Recording works without a prompt. */
  | 'granted'
  /** The browser can record; the tap on the mic asks for permission. */
  | 'ask'
  /** The learner (or the browser) blocked the microphone for this site. */
  | 'blocked'
  /** No recording here: no getUserMedia or MediaRecorder (an old browser, a page that is not https), or no microphone. */
  | 'unavailable';

export type PermissionReading = 'granted' | 'denied' | 'prompt' | 'unknown';

/** The state from what the browser reports (pure, for tests). */
export function webMicState(p: { canRecord: boolean; hasInput: boolean | 'unknown'; permission: PermissionReading }): WebMicState {
  if (!p.canRecord) return 'unavailable';
  if (p.permission === 'denied') return 'blocked';
  // A device list without any audio input means no microphone (a desktop without one, a headless browser).
  if (p.hasInput === false) return 'unavailable';
  return p.permission === 'granted' ? 'granted' : 'ask';
}

/** The state after a getUserMedia call failed with this error name. */
export function stateAfterError(name: string | undefined): WebMicState {
  // NotAllowedError: the learner said no, the site is blocked, or the page cannot ask (SecurityError: not https).
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'blocked';
  // NotFoundError / OverconstrainedError: no microphone. NotReadableError: another app holds it; AbortError: something else.
  // None of these is a refusal; the learner may tap again (the next tap asks again).
  return name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError' ? 'unavailable' : 'ask';
}

let current: WebMicState | undefined;
let probing: Promise<WebMicState> | undefined;
const listeners = new Set<(s: WebMicState) => void>();

function set(s: WebMicState) {
  if (current === s) return;
  current = s;
  for (const l of listeners) l(s);
}

/** The state if it is known (undefined until the first `probeWebMic` settles). */
export function peekWebMic(): WebMicState | undefined {
  return current;
}

export function subscribeWebMic(fn: (s: WebMicState) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function canRecord(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
}

async function hasAudioInput(): Promise<boolean | 'unknown'> {
  try {
    // Before a grant the browsers list the kinds without ids or labels, which is all this needs.
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.some((d) => d.kind === 'audioinput');
  } catch {
    return 'unknown';
  }
}

/** Reads the microphone permission without prompting and follows its changes (Chrome, Edge, Firefox 2024+, Safari 16+). */
async function readPermission(): Promise<PermissionReading> {
  try {
    if (!navigator.permissions?.query) return 'unknown';
    const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    status.onchange = () => {
      void reprobe();
    };
    return status.state;
  } catch {
    return 'unknown';
  }
}

async function detect(): Promise<WebMicState> {
  if (!canRecord()) return 'unavailable';
  const [permission, hasInput] = await Promise.all([readPermission(), hasAudioInput()]);
  return webMicState({ canRecord: true, hasInput, permission });
}

async function reprobe(): Promise<void> {
  set(await detect());
}

/** The current state, read once per app session (later changes arrive through `subscribeWebMic`). Never prompts. */
export function probeWebMic(): Promise<WebMicState> {
  probing ??= detect().then((s) => {
    // A request that settled while the probe ran knows better.
    if (current === undefined) set(s);
    return current ?? s;
  });
  return probing;
}

/**
 * Asks for the microphone (the browser's prompt, if it has not been answered): call it from the learner's tap. Resolves
 * true when recording may start; otherwise the state says why (`blocked`, `unavailable`, or `ask` for a passing failure).
 */
export async function requestWebMic(): Promise<boolean> {
  if (!canRecord()) {
    set('unavailable');
    return false;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const t of stream.getTracks()) t.stop();
    set('granted');
    return true;
  } catch (err) {
    const e = err as { name?: string; message?: string } | null;
    console.warn(`[mic] getUserMedia failed: ${e?.name}: ${e?.message}`);
    set(stateAfterError(e?.name));
    return false;
  }
}
