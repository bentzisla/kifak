import { describe, expect, it } from 'vitest';
import { dialectRulesUsed, dialectVariants } from './dialect-variants';
import { matchTyped, scoreSpeech } from './match';

const ok = (typed: string, answer: string, mode: 'ar' | 'translit' = 'ar') =>
  matchTyped(typed, [answer], mode).verdict;

describe('dialectVariants', () => {
  it('keeps the authored text first', () => {
    expect(dialectVariants('رح أروح', 'ar')[0]).toBe('رح أروح');
  });

  it('accepts راح for the future رح, never رح for the verb راح', () => {
    expect(ok('راح أروح بكرا', 'رح أروح بكرا')).toBe('correct');
    expect(ok('رح على البيت', 'راح على البيت')).not.toBe('correct');
  });

  it('accepts the ش negation beside ما', () => {
    expect(ok('ما بحكيش عربي', 'ما بحكي عربي')).toBe('correct');
    expect(ok('بحكيش عربي', 'ما بحكي عربي')).toBe('correct');
    expect(ok('مابحكيش عربي', 'ما بحكي عربي')).toBe('correct');
    expect(ok('ما رحتش', 'ما رحت')).toBe('correct');
    expect(ok('مكنش في ناس', 'ما كان في ناس')).toBe('correct');
    expect(ok('فش حليب', 'ما في حليب')).toBe('correct');
    expect(ok('مفش حليب', 'ما في حليب')).toBe('correct');
    // The teacher's مَصارش إشي (2026-12-02 notebook): ما shortened to م before a past verb too.
    expect(ok('مصارش إشي', 'ما صار إشي')).toBe('correct');
    expect(ok('מַצַארְש אִשִי', 'מַא צַאר אִשִי', 'translit')).toBe('correct');
  });

  it('leaves ما alone where it is not negation', () => {
    expect(dialectVariants('قبل ما أروح', 'ar')).toEqual(['قبل ما أروح']);
    expect(dialectVariants('ما شاء الله', 'ar')).toEqual(['ما شاء الله']);
    // A past verb without ما stays a positive sentence.
    expect(ok('رحتش', 'ما رحت')).not.toBe('correct');
  });

  it('accepts هداك / الماضي for اللي فات after a time word', () => {
    expect(ok('الأسبوع هداك', 'الأسبوع اللي فات')).toBe('correct');
    expect(ok('الأسبوع الماضي', 'الأسبوع اللي فات')).toBe('correct');
    expect(ok('السنة هديك', 'السنة اللي فاتت')).toBe('correct');
    expect(dialectVariants('اللي فات مات', 'ar')).toEqual(['اللي فات مات']);
  });

  it('accepts كيف حالك for كيفك', () => {
    expect(ok('كيف حالك؟', 'كيفك؟')).toBe('correct');
    expect(ok('כיף חאלכ', 'כִּיפַכּ', 'translit')).toBe('correct');
  });

  it('treats ـكو / ـكم and ـهن / ـهم as one ending', () => {
    expect(ok('بيتكم', 'بيتكو')).toBe('correct');
    expect(ok('ولادهم', 'ولادهن')).toBe('correct');
    expect(ok('هاي إلكو', 'هاي إلكم')).toBe('correct');
    expect(dialectVariants('بفهم', 'ar')).toEqual(['بفهم']);
  });

  it('works in transliteration', () => {
    expect(ok('רַאח אַרוּח', 'רַח אַרוּח', 'translit')).toBe('correct');
    expect(ok('מַא בַּחְכִּיש', 'מַא בַּחְכִּי', 'translit')).toBe('correct');
    expect(ok('אִלְאֻסְבּוּע הַדַאכּ', 'אִלְאֻסְבּוּע אִלִּי פַאת', 'translit')).toBe('correct');
  });

  it('accepts the teacher\'s وينتا for إيمتى, not the other way', () => {
    expect(ok('وينتا رح تيجي؟', 'إيمتى رح تيجي؟')).toBe('correct');
    expect(ok('من وينتا؟', 'من إيمتى؟')).toBe('correct');
    expect(ok('וֵינְתַא', 'אֵימְתַא', 'translit')).toBe('correct');
    expect(dialectVariants('وينتا', 'ar')).toEqual(['وينتا']);
    expect(scoreSpeech('وينتا الموعد', ['إيمتى الموعد؟']).verdict).toBe('correct');
  });

  it('accepts the variants in speech', () => {
    expect(scoreSpeech('راح اروح بكرا', ['رح أروح بكرا']).verdict).toBe('correct');
  });
});

describe('dialectRulesUsed', () => {
  it('names the rule a variant answer used', () => {
    expect(dialectRulesUsed('وين بيتكم؟', ['وين بيتكو؟'], 'ar')).toEqual(['pluralSuffix']);
    expect(dialectRulesUsed('هاي إلكو', ['هاي إلكم'], 'ar')).toEqual(['pluralSuffix']);
    expect(dialectRulesUsed('راح أروح بكرا', ['رح أروح بكرا'], 'ar')).toEqual(['future']);
    expect(dialectRulesUsed('بحكيش عربي', ['ما بحكي عربي'], 'ar')).toEqual(['negation']);
    expect(dialectRulesUsed('كيف حالك', ['كيفك'], 'ar')).toEqual(['keefHaal']);
    expect(dialectRulesUsed('وينتا بدك؟', ['إيمتى بدّك؟'], 'ar')).toEqual(['when']);
    expect(dialectRulesUsed('מן וינתא', ['מִן אֵימְתַא'], 'translit')).toEqual(['when']);
    expect(dialectRulesUsed('ראח אררוח', ['רח אררוח'], 'translit')).toEqual(['future']);
  });

  it('names every rule a combined variant used', () => {
    expect(dialectRulesUsed('راح ازور بيتكم', ['رح ازور بيتكو'], 'ar')).toEqual(['future', 'pluralSuffix']);
  });

  it('names none for the taught form, another authored answer, or an answer no rule makes', () => {
    expect(dialectRulesUsed('وين بيتكو', ['وين بيتكو؟'], 'ar')).toEqual([]);
    expect(dialectRulesUsed('وين بيتكم', ['وين بيتكو؟', 'وين بيتكم؟'], 'ar')).toEqual([]);
    expect(dialectRulesUsed('وين داركو', ['وين بيتكو؟'], 'ar')).toEqual([]);
  });
});
