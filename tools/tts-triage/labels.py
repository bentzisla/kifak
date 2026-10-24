"""Builds the evaluation set: every first take of a past ElevenLabs unit, with
`marked` = Ben asked for a retake of that line (any later round named its key).

Sources (git-ignored sample folders, see tools/tts-eleven/README.md):
  tts-samples/eleven-uNN/{lines.json, v4-plain/<key>.mp3, fix*.json}     u18-u23
  <s4>/tts-samples/eleven-uNN/{lines.json, v4/<key>.mp3, takes-*.json}   u25-u29

Usage: python labels.py <repo root> <section4 worktree root> <out.jsonl>
"""
import json
import re
import sys
from pathlib import Path


def load_json(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def marked_keys(unit_dir: Path, pattern: str) -> set[str]:
    keys: set[str] = set()
    for f in unit_dir.iterdir():
        if re.fullmatch(pattern, f.name):
            for row in load_json(f):
                keys.add(row["key"])
    return keys


def collect(unit: str, unit_dir: Path, takes_dir: str, pattern: str):
    lines = load_json(unit_dir / "lines.json")
    marks = marked_keys(unit_dir, pattern)
    seen = set()
    for line in lines:
        key = line["key"]
        mp3 = unit_dir / takes_dir / f"{key}.mp3"
        if key in seen or not mp3.exists():
            continue
        seen.add(key)
        yield {
            "unit": unit,
            "key": key,
            "gender": line.get("gender"),
            "speaker": line.get("speaker"),
            "ar": line["ar"],
            "heTranslit": line["heTranslit"],
            "mp3": str(mp3),
            "marked": key in marks,
        }


def main():
    repo, s4, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    rows = []
    for u in ["u18", "u19", "u22", "u23"]:
        rows += collect(u, repo / "tts-samples" / f"eleven-{u}", "v4-plain", r"fix.*\.json")
    for u in ["u25", "u26", "u27", "u28", "u29"]:
        rows += collect(u, s4 / "tts-samples" / f"eleven-{u}", "v4", r"takes-.*\.json")
    with out.open("w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    by_unit: dict[str, list[int]] = {}
    for r in rows:
        c = by_unit.setdefault(r["unit"], [0, 0])
        c[0] += 1
        c[1] += r["marked"]
    for u, (n, m) in by_unit.items():
        print(f"{u}: {n} lines, {m} marked ({100 * m / n:.0f}%)")
    print(f"total: {len(rows)} lines, {sum(r['marked'] for r in rows)} marked")


if __name__ == "__main__":
    main()
