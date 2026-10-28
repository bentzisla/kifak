// ADR hygiene (audit DOC-12): an ADR's "Amends" line and the changed ADR's "Amended by" line agree, and
// docs/adr/README.md has a row for every ADR whose Amends / Amended by columns say the same.
import fs from 'node:fs';
import path from 'node:path';

const ADR_DIR = 'docs/adr';
const ADR_FILE = /^(\d{4})-.+\.md$/;

/** The header of an ADR: everything before its first `## ` section. */
function headerLines(text) {
  const lines = text.split('\n');
  const end = lines.findIndex((l) => l.startsWith('## '));
  return end < 0 ? lines : lines.slice(0, end);
}

/** ADR numbers linked on a line (`(0008-….md)`), other than `self`. */
function linkedAdrs(line, self) {
  return [...line.matchAll(/\((\d{4})-[^)]*\.md\)/g)].map((m) => m[1]).filter((n) => n !== self);
}

/** The ADRs this one amends or supersedes: its `- Amends:`, `- Also amends` and `- Supersedes:` lines, up to "Not amended". */
export function amendedAdrs(text, self) {
  const out = new Set();
  for (const line of headerLines(text)) {
    if (!/^- (Amends|Also amends|Supersedes)\b/.test(line)) continue;
    const before = line.split(/\*\*Not\*\*|\bNot amended\b/)[0];
    for (const n of linkedAdrs(before, self)) out.add(n);
  }
  return out;
}

/** The ADRs this one's `- Amended by:` line names. */
function amendedByLine(text, self) {
  const line = headerLines(text).find((l) => l.startsWith('- Amended by:'));
  return line === undefined ? undefined : { set: new Set(linkedAdrs(line, self)), line: headerLines(text).indexOf(line) + 1 };
}

const sorted = (s) => [...s].sort();
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

export function lintAdrs(root) {
  const dir = path.join(root, ADR_DIR);
  if (!fs.existsSync(dir)) return [];
  const adrs = new Map();
  for (const f of fs.readdirSync(dir).sort()) {
    const m = ADR_FILE.exec(f);
    if (m) adrs.set(m[1], { file: `${ADR_DIR}/${f}`, text: fs.readFileSync(path.join(dir, f), 'utf8') });
  }
  const amends = new Map([...adrs].map(([n, a]) => [n, amendedAdrs(a.text, n)]));
  const amendedBy = new Map([...adrs.keys()].map((n) => [n, new Set()]));
  for (const [n, set] of amends) for (const t of set) amendedBy.get(t)?.add(n);

  const problems = [];
  const problem = (file, line, message) => problems.push({ file, line, message, text: message });
  for (const [n, a] of adrs) {
    for (const t of amends.get(n)) if (!adrs.has(t)) problem(a.file, 1, `ADR ${n} amends ADR ${t}, which does not exist`);
    const want = amendedBy.get(n);
    const have = amendedByLine(a.text, n);
    if (want.size === 0 && have) problem(a.file, have.line, `"Amended by" line, but no ADR amends ADR ${n}`);
    if (want.size > 0 && !have) problem(a.file, 1, `no "- Amended by:" line in the header; ADR ${sorted(want).join(', ')} amend${want.size === 1 ? 's' : ''} it`);
    if (want.size > 0 && have && !same(want, have.set)) problem(a.file, have.line, `"Amended by" should name ADR ${sorted(want).join(', ')}`);
  }

  const indexRel = `${ADR_DIR}/README.md`;
  const indexPath = path.join(root, indexRel);
  if (!fs.existsSync(indexPath)) {
    if (adrs.size > 0) problem(indexRel, 1, 'missing: the ADR index');
    return problems;
  }
  const rows = new Map();
  fs.readFileSync(indexPath, 'utf8').split('\n').forEach((line, i) => {
    const m = /^\| \[(\d{4})\]\((\d{4}-[^)]+\.md)\) \|/.exec(line);
    if (!m) return;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    const nums = (c) => new Set((c ?? '').match(/\d{4}/g) ?? []);
    rows.set(m[1], { line: i + 1, amends: nums(cells[3]), by: nums(cells[4]) });
  });
  for (const [n] of adrs) {
    const row = rows.get(n);
    if (!row) {
      problem(indexRel, 1, `no row for ADR ${n}`);
      continue;
    }
    if (!same(row.amends, amends.get(n))) problem(indexRel, row.line, `ADR ${n}: "Amends" should be ${sorted(amends.get(n)).join(', ') || 'empty'}`);
    if (!same(row.by, amendedBy.get(n))) problem(indexRel, row.line, `ADR ${n}: "Amended by" should be ${sorted(amendedBy.get(n)).join(', ') || 'empty'}`);
  }
  for (const [n, row] of rows) if (!adrs.has(n)) problem(indexRel, row.line, `row for ADR ${n}, which does not exist`);
  return problems;
}
