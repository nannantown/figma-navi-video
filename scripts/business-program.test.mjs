import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUSINESS_PROGRAM, BUSINESS_PROGRAM_VERSION, programExtraFrames } from "../src/business-program.mjs";
import { voiceBusinessProgram, businessCoverCue, BUSINESS_MAX_FRAMES } from "./business-audio.mjs";
import { assertBusinessPostIdentity, businessFingerprint, businessPresentation, toBusinessVideoData, selectBusinessEpisode, validateBusinessEpisode } from "./business.mjs";
import { mergeVideoEntry } from "./history.mjs";
import { buildPostEntry } from "./record-upload.mjs";
import { clearLocalResults, restoreResults, withReceipts } from "./posting-receipts.mjs";
import { postedOn, postPlan } from "./posted-guard.mjs";

const stock = JSON.parse(readFileSync(new URL("../data/business-stock.json", import.meta.url), "utf8"));
const clone = (v) => structuredClone(v);
const today = "2026-12-07";
const episode = () => ({ ...clone(stock.episodes[0]), date: today });
const program = () => ({ ...businessPresentation(), intro: clone(BUSINESS_PROGRAM.intro), outro: { narration: BUSINESS_PROGRAM.outro.narration, lines: [...BUSINESS_PROGRAM.outro.lines], actions: [...BUSINESS_PROGRAM.outro.actions], frames: 197, durationSeconds: 6.0865, audioPath: null, words: [] } });
const history = (data) => ({ videos: [{ date: today, genre: "business-education", videoId: "known-video", coverOffsetMs: data.programSpec ? 3500 : 1500, business: data.business }] });

test("one canonical presentation has a silent two-second opener and a versioned full closing", () => {
  assert.equal(BUSINESS_PROGRAM_VERSION, "business-program-v2-speech-paced");
  assert.equal(BUSINESS_PROGRAM.intro.frames, 60);
  assert.deepEqual(BUSINESS_PROGRAM.intro.lines, ["英語と図で学ぶ", "ビジネスの基礎"]);
  assert.equal(Object.hasOwn(BUSINESS_PROGRAM.intro, "narration"), false);
  assert.match(BUSINESS_PROGRAM.outro.narration, /^このチャンネルでは、/);
  assert.equal(BUSINESS_PROGRAM.outro.rate, "+15%");
  assert.equal(programExtraFrames(program()), 257);
  assert.equal(programExtraFrames(undefined), 0);
  assert.match(businessPresentation().hash, /^[a-f0-9]{64}$/);
  const changed = clone(BUSINESS_PROGRAM); changed.outro.narration += "次も。";
  assert.notEqual(businessPresentation(changed).hash, businessPresentation().hash);
  const otherTiming = clone(BUSINESS_PROGRAM); otherTiming.bodyTiming.tailSeconds = 0.2;
  assert.notEqual(businessPresentation(otherTiming).hash, businessPresentation().hash);
});

