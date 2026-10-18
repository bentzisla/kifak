/*
 * A problem report carries the question and the answer as short text (ADR 0011 §4: `prompt`, `answer`, each at most 300
 * characters). Pure: no React Native, no content access (the lexicon is passed in), so the lines are unit-tested for every
 * exercise kind in content/course.yaml `enabledExerciseKinds`.
 *
 * `describeExercise` is the question as the learner saw it: the Hebrew instruction and the Arabic in it, then what they
 * could pick or type. For a choice the options are numbered and two marks are added: `✓` = the option the content says is
 * correct, `◀` = the option the learner picked (when `opts.answer` is given). For a typing exercise `✓` precedes the
 * accepted answers. `describeAnswer` is just what the learner did.
 */
import type { ArText, Exercise, Gender, LexiconItem } from '@app/content-schema';
import { resolveGender, type Answer } from '@app/core';

export const DESCRIBE_MAX = 300;

export type DescribeOptions = {
  /** Resolves an ItemId prompt (`listen_select`, `intro_card`, `listen_type`). Without it the id itself is shown. */
  lexicon?: Record<string, LexiconItem>;
  /** The learner's answer: marks their pick in the options of a choice. */
  answer?: Answer;
  /** The unit's tip, which a `grammar_tip` exercise shows (the exercise itself carries no data). */
  grammarTip?: TipText;
};

/** A tip's text as the learner read it. */
export type TipText = { titleHe: string; bodyHe: string };

/** Title and body as one plain line (markup removed, line breaks and list dashes folded into spaces). */
export function tipSummary(tip: TipText): string {
  const body = plainHe(tip.bodyHe).replace(/\s*\n+\s*(?:- )?/g, ' ').replace(/\s+/g, ' ').trim();
  const title = plainHe(tip.titleHe).replace(/\s+/g, ' ').trim();
  return body === '' ? title : `${title} - ${body}`;
}

/** The same cut for every field: whole code points, ending in an ellipsis. */
export function clip(text: string, max: number = DESCRIBE_MAX): string {
  if (text.length <= max) return text;
  const chars = Array.from(text);
  let out = '';
  for (const c of chars) {
    if (out.length + c.length > max - 1) break;
    out += c;
  }
  return `${out}…`;
}

/** Content copy marks Arabic as `{ar:يا}` and emphasis as `{b:שם}`: plain text for a report. */
export function plainHe(text: string): string {
  return text.replace(/\{(?:ar|b):([^{}]*)\}/g, '$1');
}

const arOf = (text: ArText, gender: Gender): string => resolveGender(text, gender).ar;

function itemOrText(value: string | ArText, gender: Gender, lexicon?: Record<string, LexiconItem>): string {
  if (typeof value !== 'string') return arOf(value, gender);
  const item = lexicon?.[value];
  return item ? arOf(item.text, gender) : value;
}

/** `1. text ✓ | 2. text ◀`: `correct` is the authored answer, `chosen` the learner's pick. */
function numbered(options: readonly string[], correct: number, chosen: number | undefined): string {
  return options
    .map((text, i) => {
      const marks = `${i === correct ? '✓' : ''}${i === chosen ? '◀' : ''}`;
      return `${i + 1}. ${plainHe(text)}${marks === '' ? '' : ` ${marks}`}`;
    })
    .join(' | ');
}

const chosenIndex = (answer: Answer | undefined): number | undefined => (answer?.kind === 'choice' ? answer.index : undefined);

const joined = (parts: ReadonlyArray<string | undefined>): string => parts.filter((p): p is string => p !== undefined && p !== '').join(' | ');

