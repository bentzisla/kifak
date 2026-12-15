import { heG, levelExtras, SCALE_LEVELS, type Level } from '@app/core';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { rowFromRight, textAlignStart } from '@/features/lesson/components/layout';

import { useAppStore } from '@/data';
import { mkFont, mkLine, mkRadius,  AppText, Card, Icon, fonts, mk, mockBg2, useTheme } from '@/ui';

import { CAN_DO, formatMonths, formatPaceMinutes, IN_ISRAEL, iso, LADDER_NAME, levelGapText, MEANING } from './levelFormat';
import { useLevel, type LearnerLevel } from './useLevel';
import { usePathLine } from './usePathLine';

/**
 * The learner's level map (`/level`, "הרמה שלי", ADR 0027): one CEFR scale with two flagged markers: the
 * material the learner finished (`levelEstimate`, ADR 0027 §1) and what the app can vouch for (`provenLevel`, §2). Then
 * the ladder of levels (a tap shows what a level means), what the selected level means (CEFR can-do and what it means in
 * Israel, §3), the words a level still misses, the time at the learner's pace (§4) and what the two markers count.
 */
export function LevelCard({ testID = 'level-card' }: { testID?: string }) {
  const { theme } = useTheme();
  const learned = useAppStore((s) => s.learnedCount);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const est = useLevel();
  const [picked, setPicked] = useState<Level | undefined>(undefined);
  const top = SCALE_LEVELS.length - 1;
  const material = Math.max(0, Math.min(top, est.position));
  const proven = Math.max(0, Math.min(top, est.proven.position));
  const provenLevel = SCALE_LEVELS[Math.floor(proven)]!;
  const shown = picked ?? est.level;

  return (
    <View style={{ gap: theme.space.s5 }} testID={testID}>
      <Summary est={est} learned={learned} provenLevel={provenLevel} />
      <DualScale material={material} proven={proven} />
      {/* ADR 0035 §5: the label stays CEFR, and says what it measures. */}
      <AppText variant="heSmall" color="textSecondary" testID="level-speaking-note">
        הרמה כאן היא רמת דיבור: מה אפשר לעשות בשיחה, לא כל מילה של הרמה.
      </AppText>
      {est.openCatchUp > 0 ? (
        <AppText variant="heSmall" color="textSecondary" testID="level-catch-up">
          {est.openCatchUp === 1 ? 'שיעור השלמה אחד פתוח: "למדת עד" יעלה רמה אחריו.' : `${est.openCatchUp} שיעורי השלמה פתוחים: "למדת עד" יעלה רמה אחריהם.`}
        </AppText>
      ) : null}
      <LevelLadder material={material} proven={proven} selected={shown} onSelect={setPicked} />
      <MeaningCard level={shown} />
      <LevelGoals level={shown} />
      <Gaps est={est} />
      <Card variant="flat" style={{ gap: theme.space.s3 }} testID="level-estimate">
        <AppText variant="heBodyStrong">
          {est.nextLevel && est.lessonsToNext > 0
            ? `${est.lessonsToNext === 1 ? 'עוד שיעור אחד' : `עוד ${est.lessonsToNext} שיעורים`} עד סוף החומר של ${iso(est.nextLevel)}.`
            : 'סיימת את החומר של הרמה הזאת.'}
        </AppText>
        {est.lessonsToTarget > 0 ? (
          <AppText variant="heSmall" color="textSecondary">
            {`${est.paceSource === 'history' ? 'בקצב שלך' : 'לפי היעד היומי'} (כ-${formatPaceMinutes(est.paceMinutesPerDay)} ביום): בערך ${formatMonths(est.monthsToNext)} עד ${iso(est.nextLevel ?? 'B2')}, ובערך ${formatMonths(est.planMonthsToTarget)} עד סוף החומר של ${iso('B2')}, כולל חזרות ותרגול.`}
          </AppText>
        ) : null}
        <AppText variant="heCaption" color="textTertiary">
          לרמה אמיתית צריך גם לדבר עם אנשים, מחוץ לאפליקציה.
        </AppText>
      </Card>
      <AppText variant="heCaption" color="textTertiary" testID="level-note">
        {
          heG('הסולם הוא CEFR (מועצת אירופה) לערבית מדוברת, לא לקריאה ולכתיבה. "למדת עד" הוא החומר שהקורס כבר לימד. "{שולט|שולטת}" נקבע לפי מילות הרמה שענית עליהן נכון בניסיון הראשון, בלי רמז, אחרי השיעור שבו למדת אותן, ושעוד לא נשכחו; גם מבחן יחידה נחשב. רמה נחשבת בשליטה כש-90% מהמילים שלה כאלה. מ-B1 צריך גם שחצי ממילות הרמה נאמרו בקול מהזיכרון והאפליקציה שמעה אותן, ושנקודת הביקורת של סוף החלק עברה.', gender)
        }
      </AppText>
    </View>
  );
}

