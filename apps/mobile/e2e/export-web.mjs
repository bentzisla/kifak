// `pnpm --filter @app/mobile export:web`: the web export into dist-web, skipped when nothing it is built from has changed.
// The fingerprint is Turborepo's hash of the `export:web` task (apps/mobile/turbo.json: the app's files minus e2e and
// tests, the workspace packages it imports, the content build, and E2E_NO_ACCOUNTS / E2E_GOOGLE_WEB_CLIENT_ID /
// EXPO_PUBLIC_*). It is written to dist-web/.export-hash after a successful export, so an e2e run after a test-only or
// docs-only edit reuses the last export instead of spending 1.5-5 minutes on Metro.
// Extra arguments go to `expo export` (e.g. `--clear` after changing expo.extra, which also forces the export).
// EXPORT_FORCE=1 exports whatever the hash says.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const repoRoot = path.resolve(appDir, '../..');
const outDir = path.join(appDir, 'dist-web');
const stampFile = path.join(outDir, '.export-hash');
const extra = process.argv.slice(2);
const shell = process.platform === 'win32';

function taskHash() {
  const r = spawnSync('npx', ['turbo', 'run', 'export:web', '--filter=@app/mobile', '--dry=json'], { cwd: repoRoot, encoding: 'utf8', shell, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) return undefined;
  try {
    return JSON.parse(r.stdout).tasks.find((t) => t.taskId === '@app/mobile#export:web')?.hash;
  } catch {
    return undefined;
  }
}

const hash = taskHash();
const force = process.env.EXPORT_FORCE === '1' || extra.includes('--clear');
const previous = fs.existsSync(stampFile) ? fs.readFileSync(stampFile, 'utf8').trim() : undefined;
if (!force && hash && previous === hash && fs.existsSync(path.join(outDir, 'index.html'))) {
  console.log(`export:web: dist-web is up to date (${hash}); EXPORT_FORCE=1 to export anyway`);
  process.exit(0);
}
if (!hash) console.log('export:web: could not compute the turbo hash; exporting');

fs.rmSync(stampFile, { force: true });
const r = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', 'dist-web', ...extra], { cwd: appDir, stdio: 'inherit', shell });
if (r.status !== 0) process.exit(r.status ?? 1);
if (hash) fs.writeFileSync(stampFile, hash + '\n');
