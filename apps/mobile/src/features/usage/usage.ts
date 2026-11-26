/*
 * The app's usage sender (ADR 0029 §2-§4): reads `expo.extra` (app.json), wires the platform pieces into the pure
 * sender (sender.ts) and tells the data layer whether this build sends at all (`configureUsage`), so that a dev build,
 * a test, the e2e export and a build without a backend note nothing. `sendUsageIfDue()` is fire and forget.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { appVersion } from '@/data/changelog';
import { SUPPORTED_SCHEMA_VERSION } from '@/data/packs/types';
import { today } from '@/data/store/helpers';
import { getRepo } from '@/data/stores';
import { configureUsage } from '@/data/usage';

import { readAccountConfig } from '../account/config';
import { usageEndpoint } from './endpoint';
import { createUsageSender } from './sender';

const config = readAccountConfig(Constants.expoConfig?.extra, Platform.OS);

/** `__DEV__` is undefined outside Metro (unit tests): treat that as dev, so a test can never send a batch. */
const dev = typeof __DEV__ === 'undefined' ? true : __DEV__;

const sender = createUsageSender({
  endpoint: usageEndpoint(config),
  appVersion,
  platform: config.platform,
  contentSchemaVersion: SUPPORTED_SCHEMA_VERSION,
  dev,
  fetch: (url, init) => fetch(url, init),
  today: () => today(new Date()),
  repo: getRepo,
});

/** Call once at start, before any session is recorded. */
export function installUsage(): void {
  configureUsage({ available: sender.available() });
}

/** Whether this build has the usage switch at all (Settings and onboarding show it only then). */
export const usageSendingAvailable = (): boolean => sender.available();

export function sendUsageIfDue(): void {
  void sender.sendDue();
}
