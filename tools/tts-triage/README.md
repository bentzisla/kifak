# tts-triage

Second-ear tools for ElevenLabs clips (docs/plans/2026-10-elevenlabs-tts.md §16): they rank clips by how likely Ben is to mark them, so his listening starts with the doubtful ones. Nothing here decides a clip; Ben's ear does.

- `judge.py`, `judge_batch.py`: an audio-capable Gemini model listens to each clip and judges it against the line and the course's pronunciation rules. Answers are cached per clip. The key comes from `GEMINI_API_KEY`.
- `recognize.py`, `features.py`: a wav2vec2 CTC model scores each clip against its expected text.
- `consensus.py`, `evaluate.py`, `judge_eval.py`, `labels.py`, `expected.py`: combine the scores and measure them against Ben's earlier marks.
- `claims_page.py`: an HTML page of the flagged clips.

Setup (Python 3.11+):

```bash
python -m venv tools/tts-triage/.venv
tools/tts-triage/.venv/Scripts/pip install -r tools/tts-triage/requirements.txt
```

Outputs go to `tools/tts-triage/out/` (git-ignored, about 80 MB with logits). The `.venv` (about 1 GB) is git-ignored too. Back up `out/` if it holds labels you need.
