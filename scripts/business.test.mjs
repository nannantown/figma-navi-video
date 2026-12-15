import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { BUSINESS_GENRE, BUSINESS_SERIES, validateBusinessEpisode, validateBusinessLedger, selectBusinessEpisode, unusedBusinessStock, businessFingerprint, businessNarrationHash, toBusinessVideoData, assertBusinessPostIdentity, buildBusinessCaptions } from "./business.mjs";
import { voiceBusiness, BUSINESS_MAX_FRAMES } from "./business-audio.mjs";
import { buildPostEntry } from "./record-upload.mjs";
import { mergeVideoEntry, upsertVideo } from "./history.mjs";
import { businessRecoveryDate } from "./assert-data-date.mjs";
import { deliverJev, readMainHistory, REPO } from "./deliver-jev.mjs";
import { businessWindow, renderBusinessPdca } from "./business-pdca.mjs";

const root = new URL("../", import.meta.url).pathname;
const stock = JSON.parse(readFileSync(new URL("../data/business-stock.json", import.meta.url), "utf8"));
const clone = (v) => structuredClone(v);
const today = "2026-12-07", yesterday = "2026-12-06";
// Stock may be reviewed after the fixture date; validate it as of its latest checkedOn.
const stockToday = stock.episodes.reduce((latest, e) => e.editorialReview.checkedOn > latest ? e.editorialReview.checkedOn : latest, today);
const episode = () => ({ ...clone(stock.episodes[0]), date: today });
const posted = (e, extra = {}) => ({ date: e.date, genre: BUSINESS_GENRE, videoId: "known-youtube", business: toBusinessVideoData(e, { fallback: true }).business, ...extra });

test("only reviewed business stock passes the separate content contract", () => {
  assert.ok(stock.episodes.length >= 10);
  for (const e of stock.episodes) assert.deepEqual(validateBusinessEpisode(e, { today: stockToday, requireDate: false }), [], e.id);
  assert.equal(new Set(stock.episodes.map((e) => e.id)).size, stock.episodes.length);
  assert.equal(new Set(stock.episodes.map((e) => e.topic_key)).size, stock.episodes.length);
});

for (const [name, change, pattern] of [
  ["unreviewed candidate", (e) => e.editorialReview.status = "candidate", /editorial source review/],
  ["ambiguous proposal readiness", (e) => e.publicationReady = false, /normalized out/],
  ["missing English expansion", (e) => e.englishNames = [], /englishNames/],
  ["missing classification axis", (e) => e.classificationAxis = "", /classificationAxis/],
  ["unchecked source", (e) => e.references[0].checkedOn = "2099-01-01", /checkedOn/],
  ["bad quiz answer", (e) => e.applicationQuiz.correctIndex = 20, /applicationQuiz/],
  ["guessed diagram", (e) => e.scenes[0].diagramKind = "guess", /diagramKind/],
  ["dangling relation", (e) => e.scenes[0].diagramEdges = [{ from: 0, to: 20 }], /diagramEdges/],
]) test(`business refuses ${name}`, () => {
  const e = episode(); change(e); assert.match(validateBusinessEpisode(e, { today }).join("\n"), pattern);
});

test("unpublished ledger copy does not consume the first stock lesson", () => {
  const e = { ...episode(), date: yesterday };
  assert.equal(unusedBusinessStock(stock, { episodes: [e] }, { videos: [] }, today)[0].id, e.id);
  const selected = selectBusinessEpisode({ episodes: [e] }, stock, { videos: [] }, { today });
  assert.equal(selected.episode.id, e.id);
  assert.equal(selected.episode.date, today);
  assert.equal(selected.fallback, true);
});

test("the user-selected first lesson wins over a valid later topic before launch", () => {
  const required = { ...stock, requiredFirstId: stock.episodes[0].id };
  const later = { ...clone(stock.episodes[1]), date: today };
  const result = selectBusinessEpisode({ episodes: [later] }, required, { videos: [] }, { today });
  assert.equal(result.episode.id, stock.episodes[0].id);
  assert.equal(result.fallback, true);
});

