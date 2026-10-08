import { NUDGE_TEMPLATE_IDS, type NudgeRow } from '@app/sync-protocol';
import { describe, expect, it } from 'vitest';

import { actionErrorText, copy } from './copy';
import { NUDGE_TEXTS, nudgeCopy, nudgeFailureText, nudgeOptions, nudgeText, otherSenders } from './nudgeCopy';

const row = (id: string, from: string): NudgeRow => ({
  id,
  from: { id: from, displayName: from, handle: null, avatarUrl: null },
  template: 'coffee',
  text: null,
  createdAt: '2026-10-14T08:00:00.000Z',
});

describe('nudgeText', () => {
  it("renders the gendered messages with the reader's gender", () => {
    expect(nudgeText('wake_up', null, 'm')).toBe('יאללה, תתעורר, הגיע הזמן ללמוד');
    expect(nudgeText('wake_up', null, 'f')).toBe('יאללה, תתעוררי, הגיע הזמן ללמוד');
    expect(nudgeText('alone', null, 'm')).toBe('אל תשאיר אותי ללמוד לבד');
    expect(nudgeText('alone', null, 'f')).toBe('אל תשאירי אותי ללמוד לבד');
  });

  it('leaves the neutral messages alone, whatever the gender', () => {
    for (const id of ['five_min', 'streak', 'coffee', 'missing'] as const) expect(nudgeText(id, null, 'm')).toBe(nudgeText(id, null, 'f'));
    expect(nudgeText('streak', null, 'f')).toBe('הרצף שלך מחכה לך 🔥');
    expect(nudgeText('missing', 'ignored', 'm')).toBe('המילים מתגעגעות אליך');
  });

  it('passes a custom text through as it is', () => {
    expect(nudgeText('custom', 'בוא נלמד {b:ביחד}', 'f')).toBe('בוא נלמד {b:ביחד}');
    expect(nudgeText('custom', null, 'm')).toBe('');
  });

  it('has a message for every template id of the wire format, and no « » or leftover gender marks', () => {
    expect(Object.keys(NUDGE_TEXTS).sort()).toEqual([...NUDGE_TEMPLATE_IDS].sort());
    for (const id of NUDGE_TEMPLATE_IDS) {
      for (const g of ['m', 'f'] as const) expect(nudgeText(id, null, g)).not.toMatch(/[{}|«»]/);
    }
  });
});

describe('nudgeOptions', () => {
  it("lists the six in the wire order, in the sender's gender", () => {
    expect(nudgeOptions('f').map((o) => o.id)).toEqual([...NUDGE_TEMPLATE_IDS]);
    expect(nudgeOptions('f')[0]!.text).toContain('תתעוררי');
    expect(nudgeOptions('m')[0]!.text).toContain('תתעורר,');
  });
});

describe('otherSenders', () => {
  it('counts the distinct senders other than the newest', () => {
    expect(otherSenders([])).toBe(0);
    expect(otherSenders([row('1', 'a')])).toBe(0);
    expect(otherSenders([row('1', 'a'), row('2', 'a')])).toBe(0);
    expect(otherSenders([row('1', 'a'), row('2', 'b'), row('3', 'c'), row('4', 'b')])).toBe(2);
  });
});

describe('copy', () => {
  it('says what happened on a failure, in neutral plural wording about the friend', () => {
    expect(nudgeFailureText('already_active', 'דנה')).toBe('דנה כבר למדו היום');
    expect(nudgeFailureText('already_nudged', 'דנה')).toBe('כבר שלחת היום');
    expect(nudgeFailureText('nudge_limit', 'דנה')).toBe('מספיק עידודים להיום');
    expect(nudgeFailureText('offline', 'דנה')).toBe(actionErrorText('offline'));
    expect(nudgeFailureText('server', 'דנה')).toBe(copy.actionError);
  });

  it('has the sheet, card and button copy of the brief', () => {
    expect(nudgeCopy.sheetTitle('דנה')).toBe('לשלוח עידוד לדנה');
    expect(nudgeCopy.sent('דנה')).toBe('העידוד נשלח לדנה');
    expect(nudgeCopy.cardText('דנה', 'קפה וערבית? עכשיו')).toBe('דנה: קפה וערבית? עכשיו');
    expect(nudgeCopy.cardMany('דנה', 2)).toBe('דנה ועוד 2 מחכים לך');
    expect(nudgeCopy.sentToday).toBe('נשלח היום ✓');
    expect(nudgeCopy.studiedToday).toBe('למדו היום ✓');
    expect(nudgeCopy.go).toBe('יאללה, לומדים');
  });
});
