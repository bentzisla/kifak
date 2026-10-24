"""Word-level features measured against the same word in other clips.

The recognizer is noisy, but it is noisy the same way for the same word: كان
is heard as "kan" in most clips, so a clip where it is heard as "kana" stands
out. Most clips are good, so the other clips of a word are its reference.
No marks are used here, only the recognizer's output.

  dev_cost   how much worse the worst word fits than that word usually does
  dev_heard  how far the worst word's heard sounds are from its usual ones
  new_words  words no earlier unit has (where a new mistake can hide)
"""
from collections import defaultdict

import numpy as np

MIN_REFS = 3


def edit_distance(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def add_consensus(rows: list[dict]) -> None:
    occ = defaultdict(list)  # word -> [(row index, word index)]
    for ri, r in enumerate(rows):
        for wi, w in enumerate(r["words"]):
            occ[w["w"]].append((ri, wi))

    def spread(word: str, heard: str, skip_row: int) -> float:
        others = [rows[ri]["words"][wi]["heard"] for ri, wi in occ[word] if ri != skip_row]
        return float(np.median([edit_distance(heard, o) for o in others])) / max(len(word), 1)

    # a word's usual spread: the median spread of its own occurrences
    usual = {}
    for word, places in occ.items():
        if len(places) > MIN_REFS:
            usual[word] = (
                float(np.median([spread(word, rows[ri]["words"][wi]["heard"], ri) for ri, wi in places])),
                float(np.median([rows[ri]["words"][wi]["cost"] for ri, wi in places])),
            )

    unit_order = sorted({r["unit"] for r in rows})
    seen_before = {}
    seen = set()
    for u in unit_order:
        seen_before[u] = set(seen)
        seen |= {w["w"] for r in rows if r["unit"] == u for w in r["words"]}

    for ri, r in enumerate(rows):
        dev_cost, dev_heard, worst = [], [], None
        for wi, w in enumerate(r["words"]):
            if w["w"] in usual:
                u_spread, u_cost = usual[w["w"]]
                dc = w["cost"] - u_cost
                dh = spread(w["w"], w["heard"], ri) - u_spread
            else:
                dc, dh = w["cost"] - 1.0, 0.0  # no reference: the absolute fit only
            dev_cost.append(dc)
            dev_heard.append(dh)
        r["dev_cost"] = max(dev_cost, default=0.0)
        r["dev_heard"] = max(dev_heard, default=0.0)
        both = [c + 2 * h for c, h in zip(dev_cost, dev_heard)]
        if both:
            k = int(np.argmax(both))
            r["suspect_word"] = r["words"][k]["w"]
            r["suspect_heard"] = r["words"][k]["heard"]
        r["new_words"] = sum(1 for w in r["words"] if w["w"] not in seen_before[r["unit"]])
        r["n_words"] = len(r["words"])