/** The two levels at the top: the material's, with its meaning and the words learned, and the proven one. */
function Summary({ est, learned, provenLevel }: { est: LearnerLevel; learned: number; provenLevel: Level }) {
  const gender = useAppStore((s) => s.prefs.addressGender);
  const { theme } = useTheme();
  const c = theme.colors;
  const provenRow = est.proven.rows.find((r) => r.level === SCALE_LEVELS[Math.floor(est.proven.position) + 1]);
  const tile = { flex: 1, borderRadius: 20, padding: theme.space.s4, gap: 2 } as const;
  return (
    <View style={{ gap: theme.space.s3 }}>
      <View style={{ flexDirection: 'row', gap: theme.space.s3 }}>
        <View style={[tile, { backgroundColor: c.primarySoft }]} testID="level-material" accessible accessibilityLabel={`למדת עד ${est.level}`}>
          <AppText variant="heCaption" color="onPrimarySoft">
            למדת עד
          </AppText>
          <AppText variant="heH1" color="primary" testID="level-current">
            {iso(est.level)}
          </AppText>
          <AppText variant="heCaption" color="onPrimarySoft">{`${learned} מילים וביטויים`}</AppText>
        </View>
        <View style={[tile, { backgroundColor: c.successSoft }]} testID="level-proven" accessible accessibilityLabel={`${heG('{שולט|שולטת}', gender)} ב-${provenLevel}`}>
          <AppText variant="heCaption" color="onSuccessSoft">
            {heG('{שולט|שולטת} ב', gender)}
          </AppText>
          <AppText variant="heH1" color="success" testID="level-proven-current">
            {iso(provenLevel)}
          </AppText>
          <AppText variant="heCaption" color="onSuccessSoft">
            {provenRow && provenRow.verifiable ? `${provenRow.proven} מתוך ${provenRow.words} מילות ${iso(provenRow.level)}` : 'אין עוד רשימה לרמה הבאה'}
          </AppText>
          {provenRow && provenRow.verifiable ? (
            <AppText variant="heCaption" color="onSuccessSoft" testID="level-spoken">
              {`מהן ${provenRow.spoken} נאמרו בקול מהזיכרון`}
            </AppText>
          ) : null}
        </View>
      </View>
      <AppText variant="heBody">{MEANING[est.level]}</AppText>
    </View>
  );
}

/**
 * The double scale: one track over Pre-A1..B2, filled light up to the material and solid green up to the proven level,
 * with a flag for each: "למדת" above the track, "שולט" below it, each naming its level. Positions are scale coordinates
 * (0..4).
 */
