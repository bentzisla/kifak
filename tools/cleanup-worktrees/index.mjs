#!/usr/bin/env node
// Removes worktrees and branches whose work is already in origin/main (audit OPS-04). Dry run by default.
//
//   node tools/cleanup-worktrees/index.mjs            # list what would go
//   node tools/cleanup-worktrees/index.mjs --apply    # remove those worktrees and local branches
//   node tools/cleanup-worktrees/index.mjs --apply --remote   # and delete those branches on origin too
//
// "Already in origin/main" means: merging the branch into origin/main would change nothing (`git merge-tree`
// gives origin/main's own tree). That covers merge commits, squash merges and branches whose changes landed another
// way, and never touches a branch with work main does not have. Never touched: the main worktree, a detached
// worktree (the phone build's), a locked one, a worktree with any uncommitted or untracked file (deleted files alone excepted), `main`, `section4`
// and the branch this checkout is on, and any branch or worktree whose last commit is less than 3 days old (a thread may
// have just branched off main; `--min-age-days N` changes the 3).
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
const remote = args.has('--remote');
const KEEP = new Set(['main', 'section4', 'HEAD']);
const ageArg = process.argv.indexOf('--min-age-days');
const minAgeDays = ageArg > 0 ? Number(process.argv[ageArg + 1]) : 3;

const git = (argv, opts = {}) => execFileSync('git', argv, { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const tryGit = (argv, opts) => {
  try {
    return { ok: true, out: git(argv, opts) };
  } catch (e) {
    return { ok: false, out: String(e.stderr || e.message).trim() };
  }
};

git(['fetch', '--quiet', '--prune', 'origin']);
const mainTree = git(['rev-parse', 'origin/main^{tree}']);
const now = Date.now() / 1000;
const inMain = (ref) => {
  const age = (now - Number(git(['log', '-1', '--format=%ct', ref]))) / 86400;
  if (!(age >= minAgeDays)) return false;
  const r = tryGit(['merge-tree', '--write-tree', 'origin/main', ref]);
  return r.ok && r.out.split('\n')[0] === mainTree;
};

// ---- worktrees ----
const worktrees = [];
let cur = null;
for (const line of git(['worktree', 'list', '--porcelain']).split('\n')) {
  if (line.startsWith('worktree ')) worktrees.push((cur = { path: line.slice(9) }));
  else if (line.startsWith('branch ')) cur.branch = line.slice(7).replace('refs/heads/', '');
  else if (line === 'detached') cur.detached = true;
  else if (line.startsWith('locked')) cur.locked = true;
  else if (line === 'prunable' || line.startsWith('prunable ')) cur.prunable = true;
}
const [mainWt, ...others] = worktrees;
// Any change but a deleted tracked file: a worktree an earlier `--apply` half removed ("Filename too long") lists only
// deletions, which lose nothing once its branch is in main.
const dirty = (path) => {
  const r = tryGit(['-c', 'core.longpaths=true', '-C', path, 'status', '--porcelain']);
  return !r.ok || r.out.split('\n').some((l) => l && !/^D{1,2} /.test(l.trim()));
};
const removeWt = [];
const keptWt = [];
for (const wt of others) {
  const why = wt.prunable
    ? null
    : wt.detached
      ? 'detached'
      : wt.locked
        ? 'locked'
        : KEEP.has(wt.branch)
          ? 'kept branch'
          : dirty(wt.path)
            ? 'uncommitted or untracked files'
            : !inMain(wt.branch)
              ? 'work not in origin/main, or newer than --min-age-days'
              : null;
  (why ? keptWt : removeWt).push({ ...wt, why });
}

// ---- branches ----
const current = git(['-C', mainWt.path, 'branch', '--show-current']);
const busy = new Set([current, ...keptWt.map((w) => w.branch).filter(Boolean)]);
const locals = git(['for-each-ref', '--format=%(refname:short)', 'refs/heads']).split('\n').filter(Boolean);
const removeLocal = locals.filter((b) => !KEEP.has(b) && !busy.has(b) && inMain(b));
const remotes = git(['for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin'])
  .split('\n')
  .filter((r) => r && r !== 'origin' && r !== 'origin/HEAD')
  .map((r) => r.replace(/^origin\//, ''));
const removeRemote = remotes.filter((b) => !KEEP.has(b) && b !== current && inMain(`origin/${b}`));

console.log(`worktrees: ${removeWt.length} to remove, ${keptWt.length} kept`);
for (const w of removeWt) console.log(`  - ${w.path} (${w.branch ?? 'prunable'})`);
for (const w of keptWt) console.log(`  = ${w.path} (${w.branch ?? 'detached'}): ${w.why}`);
console.log(`local branches: ${removeLocal.length} of ${locals.length} to delete`);
console.log(`remote branches: ${removeRemote.length} of ${remotes.length} already in origin/main${remote ? ' to delete' : ' (--remote deletes them)'}`);
if (!apply) {
  for (const b of removeRemote) console.log(`  origin/${b}`);
  console.log('dry run: nothing changed (--apply to act)');
  process.exit(0);
}

let failed = 0;
for (const w of removeWt) {
  // `dirty` let through deleted files only, so --force loses nothing. core.longpaths: on Windows a node_modules path
  // deeper than 260 characters otherwise fails with "Filename too long".
  let r = w.prunable ? { ok: true } : tryGit(['-c', 'core.longpaths=true', 'worktree', 'remove', '--force', w.path]);
  if (!r.ok && /too long/i.test(r.out)) {
    // The worktree was checked clean above; Node deletes long paths itself, and `worktree prune` below drops its entry.
    try {
      rmSync(w.path, { recursive: true, force: true, maxRetries: 3 });
      r = { ok: true };
    } catch (e) {
      r = { ok: false, out: String(e.message) };
    }
  }
  if (!r.ok) {
    failed++;
    console.error(`could not remove ${w.path}: ${r.out}`);
  }
}
git(['worktree', 'prune']);
for (const b of removeLocal) {
  const r = tryGit(['branch', '-D', b]);
  if (!r.ok) {
    failed++;
    console.error(`could not delete ${b}: ${r.out}`);
  }
}
if (remote) {
  for (let i = 0; i < removeRemote.length; i += 50) {
    const r = tryGit(['push', 'origin', '--delete', ...removeRemote.slice(i, i + 50)]);
    if (!r.ok) {
      failed++;
      console.error(`could not delete remote branches: ${r.out}`);
    }
  }
}
console.log(failed ? `done, ${failed} failed (see above)` : 'done');
process.exit(failed ? 1 : 0);
