import type { ContinueAction, LevelExtras, LineCefrLevel, LineLevel } from '@app/core';

import { LADDER_NAME } from './levelFormat';

/*
 * The words of the path's line (ADR 0036): its levels, the lessons and time left, the goals, the spur of extension words
 * and the level end. Pure, so every line is tested.
 */

/** A stop of the line in a word: "A2", "קריאה", "העמקה". */
export function lineLevelShort(level: LineLevel): string {
  return level === 'reading' ? 'קריאה' : level === 'deep' ? 'העמקה' : level;
}

/** The right-to-left mark: a strong right-to-left letter that shows nothing. */
const RLM = '\u200f';

/**
 * A stop of the line at the head of a Hebrew line ("A2 · הושלם"). A line that starts with a Latin level reads from the
 * left, the level on the left (the design's "A2 · מפת הרמה" showed as "מפת הרמה · A2"), so a right-to-left mark goes
 * first. Not an isolate (`iso`): the web's automatic direction (`dir="auto"`) does not skip isolates.
 */
export function lineLevelLead(level: LineLevel): string {
  return level === 'reading' || level === 'deep' ? lineLevelShort(level) : `${RLM}${level}`;
}

/** A stop of the line with its meaning: "A2 · מסתדר בחיי היום-יום", "מסלול הקריאה", "אחרי B2 · העמקה". */
export function lineLevelTitle(level: LineLevel): string {
  if (level === 'reading') return 'מסלול הקריאה';
  if (level === 'deep') return 'אחרי B2 · העמקה';
  const name = LADDER_NAME[level];
  return name ? `${lineLevelLead(level)} · ${name}` : level;
}

/** "ל-A2", "למסלול הקריאה", "להעמקה". */
function toLevel(level: LineLevel): string {
  return level === 'reading' ? 'למסלול הקריאה' : level === 'deep' ? 'להעמקה' : `ל-${level}`;
}

/** The level as the end of something: "A2", "מסלול הקריאה", "ההעמקה". */
function endOf(level: LineLevel): string {
  return level === 'reading' ? 'מסלול הקריאה' : level === 'deep' ? 'ההעמקה' : level;
}

/** "שיעור אחד", "5 שיעורים". */
export function lessonsHe(n: number): string {
  return n === 1 ? 'שיעור אחד' : `${n} שיעורים`;
}

/** "מילה אחת", "7 מילים". */
export function wordsHe(n: number): string {
  return n === 1 ? 'מילה אחת' : `${n} מילים`;
}

/** A time the way people say it: "כיום", "כ-4 ימים", "כשבועיים", "כ-5 חודשים", "כשנה". */
export function durationHe(days: number): string {
  if (days < 1.5) return 'כיום';
  if (days < 6.5) return `כ-${Math.round(days)} ימים`;
  const weeks = days / 7;
  if (weeks < 1.5) return 'כשבוע';
  if (weeks < 2.5) return 'כשבועיים';
  if (weeks < 4.5) return `כ-${Math.round(weeks)} שבועות`;
  const months = days / 30;
  if (months < 1.5) return 'כחודש';
  if (months < 2.5) return 'כחודשיים';
  if (months < 11.5) return `כ-${Math.round(months)} חודשים`;
  const years = Math.round((months / 12) * 2) / 2;
  if (years <= 1) return 'כשנה';
  if (years === 1.5) return 'כשנה וחצי';
  if (years === 2) return 'כשנתיים';
  return Number.isInteger(years) ? `כ-${years} שנים` : `כ-${Math.floor(years)} שנים וחצי`;
}

/**
 * The open station's line (ADR 0036 §1): the lessons left to the level's end (and its extension lessons not played, for a
 * level in the path), and the time they take at the learner's own pace (`days`, only when the pace comes from their
 * history). A level with units not written yet counts them by plan ("כ-").
 */
export function stationLeftLine(input: { level: LineLevel; stepsLeft: number; estimated: boolean; days?: number; extrasLeft?: number }): string {
  const { level, stepsLeft } = input;
  const extras = input.extrasLeft ?? 0;
  if (stepsLeft <= 0 && extras <= 0) return `כל השיעורים של ${endOf(level)} נלמדו`;
  const count = input.estimated ? `כ-${stepsLeft} שיעורים` : lessonsHe(stepsLeft);
  // A level in the path (ADR 0036 §6) also counts its extension lessons not played yet.
  const left = `עוד ${count} עד סוף ${endOf(level)}${extras > 0 ? `, ועוד ${extras} של מילים נוספות` : ''}`;
  return input.days !== undefined && !input.estimated ? `${left} · ${durationHe(input.days)} בקצב שלך` : left;
}

/** The lessons left to a goal (ADR 0036 §2): "עוד 5 שיעורים". */
export function goalLeftHe(stepsLeft: number): string {
  return stepsLeft <= 0 ? 'אפשר כבר עכשיו' : `עוד ${lessonsHe(stepsLeft)}`;
}

/** The spur's name (ADR 0036 §4): "מילים נוספות ל-A2". */
export function spurTitle(level: LineLevel): string {
  return `מילים נוספות ${toLevel(level)}`;
}

/** The spur's line: what it holds until the learner starts it, then the words learned of it. */
export function spurSubtitle(extras: Pick<LevelExtras, 'lessons' | 'words' | 'wordsLearned'>): string {
  return extras.wordsLearned > 0
    ? `לבחירה · ${extras.wordsLearned} מתוך ${extras.words} מילים`
    : `לבחירה · ${lessonsHe(extras.lessons)} · ${wordsHe(extras.words)}`;
}

/** A few of the spur's topics: each lesson title's part before a colon, each once, and "ועוד" when there are more. */
export function spurTopics(titles: readonly string[], max = 4): string[] {
  const topics = [...new Set(titles.map((t) => t.split(':')[0]!.trim()).filter(Boolean))];
  return topics.length > max ? [...topics.slice(0, max), 'ועוד'] : topics;
}

/** "In my path" costs this (ADR 0036 §6), said where the choice is made. `left`: the level's extension lessons not played. */
export function extrasCostLine(level: LineLevel, left: number): string {
  const after = 'אחרי היעד של כל יחידה.';
  return left > 0 ? `${after} מוסיף ${toLevel(level)} עוד ${lessonsHe(left)}.` : after;
}

/** The level end's main button (ADR 0036 §7): on to the level after the one that ended, "ממשיכים ל-B1". */
export function goOnToHe(ended: LineCefrLevel): string {
  const next: LineLevel = ended === 'A1' ? 'A2' : ended === 'A2' ? 'B1' : ended === 'B1' ? 'B2' : 'deep';
  return `ממשיכים ${toLevel(next)}`;
}

/** The line under the level end's main button (ADR 0036 §7): what Continue starts. */
export function levelEndNextLine(next: { kind: ContinueAction['kind']; unitLabel?: string; unitTitle?: string }): string {
  switch (next.kind) {
    case 'refresh':
      return 'קודם רענון סוף החלק';
    case 'review':
      return 'קודם חזרה קצרה';
    case 'catchUp':
      return 'קודם שיעור השלמה';
    case 'extra':
      return 'קודם מילים נוספות';
    case 'finished':
      return 'עוד יחידות בדרך';
    default:
      return [next.unitLabel, next.unitTitle].filter(Boolean).join(' · ');
  }
}
