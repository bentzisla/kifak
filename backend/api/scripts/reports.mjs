#!/usr/bin/env node
// Reads and handles the problem reports learners sent (ADR 0011). There is no read endpoint: this runs `wrangler d1 execute`
// with the owner's own Cloudflare login (`wrangler login`), so only the owner can read them.
//
//   pnpm --filter @app/api reports list [--json] [--all] [--local] [--limit N] [--shots <dir>]
//   pnpm --filter @app/api reports shot <user_id:id> [<out.jpg>] [--local]
//   pnpm --filter @app/api reports handle <user_id:id> [<user_id:id>...] [--local]
//   pnpm --filter @app/api reports alerts [clear] [--json] [--local]
//
// `alerts` prints the sign-ins the Worker refused because of our own configuration (`sign_in_alerts`, migration 0012: a
// Google client id of our project missing from GOOGLE_CLIENT_IDS); `alerts clear` empties the table once that is fixed.
//
// `list` prints the unhandled reports (`--all`: handled ones too), newest first, grouped by lesson then exercise, as Markdown
// (`--json`: the rows as JSON); each row says whether the report has a screenshot (ADR 0011 §4a), and `--shots <dir>` saves
// every listed screenshot there as `<user_id>_<id>.jpg` and prints its path. `shot` saves one report's screenshot (default
// `<user_id>_<id>.jpg` in the current directory). `handle` sets `handled_at` on the reports named `user_id:id` (as `list` prints them). `--local` uses the local D1 of
// `wrangler dev` / `pnpm db:migrate:local` instead of the remote one. The SQL and the Markdown are in reportsLib.mjs.
// `pnpm --filter` runs this in backend/api, so a relative <dir> or <out.jpg> is relative to backend/api: give an absolute path.
// Exit codes: 0 ok, 1 wrong usage or a failure.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALERTS_SQL,
  CLEAR_ALERTS_SQL,
  databaseNameFrom,
  formatAlerts,
  DEFAULT_LIMIT,
  formatMarkdown,
  handleSql,
  handledAmongSql,
  listSql,
  parseWranglerResult,
  screenshotBytes,
  screenshotFileName,
  screenshotSql,
} from "./reportsLib.mjs";

const apiDir = fileURLToPath(new URL("..", import.meta.url));
const wranglerBin = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));

function fail(message) {
  console.error(`reports: ${message}`);
  process.exit(1);
}

const USAGE = `Usage:
  reports list [--json] [--all] [--local] [--limit N] [--shots <dir>]
  reports shot <user_id:id> [<out.jpg>] [--local]
  reports handle <user_id:id> [<user_id:id>...] [--local]   (the reference is printed by list as: id \`user_id:id\`)
  reports alerts [clear] [--json] [--local]`;

