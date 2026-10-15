#!/usr/bin/env node
// Reads and handles the problem reports learners sent (ADR 0011). There is no read endpoint: this runs `wrangler d1 execute`
// with the owner's own Cloudflare login (`wrangler login`), so only the owner can read them.
//
//   pnpm --filter @app/api reports list [--json] [--all] [--local] [--limit N]
//   pnpm --filter @app/api reports handle <user_id:id> [<user_id:id>...] [--local]
//
// `list` prints the unhandled reports (`--all`: handled ones too), newest first, grouped by lesson then exercise, as Markdown
// (`--json`: the rows as JSON). `handle` sets `handled_at` on the reports named `user_id:id` (as `list` prints them). `--local` uses the local D1 of
// `wrangler dev` / `pnpm db:migrate:local` instead of the remote one. The SQL and the Markdown are in reportsLib.mjs.
// Exit codes: 0 ok, 1 wrong usage or a failure.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { databaseNameFrom, DEFAULT_LIMIT, formatMarkdown, handleSql, handledAmongSql, listSql, parseWranglerResult } from "./reportsLib.mjs";

const apiDir = fileURLToPath(new URL("..", import.meta.url));
const wranglerBin = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));

function fail(message) {
  console.error(`reports: ${message}`);
  process.exit(1);
}

const USAGE = `Usage:
  reports list [--json] [--all] [--local] [--limit N]
  reports handle <user_id:id> [<user_id:id>...] [--local]   (the reference is printed by list as: id \`user_id:id\`)`;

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

const [command, ...rest] = process.argv.slice(2);
const flags = new Set();
const positional = [];
let limit = DEFAULT_LIMIT;
for (let i = 0; i < rest.length; i++) {
  const arg = rest[i];
  if (arg === "--limit") {
    flags.add(arg);
    limit = Number(rest[++i]);
  } else if (arg.startsWith("--")) {
    flags.add(arg);
  } else {
    positional.push(arg);
  }
}
const known = command === "list" ? ["--json", "--all", "--local", "--limit"] : ["--local"];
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
  process.stdout.write(flags.has("--json") ? `${JSON.stringify(rows, null, 2)}\n` : formatMarkdown(rows, { all: flags.has("--all") }));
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
} else {
  fail(USAGE);
}
