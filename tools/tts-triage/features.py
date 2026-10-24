"""Turns the cached recognizer output of each clip into suspicion features.

The recognizer's IPA tokens are folded into the coarse classes of expected.py
(plus θ, ð and "other", which no line expects). Then, per line:
  gop        how much worse the expected sounds fit than the recognizer's own
             best guess, per expected sound (goodness of pronunciation)
  word_max   the same for the worst word (and which word it is)
  bad_phones expected sounds that fit badly (cost > 3 nats/frame)
  ins_vowel  vowels heard that the line does not have (kuntu, kana, allahu)
  qg         q or g heard where the line has none (ق said as q or g)
  foreign    θ, ð or other sounds no line expects
  per        phone error rate of the free decoding
  pause      longest silence inside the line (s)
  rate       seconds per expected sound
  q_fall     for a question, how much the pitch falls at the end (semitones)

Usage: python features.py <dataset.jsonl> <cache dir> <out.jsonl>
"""
import json
import sys
from pathlib import Path

import librosa
import numpy as np
import torch
from transformers import Wav2Vec2CTCTokenizer

from expected import expected
from recognize import MODEL, load_audio

CLASSES = ["<b>", "a", "i", "u", "e", "o", "b", "t", "d", "ʒ", "ħ", "x", "s", "z", "ʃ", "ʕ", "ɣ",
           "f", "q", "k", "g", "l", "m", "n", "h", "w", "j", "r", "p", "θ", "ð", "other"]
CI = {c: i for i, c in enumerate(CLASSES)}
VOWEL_IDS = {CI[v] for v in "aiueo"}
FRAME_S = 0.02

BASE = {}
for chars, cls in [("aɑæɐä", "a"), ("eɛəɜɘ", "e"), ("iɪɨy", "i"), ("uʊʉɯ", "u"), ("oɔɒøœɤ", "o"),
                   ("bβ", "b"), ("tʈ", "t"), ("dɖ", "d"), ("ʒ", "ʒ"), ("ħ", "ħ"), ("hɦ", "h"),
                   ("xχ", "x"), ("s", "s"), ("z", "z"), ("ʃ", "ʃ"), ("ʕ", "ʕ"), ("ɣʁ", "ɣ"), ("f", "f"),
                   ("qɢ", "q"), ("kc", "k"), ("gɡɟ", "g"), ("lɫʎ", "l"), ("m", "m"), ("nŋɲ", "n"),
                   ("w", "w"), ("j", "j"), ("rɾɹʀ", "r"), ("p", "p"), ("θ", "θ"), ("ð", "ð")]:
    for ch in chars:
        BASE[ch] = cls
# espeak's X-SAMPA leftovers and affricates, matched before the first-letter rule
SPECIAL = {"dʒ": "ʒ", "dZ": "ʒ", "dʒʲ": "ʒ", "dʒː": "ʒ", "S": "ʃ", "X": "x", "N": "n", "ʌ": "a", "ɚ": "e",
           "ʋ": "w", "ɵ": "o", "ɵː": "o", "ᵻ": "i", "ũ": "u", "ʑ": "ʒ", "ʐ": "ʒ", "ʂ": "ʃ", "ʂʲ": "ʃ", "ɕ": "ʃ",
           "ɕʲ": "ʃ", "ɻ": "r", "ɽ": "r", "ɭ": "l", "ɭʲ": "l", "ɳ": "n", "ɴ": "n"}
for _t in ("tS", "tʃ", "tʃʰ", "tʃʲ", "tʃː", "ts", "ts.", "ts.h", "tsh", "tsʲ", "tsː", "tɕ", "tɕh", "tɕʲ"):
    SPECIAL[_t] = "other"
STRIP = set("ːˑˈˌʰʲˤʷ̪̩̯̃ʼ̚ ")


def token_class(tok: str) -> str:
    if tok.startswith("<") or tok in ("ʔ", "|", ""):
        return "<b>"
    if tok in SPECIAL:
        return SPECIAL[tok]
    base = [ch for ch in tok if ch not in STRIP]
    if not base:
        return "<b>"
    return BASE.get(base[0], "other")


def class_matrix():
    vocab = Wav2Vec2CTCTokenizer.from_pretrained(MODEL).get_vocab()
    m = np.full((len(vocab), len(CLASSES)), False)
    for tok, idx in vocab.items():
        m[idx, CI[token_class(tok)]] = True
    return m


