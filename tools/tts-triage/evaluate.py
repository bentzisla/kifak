"""Measures the triage against Ben's past marks.

For each feature alone, and for a logistic-regression combination trained
leave-one-unit-out (each unit is scored by a model that never saw its marks),
it prints the AUC and, for listening budgets of 20-60% of a unit's lines, the
share of Ben's marks the suspicious part of each unit would have contained.

Usage: python evaluate.py <features.jsonl> [<scored.jsonl>]
"""
import json
import sys
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.preprocessing import StandardScaler

from consensus import add_consensus

FEATURES = ["gop", "word_max", "cons_max", "vowel_max", "bad_phones", "ins_vowel", "ins_final", "final_e_a", "qg", "foreign", "per", "pause", "rate", "q_fall",
            "dev_cost", "dev_heard", "new_words", "n_words"]
BUDGETS = [0.2, 0.3, 0.4, 0.5, 0.6]


def recall_at(units, y, score, budget):
    caught = total = listened = 0
    for u in sorted(set(units)):
        idx = np.nonzero(units == u)[0]
        k = int(np.ceil(budget * len(idx)))
        top = idx[np.argsort(-score[idx])][:k]
        caught += y[top].sum()
        total += y[idx].sum()
        listened += k
    return caught / max(total, 1), listened


def report(name, units, y, score):
    auc = roc_auc_score(y, score)
    cells = [f"{100 * recall_at(units, y, score, b)[0]:4.0f}%" for b in BUDGETS]
    print(f"{name:12s} AUC {auc:.2f}   " + "  ".join(cells))


def main():
    rows = [json.loads(l) for l in Path(sys.argv[1]).read_text(encoding="utf-8").splitlines() if l]
    add_consensus(rows)
    units = np.array([r["unit"] for r in rows])
    y = np.array([r["marked"] for r in rows], dtype=int)
    X = np.array([[float(r[f]) for f in FEATURES] for r in rows])
    print(f"{len(rows)} lines, {y.sum()} marked; budget = share of each unit's lines Ben would hear")
    print(f"{'':12s}           " + "  ".join(f"{int(100 * b):4d}%" for b in BUDGETS))
    for i, f in enumerate(FEATURES):
        report(f, units, y, X[:, i])

    combined = np.zeros(len(rows))
    for u in sorted(set(units)):
        test = units == u
        scaler = StandardScaler().fit(X[~test])
        model = LogisticRegression(C=0.3, class_weight="balanced", max_iter=1000)
        model.fit(scaler.transform(X[~test]), y[~test])
        combined[test] = model.decision_function(scaler.transform(X[test]))
    report("combined", units, y, combined)

    print("\nper unit, combined, budget 40%:")
    for u in sorted(set(units)):
        idx = units == u
        r, _ = recall_at(units[idx], y[idx], combined[idx], 0.4)
        print(f"  {u}: {y[idx].sum():2d} marked, {100 * r:.0f}% in the top 40%")

    scaler = StandardScaler().fit(X)
    model = LogisticRegression(C=0.3, class_weight="balanced", max_iter=1000).fit(scaler.transform(X), y)
    print("\nweights (all units):", ", ".join(f"{f} {w:+.2f}" for f, w in zip(FEATURES, model.coef_[0])))

    if len(sys.argv) > 2:
        with open(sys.argv[2], "w", encoding="utf-8") as f:
            for r, s in zip(rows, combined):
                f.write(json.dumps({**r, "score": float(s)}, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
