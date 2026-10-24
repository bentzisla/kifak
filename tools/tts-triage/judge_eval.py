"""Measures Gemini's answers (judge.py) against Ben's past marks, with the same
budget table as evaluate.py, over the clips that have an answer.

Usage: python judge_eval.py <dataset.jsonl> <answers dir> [<features.jsonl>]
With features.jsonl it also prints the local recognizer's combined score on
the same clips, and the two added together.
"""
import json
import sys
from pathlib import Path

import numpy as np
from sklearn.metrics import roc_auc_score

from evaluate import BUDGETS, recall_at


def table(name, units, y, score):
    cells = "  ".join(f"{100 * recall_at(units, y, score, b)[0]:4.0f}%" for b in BUDGETS)
    print(f"{name:14s} AUC {roc_auc_score(y, score):.2f}   {cells}")


def main():
    rows = [json.loads(l) for l in Path(sys.argv[1]).read_text(encoding="utf-8").splitlines() if l]
    answers = Path(sys.argv[2])
    got = []
    for r in rows:
        f = answers / f"{r['unit']}-{r['key']}.json"
        if f.exists():
            a = json.loads(f.read_text(encoding="utf-8"))["answer"]
            got.append({**r, "problem": float(a["problem"]), "issues": a["issues"]})
    units = np.array([r["unit"] for r in got])
    y = np.array([r["marked"] for r in got], dtype=int)
    gem = np.array([r["problem"] + 0.01 * len(r["issues"]) for r in got])
    print(f"{len(got)} clips answered, {y.sum()} marked, units {', '.join(sorted(set(units)))}")
    print(f"{'':14s}            " + "  ".join(f"{int(100 * b):4d}%" for b in BUDGETS))
    table("gemini", units, y, gem)
    flagged = gem >= 0.5
    print(f"gemini >= 0.5: {flagged.sum()} clips flagged, {y[flagged].sum()} of {y.sum()} marks among them")

    if len(sys.argv) > 3:
        scored = {(r["unit"], r["key"]): r["score"]
                  for r in map(json.loads, Path(sys.argv[3]).read_text(encoding="utf-8").splitlines()) if "score" in r}
        local = np.array([scored.get((r["unit"], r["key"]), 0.0) for r in got])
        table("local", units, y, local)
        z = lambda v: (v - v.mean()) / (v.std() + 1e-9)
        table("gemini+local", units, y, z(gem) + 0.5 * z(local))

    print("\nmarked clips Gemini scored low:")
    for r, s in sorted(zip(got, gem), key=lambda p: p[1]):
        if r["marked"] and s < 0.5:
            print(f"  {r['unit']} {s:.2f} {r['ar']}")


if __name__ == "__main__":
    main()