def fold(logp_tokens: np.ndarray, m: np.ndarray) -> np.ndarray:
    lp = logp_tokens.astype(np.float32)
    m = m[: lp.shape[1]]  # the tokenizer lists added tokens the model never emits
    out = np.full((lp.shape[0], m.shape[1]), -1e4, dtype=np.float32)
    for c in range(m.shape[1]):
        cols = np.nonzero(m[:, c])[0]
        if len(cols):
            out[:, c] = np.logaddexp.reduce(lp[:, cols], axis=1)
    return out


def viterbi(L: np.ndarray, labels: list[int]) -> list[int]:
    """CTC forced alignment; returns for each frame the index of the expected
    sound it belongs to, or -1 for a blank frame."""
    T = L.shape[0]
    ext = [0]
    for l in labels:
        ext += [l, 0]
    S = len(ext)
    NEG = -1e9
    dp = np.full((T, S), NEG, dtype=np.float64)
    bp = np.zeros((T, S), dtype=np.int32)
    dp[0, 0] = L[0, ext[0]]
    if S > 1:
        dp[0, 1] = L[0, ext[1]]
    for t in range(1, T):
        for s in range(S):
            cands = [(dp[t - 1, s], s)]
            if s >= 1:
                cands.append((dp[t - 1, s - 1], s - 1))
            if s >= 2 and ext[s] != 0 and ext[s] != ext[s - 2]:
                cands.append((dp[t - 1, s - 2], s - 2))
            best, arg = max(cands)
            dp[t, s] = best + L[t, ext[s]]
            bp[t, s] = arg
    s = S - 1 if S == 1 or dp[T - 1, S - 1] >= dp[T - 1, S - 2] else S - 2
    path = [0] * T
    for t in range(T - 1, -1, -1):
        path[t] = s
        s = bp[t, s]
    return [(p - 1) // 2 if p % 2 == 1 else -1 for p in path]


def edit_ops(ref: list[int], hyp: list[int]):
    n, k = len(ref), len(hyp)
    d = np.zeros((n + 1, k + 1), dtype=np.int32)
    d[:, 0] = np.arange(n + 1)
    d[0, :] = np.arange(k + 1)
    for i in range(1, n + 1):
        for j in range(1, k + 1):
            d[i, j] = min(d[i - 1, j] + 1, d[i, j - 1] + 1, d[i - 1, j - 1] + (ref[i - 1] != hyp[j - 1]))
    ops, i, j = [], n, k
    while i > 0 or j > 0:
        if i > 0 and j > 0 and d[i, j] == d[i - 1, j - 1] + (ref[i - 1] != hyp[j - 1]):
            if ref[i - 1] != hyp[j - 1]:
                ops.append(("sub", ref[i - 1], hyp[j - 1], i - 1))
            i, j = i - 1, j - 1
        elif j > 0 and d[i, j] == d[i, j - 1] + 1:
            ops.append(("ins", None, hyp[j - 1], i))
            j -= 1
        else:
            ops.append(("del", ref[i - 1], None, i - 1))
            i -= 1
    return d[n, k], ops


def question_fall(audio: np.ndarray) -> float:
    f0, voiced, _ = librosa.pyin(audio, fmin=70, fmax=400, sr=16000, frame_length=1024, hop_length=160)
    idx = np.nonzero(voiced & ~np.isnan(f0))[0]
    if len(idx) < 10:
        return 0.0
    tail = idx[-30:]  # the last ~0.3 s of voicing
    st = 12 * np.log2(f0[tail] / np.nanmedian(f0[idx]))
    slope = np.polyfit(np.arange(len(tail)), st, 1)[0] * len(tail)
    return float(-slope)


def line_features(row: dict, L: np.ndarray) -> dict:
    words = expected(row["heTranslit"])
    labels = [CI[p] for w in words for p in w]
    word_of = [wi for wi, w in enumerate(words) for _ in w]
    best = L.max(axis=1)
    T, N = L.shape[0], max(len(labels), 1)

    nll = torch.nn.functional.ctc_loss(
        torch.from_numpy(L).unsqueeze(1), torch.tensor([labels]), torch.tensor([T]), torch.tensor([len(labels)]),
        blank=0, reduction="sum", zero_infinity=True).item()
    gop = (nll + float(best.sum())) / N

    align = viterbi(L, labels)
    phone_cost = np.zeros(len(labels))
    for p in range(len(labels)):
        frames = [t for t in range(T) if align[t] == p]
        if frames:
            phone_cost[p] = float(np.mean([best[t] - L[t, labels[p]] for t in frames]))
    word_cost = [float(phone_cost[[p for p in range(len(labels)) if word_of[p] == wi]].mean()) for wi in range(len(words))]
    worst = int(np.argmax(word_cost)) if word_cost else 0

    am = L.argmax(axis=1)

    def decode(frames) -> list[int]:
        out, prev = [], -1
        for c in am[frames]:
            if c != prev and c != 0:
                out.append(int(c))
            prev = c
        return out

    hyp = decode(slice(0, T))

    # each word's frames run from its first sound to the next word's first sound,
    # so a sound inserted between words (kan -> kana) lands in the word before it
    starts = []
    for wi in range(len(words)):
        first = next(p for p in range(len(labels)) if word_of[p] == wi)
        starts.append(next((t for t in range(T) if align[t] == first), T))
    word_info = []
    for wi in range(len(words)):
        a = starts[wi] if wi else 0
        b = starts[wi + 1] if wi + 1 < len(words) else T
        word_info.append({"w": "".join(words[wi]), "cost": word_cost[wi],
                          "heard": "".join(CLASSES[h] for h in decode(slice(a, b)))})
    dist, ops = edit_ops(labels, hyp)
    word_end = {p for p in range(len(labels)) if p == len(labels) - 1 or word_of[p + 1] != word_of[p]}
    # a vowel heard after a word that ends in a consonant: kunt -> kuntu, kan -> kana
    ins_final = sum(1 for op, _, h, i in ops
                    if op == "ins" and h in VOWEL_IDS and i - 1 in word_end and labels[i - 1] not in VOWEL_IDS)
    # a word-final e heard as a (ة read -a where the course says -e)
    final_e_a = sum(1 for op, r, h, i in ops if op == "sub" and r == CI["e"] and h == CI["a"] and i in word_end)
    is_vowel = np.array([l in VOWEL_IDS for l in labels], dtype=bool)
    expected_qg = sum(1 for l in labels if l in (CI["q"], CI["g"]))
    heard_qg = sum(1 for h in hyp if h in (CI["q"], CI["g"]))

    speech = np.nonzero(am != 0)[0]
    pause = 0.0
    if len(speech) > 1:
        gaps = np.diff(speech) - 1
        pause = float(gaps.max()) * FRAME_S
    span = (speech[-1] - speech[0] + 1) * FRAME_S if len(speech) else T * FRAME_S

    ar = row["ar"].strip()
    q_fall = 0.0
    if ar.endswith("?") or ar.endswith("؟"):
        q_fall = question_fall(load_audio(row["mp3"]))

    return {
        "gop": gop,
        "word_max": max(word_cost) if word_cost else 0.0,
        "worst_word": worst,
        "bad_phones": int((phone_cost > 3).sum()),
        "cons_max": float(phone_cost[~is_vowel].max()) if (~is_vowel).any() else 0.0,
        "vowel_max": float(phone_cost[is_vowel].max()) if is_vowel.any() else 0.0,
        "ins_vowel": sum(1 for op, _, h, _ in ops if op == "ins" and h in VOWEL_IDS),
        "ins_final": ins_final,
        "final_e_a": final_e_a,
        "qg": max(0, heard_qg - expected_qg),
        "foreign": sum(1 for h in hyp if CLASSES[h] in ("θ", "ð", "other")),
        "per": dist / N,
        "pause": pause,
        "rate": span / N,
        "q_fall": q_fall,
        "n": N,
        "words": word_info,
        "heard": "".join(CLASSES[h] for h in hyp),
        "expected": " ".join("".join(w) for w in words),
    }


def main():
    dataset, cache, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    m = class_matrix()
    rows = [json.loads(l) for l in dataset.read_text(encoding="utf-8").splitlines() if l]
    with out.open("w", encoding="utf-8") as f:
        for n, row in enumerate(rows, 1):
            L = fold(np.load(cache / f"{row['unit']}-{row['key']}.npy"), m)
            f.write(json.dumps({**row, **line_features(row, L)}, ensure_ascii=False) + "\n")
            if n % 100 == 0:
                print(n, flush=True)


if __name__ == "__main__":
    main()
