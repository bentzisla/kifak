#!/usr/bin/env node
// Assembles the Worker's static assets directory (wrangler.jsonc `assets.directory`, ./dist-public).
// A build artefact: git-ignored, rebuilt by `pnpm --filter @app/api assemble`, which `dev` and `deploy` run first.
//
//   <out>/               <- apps/mobile/dist-web/**   (the Expo web export; the committed placeholder page if it is missing)
//   <out>/content/       <- generated/packs/**        (pnpm build-content; /content/manifest.json, units/, audio/, lexicon.*)
//   <out>/_headers       <- generated here            (security headers and Cache-Control rules, see headersFile())
//
// Node built-ins only. Usage:
//   node scripts/assemble-public.mjs [--out <dir>] [--web <dir>] [--packs <dir>] [--fixture]
// --fixture is for the unit tests: the placeholder page plus the tiny packs in scripts/fixtures/packs, nothing
// from the repo's build output, so the result does not depend on what was built before.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const apiDir = resolve(here, "..");
const repoRoot = resolve(apiDir, "../..");

const IMMUTABLE = "public, max-age=31536000, immutable";
const MANIFEST_CACHE = "public, max-age=300";
const HTML_CACHE = "no-cache";
/**
 * Sent with every static asset (`/*`): no framing, no MIME sniffing, no referrer beyond the origin, no plugins, no <base>.
 * Deliberately no script-src, connect-src or default-src: the Expo web export and Google Identity Services need a
 * carefully built allowlist (a later step), and a wrong one would break sign-in or the app.
 */
const SECURITY_HEADERS = {
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
};
/** Workers Static Assets accepts at most 100 rules in `_headers`. */
const MAX_HEADER_RULES = 100;
/** Pack files are `<name>.<first 16 hex of sha256>.<json|bin>` (tools/build-packs/src/packs.ts). */
const HASHED_PACK_FILE = /\.[0-9a-f]{16}\.(?:json|bin)$/;

