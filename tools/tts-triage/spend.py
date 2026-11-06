"""The Gemini spending cap, shared with tools/tts-eleven/gemini.mjs (Ben, 2026-11-07).

Every request from any script or worktree on this PC is priced into one ledger (GEMINI_SPEND_LEDGER, default
C:\\dev\\gemini-spend.jsonl, next to the repo folders). Before a request, check_cap() sums the ledger since
GEMINI_SPEND_SINCE and exits with code 3 when that plus the request's worst case would pass GEMINI_SPEND_CAP (US$ 3):
Ben approves more. Prices and the worst case match gemini.mjs.
"""
import json
import os
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
PRICE_IN, PRICE_OUT = 0.75, 3.75  # US$ per million tokens; thinking is billed as output
LEDGER = Path(os.environ.get("GEMINI_SPEND_LEDGER", REPO_ROOT.parent / "gemini-spend.jsonl"))
SINCE = os.environ.get("GEMINI_SPEND_SINCE", "2026-11-06T23:35:00Z")
CAP = float(os.environ.get("GEMINI_SPEND_CAP", "3"))
_lock = threading.Lock()


def usd_of(usage: dict) -> float:
    return ((usage.get("promptTokenCount") or 0) * PRICE_IN
            + ((usage.get("candidatesTokenCount") or 0) + (usage.get("thoughtsTokenCount") or 0)) * PRICE_OUT) / 1e6


def worst_case_usd(clips: int) -> float:
    return usd_of({"promptTokenCount": 500 + 100 * clips, "candidatesTokenCount": 60 * clips, "thoughtsTokenCount": 4000})


def spent_since() -> float:
    if not LEDGER.exists():
        return 0.0
    total = 0.0
    for line in LEDGER.read_text(encoding="utf-8").splitlines():
        if line.strip():
            row = json.loads(line)
            if row.get("at", "") >= SINCE:
                total += row.get("usd") or 0
    return total


def check_cap(clips: int) -> None:
    with _lock:
        spent = spent_since()
    if spent + worst_case_usd(clips) > CAP:
        print(f"Gemini cap reached: ${spent:.2f} of ${CAP:g}; ask Ben", file=sys.stderr, flush=True)
        os._exit(3)  # also from a worker thread


def record(model: str, clips: int, usage: dict, out_dir) -> None:
    row = {
        "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
        "model": model, "clips": clips,
        "prompt": usage.get("promptTokenCount"), "output": usage.get("candidatesTokenCount"),
        "thoughts": usage.get("thoughtsTokenCount") or 0, "usd": usd_of(usage),
        "dir": str(Path(out_dir).resolve()), "worktree": str(REPO_ROOT),
    }
    with _lock, LEDGER.open("a", encoding="utf-8") as f:
        f.write(json.dumps(row) + "\n")
