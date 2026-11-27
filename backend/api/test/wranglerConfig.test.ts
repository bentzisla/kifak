import { describe, expect, it } from "vitest";
import wrangler from "../wrangler.jsonc?raw";

// What the deploy config says, checked as text (the file has comments, so it is not plain JSON). The behaviour behind each
// setting is tested elsewhere (sweep.test.ts, assets.test.ts); these fail when someone changes the setting itself.

/** The object that follows `"key":` (balanced braces), or "" when the key is missing. */
function block(key: string): string {
  const at = wrangler.search(new RegExp(`"${key}"\\s*:\\s*\\{`));
  if (at === -1) return "";
  const open = wrangler.indexOf("{", at);
  let depth = 0;
  for (let i = open; i < wrangler.length; i++) {
    if (wrangler[i] === "{") depth++;
    if (wrangler[i] === "}" && --depth === 0) return wrangler.slice(open, i + 1);
  }
  return "";
}
const withoutComments = (s: string) => s.replace(/\/\/[^\n]*/g, "");

describe("wrangler.jsonc", () => {
  it("runs one Cron Trigger a day, at an odd minute (the session sweep, F16)", () => {
    const crons = [...wrangler.matchAll(/"crons"\s*:\s*\[([^\]]*)\]/g)].flatMap((m) => [...(m[1] ?? "").matchAll(/"([^"]+)"/g)].map((s) => s[1]!));
    expect(crons).toEqual(["17 3 * * *"]);
    const [minute, hour, dayOfMonth, month, dayOfWeek] = crons[0]!.split(" ");
    expect([dayOfMonth, month, dayOfWeek]).toEqual(["*", "*", "*"]); // every day
    expect(Number(hour)).toBeGreaterThanOrEqual(0);
    expect(minute).not.toBe("0"); // not the top of the hour, when every Worker's cron fires
  });

  it("keeps Workers Logs on but switches the automatic per-request invocation log off (F4: it holds the full URL)", () => {
    const observability = JSON.parse(withoutComments(block("observability")));
    expect(observability).toEqual({ enabled: true, logs: { invocation_logs: false } });
  });

  it("sends only the API, the invite page, the account page, the download link and the legal pages to the Worker first, so _headers cannot touch them (F3)", () => {
    const assets = JSON.parse(withoutComments(block("assets")));
    expect(assets.run_worker_first).toEqual(["/v1/*", "/i/*", "/account/*", "/download", "/privacy", "/terms"]);
    expect(assets.not_found_handling).toBe("single-page-application");
  });
});
