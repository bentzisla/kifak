"""Asks an audio-capable Gemini model to listen to each clip of a dataset and
judge it against the line's text and the course's pronunciation rules.
Answers are cached per clip, so a run can be stopped and resumed.

The key is read from GEMINI_API_KEY (never stored in the repo).

Usage: python judge.py <dataset.jsonl> <out dir> [--model gemini-2.5-flash] [--workers 4] [--limit N] [--units u18,u19]
"""
import argparse
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from spend import check_cap, record

API = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

PROMPT = """You are a native speaker of Palestinian Arabic checking a text-to-speech clip for a course that teaches spoken Palestinian/Israeli Levantine Arabic (urban, Jerusalem/Galilee style).

The clip should say exactly this line:
Arabic: {ar}
Intended pronunciation in Hebrew letters (with vowel points): {he}

The course's pronunciation rules:
- ق is a glottal stop (written א in the Hebrew transliteration), never q or g.
- ث is t, ذ is d, ج is ž (like French j), ظ is z or d.
- No Modern Standard Arabic: no case endings or extra final vowels (kunt, not kuntu; kan, not kana; allah, not allahu), no "-hu" for the pronoun suffix.
- A final ة / ـِه is said -e (or -a only where the transliteration shows -a).
- No Egyptian or Gulf forms.
- Natural spoken rhythm and intonation; a question rises or falls like a natural question.

Listen carefully, word by word. Compare what you hear with the intended pronunciation. Report only real deviations a native speaker would notice, not normal variation in voice quality or speed.

Answer in JSON:
- "problem": a number from 0 to 1, how likely a native listener would reject this clip.
- "issues": a list of {{"word": the Arabic word, "heard": what was said, in Latin letters, "kind": one of "qaf", "msa_ending", "taa_marbuta", "wrong_consonant", "wrong_vowel", "missing_or_extra_word", "stress", "pause", "intonation", "other"}}. Empty when the clip is fine.
"""

SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "problem": {"type": "NUMBER"},
        "issues": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {"word": {"type": "STRING"}, "heard": {"type": "STRING"}, "kind": {"type": "STRING"}},
                "required": ["word", "heard", "kind"],
            },
        },
    },
    "required": ["problem", "issues"],
}


def ask(model: str, key: str, row: dict) -> dict:
    audio = base64.b64encode(Path(row["mp3"]).read_bytes()).decode()
    body = {
        "contents": [{"role": "user", "parts": [
            {"inline_data": {"mime_type": "audio/mp3", "data": audio}},
            {"text": PROMPT.format(ar=row["ar"], he=row["heTranslit"])},
        ]}],
        "generationConfig": {"temperature": 0, "responseMimeType": "application/json", "responseSchema": SCHEMA},
    }
    req = urllib.request.Request(API.format(model=model), data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "x-goog-api-key": key})
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                data = json.loads(resp.read())
            text = data["candidates"][0]["content"]["parts"][-1]["text"]
            return {"answer": json.loads(text), "usage": data.get("usageMetadata", {})}
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < 5:
                time.sleep(5 * 2 ** attempt)
                continue
            raise RuntimeError(f"HTTP {e.code}: {e.read()[:300]!r}")
        except (urllib.error.URLError, TimeoutError, KeyError, json.JSONDecodeError):
            if attempt < 5:
                time.sleep(5 * 2 ** attempt)
                continue
            raise


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dataset")
    ap.add_argument("out")
    ap.add_argument("--model", default="gemini-2.5-flash")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--units", default="")
    args = ap.parse_args()
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        sys.exit("GEMINI_API_KEY is not set")
    out = Path(args.out) / args.model
    out.mkdir(parents=True, exist_ok=True)
    rows = [json.loads(l) for l in Path(args.dataset).read_text(encoding="utf-8").splitlines() if l]
    if args.units:
        rows = [r for r in rows if r["unit"] in args.units.split(",")]
    todo = [r for r in rows if not (out / f"{r['unit']}-{r['key']}.json").exists()]
    if args.limit:
        todo = todo[: args.limit]
    print(f"{len(rows)} clips, {len(todo)} to ask {args.model}", flush=True)

    done = [0]

    def one(row):
        try:
            check_cap(1)
            result = ask(args.model, key, row)
            record(args.model, 1, result["usage"], out)
        except Exception as e:  # keep going; a missing answer is retried on the next run
            print(f"{row['unit']}-{row['key']}: {e}", flush=True)
            return
        (out / f"{row['unit']}-{row['key']}.json").write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
        done[0] += 1
        if done[0] % 50 == 0:
            print(f"{done[0]}/{len(todo)}", flush=True)

    with ThreadPoolExecutor(args.workers) as pool:
        list(pool.map(one, todo))
    print("done", flush=True)


if __name__ == "__main__":
    main()
