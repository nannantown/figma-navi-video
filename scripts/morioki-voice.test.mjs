import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { moriokiSpeech, speedScaleFor } from "./morioki-voice.mjs";
import { voiceScenes } from "./reel.mjs";

const here = dirname(fileURLToPath(import.meta.url));
function fixture(t, failing = false) {
  const root = mkdtempSync(join(tmpdir(), "ai-ground-morioki-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ["scripts", "output", "data"]) mkdirSync(join(root, dir));
  for (const file of ["generate-audio.mjs", "morioki-voice.mjs", "tts-reading.mjs"]) copyFileSync(join(here, file), join(root, "scripts", file));
  writeFileSync(join(root, "data/tts-readings.json"), JSON.stringify({ Claude: "クロード" }));
  writeFileSync(join(root, "output/input.json"), JSON.stringify({ openingNarration: "Claudeで確認。", tools: [{ narration: "頼み方を確認。" }], endingNarration: "おしまい。" }));
  // If an old-voice path is accidentally restored, it succeeds and makes the failure test red.
  writeFileSync(join(root, "scripts/edge-tts.mjs"), 'export async function synthesizeOnce() { return { audio: Buffer.alloc(6000), words: [] }; }');
  writeFileSync(join(root, "scripts/aivis-tts.mjs"), `export async function synthesizeOnce(text, opts) {
    if (opts.speakerName !== "morioki" || opts.styleName !== "ノーマル" || opts.speedScale !== 1.4 || !Number.isFinite(opts.deadline)) throw new Error("incorrect voice or speed");
    ${failing ? 'throw new Error("engine unavailable");' : 'return { audio: Buffer.alloc(6000), words: [{ offset: 0, duration: 1, text }] };'}
  }`);
  for (const file of ["audio-durations.json", "subtitles.json"]) writeFileSync(join(root, "output", file), "stale");
  return { root, run: (env = {}, args = []) => spawnSync(process.execPath, [join(root, "scripts/generate-audio.mjs"), `--data=${join(root, "output/input.json")}`, "--rate=+40%", ...args], {
    env: { ...process.env, TTS_VOICE: "morioki", AIVIS_READY: "success", ...env }, encoding: "utf-8", timeout: 10_000,
  }) };
}

test("cards CLI: a morioki failure cannot become a successful old-voice render or keep stale success", (t) => {
  const f = fixture(t, true);
  const result = f.run();
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /engine unavailable/);
  assert.doesNotMatch(result.stdout, /Nanami|Keita|前の声/);
  for (const file of ["audio-durations.json", "subtitles.json"]) assert.equal(existsSync(join(f.root, "output", file)), false);
});

test("cards CLI rejects readiness failure and obsolete voice overrides before writing success", (t) => {
  for (const [env, args] of [[{ AIVIS_READY: "failure" }, []], [{ TTS_VOICE: "edge" }, []], [{}, ["--voice=keita"]]]) {
    const f = fixture(t);
    const result = f.run(env, args);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.equal(existsSync(join(f.root, "output/audio-durations.json")), false);
  }
});

test("cards CLI uses morioki speedScale and preserves reading fixes plus original subtitle spelling", (t) => {
  const f = fixture(t);
  const result = f.run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(f.root, "output/audio-durations.json"))), { opening: 1, "tool-1": 1, ending: 1 });
  const subtitles = JSON.parse(readFileSync(join(f.root, "output/subtitles.json")));
  assert.equal(subtitles.opening.text, "Claudeで確認。");
  assert.equal(subtitles.opening.words[0].text, "Claudeで確認。");
});

test("both looks keep their speed ladders in Aivis units, and an expired total deadline never synthesizes", async () => {
  assert.deepEqual(["+12%", "+20%", "+28%", "+30%", "+40%", "+50%"].map(speedScaleFor), [1.12, 1.2, 1.28, 1.3, 1.4, 1.5]);
  assert.throws(() => speedScaleFor("fast"), /Invalid narration rate/);
  await assert.rejects(moriokiSpeech("声", { rate: "+12%", deadline: Date.now() - 1, synthesize: () => { throw new Error("must not synthesize"); } }), /out of time/);
});

test("reel production wrapper uses morioki for every scene, keeps second-based timings, and never substitutes a voice", async (t) => {
  const f = fixture(t);
  const scenes = [{ kind: "step", narration: "ステップ1。Claudeで確認。" }];
  const out = await voiceScenes(scenes, { root: f.root, rate: "+12%", attempts: 1,
    synthesize: async (text, opts) => {
      assert.equal(opts.speakerName, "morioki");
      assert.equal(opts.styleName, "ノーマル");
      assert.equal(opts.speedScale, 1.12);
      assert.ok(Number.isFinite(opts.deadline));
      return { audio: Buffer.alloc(12000), words: [{ text, offset: 0.1, duration: 1.7 }] };
    },
  });
  assert.equal(out[0].duration, 2.45);
  assert.equal(out[0].words[0].offset, 0.1);
  assert.equal(out[0].words[0].duration, 1.7);
  assert.equal(out[0].words[0].text, scenes[0].narration);
  await assert.rejects(voiceScenes(scenes, { root: f.root, rate: "+12%", attempts: 1, synthesize: async () => { throw new Error("engine unavailable"); } }), /engine unavailable/);
});