/** Runs one SQL statement through wrangler (no shell: the SQL is one argument) and returns its rows and change count. */
function execute(sql, local) {
  const database = databaseNameFrom(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  const args = [wranglerBin, "d1", "execute", database, local ? "--local" : "--remote", "--json", "--command", sql];
  const run = spawnSync(process.execPath, args, { cwd: apiDir, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (run.error) fail(`could not run wrangler: ${run.error.message}`);
  if (run.status !== 0) fail(`wrangler failed (exit ${run.status}):\n${(run.stderr || run.stdout || "").trim()}`);
  try {
    return parseWranglerResult(run.stdout);
  } catch (e) {
    return fail(`${e instanceof Error ? e.message : "bad answer"}:\n${(run.stdout || run.stderr || "").trim().slice(0, 2000)}`);
  }
}

/** Saves the screenshot of the report `ref` (user_id:id) as `file`; returns the path, or null when it has none. */
function saveScreenshot(ref, file, local) {
  let sql;
  try {
    sql = screenshotSql(ref);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "bad report");
  }
  const { rows } = execute(sql, local);
  if (rows.length === 0) return null;
  try {
    writeFileSync(file, screenshotBytes(rows[0]));
  } catch (e) {
    return fail(`could not save the screenshot of ${ref}: ${e instanceof Error ? e.message : "unknown error"}`);
  }
  return file;
}

const [command, ...rest] = process.argv.slice(2);
const flags = new Set();
const positional = [];
let limit = DEFAULT_LIMIT;
let shotsDir = null;
for (let i = 0; i < rest.length; i++) {
  const arg = rest[i];
  if (arg === "--limit") {
    flags.add(arg);
    limit = Number(rest[++i]);
  } else if (arg === "--shots") {
    flags.add(arg);
    shotsDir = rest[++i];
    if (!shotsDir || shotsDir.startsWith("--")) fail(`--shots needs a directory\n${USAGE}`);
  } else if (arg.startsWith("--")) {
    flags.add(arg);
  } else {
    positional.push(arg);
  }
}
const known = command === "list" ? ["--json", "--all", "--local", "--limit", "--shots"] : command === "alerts" ? ["--json", "--local"] : ["--local"];
for (const flag of flags) if (!known.includes(flag)) fail(`unknown option ${flag}\n${USAGE}`);
const local = flags.has("--local");

if (command === "list") {
  if (positional.length > 0) fail(`list takes no arguments\n${USAGE}`);
  let sql;
  try {
    sql = listSql({ all: flags.has("--all"), limit });
  } catch (e) {
    fail(e instanceof Error ? e.message : "bad options");
  }
  const { rows } = execute(sql, local);
  if (shotsDir !== null) {
    const dir = resolve(shotsDir);
    mkdirSync(dir, { recursive: true });
    for (const row of rows) {
      if (!row.has_screenshot) continue;
      const ref = `${row.user_id}:${row.id}`;
      const saved = saveScreenshot(ref, join(dir, screenshotFileName(ref)), local);
      if (saved) row.screenshot_file = saved;
    }
  }
  process.stdout.write(flags.has("--json") ? `${JSON.stringify(rows, null, 2)}\n` : formatMarkdown(rows, { all: flags.has("--all") }));
} else if (command === "shot") {
  if (positional.length < 1 || positional.length > 2) fail(`shot takes one report and an optional file\n${USAGE}`);
  const [ref, out] = positional;
  let file;
  try {
    file = resolve(out ?? screenshotFileName(ref));
  } catch (e) {
    fail(`${e instanceof Error ? e.message : "bad report"}\n${USAGE}`);
  }
  const saved = saveScreenshot(ref, file, local);
  if (!saved) fail(`no screenshot for ${ref}`);
  console.log(saved);
} else if (command === "handle") {
  let sql;
  try {
    sql = handleSql(positional, new Date());
  } catch (e) {
    fail(`${e instanceof Error ? e.message : "bad ids"}\n${USAGE}`);
  }
  execute(sql, local);
  const wanted = [...new Set(positional)];
  const { rows } = execute(handledAmongSql(wanted), local);
  const handled = new Set(rows.map((r) => `${r.user_id}:${r.id}`));
  console.log(`${handled.size} of ${wanted.length} report(s) are handled now`);
  const missing = wanted.filter((id) => !handled.has(id));
  if (missing.length > 0) console.log(`no such report: ${missing.join(" ")}`);
} else if (command === "alerts") {
  if (positional.length > 1 || (positional.length === 1 && positional[0] !== "clear")) fail(`alerts takes only "clear"\n${USAGE}`);
  if (positional[0] === "clear") {
    execute(CLEAR_ALERTS_SQL, local);
    console.log("sign-in alerts cleared");
  } else {
    const { rows } = execute(ALERTS_SQL, local);
    process.stdout.write(flags.has("--json") ? `${JSON.stringify(rows, null, 2)}\n` : formatAlerts(rows));
  }
} else {
  fail(USAGE);
}
