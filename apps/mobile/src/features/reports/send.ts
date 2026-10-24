/*
 * Sends what the learner picked in the report sheet: builds the report from the target (build.ts), puts it in the queue
 * of the active store and tries to send it at once (src/data/reports). The one place where the environment is read.
 */
import { Platform } from 'react-native';

import { appVersion, currentContentVersion, enqueueReport } from '@/data';
import { newId } from '@/data/ids';

import { useAccountStore } from '../account';
import { buildFromTarget, type ReportEnv, type ReportTarget } from './build';

/** How long the sheet's confirmation waits for the server before it says "will be sent when there is a connection". */
export const CONFIRM_WAIT_MS = 2_500;

export type SendOutcome = 'sent' | 'queued' | 'failed';

function environment(): ReportEnv {
  return {
    appVersion,
    platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
    // The content hash of the packs the learner has (downloaded or bundled), not the course format version.
    contentVersion: currentContentVersion(),
  };
}

/**
 * Never rejects. 'failed': nothing was built or stored (not signed in, or the report would not be valid). `screenshot`
 * (base64 JPEG, ADR 0011 §4a) goes with the report only when the learner left it attached.
 */
export async function sendReport(target: ReportTarget, reason: string, note: string, screenshot: string | null = null): Promise<SendOutcome> {
  const { status, user } = useAccountStore.getState();
  if (status !== 'signed-in' || !user) return 'failed';
  const report = buildFromTarget(target, { reason, note, id: newId(), now: new Date(), env: environment() });
  if (!report) return 'failed';
  const delivery = enqueueReport(user.id, report, screenshot ?? undefined).then((r): SendOutcome => (r.delivered ? 'sent' : 'queued'));
  // The sheet is long gone by now: the learner is told "sent" if the server answers in time, else "will be sent".
  const waited = new Promise<SendOutcome>((resolve) => setTimeout(() => resolve('queued'), CONFIRM_WAIT_MS));
  return Promise.race([delivery, waited]);
}
