import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../src/lib/rateLimit";
import { cleanText, hasLetterOrDigit, initialDisplayName, safeAvatarUrl, truncate } from "../src/lib/text";
import { uuidv7 } from "../src/lib/uuid";

describe("uuidv7", () => {
  it("has the version and variant bits and encodes the millisecond time", () => {
    const id = uuidv7(Date.parse("2026-10-05T08:30:00.000Z"));
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(parseInt(id.replace(/-/g, "").slice(0, 12), 16)).toBe(Date.parse("2026-10-05T08:30:00.000Z"));
  });

  it("sorts by time and does not repeat", () => {
    const ids = Array.from({ length: 200 }, (_, i) => uuidv7(1_800_000_000_000 + i * 1000));
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(Array.from({ length: 500 }, () => uuidv7(1_800_000_000_000))).size).toBe(500);
  });
});

describe("text helpers", () => {
  it("cleans names: control and bidi-override characters out, whitespace collapsed", () => {
    expect(cleanText("  a\u202Eb\u0007\n  c  ")).toBe("ab c");
    expect(cleanText("שלום עולם")).toBe("שלום עולם");
    expect(truncate("a😀b", 2)).toBe("a"); // never half a surrogate pair
    expect(truncate("abc", 5)).toBe("abc");
  });

  it("strips Unicode format characters except ZWNJ and ZWJ", () => {
    expect(cleanText("a\u200Bb\u200Ec\u200Fd\u2060e\u00ADf\uFEFFg\u061Ch")).toBe("abcdefgh");
    expect(cleanText("a\u2066b\u2069c\u202Ad\u202Ee")).toBe("abcde");
    expect(cleanText("a\u200Cb\u200Dc")).toBe("a\u200Cb\u200Dc");
    // Two spaces that surround an invisible character are still one space.
    expect(cleanText("a \u200B b")).toBe("a b");
  });

  it("tells a name with a letter or a digit from one without", () => {
    for (const ok of ["a", "7", "א", "ب", "٣", "Dana", "😀 x"]) expect(hasLetterOrDigit(ok), ok).toBe(true);
    for (const bad of ["", " ", "😀", "-_!?", "\u0301", "…"]) expect(hasLetterOrDigit(bad), bad).toBe(false);
  });

  it("derives the first display name from given_name, then name, never from the email", () => {
    expect(initialDisplayName("Dana", "Dana Levi")).toBe("Dana");
    expect(initialDisplayName(undefined, "Dana Levi")).toBe("Dana Levi");
    expect(initialDisplayName("", "Dana Levi")).toBe("Dana Levi");
    expect(initialDisplayName("😀", "Dana Levi")).toBe("Dana Levi"); // nothing readable in the first
    expect(initialDisplayName(undefined, undefined)).toBe("");
    expect(initialDisplayName(42, ["x"])).toBe("");
    expect(initialDisplayName("\u200B", "   ")).toBe("");
    expect(initialDisplayName("x".repeat(100), "a")).toHaveLength(40);
    expect(initialDisplayName("a".repeat(39) + "😀", undefined)).toBe("a".repeat(39));
  });

  it("accepts only plain https avatar URLs", () => {
    expect(safeAvatarUrl("https://lh3.googleusercontent.com/a/x=s96-c")).toBe("https://lh3.googleusercontent.com/a/x=s96-c");
    for (const bad of ["http://x.example/a", "data:image/png;base64,AAAA", "javascript:alert(1)", "//x.example/a", "not a url", `https://x.example/${"a".repeat(2100)}`, 5, null, undefined]) {
      expect(safeAvatarUrl(bad), String(bad)).toBeNull();
    }
  });
});

describe("rate limiter", () => {
  it("allows `limit` hits per window, then refuses until the oldest hit leaves the window", () => {
    const rl = createRateLimiter();
    for (let i = 0; i < 3; i++) expect(rl.hit("k", 3, 60_000, 1000 + i)).toEqual({ ok: true });
    expect(rl.hit("k", 3, 60_000, 5000)).toEqual({ ok: false, retryAfterSeconds: 56 }); // oldest hit at t=1000 expires at 61000
    expect(rl.hit("other", 3, 60_000, 5000)).toEqual({ ok: true });
    expect(rl.hit("k", 3, 60_000, 61_001)).toEqual({ ok: true }); // the hits at 1000 and 1001 have left the window
    expect(rl.hit("k", 3, 60_000, 61_002).ok).toBe(true); // 1002 left too: two hits in the window
    expect(rl.hit("k", 3, 60_000, 61_003).ok).toBe(true);
    expect(rl.hit("k", 3, 60_000, 61_004).ok).toBe(false); // three hits (61001..61003) are in the window
  });

  it("does not count refused requests (a client that backs off recovers on time)", () => {
    const rl = createRateLimiter();
    rl.hit("k", 1, 1000, 0);
    for (let t = 1; t < 900; t += 100) expect(rl.hit("k", 1, 1000, t).ok).toBe(false);
    expect(rl.hit("k", 1, 1000, 1001).ok).toBe(true);
  });

  it("is bounded: past maxKeys the least recently used keys are forgotten", () => {
    const rl = createRateLimiter(3);
    for (const k of ["a", "b", "c", "d", "e"]) rl.hit(k, 1, 60_000, 1000);
    expect(rl.hit("e", 1, 60_000, 1001).ok).toBe(false); // recent keys are still limited
    expect(rl.hit("a", 1, 60_000, 1002).ok).toBe(true); // an old key was evicted, so it starts fresh
  });

  it("drops expired keys first when it needs room", () => {
    const rl = createRateLimiter(2);
    rl.hit("old", 1, 1000, 0);
    rl.hit("live", 1, 60_000, 5000);
    rl.hit("new", 1, 60_000, 5001); // "old" expired at 1000: it goes, "live" stays
    expect(rl.hit("live", 1, 60_000, 5002).ok).toBe(false);
  });
});