function DualScale({ material, proven }: { material: number; proven: number }) {
  const gender = useAppStore((s) => s.prefs.addressGender);
  const { theme } = useTheme();
  const c = theme.colors;
  const top = SCALE_LEVELS.length - 1;
  const at = (p: number) => SCALE_LEVELS[Math.floor(p)]!;
  // Rows of flex shares, not absolute offsets, so the scale runs from the start side in RTL as the labels below do.
  const share = (p: number, child: ReactNode) => (
    <View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, flexDirection: 'row' }}>
      {child}
      <View style={{ flex: Math.max(0, 1 - p / top) }} />
    </View>
  );
  const fill = (p: number, color: string, opacity = 1) => share(p, <View style={{ flex: p / top, borderRadius: 5, backgroundColor: color, opacity }} />);
  /**
   * A flag on the track at `p`: a pill joined to the track by a short straight stem that stands exactly at `p`, the pill
   * kept inside the scale near its ends. (The rotated-square pointer of 1.10.x sat at the pill's corner, away from the
   * point it marked, and read as a stray arrow: Ben, 2026-12-14.)
   */
  const flag = (p: number, color: string, ink: string, label: string, below: boolean, testID: string) => {
    const align = p < 0.5 ? 'flex-start' : p > top - 0.5 ? 'flex-end' : 'center';
    const stem = <View style={{ width: 2, height: 8, borderRadius: 1, backgroundColor: color }} />;
    const pill = (
      <View style={{ width: 0, alignItems: align }}>
        <View testID={testID} style={{ backgroundColor: color, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
          <Text style={{ fontFamily: fonts.fontUi[700], fontSize: 12, lineHeight: 16, color: ink }} numberOfLines={1}>
            {label}
          </Text>
        </View>
      </View>
    );
    return (
      <View style={{ flexDirection: 'row', height: 32 }}>
        <View style={{ flex: p / top }} />
        <View style={{ width: 0, alignItems: 'center', justifyContent: below ? 'flex-start' : 'flex-end' }}>
          {below ? stem : pill}
          {below ? pill : stem}
        </View>
        <View style={{ flex: Math.max(0, 1 - p / top) }} />
      </View>
    );
  };
  const inControl = heG('{שולט|שולטת}', gender);
  return (
    <View accessible accessibilityLabel={`סולם הרמות: למדת עד ${at(material)}, ${inControl} ב-${at(proven)}`} style={{ gap: theme.space.s1 }} testID="level-dual-scale">
      <View style={{ paddingHorizontal: '10%', gap: 0 }}>
        {flag(material, c.primaryFill, c.onPrimaryFill, `למדת · ${iso(at(material))}`, false, 'level-flag-learned')}
        <View style={{ height: 10, borderRadius: 5, backgroundColor: c.bgSunken, overflow: 'hidden' }}>
          {material > 0 ? fill(material, c.primaryFill, 0.35) : null}
          {proven > 0 ? fill(proven, c.successFill) : null}
        </View>
        {flag(proven, c.successFill, c.onSuccessFill, `${inControl} · ${iso(at(proven))}`, true, 'level-flag-control')}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {SCALE_LEVELS.map((lv) => (
          <View key={lv} style={{ flex: 1, alignItems: 'center' }}>
            <AppText variant="heCaption" color="textSecondary">
              {iso(lv)}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * The mockup's level map as a vertical ladder: each level a square badge with its name; the material's level in the unit
 * colour, with how far into it the material and the proven marker are. A tap on a level shows what it means.
 */
function LevelLadder({ material, proven, selected, onSelect }: { material: number; proven: number; selected: Level; onSelect: (lv: Level) => void }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const gender = useAppStore((s) => s.prefs.addressGender);
  const at = Math.floor(material);
  const provenAt = Math.floor(proven);
  return (
    <View testID="level-ladder">
      {SCALE_LEVELS.map((lv, i) => {
        const on = i === at;
        const isSelected = lv === selected;
        const tags: string[] = [];
        if (on) tags.push(`למדת עד כאן · ${Math.round((material - at) * 100)}%`);
        if (i === provenAt) tags.push(`${heG('{שולט|שולטת}', gender)} · ${Math.round((proven - provenAt) * 100)}%`);
        return (
          <Pressable
            key={lv}
            testID={`level-row-${lv}`}
            onPress={() => onSelect(lv)}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={`${lv}, ${LADDER_NAME[lv] ?? ''}${tags.length ? `, ${tags.join(', ')}` : ''}. מה זה אומר`}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: mk(10),
              paddingVertical: mk(7),
              paddingHorizontal: mk(6),
              borderRadius: mkRadius(18),
              backgroundColor: isSelected ? c.bgSunken : 'transparent',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <View style={{ width: mk(52), height: mk(52), borderRadius: mkRadius(16), alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.primaryFill : mockBg2(c, colorScheme) }}>
              <Text style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(lv.length > 2 ? 12 : 14), color: on ? c.onPrimaryFill : i < at ? c.text : c.textTertiary }}>{iso(lv)}</Text>
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(12.5), lineHeight: mkLine(18), color: on || i < at ? c.text : c.textTertiary, textAlign: textAlignStart }}>
                {LADDER_NAME[lv] ?? lv}
              </Text>
              {tags.map((t, k) => (
                <Text
                  key={t}
                  testID={k === 0 && on ? 'level-here' : undefined}
                  style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(11), lineHeight: mkLine(15), color: t.startsWith('למדת') ? c.primary : c.success, textAlign: textAlignStart }}
                >
                  {t}
                </Text>
              ))}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** What a level means (ADR 0027 §3): the CEFR can-do lines for speech, then what it means for a Hebrew speaker in Israel. */
function MeaningCard({ level }: { level: Level }) {
  const { theme } = useTheme();
  const can = CAN_DO[level];
  const israel = IN_ISRAEL[level];
  if (!can) return null;
  const row = (label: string, text: string) => (
    <View style={{ gap: 2 }}>
      <AppText variant="heSmall" color="textSecondary">
        {label}
      </AppText>
      <AppText variant="heBody">{text}</AppText>
    </View>
  );
  return (
    <Card variant="outlined" style={{ gap: theme.space.s4 }} testID="level-meaning">
      <AppText variant="heBodyStrong">{`מה אפשר לעשות ברמה ${iso(level)}`}</AppText>
      {row('להבין', can.listening)}
      {row('לשוחח', can.interaction)}
      {row('לספר', can.production)}
      {israel ? (
        <View style={{ gap: 2, borderTopWidth: 1, borderTopColor: theme.colors.border, paddingTop: theme.space.s4 }}>
          <AppText variant="heSmall" color="textSecondary">
            מה זה אומר בישראל, לדובר עברית
          </AppText>
          <AppText variant="heBody">{israel}</AppText>
        </View>
      ) : null}
      <AppText variant="heCaption" color="textTertiary">
        לפי טבלת ההערכה העצמית של CEFR. זה תיאור הרמה, לא בדיקה שלך.
      </AppText>
    </Card>
  );
}

/**
 * A level's speaking goals (ADR 0035 §5, ADR 0036 §2), each marked once every path step of its units is done, and its
 * extension words as one separate line that opens the extension area: never a level and never a share of one.
 */
function LevelGoals({ level }: { level: Level }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const router = useRouter();
  const line = usePathLine();
  if (level === 'Pre-A1') return null;
  const goals = line.goals.filter((g) => g.goal.level === level);
  const extras = levelExtras(level, line.extensions);
  if (goals.length === 0 && !extras) return null;
  return (
    <Card variant="outlined" style={{ gap: theme.space.s3 }} testID="level-goals">
      {goals.length > 0 ? <AppText variant="heBodyStrong">{`יעדי הדיבור של ${iso(level)}`}</AppText> : null}
      {goals.map((g) => {
        const reached = g.state === 'reached';
        return (
          <View
            key={g.goal.id}
            testID={`level-goal-${g.goal.id}`}
            accessible
            accessibilityLabel={`${g.goal.he}${reached ? ', עכשיו אפשר' : ''}`}
            style={{ flexDirection: rowFromRight, alignItems: 'flex-start', gap: theme.space.s3 }}
          >
            {/* The path's goal mark (ADR 0036 §2): a yellow diamond once reached, a hollow one before. */}
            <View style={{ width: 18, height: 22, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 11, height: 11, transform: [{ rotate: '45deg' }], backgroundColor: reached ? c.mark : c.bg, borderWidth: 2, borderColor: reached ? c.text : c.outline }} />
            </View>
            <AppText variant="heBody" color={reached ? 'text' : 'textSecondary'} style={{ flex: 1 }}>
              {g.goal.he}
            </AppText>
          </View>
        );
      })}
      {extras ? (
        <Pressable
          testID="level-extras"
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/extras/[level]', params: { level } })}
          style={({ pressed }) => ({
            flexDirection: rowFromRight,
            alignItems: 'center',
            gap: theme.space.s2,
            minHeight: 44,
            ...(goals.length > 0 ? { borderTopWidth: 1, borderTopColor: c.border, paddingTop: theme.space.s3 } : {}),
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <AppText variant="heSmall" color="textSecondary" style={{ flex: 1 }}>
            {`מילים לפי נושא: ${extras.wordsLearned} מתוך ${extras.words}`}
          </AppText>
          <Icon name="chevron" size={16} color="textSecondary" />
        </Pressable>
      ) : null}
    </Card>
  );
}

/**
 * The levels up to the next one whose word list still has words no lesson teaches yet (ADR 0027 §2), with how many of
 * them must still be taught before the level can be proven (`levelGapText`).
 */
function Gaps({ est }: { est: LearnerLevel }) {
  const { theme } = useTheme();
  const upTo = Math.min(SCALE_LEVELS.length - 1, Math.floor(est.position) + 1);
  // Only levels the app can prove against (`verifiable`, ADR 0027 §2): an unwritten list (B1+ today) has no gap to report.
  const rows = est.proven.rows.filter((r) => r.verifiable && r.untaught > 0 && SCALE_LEVELS.indexOf(r.level) <= upTo);
  if (rows.length === 0) return null;
  return (
    <View style={{ gap: theme.space.s2 }} testID="level-gaps">
      {rows.map((r) => (
        <AppText key={r.level} variant="heSmall" color="textSecondary">
          {levelGapText(r)}
        </AppText>
      ))}
    </View>
  );
}