function fail(message) {
  console.error(`assemble-public: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const opts = { out: resolve(apiDir, "dist-public"), web: resolve(repoRoot, "apps/mobile/dist-web"), packs: resolve(repoRoot, "generated/packs"), fixture: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--fixture") opts.fixture = true;
    else if (arg === "--out" || arg === "--web" || arg === "--packs") {
      const value = argv[++i];
      if (!value) fail(`${arg} needs a directory.`);
      opts[arg.slice(2)] = resolve(process.cwd(), value);
    } else fail(`unknown argument ${arg}`);
  }
  return opts;
}

/** Every file below `dir`, as posix paths relative to it. */
function walk(dir) {
  const out = [];
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) out.push(relative(dir, full).split(sep).join("/"));
    }
  };
  visit(dir);
  return out.sort();
}

/**
 * The `_headers` file (Workers Static Assets syntax). Rules are disjoint on purpose: when several rules match a
 * URL their values for the same header are appended, which would turn "immutable" into a list. The security headers
 * rule (`/*`) shares no header name with the cache rules, so both apply to every asset without being joined.
 *
 * `_headers` is applied by the asset layer, to responses IT serves: the web app, the packs, and anything the Worker
 * hands on with `env.ASSETS.fetch`. A response made by the Worker's own code (everything under /v1, /i and /account,
 * which `run_worker_first` sends to the Worker) never passes through it, so those routes keep exactly the headers
 * their code sets (their stricter CSPs included) and none of these are added to or joined with them.
 *
 *  - every asset: the SECURITY_HEADERS above
 *  - hashed content packs, /_expo/static/* and /assets/* (Metro names every asset `<name>.<md5>.<ext>`): immutable, 1 year
 *  - /content/manifest.json: 5 minutes, so a new content version reaches the app quickly
 *  - HTML (index, one file per exported route, and their extensionless URLs): no-cache, so a deploy shows up on reload
 *  - everything else (icons, manifest.webmanifest, favicon): the asset layer's default, `max-age=0, must-revalidate`
 */
function headersFile(files) {
  const cache = (value) => ({ "Cache-Control": value });
  const rules = [
    ["/*", SECURITY_HEADERS],
    ["/content/manifest.json", cache(MANIFEST_CACHE)],
    ["/content/units/*", cache(IMMUTABLE)],
    ["/content/audio/*", cache(IMMUTABLE)],
    ["/content/lexicon.*", cache(IMMUTABLE)],
    ["/content/core.*", cache(IMMUTABLE)],
    ["/_expo/static/*", cache(IMMUTABLE)],
    ["/assets/*", cache(IMMUTABLE)],
  ];
  const htmlUrls = new Set();
  for (const file of files) {
    if (!file.endsWith(".html") || file.startsWith("content/")) continue;
    // `lesson/[id].html` and `(tabs)/learn.html` are route templates and `+not-found.html` the 404 page: not URLs anybody requests.
    if (/[[\]()+]/.test(file)) continue;
    const base = file.slice(0, -".html".length);
    htmlUrls.add(`/${file}`);
    if (base === "index") htmlUrls.add("/");
    else if (base.endsWith("/index")) {
      const dir = base.slice(0, -"/index".length);
      htmlUrls.add(`/${dir}`);
      htmlUrls.add(`/${dir}/`);
    } else htmlUrls.add(`/${base}`);
  }
  for (const url of [...htmlUrls].sort()) rules.push([url, cache(HTML_CACHE)]);
  if (rules.length > MAX_HEADER_RULES) fail(`_headers would have ${rules.length} rules; Workers Static Assets allows ${MAX_HEADER_RULES}.`);
  const header = "# Generated by backend/api/scripts/assemble-public.mjs. Do not edit; do not commit.\n";
  const lines = (headers) => Object.entries(headers).map(([name, value]) => `  ${name}: ${value}\n`).join("");
  return header + rules.map(([path, headers]) => `\n${path}\n${lines(headers)}`).join("");
}

export function assemblePublic(opts) {
  const placeholder = resolve(apiDir, "public-placeholder");
  const packsDir = opts.fixture ? resolve(here, "fixtures/packs") : opts.packs;
  const webDir = opts.fixture ? undefined : opts.web;

  if (!existsSync(join(packsDir, "manifest.json"))) {
    fail(`${relative(process.cwd(), join(packsDir, "manifest.json")) || "manifest.json"} is missing. Build the content packs first: pnpm build-content (from the repo root).`);
  }

  rmSync(opts.out, { recursive: true, force: true });
  mkdirSync(opts.out, { recursive: true });

  let webSource = "placeholder page";
  if (webDir && existsSync(join(webDir, "index.html"))) {
    cpSync(webDir, opts.out, { recursive: true });
    webSource = relative(repoRoot, webDir) || webDir;
  } else {
    if (!opts.fixture) {
      console.warn(`assemble-public: WARNING no web export at ${relative(repoRoot, webDir)}; serving the placeholder page. Run: EXPO_OFFLINE=1 pnpm --filter @app/mobile export:web`);
    }
    cpSync(placeholder, opts.out, { recursive: true });
  }

  if (existsSync(join(opts.out, "content"))) fail("the web export has a /content directory; it would collide with the content packs.");
  cpSync(packsDir, join(opts.out, "content"), { recursive: true });

  // Anything that is not the manifest is served as immutable for a year, so it must carry its content hash.
  const packFiles = walk(join(opts.out, "content")).filter((f) => f !== "manifest.json");
  const unhashed = packFiles.filter((f) => !HASHED_PACK_FILE.test(f));
  if (unhashed.length > 0) fail(`these pack files have no content hash in their name and cannot be served immutable: ${unhashed.slice(0, 5).join(", ")}`);

  const files = walk(opts.out);
  writeFileSync(join(opts.out, "_headers"), headersFile(files));

  if (!opts.fixture) {
    const bytes = files.reduce((sum, f) => sum + statSync(join(opts.out, f)).size, 0);
    console.log(`assemble-public: ${relative(process.cwd(), opts.out) || opts.out}: ${files.length + 1} files, ${(bytes / 1e6).toFixed(1)} MB (web: ${webSource}; ${packFiles.length} pack files + manifest)`);
  }
  return { out: opts.out, files: files.length + 1, webSource };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assemblePublic(parseArgs(process.argv.slice(2)));
}
