import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { dialogueClips, storyClips, storyTextClip, type TtsGender, type TtsDialogueLine } from "../../../packages/core/src/tts/ttsKey";
import { buildBundle } from "./build";

const bundle = buildBundle(resolve(__dirname, "../../../content"));
const mp3Dir = resolve(__dirname, "../../../apps/mobile/assets/audio/tts");
const gender = new Map(bundle.characters.filter((c) => c.gender === "m" || c.gender === "f").map((c) => [c.id, c.gender as TtsGender]));
const genderOf = (s: string) => gender.get(s);

/** Every array of dialogue lines anywhere in the course. */
function dialogues(node: unknown, out: { where: string; lines: TtsDialogueLine[] }[], where: string): void {
  if (Array.isArray(node)) {
    const isLine = (o: unknown) => !!o && typeof o === "object" && typeof (o as TtsDialogueLine).speaker === "string" && typeof (o as TtsDialogueLine).text?.ar === "string";
    if (node.length > 0 && node.every(isLine)) out.push({ where, lines: node as TtsDialogueLine[] });
    node.forEach((x, i) => dialogues(x, out, `${where}[${i}]`));
  } else if (node && typeof node === "object") {
    // A story (ADR 0014) has its own voice rule (the narrator) and its clips come from tools/tts-azure; see the story test below.
    if ((node as { kind?: string }).kind === "story") return;
    for (const [k, v] of Object.entries(node)) dialogues(v, out, `${where}.${k}`);
  }
}

/** `characterVoices`: the unit's flag (ADR 0015 §1a), so the keys are the ones the app plays there. */
const all: { where: string; lines: TtsDialogueLine[]; characterVoices?: boolean }[] = [];
for (const u of bundle.units) {
  const start = all.length;
  dialogues(u.checkpoint, all, `${u.id}.checkpoint`);
  for (const l of Object.values(u.lessonsData ?? {})) dialogues(l.exercises, all, l.id);
  for (const d of all.slice(start)) d.characterVoices = !!u.characterVoices;
}
const optsOf = (d: { characterVoices?: boolean }) => ({ characterVoices: d.characterVoices });

describe("dialogue audio of the real course", () => {
  // A sanity bound only. The fourteen stories that used to be dialogues are `story` exercises now (ADR 0014); 34 remain (checkpoints and role-plays).
  it("finds dialogues", () => expect(all.length).toBeGreaterThan(25));

  it("every dialogue line resolves to a bundled clip, for both learner genders", () => {
    const missing: string[] = [];
    for (const d of all)
      for (const g of ["m", "f"] as const)
        dialogueClips(d.lines, genderOf, g, optsOf(d)).forEach((c, i) => {
          if (c.ttsText.trim() && !existsSync(resolve(mp3Dir, `${c.key}.mp3`))) missing.push(`${d.where} line ${i} (${g})`);
        });
    expect(missing).toEqual([]);
    // every line of every dialogue twice: about 7 s on Ben's PC under a full turbo run, past vitest's 5 s default
  }, 30_000);

  it("a male character is always heard with one voice inside a dialogue", () => {
    const bad: string[] = [];
    for (const d of all)
      for (const g of ["m", "f"] as const) {
        const voices = new Map<string, Set<string>>();
        dialogueClips(d.lines, genderOf, g, optsOf(d)).forEach((c, i) => {
          const sp = d.lines[i]!.speaker;
          if (genderOf(sp) !== "m") return;
          // the generator speaks any male clip containing ج with Rami
          const heard = c.voice === "ar-JO-TaimNeural" && c.ttsText.includes("ج") ? "ar-LB-RamiNeural" : c.voice;
          (voices.get(sp) ?? voices.set(sp, new Set()).get(sp)!).add(heard);
        });
        for (const [sp, v] of voices) if (v.size > 1) bad.push(`${d.where} ${sp} (${g}): ${[...v].join(" + ")}`);
      }
    expect(bad).toEqual([]);
  });
});

describe("story audio of the real course (ADR 0014)", () => {
  type StoryLine = TtsDialogueLine & { check?: { kind: string; distractors?: TtsDialogueLine["text"][] } };
  const stories: { where: string; lines: StoryLine[]; characterVoices?: boolean }[] = [];
  for (const u of bundle.units)
    for (const l of Object.values(u.lessonsData ?? {}))
      l.exercises.forEach((e, i) => {
        if (e.kind === "story") stories.push({ where: `${l.id}#${i}`, lines: e.lines as unknown as StoryLine[], characterVoices: !!u.characterVoices });
      });
  const manifestKeys = new Set(
    (JSON.parse(readFileSync(resolve(__dirname, "../../tts-azure/manifest.json"), "utf8")) as { key: string }[]).map((r) => r.key),
  );

  it("lists every story line and every reply distractor in the audio manifest (run pnpm tts:manifest after editing a story)", () => {
    const missing: string[] = [];
    for (const st of stories)
      for (const g of ["m", "f"] as const) {
        storyClips(st.lines, genderOf, g, optsOf(st)).forEach((c, i) => {
          if (c.ttsText.trim() && !manifestKeys.has(c.key)) missing.push(`${st.where} line ${i} (${g})`);
        });
        st.lines.forEach((l, i) => {
          if (l.check?.kind !== "reply") return;
          l.check.distractors?.forEach((d, j) => {
            const c = storyTextClip(st.lines, l.speaker, d, genderOf, g, optsOf(st));
            if (c.ttsText.trim() && !manifestKeys.has(c.key)) missing.push(`${st.where} line ${i} distractor ${j} (${g})`);
          });
        });
      }
    expect(missing).toEqual([]);
  });
});