test("ID, topic and narration are independent duplicate guards", () => {
  const old = { ...episode(), date: yesterday }, history = { videos: [posted(old)] };
  const sameId = { ...episode(), topic_key: "a-new-key" };
  const sameKey = { ...episode(), id: "a-new-id" };
  const sameBody = { ...episode(), id: "a-new-id", topic_key: "a-new-key" };
  for (const e of [sameId, sameKey, sameBody]) assert.equal(unusedBusinessStock({ episodes: [e] }, { episodes: [] }, history, today).length, 0);
  assert.match(validateBusinessLedger({ episodes: [sameBody] }, { today, date: today, history }).errors.join("\n"), /already posted/);
});

test("a malformed submitted day fails instead of hiding it with a stock post", () => {
  const e = episode(); e.references = [];
  assert.throws(() => selectBusinessEpisode({ episodes: [e] }, stock, { videos: [] }, { today }), /references/);
});

test("recovery keeps the exact already-published stock, even after routine copy arrives", () => {
  const e = episode(), history = { videos: [posted(e)] };
  const other = { ...clone(stock.episodes[1]), date: today };
  assert.equal(selectBusinessEpisode({ episodes: [other] }, stock, history, { today }).episode.id, e.id);
  assert.equal(businessRecoveryDate("20261207", { file: { episodes: [other] }, stock, history, today }), today);
  assert.throws(() => businessRecoveryDate("20261206", { file: { episodes: [other] }, stock, history, today }), /today-only/);
  assert.throws(() => businessRecoveryDate("20261207", { file: { episodes: [] }, stock, history: { videos: [] }, today }), /identity is unknown/);
});

test("a format switch waits for the next date when either old platform already posted", () => {
  for (const old of [{ videoId: "old-yt" }, { instagram: { mediaId: "old-ig" } }]) {
    const history = { videos: [{ date: today, genre: "ai-lesson", ...old }] };
    assert.throws(() => selectBusinessEpisode({ episodes: [] }, stock, history, { today }), /different format already aired/);
    assert.throws(() => assertBusinessPostIdentity(toBusinessVideoData(episode()), { history, date: today }), /different content already aired/);
  }
});

test("live receipt identity closes the stale-checkout / missing-history race", () => {
  const data = toBusinessVideoData(episode());
  for (const saved of [undefined, { meta: { mode: "jev" } }, toBusinessVideoData({ ...clone(stock.episodes[1]), date: today })]) {
    const receipts = { instagram: { status: "succeeded", context: saved ? { "trending-data.json": saved } : undefined } };
    assert.throws(() => assertBusinessPostIdentity(data, { history: { videos: [] }, receipts, date: today }), /receipt belongs/);
  }
  assert.doesNotThrow(() => assertBusinessPostIdentity(data, { history: { videos: [posted(episode())] }, receipts: { youtube: { status: "succeeded", context: { "trending-data.json": data } } }, date: today }));
  const changed = clone(data); changed.episode.scenes[0].narration += "別の内容。";
  assert.throws(() => assertBusinessPostIdentity(changed, { history: { videos: [] }, date: today }), /identity is invalid/);
  assert.throws(() => assertBusinessPostIdentity(data, { history: null, date: today }), /history is unavailable/);
  assert.throws(() => selectBusinessEpisode({ episodes: [] }, stock, null, { today }), /history is unavailable/);
  const yesterdayPost = posted({ ...episode(), date: yesterday });
  assert.throws(() => assertBusinessPostIdentity(data, { history: { videos: [yesterdayPost] }, date: today }), /already aired on/);
});

