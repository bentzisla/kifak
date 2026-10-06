/*
 * The app's one error reporter: `reportError(kind, error, { route? })`. Reads `expo.extra` (app.json) and wires the
 * platform pieces into the pure reporter (reporter.ts); see there for what is sent and the rules. Fire and forget: it
 * returns nothing, throws nothing and does nothing in a dev build, in a test, or in a build without a backend.
 */
import type { ClientErrorKind } from '@app/sync-protocol';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { appVersion } from '@/data/changelog';

import { readAccountConfig } from '../account/config';
import { reportEndpoint } from './endpoint';
import { createReporter } from './reporter';

const config = readAccountConfig(Constants.expoConfig?.extra, Platform.OS);

/** `__DEV__` is undefined outside Metro (unit tests): treat that as dev, so a test can never send a report. */
const dev = typeof __DEV__ === 'undefined' ? true : __DEV__;

/** Web only: the page's own path (native has no global location; its callers pass a route or none). */
const currentWebPath = (): string | undefined => {
  try {
    return (globalThis as { location?: { pathname?: string } }).location?.pathname;
  } catch {
    return undefined;
  }
};

const reporter = createReporter({
  endpoint: reportEndpoint(config),
  appVersion,
  platform: config.platform,
  dev,
  fetch: (url, init) => fetch(url, init),
  now: () => new Date(),
  defaultRoute: config.platform === 'web' ? currentWebPath : undefined,
});

export function reportError(kind: ClientErrorKind, error: unknown, opts?: { route?: string }): void {
  void reporter.report(kind, error, opts);
}
