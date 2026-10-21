# char-art

Turns the character images Ben generates (Gemini, JPG) into the app's art (UI redesign R9, `docs/plans/2026-10-ui-redesign.md` §5).

```bash
node tools/char-art/index.mjs "C:/dev/Characters"
```

- **Input:** a folder of JPGs named `<Name> <state>.jpg`, where state is `main` (idle), `happy`, `empathetic`, `talking` or `celebrate`, or `<Name> moods.jpg`, a 2×2 sheet read as happy, empathetic, talking, celebrate. The names are mapped to the ids of `content/characters.yaml` in `ID` at the top of `index.mjs`; add a line there for a new character. The sources stay outside the repo.
- **Output:**
  - `apps/mobile/assets/characters/<id>_<state>.webp`: the figure, at most 900 px high.
  - `<id>_<state>_head.webp`: a head crop for portraits of 44 dp and below.
  - `apps/mobile/src/features/characters/art.generated.ts`: the static `require()` list Metro needs.

  Commit all three. The app falls back to `idle` for a missing state, and to the initial in an arch for a character without art.
- **Background:** a plain white or cream page, with or without the lighter arch Gemini copies from a reference. Ask for "plain solid white background, no arch", attaching Samira as the style reference.
- **What it does to each image:**
  - It fills the background strictly from the edges. On white, only near-exact white counts, so a white coat stays.
  - It removes enclosed gaps of pure background.
  - It adds a looser band within 5 px of the found background for the JPEG halo.
  - It unmixes half-transparent edge pixels from the background, erodes the alpha by 1 px, and drops specks.
- **Budget:** under 60 KB per image (docs/03 §11.2.4). Check every new image at 3× on a dark arch before committing it.