test("the real post-sns CLI stops a format switch before release creation or either uploader", () => {
  const dir = mkdtempSync(join(tmpdir(), "business-post-boundary-"));
  try {
    cpSync(join(root, "scripts"), join(dir, "scripts"), { recursive: true, filter: (p) => !p.endsWith(".test.mjs") });
    mkdirSync(join(dir, "output")); mkdirSync(join(dir, "bin")); mkdirSync(join(dir, "data"));
    const data = toBusinessVideoData(episode());
    writeFileSync(join(dir, "output/trending-data.json"), JSON.stringify(data));
    writeFileSync(join(dir, "output/aitools-20261207.mp4"), "mock-video");
    const callsPath = join(dir, "calls.jsonl");
    const mock = `#!${process.execPath}\nconst fs=require('node:fs');const a=process.argv.slice(2);fs.appendFileSync(${JSON.stringify(callsPath)},JSON.stringify(a)+'\\n');if(a[0]==='api'){const h=JSON.parse(fs.readFileSync(${JSON.stringify(join(dir, "history.json"))},'utf8'));console.log(JSON.stringify({encoding:'base64',content:Buffer.from(JSON.stringify(h)).toString('base64')}));}else if(a[0]==='release'&&a[1]==='view'){console.error('release not found');process.exitCode=1;}else{throw new Error('MUTATION MUST NOT BE REACHED');}\n`;
    writeFileSync(join(dir, "bin/gh"), mock); chmodSync(join(dir, "bin/gh"), 0o755);
    for (const prior of [{ date: today, genre: "ai-lesson", videoId: "old-video" }, { date: today, genre: "ai-lesson", instagram: { mediaId: "old-ig" } }, posted({ ...episode(), date: yesterday })]) {
      writeFileSync(join(dir, "data/performance-history.json"), JSON.stringify({ videos: [prior] }));
      writeFileSync(callsPath, "");
      const run = spawnSync(process.execPath, [join(dir, "scripts/post-sns.mjs"), "--video=output/aitools-20261207.mp4"], { env: { PATH: `${join(dir, "bin")}:${process.env.PATH}`, GITHUB_REPOSITORY: REPO, GH_TOKEN: "fake-test-token", GITHUB_TOKEN: "fake-test-token" }, encoding: "utf8" });
      assert.notEqual(run.status, 0); assert.match(run.stderr, /different content already aired|business content already aired/);
      const calls = readFileSync(callsPath, "utf8").trim().split("\n").map(JSON.parse);
      assert.ok(calls.every((a) => a[0] === "api" || (a[0] === "release" && a[1] === "view")));
      assert.doesNotMatch(run.stdout, /Generating Captions|YouTube Shorts Upload|Instagram Reels Upload|Creating GitHub Release/);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("recording a retry cannot relabel old IDs or lose existing metrics", () => {
  const old = { date: today, videoId: "old-video", genre: "ai-lesson", trial: 4, title: "old title", jev: { topicKey: "old-key" }, stats: { views: 42, updatedAt: "known" }, instagram: null };
  const next = buildPostEntry({ date: today, uploadResult: { videoId: "old-video" }, igResult: { mediaId: "new-ig" }, trendingData: toBusinessVideoData(episode()), captions: buildBusinessCaptions(toBusinessVideoData(episode()), { today }), render: { seconds: 50, look: "business", coverOffsetMs: 1500 } });
  const merged = mergeVideoEntry(old, next);
  assert.equal(merged.genre, "ai-lesson"); assert.equal(merged.trial, 4);
  assert.equal(merged.business, undefined); assert.deepEqual(merged.jev, old.jev);
  assert.equal(merged.stats.views, 42); assert.equal(merged.instagram.mediaId, "new-ig");
});

test("every live business identity survives 90 days, including routine-ledger posts", () => {
  for (const fallback of [false, true]) {
    const e = { ...episode(), date: "2026-01-01" };
    const old = posted(e, { business: toBusinessVideoData(e, { fallback }).business });
    const result = upsertVideo({ videos: [old] }, { date: today, videoId: "other" }, { now: new Date("2026-12-07T00:00:00Z") });
    assert.ok(result.videos.some((v) => v.business?.id === old.business.id));
    assert.ok(!unusedBusinessStock(stock, { episodes: [e] }, result, today).some((v) => v.id === old.business.id));
  }
});

test("a posted ledger episode is immutable by fingerprint, not just key", () => {
  const old = { ...episode(), date: yesterday }, entry = posted(old, { business: toBusinessVideoData(old, { fallback: false }).business });
  const altered = clone(old); altered.scenes[0].narration += "勝手に変更。";
  const next = { ...clone(stock.episodes[1]), date: today };
  assert.match(validateBusinessLedger({ episodes: [altered, next] }, { today, date: today, history: { videos: [entry] } }).errors.join("\n"), /must not be removed, re-keyed or rewritten/);
});

test("business captions preserve the English names, quiz and checked evidence on both platforms", () => {
  const data = toBusinessVideoData(episode()), c = buildBusinessCaptions(data, { today });
  assert.equal(c.youtube.description, c.instagram);
  assert.ok(c.youtube.title.length <= 100); assert.ok(Buffer.byteLength(c.youtube.description) <= 5000);
  for (const name of data.episode.englishNames) assert.ok(c.instagram.includes(name.text));
  assert.ok(c.instagram.includes(data.episode.applicationQuiz.explanation));
  assert.ok(c.instagram.includes(data.episode.references[0].url));
  assert.equal(c.youtube.categoryId, "27"); assert.doesNotMatch(c.instagram, /#AIツール|Product Hunt/);
});

test("every active lesson has platform-safe captions and explicit non-proposal source gating", () => {
  for (const raw of stock.episodes) {
    assert.equal(raw.editorialReview.status, "reviewed");
    assert.equal(Object.hasOwn(raw, "publicationReady"), false);
    assert.equal(Object.hasOwn(raw, "status"), false);
    const e = { ...raw, date: stockToday };
    const c = buildBusinessCaptions(toBusinessVideoData(e), { today: stockToday });
    assert.ok(c.youtube.title.length <= 100, e.id);
    assert.ok(Buffer.byteLength(c.youtube.description) <= 5000, e.id);
    assert.ok([...c.instagram].length <= 2200, e.id);
    assert.doesNotMatch(c.instagram, /自分の事業に当てはめ/);
  }
});

test("business PDCA excludes old AI and separates missing metrics from zero", () => {
  const history = { videos: [{ ...posted({ ...episode(), date: yesterday }), stats: { views: 0, updatedAt: "known" }, instagram: { mediaId: "ig", views: 0, saved: 0, shares: null } }, { date: yesterday, genre: "ai-lesson", videoId: "other", stats: { views: 5000, updatedAt: "known" }, instagram: { views: 9000, saved: 100 } }] };
  const w = businessWindow(history, { today, days: 14 });
  assert.equal(w.posts, 1); assert.equal(w.ig.median, 0); assert.equal(w.ig.saved, 0); assert.equal(w.ig.shares, null); assert.equal(w.yt.median, 0);
  const md = renderBusinessPdca(history, { today });
  assert.match(md, /試行 #6/); assert.match(md, /72時間/); assert.doesNotMatch(md, /配信死亡|新作AIツール|5000|9000/);
  assert.match(renderBusinessPdca({ videos: [] }, { today }), /未開始/);
});

test("automatic content delivery validates only the business ledger with exact SHA and files", () => {
  const e = { ...episode(), date: yesterday }, expected = { schemaVersion: 1, episodes: [e] }, head = "a".repeat(40);
  const info = { state: "open", merged: false, mergeable: true, changed_files: 1, head: { sha: head, ref: `routine-content-${yesterday}`, repo: { full_name: REPO } }, base: { ref: "main", repo: { full_name: REPO } } };
  let files = [{ filename: BUSINESS_SERIES.episodesPath }];
  const run = (args) => { assert.deepEqual(args.slice(-2), ["--method", "GET"]); if (args[1].endsWith("/files?per_page=100")) return JSON.stringify(files); if (args[1].includes("/contents/")) return JSON.stringify({ encoding: "base64", content: Buffer.from(JSON.stringify({ schemaVersion: 1, episodes: [] })).toString("base64") }); return JSON.stringify(info); };
  const options = { expected, history: { videos: [] }, pr: 1, head, prepare: true, series: BUSINESS_SERIES, validate: validateBusinessLedger, run, now: () => new Date(`${yesterday}T00:00:00Z`), log: () => {} };
  assert.equal(deliverJev(options).readyForReview, true);
  files = [{ filename: BUSINESS_SERIES.episodesPath }, { filename: "docs/strategy.md" }]; info.changed_files = 2;
  assert.throws(() => deliverJev(options), /must change only/);
});

test("valid JSON with missing publication history cannot authorize automatic delivery", () => {
  for (const value of [null, {}, { videos: null }, []]) {
    const run = () => JSON.stringify({ encoding: "base64", content: Buffer.from(JSON.stringify(value)).toString("base64") });
    assert.throws(() => readMainHistory({ run }), /history must be an object with a videos array/);
  }
  const run = () => JSON.stringify({ encoding: "base64", content: Buffer.from(JSON.stringify({ videos: [] })).toString("base64") });
  assert.deepEqual(readMainHistory({ run }), { videos: [] });
});

test("measured morioki scenes include all narration and fail cleanly on voice or length errors", async () => {
  const dir = mkdtempSync(join(tmpdir(), "business-voice-test-"));
  const synthesize = async (s) => ({ audio: Buffer.from("mock-mp3"), words: [{ text: s, offset: 0, duration: 0.5 }] });
  try {
    const result = await voiceBusiness(episode(), { root: dir, synthesize, measure: () => 1, rates: ["+15%"] });
    assert.equal(result.scenes.length, episode().scenes.length);
    assert.ok(result.durationInFrames <= BUSINESS_MAX_FRAMES);
    assert.ok(result.scenes.every((s) => s.audioPath && s.words.length));
    await assert.rejects(voiceBusiness(episode(), { root: dir, synthesize, measure: () => 20, rates: ["+15%"] }), /exceeds/);
    assert.equal(existsSync(join(dir, "public/audio/business")), false);
    await assert.rejects(voiceBusiness(episode(), { root: dir, synthesize: async () => { throw new Error("engine unavailable"); }, measure: () => 1, deadline: Date.now() + 10 }), /morioki narration failed/);
    assert.equal(existsSync(join(dir, "public/audio/business")), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("production refuses sample override while CLI verification renders only its sample data", () => {
  const dir = mkdtempSync(join(tmpdir(), "business-cli-test-"));
  try {
    cpSync(join(root, "scripts"), join(dir, "scripts"), { recursive: true, filter: (p) => !p.endsWith(".test.mjs") });
    mkdirSync(join(dir, "data/samples"), { recursive: true });
    writeFileSync(join(dir, "data/content-format.json"), JSON.stringify({ format: "business" }));
    writeFileSync(join(dir, "data/business-stock.json"), JSON.stringify(stock));
    writeFileSync(join(dir, "data/business-episodes.json"), JSON.stringify({ episodes: [] }));
    writeFileSync(join(dir, "data/samples/business.json"), JSON.stringify({ episodes: [episode()] }));
    const env = { ...process.env, BUSINESS_EPISODES_PATH: "data/samples/business.json", SNS_POST_ENABLED: "false", DRY_RUN: "", ALLOW_STALE_DATE: "" };
    const live = spawnSync(process.execPath, [join(dir, "scripts/generate-data.mjs")], { env, encoding: "utf8" });
    assert.notEqual(live.status, 0); assert.match(live.stderr, /verification-only/);
    const dry = spawnSync(process.execPath, [join(dir, "scripts/generate-data.mjs")], { env: { ...env, DRY_RUN: "1", ALLOW_STALE_DATE: "1" }, encoding: "utf8" });
    assert.equal(dry.status, 0, dry.stderr);
    const data = JSON.parse(readFileSync(join(dir, "output/trending-data.json"), "utf8"));
    assert.equal(data.meta.mode, "business"); assert.equal(data.episode.id, stock.episodes[0].id);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
