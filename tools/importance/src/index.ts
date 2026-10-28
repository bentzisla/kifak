import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CourseBundle } from '@app/content-schema';
import { parse as parseYaml } from 'yaml';
import { extractCoreFramePhrases, matchCoreFrames } from './coreFrames';
import { renderReport, tierCounts } from './report';
import { EARLY_UNIT_COUNT, draftImportance, levelsFromVocab } from './score';
import { applyImportance } from './write';

/**
 * usage: tsx src/index.ts [--write [--force]] [--course <course.json>] [--content <dir>] [--syllabus <07-syllabus.md>] [--out <report.md>]
 * Defaults are resolved from the repository root, so the working directory does not matter.
 * Without --write only the report is produced; --write also edits content/lexicon/*.yaml, filling only items that
 * have no `importance` yet; --force also overwrites hand-curated tiers with the drafted ones.
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? resolve(args[i + 1]!) : fallback;
};

const coursePath = opt('--course', join(root, 'generated/content/course.json'));
const contentDir = opt('--content', join(root, 'content'));
const syllabusPath = opt('--syllabus', join(root, 'docs/07-syllabus.md'));
const reportPath = opt('--out', join(root, 'generated/importance-report.md'));

function fail(message: string): never {
  console.error(`importance: ${message}`);
  process.exit(1);
}

if (!existsSync(coursePath)) fail(`${coursePath} not found. Run \`pnpm build-content\` first.`);
const parsed = CourseBundle.safeParse(JSON.parse(readFileSync(coursePath, 'utf8')));
if (!parsed.success) fail(`${coursePath} is not a valid course bundle (${parsed.error.issues[0]?.message}). Run \`pnpm build-content\`.`);
const bundle = parsed.data;
console.log(`course: ${coursePath} (built ${statSync(coursePath).mtime.toISOString()})`);

let coreFrameIds: Set<string> | undefined;
let coreInfo: { phrases: number; matchedIds: number; unmatched: string[] } | undefined;
if (existsSync(syllabusPath)) {
  const phrases = extractCoreFramePhrases(readFileSync(syllabusPath, 'utf8'));
  const match = matchCoreFrames(phrases, bundle.lexicon);
  coreFrameIds = match.ids;
  coreInfo = { phrases: phrases.length, matchedIds: match.ids.size, unmatched: match.unmatched };
} else {
  console.warn(`importance: ${syllabusPath} not found; the core-frame term is skipped.`);
}

const levelVocabPath = join(contentDir, 'reference/level-vocab.yaml');
let levelOf: Map<string, string> | undefined;
if (existsSync(levelVocabPath)) levelOf = levelsFromVocab(parseYaml(readFileSync(levelVocabPath, 'utf8')));
else console.warn(`importance: ${levelVocabPath} not found; tiers come from course reuse alone.`);

const earlyUnits = bundle.units.slice(0, EARLY_UNIT_COUNT).map((u) => u.id);
const scores = draftImportance(bundle, { coreFrameIds, earlyUnits, levelOf });

mkdirSync(dirname(reportPath), { recursive: true });
writeFileSync(reportPath, renderReport({ scores, lexicon: bundle.lexicon, coreFrames: coreInfo, earlyUnits }));
console.log(`report: ${reportPath}`);
console.log(`tiers 1..5: ${tierCounts(scores).join(' / ')} (${scores.length} items)`);

if (flag('--write')) {
  const tiers = new Map(scores.map((s) => [s.id, s.tier] as const));
  const lexDir = join(contentDir, 'lexicon');
  const files = readdirSync(lexDir).filter((f) => /^items.*\.yaml$/.test(f)).sort();
  const force = flag('--force');
  // course.json is the scoring input: refuse to write tiers derived from a build older than the lexicon.
  const courseTime = statSync(coursePath).mtimeMs;
  const newer = files.filter((f) => statSync(join(lexDir, f)).mtimeMs > courseTime);
  if (newer.length) {
    fail(`${coursePath} is older than ${newer.join(', ')} in content/lexicon. Run \`pnpm build-content\` and retry.`);
  }
  const edits: { file: string; text: string; changed: number }[] = [];
  let kept = 0;
  const seen = new Set<string>();
  for (const f of files) {
    const path = join(lexDir, f);
    const before = readFileSync(path, 'utf8');
    const r = applyImportance(before, tiers, { force });
    kept += r.kept.length;
    r.seen.forEach((id) => seen.add(id));
    if (r.text !== before) edits.push({ file: path, text: r.text, changed: r.changed.length });
  }
  const missing = [...tiers.keys()].filter((id) => !seen.has(id));
  const stale = [...seen].filter((id) => !tiers.has(id));
  if (missing.length || stale.length) {
    fail(
      `content/lexicon and ${coursePath} disagree (in course.json only: ${missing.slice(0, 5).join(', ') || 'none'}; in YAML only: ${stale.slice(0, 5).join(', ') || 'none'}). Run \`pnpm build-content\` and retry.`,
    );
  }
  for (const e of edits) writeFileSync(e.file, e.text);
  console.log(`write: ${edits.reduce((n, e) => n + e.changed, 0)} item(s) changed in ${edits.length} file(s)`);
  if (kept) console.log(`write: ${kept} item(s) keep their existing importance (use --force to overwrite)`);
}
