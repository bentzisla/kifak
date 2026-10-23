# char-art

Turns the character images Ben generates (Gemini, JPG) into the app's art (UI redesign R9, `docs/plans/2026-10-ui-redesign.md` §5).

```bash
node tools/char-art/index.mjs "C:/dev/Characters"
```

- **Input:** a folder of JPGs named `<Name> <state>.jpg`, where state is `main` (idle), `happy`, `empathetic`, `talking` or `celebrate`, or `<Name> moods.jpg`, a sheet of four figures read as happy, empathetic, talking, celebrate: a 2×2 grid, or one row of four (detected when the figure fills under half of the band a quarter from the top; a row is split at the emptiest columns near ¼, ½ and ¾). The names are mapped to the ids of `content/characters.yaml` in `ID` at the top of `index.mjs`; add a line there for a new character. The sources stay outside the repo.
- **Output:**
  - `apps/mobile/assets/characters/<id>_<state>.webp`: the figure, at most 900 px high.
  - `<id>_<state>_head.webp`: a head crop for portraits of 44 dp and below.
  - `apps/mobile/src/features/characters/art.generated.ts`: the static `require()` list Metro needs.

  Commit all three. The app falls back to `idle` for a missing state, and to the initial in an arch for a character without art.
- **Background:** a plain white or cream page, with or without the lighter arch Gemini copies from a reference. Ask for "plain solid white background, no arch", attaching Samira as the style reference.
- **What it does to each image:**
  - It fills the background strictly from the edges. On white, only near-exact white counts, so a white coat stays.
  - It removes enclosed gaps of pure background (60 px or more) when at least 10% of the ring 3–5 px outside them is hair (dark and colourless): the gaps between braids go, eye whites and teeth stay. A gap wider than 1.8× its height (teeth) always stays. Images in `GAPS` (`umm_samir_idle`: the gap between her hand and the ladle) lose every other enclosed gap.
  - In a sheet it keeps one figure per cell: the largest island, plus islands of at least 1% of its size whose centre is inside its box and that do not touch the cell's side (a neighbour's arm, a printed label).
  - It adds a looser band within 5 px of the found background for the JPEG halo.
  - It unmixes half-transparent edge pixels from the background, erodes the alpha by 1 px, and drops specks.
- **Budget:** under 60 KB per image (docs/03 §11.2.4). Check every new image at 3× on a dark arch before committing it.
