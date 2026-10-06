/*
 * Global error handlers: what is not caught anywhere else. Pure over a `target` (the JS global), so the tests pass a fake
 * one; `install.ts` passes the real `globalThis` and the real reporter.
 *
 * - native: React Native's `ErrorUtils` global handler (fatal and non-fatal errors thrown outside React). The previous
 *   handler is called afterwards, so the red box in dev and the crash in release behave as before.
 * - web: `error` and `unhandledrejection` on the window.
 * Native has no unhandled-rejection hook here (React Native only warns about them), so kind 'promise' is web only.
 */
import type { ClientErrorKind } from '@app/sync-protocol';

export type ReportFn = (kind: ClientErrorKind, error: unknown) => void;

type ErrorUtilsLike = {
  getGlobalHandler?: () => ((error: unknown, isFatal?: boolean) => void) | undefined;
  setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
};
type WindowEventLike = { error?: unknown; message?: unknown; reason?: unknown };
export type ErrorTarget = {
  ErrorUtils?: ErrorUtilsLike;
  addEventListener?: (type: string, listener: (event: WindowEventLike) => void) => void;
};

/** A marker on the target: loading the layout twice (fast refresh, tests) must not chain the handler twice. */
const INSTALLED = '__arabicErrorHandlersInstalled';

/** Browsers report this harmless layout notification as an error event; it says nothing about the app. */
const IGNORED_WEB_MESSAGE = /ResizeObserver loop/;

export function installGlobalHandlers(target: ErrorTarget, report: ReportFn): boolean {
  const marked = target as ErrorTarget & Record<string, unknown>;
  if (marked[INSTALLED] === true) return false;

  const errorUtils = target.ErrorUtils;
  if (errorUtils !== undefined && typeof errorUtils.setGlobalHandler === 'function') {
    const previous = errorUtils.getGlobalHandler?.();
    errorUtils.setGlobalHandler((error, isFatal) => {
      try {
        report('unhandled', error);
      } catch {
        // never let reporting break the handler chain
      }
      previous?.(error, isFatal);
    });
    marked[INSTALLED] = true;
    return true;
  }

  if (typeof target.addEventListener === 'function') {
    target.addEventListener('error', (event) => {
      const message = typeof event.message === 'string' ? event.message : '';
      if (IGNORED_WEB_MESSAGE.test(message)) return;
      // A cross-origin script gives no error object, only the useless text "Script error.".
      const error = event.error ?? (message === '' || message === 'Script error.' ? undefined : new Error(message));
      if (error === undefined) return;
      report('unhandled', error);
    });
    target.addEventListener('unhandledrejection', (event) => report('promise', event.reason));
    marked[INSTALLED] = true;
    return true;
  }
  return false;
}
