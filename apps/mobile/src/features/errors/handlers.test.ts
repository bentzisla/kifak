import { describe, expect, it } from 'vitest';

import { installGlobalHandlers, type ErrorTarget, type ReportFn } from './handlers';

type Listener = (event: { error?: unknown; message?: unknown; reason?: unknown }) => void;

function reports() {
  const calls: { kind: string; error: unknown }[] = [];
  const report: ReportFn = (kind, error) => void calls.push({ kind, error });
  return { calls, report };
}

function nativeTarget(previous?: (error: unknown, isFatal?: boolean) => void) {
  let handler: ((error: unknown, isFatal?: boolean) => void) | undefined = previous;
  const target: ErrorTarget = {
    ErrorUtils: {
      getGlobalHandler: () => handler,
      setGlobalHandler: (h) => {
        handler = h;
      },
    },
  };
  return { target, fire: (error: unknown, isFatal?: boolean) => handler?.(error, isFatal) };
}

function webTarget() {
  const listeners = new Map<string, Listener[]>();
  const target: ErrorTarget = {
    addEventListener: (type, listener) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
  };
  return { target, fire: (type: string, event: Parameters<Listener>[0]) => (listeners.get(type) ?? []).forEach((l) => l(event)), listeners };
}

describe('native: ErrorUtils', () => {
  it('reports fatal and non-fatal errors as unhandled and chains to the previous handler', () => {
    const seen: [unknown, boolean | undefined][] = [];
    const { target, fire } = nativeTarget((e, f) => void seen.push([e, f]));
    const { calls, report } = reports();
    expect(installGlobalHandlers(target, report)).toBe(true);

    const a = new Error('fatal');
    const b = new Error('soft');
    fire(a, true);
    fire(b, false);
    expect(calls).toEqual([{ kind: 'unhandled', error: a }, { kind: 'unhandled', error: b }]);
    expect(seen).toEqual([[a, true], [b, false]]);
  });

  it('still calls the previous handler when reporting throws, and works without a previous handler', () => {
    const seen: unknown[] = [];
    const withPrev = nativeTarget((e) => void seen.push(e));
    installGlobalHandlers(withPrev.target, () => {
      throw new Error('reporter bug');
    });
    expect(() => withPrev.fire(new Error('x'), true)).not.toThrow();
    expect(seen).toHaveLength(1);

    const bare = nativeTarget();
    const { calls, report } = reports();
    installGlobalHandlers(bare.target, report);
    expect(() => bare.fire(new Error('y'))).not.toThrow();
    expect(calls).toHaveLength(1);
  });

  it('installs once per target', () => {
    const { target, fire } = nativeTarget();
    const { calls, report } = reports();
    expect(installGlobalHandlers(target, report)).toBe(true);
    expect(installGlobalHandlers(target, report)).toBe(false);
    fire(new Error('once'));
    expect(calls).toHaveLength(1);
  });
});

describe('web: window events', () => {
  it('reports errors as unhandled and rejections as promise', () => {
    const { target, fire, listeners } = webTarget();
    const { calls, report } = reports();
    expect(installGlobalHandlers(target, report)).toBe(true);
    expect([...listeners.keys()].sort()).toEqual(['error', 'unhandledrejection']);

    const err = new TypeError('boom');
    fire('error', { error: err, message: 'boom' });
    fire('error', { message: 'only a message' });
    const reason = new Error('rejected');
    fire('unhandledrejection', { reason });
    fire('unhandledrejection', { reason: 'a string reason' });

    expect(calls[0]).toEqual({ kind: 'unhandled', error: err });
    expect(calls[1]!.kind).toBe('unhandled');
    expect((calls[1]!.error as Error).message).toBe('only a message');
    expect(calls[2]).toEqual({ kind: 'promise', error: reason });
    expect(calls[3]).toEqual({ kind: 'promise', error: 'a string reason' });
  });

  it('ignores the content-free cross-origin "Script error." and the ResizeObserver notice', () => {
    const { target, fire } = webTarget();
    const { calls, report } = reports();
    installGlobalHandlers(target, report);
    fire('error', { message: 'Script error.' });
    fire('error', { message: '' });
    fire('error', {});
    fire('error', { message: 'ResizeObserver loop completed with undelivered notifications.' });
    expect(calls).toEqual([]);
  });

  it('installs once per target', () => {
    const { target, listeners } = webTarget();
    installGlobalHandlers(target, () => undefined);
    expect(installGlobalHandlers(target, () => undefined)).toBe(false);
    expect(listeners.get('error')).toHaveLength(1);
  });
});

describe('neither', () => {
  it('does nothing on a target without ErrorUtils or addEventListener', () => {
    expect(installGlobalHandlers({}, () => undefined)).toBe(false);
  });

  it('prefers ErrorUtils on a target that has both (React Native defines a global object too)', () => {
    const { target } = nativeTarget();
    let added = 0;
    target.addEventListener = () => void added++;
    installGlobalHandlers(target, () => undefined);
    expect(added).toBe(0);
  });
});
