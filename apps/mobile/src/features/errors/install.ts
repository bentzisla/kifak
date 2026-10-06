import { installGlobalHandlers, type ErrorTarget } from './handlers';
import { reportError } from './report';

/** Installs the global error handlers once, at startup (called from the root layout). Safe to call again: the second call does nothing. */
export function installErrorHandlers(): void {
  try {
    installGlobalHandlers(globalThis as unknown as ErrorTarget, reportError);
  } catch (e) {
    console.warn('[errors] could not install the global handlers', e);
  }
}
