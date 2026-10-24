"""Runs the phoneme recognizer over every clip of a dataset and caches its
frame-level log-probabilities (one .npy per key), so scoring can be re-run
without the model.

Usage: python recognize.py <dataset.jsonl> <cache dir>
"""
import json
import sys
import time
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
import torch
from transformers import Wav2Vec2FeatureExtractor, Wav2Vec2ForCTC

MODEL = "facebook/wav2vec2-xlsr-53-espeak-cv-ft"


def load_audio(path: str) -> np.ndarray:
    audio, sr = sf.read(path, dtype="float32", always_2d=True)
    audio = audio.mean(axis=1)
    if sr != 16000:
        audio = librosa.resample(audio, orig_sr=sr, target_sr=16000)
    return audio


def main():
    dataset, cache = Path(sys.argv[1]), Path(sys.argv[2])
    cache.mkdir(parents=True, exist_ok=True)
    extractor = Wav2Vec2FeatureExtractor.from_pretrained(MODEL)
    model = Wav2Vec2ForCTC.from_pretrained(MODEL).eval()
    torch.set_num_threads(8)
    rows = [json.loads(l) for l in dataset.read_text(encoding="utf-8").splitlines() if l]
    start = time.time()
    for n, row in enumerate(rows, 1):
        out = cache / f"{row['unit']}-{row['key']}.npy"
        if out.exists():
            continue
        audio = load_audio(row["mp3"])
        inputs = extractor(audio, sampling_rate=16000, return_tensors="pt")
        with torch.inference_mode():
            logits = model(inputs.input_values).logits[0]
        np.save(out, torch.log_softmax(logits, dim=-1).numpy().astype(np.float16))
        if n % 50 == 0:
            print(f"{n}/{len(rows)} {time.time() - start:.0f}s", flush=True)
    print("done", flush=True)


if __name__ == "__main__":
    main()