/** The question of `exercise` as text, at most 300 characters. */
export function describeExercise(exercise: Exercise, gender: Gender, opts: DescribeOptions = {}): string {
  const chosen = chosenIndex(opts.answer);
  const he = (s: string) => plainHe(s);
  switch (exercise.kind) {
    case 'intro_card':
      return clip(`intro: ${itemOrText(exercise.item, gender, opts.lexicon)}`);
    case 'grammar_tip':
      return opts.grammarTip ? clip(`grammar tip: ${tipSummary(opts.grammarTip)}`) : 'grammar tip';
    case 'tip_card':
      return clip(`tip: ${tipSummary(exercise)}`);
    case 'listen_select':
      return clip(joined([`listen: ${itemOrText(exercise.prompt, gender, opts.lexicon)}`, numbered(exercise.options, exercise.answer, chosen)]));
    case 'read_select':
      return clip(joined([`read: ${arOf(exercise.prompt, gender)}`, numbered(exercise.options, exercise.answer, chosen)]));
    case 'translate_select':
      return clip(joined([he(exercise.promptHe), numbered(exercise.options.map((o) => arOf(o, gender)), exercise.answer, chosen)]));
    case 'tile_build':
      return clip(joined([he(exercise.promptHe), `tiles ✓ ${arOf(exercise.answer, gender)}`]));
    case 'tile_build_he':
      return clip(joined([`tiles: ${arOf(exercise.prompt, gender)}`, `✓ ${he(exercise.answerHe)}`]));
    case 'type_ar': {
      const accepted = exercise.answersByGender?.[gender] ?? exercise.answers;
      return clip(joined([he(exercise.promptHe), `✓ ${accepted.join(' / ')}`]));
    }
    case 'type_translit':
      return clip(joined([`translit: ${arOf(exercise.prompt, gender)}`, `✓ ${exercise.answers.join(' / ')}`]));
    case 'listen_type':
      return clip(joined([`listen+type: ${itemOrText(exercise.audio, gender, opts.lexicon)}`, `✓ ${exercise.answers.join(' / ')}`]));
    case 'match_pairs':
      return clip(`pairs: ${exercise.pairs.map((p) => `${arOf(p.ar, gender)}=${he(p.he)}`).join('; ')}`);
    case 'fill_gap':
      return clip(
        joined([
          `gap: ${arOf(exercise.sentence, gender)}`,
          exercise.meaningHe === undefined ? undefined : he(exercise.meaningHe),
          numbered(exercise.options, exercise.answer, chosen),
        ]),
      );
    case 'speak':
      return clip(joined([`say: ${arOf(exercise.target, gender)}`, exercise.promptHe === undefined ? undefined : he(exercise.promptHe)]));
    case 'say_he_to_ar':
      return clip(joined([he(exercise.promptHe), `say ✓ ${[exercise.target, ...(exercise.alsoAccept ?? [])].map((t) => arOf(t, gender)).join(' / ')}`]));
    case 'speak_respond':
      return clip(joined([`hear: ${arOf(exercise.questionAudio, gender)}`, he(exercise.promptHe), `✓ ${exercise.expected.map((e) => arOf(e, gender)).join(' / ')}`]));
    case 'what_would_you_say':
      return clip(joined([he(exercise.situationHe), numbered(exercise.options.map((o) => arOf(o, gender)), exercise.answer, chosen)]));
    case 'dialogue': {
      const lines = exercise.lines.map((l) => `${l.speaker === 'user' ? 'you' : l.speaker}: ${arOf(l.text, gender)}`);
      return clip(`dialogue (${exercise.lines.length} lines) ${lines.join(' / ')}`);
    }
    case 'story':
      return clip(`story (${exercise.lines.length} lines): ${he(exercise.titleHe)}`);
  }
}

function describeSimple(exercise: Exercise, answer: Exclude<Answer, { kind: 'pairs' } | { kind: 'dialogue' } | { kind: 'story' }>, gender: Gender): string {
  switch (answer.kind) {
    case 'choice': {
      const options =
        exercise.kind === 'listen_select' || exercise.kind === 'read_select' || exercise.kind === 'fill_gap'
          ? exercise.options.map(plainHe)
          : exercise.kind === 'translate_select' || exercise.kind === 'what_would_you_say'
            ? exercise.options.map((o) => arOf(o, gender))
            : [];
      const picked = options[answer.index];
      return picked === undefined ? `choice ${answer.index + 1}` : `${answer.index + 1}. ${picked}`; // a dialogue line's options are not known here
    }
    case 'tiles':
      return answer.tiles.join(' ');
    case 'typed':
      return answer.text;
    case 'stt':
      return `said: ${answer.transcript}`;
    case 'self':
      return answer.ok ? 'self: ok' : 'self: not ok';
    case 'skipped':
      return 'skipped';
    case 'dont_know':
      return 'dont_know';
  }
}

/** What the learner answered, at most 300 characters. */
export function describeAnswer(exercise: Exercise, answer: Answer, gender: Gender): string {
  if (answer.kind === 'pairs') return `pairs: ${answer.mistakes} mistake${answer.mistakes === 1 ? '' : 's'}`;
  if (answer.kind === 'dialogue') return clip(answer.lines.map((line) => describeSimple(exercise, line, gender)).join(' | '));
  if (answer.kind === 'story') return clip(answer.checks.map((c) => `line ${c.line + 1}: ${describeSimple(exercise, c.answer, gender)}`).join(' | '));
  return clip(describeSimple(exercise, answer, gender));
}
