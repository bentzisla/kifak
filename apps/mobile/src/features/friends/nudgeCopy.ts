/*
 * Hebrew wording of nudges (ADR 0010 §2, docs/screens/friends.md "עידודים"). Pure.
 *
 * Only the template id crosses the wire; the recipient's device renders the sentence with ITS OWN address gender (`heG`),
 * so "{תתעורר|תתעוררי}" always agrees with whoever reads it. Copy about the OTHER person stays neutral/plural (the app does
 * not know a friend's gender, see the header of copy.ts). No Arabic here, no « ».
 */
import { heG } from '@app/core';
import { NUDGE_TEMPLATE_IDS, type NudgeRow, type NudgeTemplate } from '@app/sync-protocol';

import { actionErrorText, copy } from './copy';
import type { FailureKind } from './errors';

export type Gender = 'm' | 'f';
export type FixedNudge = (typeof NUDGE_TEMPLATE_IDS)[number];

/** The six fixed messages, gendered for the RECIPIENT with `{זכר|נקבה}`. */
export const NUDGE_TEXTS: Record<FixedNudge, string> = {
  wake_up: 'יאללה, {תתעורר|תתעוררי}, הגיע הזמן ללמוד',
  alone: 'אל {תשאיר|תשאירי} אותי ללמוד לבד',
  five_min: 'חמש דקות וזהו. יאללה',
  streak: 'הרצף שלך מחכה לך 🔥',
  coffee: 'קפה וערבית? עכשיו',
  missing: 'המילים מתגעגעות אליך',
};

/**
 * The sentence for a nudge: the table entry rendered with the READER's gender, or the sender's own `text` for `custom`
 * (a custom nudge without text, which the wire format refuses, reads as empty).
 */
export function nudgeText(template: NudgeTemplate, text: string | null | undefined, gender: Gender): string {
  if (template === 'custom') return text ?? '';
  return heG(NUDGE_TEXTS[template], gender);
}

/**
 * The six messages for the sender's picker. The sender does not know the recipient's gender, so the list is rendered with the
 * sender's OWN gender: good enough as a preview (the recipient sees the form that agrees with them).
 */
export function nudgeOptions(senderGender: Gender): { id: FixedNudge; text: string }[] {
  return NUDGE_TEMPLATE_IDS.map((id) => ({ id, text: nudgeText(id, null, senderGender) }));
}

/** How many senders other than the newest one are waiting (the card says "{first} ועוד {k} מחכים לך"). */
export function otherSenders(incoming: readonly NudgeRow[]): number {
  if (incoming.length === 0) return 0;
  const first = incoming[0]!.from.id;
  return new Set(incoming.filter((n) => n.from.id !== first).map((n) => n.from.id)).size;
}

export const nudgeCopy = {
  button: 'עידוד',
  buttonA11y: (name: string) => `שליחת עידוד ל${name}`,
  sentToday: 'נשלח היום ✓',
  studiedToday: 'למדו היום ✓',
  sheetTitle: (name: string) => `לשלוח עידוד ל${name}`,
  send: 'שליחה',
  customLabel: 'משפט משלך',
  customPlaceholder: 'הודעה משלך',
  customA11y: 'הודעה משלך',
  sent: (name: string) => `העידוד נשלח ל${name}`,
  alreadyActive: (name: string) => `${name} כבר למדו היום`,
  alreadyNudged: 'כבר שלחת היום',
  limit: 'מספיק עידודים להיום',
  // The card on the Learn screen.
  cardText: (name: string, message: string) => `${name}: ${message}`,
  cardMany: (first: string, others: number) => `${first} ועוד ${others} מחכים לך`,
  go: 'יאללה, לומדים',
  dismiss: 'סגירה',
  // Friends settings.
  settingsSection: 'עידודים',
  settingTitle: 'לקבל עידודים מחברים',
  settingNote: 'הודעה קצרה מחבר, ביום שעוד לא למדת בו.',
  customSettingTitle: 'הודעה משלך בעידוד',
  customUnlocked: 'אפשר לכתוב הודעה משלך',
} as const;

/** What the toast says when sending a nudge failed. `name` is the friend's name (plural, neutral wording). */
export function nudgeFailureText(reason: FailureKind, name: string): string {
  switch (reason) {
    case 'already_active':
      return nudgeCopy.alreadyActive(name);
    case 'already_nudged':
      return nudgeCopy.alreadyNudged;
    case 'nudge_limit':
      return nudgeCopy.limit;
    default:
      return actionErrorText(reason) ?? copy.actionError;
  }
}
