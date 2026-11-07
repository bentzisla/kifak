"""judge.py for the free tier: several clips per request, and when the daily
quota runs out it sleeps until Google's retry time and goes on. Each clip's
answer is cached like judge.py's, so it can be stopped and restarted.

The free tier allows about 20 requests a day per model, so 20 clips a
request covers ~400 clips a day.

Usage: python judge_batch.py <dataset.jsonl> <out dir> [--model gemini-3.8-flash] [--batch 20] [--max-requests N] [--units u22]
"""
import argparse
import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

from judge import API
from spend import check_cap, record

HEADER = """You are a native speaker of Palestinian Arabic checking text-to-speech clips for a course that teaches spoken Palestinian/Israeli Levantine Arabic (urban, Jerusalem/Galilee style).

Below are {n} clips, numbered 1 to {n}. Before each clip you get the line it should say, in Arabic and as the intended pronunciation in Hebrew letters with vowel points. Judge each clip on its own.

The course's pronunciation rules:
- ق is a glottal stop (written א in the Hebrew transliteration), never q or g.
- ث is t, ذ is d, ج is ž (like French j), ظ is z or d.
- No Modern Standard Arabic: no case endings or extra final vowels (kunt, not kuntu; kan, not kana; allah, not allahu), no "-hu" for the pronoun suffix.
- A final ة / ـِه is said -e (or -a only where the transliteration shows -a).
- No Egyptian or Gulf forms.
- Natural spoken rhythm and intonation; a question rises or falls like a natural question.

Listen to each clip carefully, word by word, and compare it with its intended pronunciation. Report only real deviations a native speaker would notice, not normal variation in voice quality or speed.

Answer with a JSON array with one object per clip, in order:
- "clip": the clip number.
- "problem": a number from 0 to 1, how likely a native listener would reject this clip.
- "issues": a list of {{"word": the Arabic word, "heard": what was said, in Latin letters, "kind": one of "qaf", "msa_ending", "taa_marbuta", "wrong_consonant", "wrong_vowel", "missing_or_extra_word", "stress", "pause", "intonation", "other"}}. Empty when the clip is fine.
"""

SCHEMA = {
    "type": "ARRAY",
    "items": {
        "type": "OBJECT",
        "properties": {
            "clip": {"type": "INTEGER"},
            "problem": {"type": "NUMBER"},
            "issues": {"type": "ARRAY", "items": {
                "type": "OBJECT",
                "properties": {"word": {"type": "STRING"}, "heard": {"type": "STRING"}, "kind": {"type": "STRING"}},
                "required": ["word", "heard", "kind"]}},
        },
        "required": ["clip", "problem", "issues"],
    },
}


class DailyQuota(Exception):
    def __init__(self, wait: float):
        self.wait = wait


def log(msg: str):
    print(f"{datetime.now():%m-%d %H:%M} {msg}", flush=True)


def ask(model: str, key: str, batch: list[dict]) -> tuple[list, dict]:
    parts = [{"text": HEADER.format(n=len(batch))}]
    for i, row in enumerate(batch, 1):
        parts.append({"text": f"Clip {i}. Arabic: {row['ar']} | Intended pronunciation: {row['heTranslit']}"})
        parts.append({"inline_data": {"mime_type": "audio/mp3", "data": base64.b64encode(Path(row["mp3"]).read_bytes()).decode()}})
    body = {"contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"temperature": 0, "responseMimeType": "application/json", "responseSchema": SCHEMA}}
    req = urllib.request.Request(API.format(model=model), data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "x-goog-api-key": key})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=300) as resp:
                data = json.loads(resp.read())
            text = data["candidates"][0]["content"]["parts"][-1]["text"]
            return json.loads(text), data.get("usageMetadata", {})
        except urllib.error.HTTPError as e:
            body_text = e.read().decode(errors="replace")
            if e.code == 429:
                m = re.search(r'"retryDelay": "(\d+)s"', body_text)
                wait = float(m.group(1)) if m else 60.0
                if "PerDay" in body_text or wait > 300:
                    raise DailyQuota(wait)
                time.sleep(wait + 5)
                continue
            if e.code in (500, 502, 503, 504) and attempt < 4:
                time.sleep(30 * (attempt + 1))
                continue
            raise RuntimeError(f"HTTP {e.code}: {body_text[:300]}")
        except (urllib.error.URLError, TimeoutError, KeyError, json.JSONDecodeError) as e:
            if attempt < 4:
                time.sleep(30 * (attempt + 1))
                continue
            raise RuntimeError(str(e))
    raise RuntimeError("no answer after retries")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dataset")
    ap.add_argument("out")
    ap.add_argument("--model", default="gemini-3.8-flash")
    ap.add_argument("--batch", type=int, default=20)
    ap.add_argument("--max-requests", type=int, default=0)
    ap.add_argument("--units", default="")
    args = ap.parse_args()
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        sys.exit("GEMINI_API_KEY is not set")
    out = Path(args.out) / f"{args.model}-b{args.batch}"
    out.mkdir(parents=True, exist_ok=True)
    rows = [json.loads(l) for l in Path(args.dataset).read_text(encoding="utf-8").splitlines() if l]
    if args.units:
        rows = [r for r in rows if r["unit"] in args.units.split(",")]
    todo = [r for r in rows if not (out / f"{r['unit']}-{r['key']}.json").exists()]
    batches = [todo[i:i + args.batch] for i in range(0, len(todo), args.batch)]
    log(f"{len(rows)} clips, {len(todo)} to ask {args.model} in {len(batches)} requests")

    sent = 0
    for n, batch in enumerate(batches, 1):
        if args.max_requests and sent >= args.max_requests:
            break
        while True:
            try:
                check_cap(len(batch))
                answers, usage = ask(args.model, key, batch)
                record(args.model, len(batch), usage, out)
                break
            except DailyQuota as q:
                log(f"daily quota used up; sleeping {q.wait / 3600:.1f} h")
                time.sleep(q.wait + 120)
            except RuntimeError as e:
                log(f"request {n} failed: {e}; trying again in 10 min")
                time.sleep(600)
        sent += 1
        by_clip = {a["clip"]: a for a in answers}
        missing = 0
        for i, row in enumerate(batch, 1):
            a = by_clip.get(i)
            if a is None:
                missing += 1
                continue
            (out / f"{row['unit']}-{row['key']}.json").write_text(
                json.dumps({"answer": {"problem": a["problem"], "issues": a["issues"]}, "batch": len(batch)},
                           ensure_ascii=False), encoding="utf-8")
        log(f"request {n}/{len(batches)}: {len(batch) - missing} answers"
            + (f", {missing} missing (asked again next run)" if missing else "")
            + f", {usage.get('totalTokenCount', '?')} tokens")
    log("done")


if __name__ == "__main__":
    main()