test("new lesson panels finish with their full audio instead of a silent seven-second hold", async () => {
  const root = mkdtempSync(join(tmpdir(), "program-paced-"));
  const ep = episode();
  const synthesize = async (text) => ({ audio: Buffer.from("mock-mp3"), words: [{ text, offset: 0, duration: 0.5 }] });
  const measure = (path) => path.includes("business-program") ? 6 : path.endsWith("english.mp3") ? 2.9 : 1;
  try {
    const out = await voiceBusinessProgram(ep, { root, synthesize, measure });
    for (const scene of out.scenes) {
      assert.ok(scene.frames / 30 >= scene.durationSeconds, "never cut a spoken ending");
      assert.ok(scene.frames / 30 - scene.durationSeconds <= 0.12 + 1 / 30, "no fixed reading-only silence");
    }
    assert.equal(out.scenes.find((s) => s.id === "english").frames, 91);
    const legacy = await voiceBusinessProgram(ep, { root, synthesize, measure, programSpec: null });
    assert.equal(legacy.scenes.find((s) => s.id === "english").frames, 210);
    assert.ok(legacy.scenes.every((s) => s.frames >= 90));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("program timing never truncates the measured narration or changes the 60-frame opener", () => {
  for (const change of [(p) => p.intro.frames = 59, (p) => p.outro.frames = 100, (p) => p.outro.durationSeconds = NaN]) {
    const p = program(); change(p); assert.throws(() => programExtraFrames(p), /timing/);
  }
});

test("the shared channel closing cannot be inserted into a source lesson", () => {
  const ep = episode(); ep.scenes.at(-1).narration = BUSINESS_PROGRAM.outro.narration;
  assert.match(validateBusinessEpisode(ep, { today }).join("\n"), /belongs in the program/);
});

test("closing is voiced once at 1.15 while only the body retries within its reserved budget", async () => {
  const root = mkdtempSync(join(tmpdir(), "program-voice-"));
  const ep = episode(), original = JSON.stringify(ep), calls = [];
  let speed = 1.15;
  const synthesize = async (text, options) => { speed = options.speedScale; calls.push({ text, speed }); return { audio: Buffer.from("mock-mp3"), words: [{ text, offset: 0, duration: 0.5 }] }; };
  const measure = (path) => path.includes("business-program") ? 6 : speed < 1.2 ? 8 : 5.5;
  try {
    const out = await voiceBusinessProgram(ep, { root, synthesize, measure });
    assert.equal(calls[0].speed, 1.15);
    assert.equal(calls.length, 1 + ep.scenes.length * 2);
    assert.equal(out.rate, "+25%");
    assert.equal(out.scenes.length, ep.scenes.length);
    assert.equal(out.scenes[0].from, 0);
    assert.equal(out.durationInFrames, out.scenes.reduce((n, s) => n + s.frames, 0) + programExtraFrames(out.program));
    assert.ok(out.durationInFrames <= BUSINESS_MAX_FRAMES);
    assert.ok(out.program.outro.audioPath.endsWith("/outro.mp3"));
    assert.equal(JSON.stringify(ep), original);
    assert.equal(businessFingerprint(ep), businessFingerprint(episode()));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a closing voice failure stops before body generation and clears stale program audio", async () => {
  const root = mkdtempSync(join(tmpdir(), "program-failed-"));
  try {
    await assert.rejects(voiceBusinessProgram(episode(), { root, deadline: Date.now() + 5, synthesize: async () => { throw new Error("no morioki"); }, measure: () => 1 }), /morioki narration failed/);
    assert.equal(existsSync(join(root, "public/audio/business-program")), false);
    assert.equal(existsSync(join(root, "public/audio/business")), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("legacy narration has no added closing and retains the original body-only timeline", async () => {
  const root = mkdtempSync(join(tmpdir(), "program-legacy-")); const calls = [];
  try {
    const out = await voiceBusinessProgram(episode(), { root, programSpec: null, synthesize: async (text) => { calls.push(text); return { audio: Buffer.from("mock-mp3"), words: [{ text, offset: 0, duration: 0.5 }] }; }, measure: () => 1 });
    assert.equal(out.program, undefined);
    assert.equal(calls.length, episode().scenes.length);
    assert.equal(programExtraFrames(out.program), 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("cover cue follows the opener while legacy and explicit operator offsets remain intact", () => {
  const scenes = [{ id: "hook", from: 0, frames: 200, durationSeconds: 6 }];
  assert.deepEqual(businessCoverCue({ scenes, program: program() }, { env: {} }), { frame: 105, offsetMs: 3500 });
  assert.deepEqual(businessCoverCue({ scenes }, { env: {} }), { frame: 45, offsetMs: 1500 });
  assert.deepEqual(businessCoverCue({ scenes, program: program() }, { env: { INSTAGRAM_THUMB_OFFSET_MS: "0" } }), { frame: 0, offsetMs: 0 });
  assert.throws(() => businessCoverCue({ scenes }, { env: { INSTAGRAM_THUMB_OFFSET_MS: "99999" } }), /within/);
  assert.throws(() => businessCoverCue({ scenes }, { env: { INSTAGRAM_THUMB_OFFSET_MS: "NaN" } }), /within/);
});

test("presentation version/hash prevents either platform from receiving different shared narration", () => {
  const data = toBusinessVideoData(episode()), legacy = toBusinessVideoData(episode(), { programSpec: null });
  assert.doesNotThrow(() => assertBusinessPostIdentity(data, { history: history(data), date: today }));
  assert.doesNotThrow(() => assertBusinessPostIdentity(legacy, { history: history(legacy), date: today }));
  assert.throws(() => assertBusinessPostIdentity(data, { history: history(legacy), date: today }), /different business presentation/);
  assert.throws(() => assertBusinessPostIdentity(legacy, { history: history(data), date: today }), /different business presentation/);
  const tampered = clone(data); tampered.programSpec.outro.narration += "別の文。";
  assert.throws(() => assertBusinessPostIdentity(tampered, { history: { videos: [] }, date: today }), /hash does not match/);
  assert.throws(() => assertBusinessPostIdentity(data, { history: { videos: [] }, receipts: { instagram: { status: "succeeded", context: { "trending-data.json": legacy } } }, date: today }), /another business presentation/);
});

test("an Instagram-only success cannot receive a differently covered YouTube rerender", () => {
  const original = toBusinessVideoData(episode());
  original.render = { look: "business", seconds: 56.77, coverOffsetMs: 3500 };
  const incoming = clone(original); incoming.render.coverOffsetMs = 0;
  const known = { videos: [{ date: today, genre: "business-education", instagram: { mediaId: "known-ig" }, coverOffsetMs: 3500, business: original.business }] };
  assert.throws(() => assertBusinessPostIdentity(incoming, { history: known, date: today }), /cover cue differs/);
  assert.throws(() => assertBusinessPostIdentity(incoming, { history: { videos: [] }, receipts: { instagram: { status: "succeeded", result: { mediaId: "known-ig" }, context: { "trending-data.json": original } } }, date: today }), /cover cue differs/);
  assert.doesNotThrow(() => assertBusinessPostIdentity(original, { history: known, date: today }));
  // Legacy archived data may lack a measured cue; do not invent one to compare.
  delete incoming.render;
  assert.doesNotThrow(() => assertBusinessPostIdentity(incoming, { history: known, date: today }));
});

test("a known YouTube success skips uploads and restores its original cue despite a new offset zero", () => {
  const original = toBusinessVideoData(episode());
  original.render = { look: "business", seconds: 56.77, coverOffsetMs: 3500 };
  const incoming = clone(original); incoming.render.coverOffsetMs = 0;
  const yt = { status: "succeeded", result: { videoId: "known-video" }, context: { "trending-data.json": original } };
  const ig = { status: "succeeded", result: { mediaId: "known-ig" }, context: { "trending-data.json": original } };
  const igHistory = { videos: [{ ...history(original).videos[0], videoId: null, instagram: { mediaId: "known-ig" } }] };
  for (const [known, receipts] of [
    [history(original), { youtube: yt }],
    [{ videos: [] }, { youtube: yt }],
    [{ videos: [] }, { youtube: yt, instagram: ig }],
    [igHistory, { youtube: yt }],
    [history(original), { instagram: ig }],
  ]) {
    const root = mkdtempSync(join(tmpdir(), "program-recover-")), output = join(root, "output");
    try {
      mkdirSync(output);
      writeFileSync(join(output, "render.json"), JSON.stringify(incoming.render));
      writeFileSync(join(output, "trending-data.json"), JSON.stringify(incoming));
      clearLocalResults(root);
      assert.doesNotThrow(() => assertBusinessPostIdentity(incoming, { history: known, receipts, date: today }));
      const plan = postPlan(withReceipts(postedOn(known, today), receipts));
      assert.equal(plan.youtube, false); assert.equal(plan.instagram, false);
      restoreResults(root, receipts);
      assert.deepEqual(JSON.parse(readFileSync(join(output, "render.json"))), original.render);
      const entry = buildPostEntry({ date: today, uploadResult: { videoId: "known-video" }, trendingData: JSON.parse(readFileSync(join(output, "trending-data.json"))), render: JSON.parse(readFileSync(join(output, "render.json"))) });
      assert.equal(entry.coverOffsetMs, 3500);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }
});

test("legacy archived caption recovery never stamps on a new program or cover point", () => {
  const old = toBusinessVideoData(episode(), { programSpec: null });
  const h = history(old), selected = selectBusinessEpisode({ episodes: [] }, stock, h, { today });
  assert.equal(selected.programSpec, null);
  const rebuilt = toBusinessVideoData(selected.episode, selected);
  assert.equal(rebuilt.programSpec, undefined); assert.equal(rebuilt.business.presentation, undefined);
  const merged = mergeVideoEntry(h.videos[0], { ...h.videos[0], business: toBusinessVideoData(episode()).business, coverOffsetMs: 3500 });
  assert.equal(merged.coverOffsetMs, 1500); assert.equal(merged.business.presentation, undefined);
  const changed = clone(h); changed.videos[0].business.presentation = { version: "another-visual-version", hash: "a".repeat(64) };
  assert.throws(() => selectBusinessEpisode({ episodes: [] }, stock, changed, { today }), /presentation changed/);
});

test("a receipt-only recovery keeps the measured full program duration and topic cover cue", () => {
  const data = toBusinessVideoData(episode());
  data.render = { look: "business", seconds: 56.77, coverOffsetMs: 3500 };
  const entry = buildPostEntry({ date: today, uploadResult: { videoId: "known-video" }, igResult: null, trendingData: data, captions: null, audioDurations: { hook: 4 }, enriched: null });
  assert.equal(entry.durationSeconds, 57);
  assert.equal(entry.coverOffsetMs, 3500);
  assert.equal(entry.look, "business");
  assert.deepEqual(entry.business.presentation, businessPresentation());
  const explicit = buildPostEntry({ date: today, uploadResult: { videoId: "known-video" }, igResult: null, trendingData: data, captions: null, audioDurations: { hook: 4 }, enriched: null, render: { seconds: 57.2, look: "business", coverOffsetMs: 4000 } });
  assert.equal(explicit.coverOffsetMs, 4000);
  assert.equal(explicit.durationSeconds, 57);
});
