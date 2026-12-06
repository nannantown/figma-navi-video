import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { receiptStore, receiptName, publishOnce, restoreResults, assertKnownOrUnattempted, withReceipts, sourceDate, clearLocalResults } from "./posting-receipts.mjs";
import { buildPostEntry } from "./record-upload.mjs";

const DATE = "2026-12-02";
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "posting-receipts-"));
  mkdirSync(join(root, "output"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const releases = new Map();
  const calls = [];
  let unavailable = false;
  let staleViews = false;
  let failKind = null;
  const exec = (command, args) => {
    assert.equal(command, "gh");
    calls.push(args);
    assert.ok(!args.includes("--clobber"));
    if (unavailable) throw new Error("GitHub unavailable");
    const tag = args[2];
    if (!releases.has(tag)) releases.set(tag, new Map());
    const assets = releases.get(tag);
    if (args[1] === "view") return JSON.stringify({ assets: staleViews ? [] : [...assets.keys()].map((name) => ({ name })) });
    if (args[1] === "download") {
      const name = args[args.indexOf("-p") + 1];
      if (!assets.has(name)) throw new Error("asset missing");
      return assets.get(name);
    }
    if (args[1] === "upload") {
      const file = args[3];
      const name = basename(file);
      if (failKind && name.includes(failKind)) throw new Error("upload failed");
      if (assets.has(name)) throw new Error("asset already exists");
      assets.set(name, readFileSync(file, "utf-8"));
      return "";
    }
    throw new Error(`Unexpected gh command: ${args}`);
  };
  const store = (date = DATE) => receiptStore(root, date, { env: { GITHUB_REPOSITORY: "test/repo", GH_TOKEN: "fixture" }, exec });
  return { root, store, releases, calls,
    unavailable: (value) => { unavailable = value; }, staleViews: (value) => { staleViews = value; },
    fail: (value) => { failKind = value; },
    assets: (date = DATE) => releases.get(`v${date.replaceAll("-", "")}`),
  };
}
const options = (f, platform = "instagram", date = DATE) => ({ rootDir: f.root, date, platform, store: f.store(date) });
const rejected = () => Object.assign(new Error("container not ready"), { graphCode: 9007, graphSubcode: 2207027 });

test("known ID is durable before history: a new checkout restores results/context and publishes zero times", async (t) => {
  const f = fixture(t);
  writeFileSync(join(f.root, "output/trending-data.json"), JSON.stringify({ format: "brew-lesson", lesson: { episode: "original" } }));
  let published = 0;
  const publish = async () => { published++; return { videoId: "yt-known", videoUrl: "https://example.test/video" }; };
  await publishOnce({ ...options(f, "youtube"), publish });
  clearLocalResults(f.root);
  rmSync(join(f.root, "output/trending-data.json"));
  await publishOnce({ ...options(f, "youtube"), publish });
  assert.equal(published, 1);
  assert.equal(JSON.parse(readFileSync(join(f.root, "output/upload-result.json"))).videoId, "yt-known");
  assert.equal(JSON.parse(readFileSync(join(f.root, "output/trending-data.json"))).lesson.episode, "original");
  assert.deepEqual(withReceipts({ youtube: null, instagram: null }, f.store().read()), { youtube: "yt-known", instagram: null });
});

test("publish response loss stops that date, while a following date publishes normally", async (t) => {
  const f = fixture(t);
  let published = 0;
  await assert.rejects(publishOnce({ ...options(f), publish: async () => { published++; throw new Error("response lost"); } }), /response lost/);
  const state = f.store().read();
  assert.equal(state.instagram.status, "unknown");
  assert.throws(() => assertKnownOrUnattempted(state, DATE), /result unknown/);
  await assert.rejects(publishOnce({ ...options(f), publish: async () => { published++; return { mediaId: "duplicate" }; } }), /unknown/);
  await publishOnce({ ...options(f, "instagram", "2026-12-03"), publish: async () => { published++; return { mediaId: "next-day" }; } });
  assert.equal(published, 2);
});

test("failure before publication creates no claim and the existing Instagram retry stays allowed", async (t) => {
  const f = fixture(t);
  const prepare = async () => { throw new Error("processing failed"); };
  await assert.rejects(prepare(), /processing/);
  assert.equal(f.store().read().instagram.status, "not_started");
  await publishOnce({ ...options(f), publish: async () => ({ mediaId: "retry-ok" }) });
  assert.equal(f.store().read().instagram.result.mediaId, "retry-ok");
});

test("only Meta's verified not-ready rejection releases the exact attempt; an old rejection never releases a new unknown", async (t) => {
  const f = fixture(t);
  await assert.rejects(publishOnce({ ...options(f), publish: async () => { throw rejected(); } }), /not ready/);
  assert.equal(f.store().read().instagram.status, "rejected");
  await assert.rejects(publishOnce({ ...options(f), publish: async () => { throw new Error("timeout"); } }), /timeout/);
  assert.equal(f.store().read().instagram.status, "unknown");
  assert.equal(f.store().read().instagram.attempt, 2);
  await assert.rejects(publishOnce({ ...options(f), publish: async () => ({ mediaId: "duplicate" }) }), /unknown/);
});

test("an unresolved earlier claim and missing sequence numbers cannot be hidden by later rejection", async (t) => {
  const f = fixture(t);
  await assert.rejects(publishOnce({ ...options(f), publish: async () => { throw rejected(); } }));
  await assert.rejects(publishOnce({ ...options(f), publish: async () => { throw rejected(); } }));
  f.assets().delete(receiptName(DATE, "instagram", "publish-rejected", 1));
  assert.equal(f.store().read().instagram.status, "unknown");
  f.assets().delete(receiptName(DATE, "instagram", "publish-attempt", 1));
  assert.throws(() => f.store().read(), /sequence has a gap/);
});

test("a definite refusal can be followed by one successful retry", async (t) => {
  const f = fixture(t);
  await assert.rejects(publishOnce({ ...options(f), publish: async () => { throw rejected(); } }));
  await publishOnce({ ...options(f), publish: async () => ({ mediaId: "retry-known" }) });
  assert.equal(f.store().read().instagram.result.mediaId, "retry-known");
});

test("two stale checkouts compete for the same immutable claim and invoke publication once", async (t) => {
  const f = fixture(t);
  f.staleViews(true);
  let release;
  let calls = 0;
  const first = publishOnce({ ...options(f), publish: async () => { calls++; await new Promise((resolve) => { release = resolve; }); return { mediaId: "only-one" }; } });
  const second = publishOnce({ ...options(f), publish: async () => { calls++; return { mediaId: "duplicate" }; } });
  await assert.rejects(second, /already exists/);
  release();
  await first;
  assert.equal(calls, 1);
});

test("failed receipt write still leaves an immutable unknown claim after the upload", async (t) => {
  const f = fixture(t);
  f.fail("-result.json");
  await assert.rejects(publishOnce({ ...options(f), publish: async () => ({ mediaId: "known-local" }) }), /upload failed/);
  assert.equal(f.store().read().instagram.status, "unknown");
  assert.equal(JSON.parse(readFileSync(join(f.root, "output/instagram-result.json"))).mediaId, "known-local");
  assert.doesNotThrow(() => assertKnownOrUnattempted(f.store().read(), DATE, { instagram: "known-local" }), "a known ID on main can reconcile the unknown claim");
});

test("missing or corrupt IDs/dates cannot masquerade as a known publication", async (t) => {
  const f = fixture(t);
  await publishOnce({ ...options(f), publish: async () => ({ mediaId: "valid" }) });
  const name = receiptName(DATE, "instagram");
  const receipt = JSON.parse(f.assets().get(name));
  f.assets().set(name, JSON.stringify({ ...receipt, result: {} }));
  assert.throws(() => f.store().read(), /Missing instagram ID/);
  f.assets().set(name, JSON.stringify({ ...receipt, date: "2026-12-01" }));
  assert.throws(() => f.store().read(), /Invalid instagram result/);
});

test("an inaccessible Release or failed claim write stops before external publication", async (t) => {
  const f = fixture(t);
  let calls = 0;
  f.unavailable(true);
  await assert.rejects(publishOnce({ ...options(f), publish: async () => { calls++; return { mediaId: "bad" }; } }), /unavailable/);
  f.unavailable(false);
  f.fail("-publish-attempt-");
  await assert.rejects(publishOnce({ ...options(f), publish: async () => { calls++; return { mediaId: "bad" }; } }), /upload failed/);
  assert.equal(calls, 0);
});

test("account reconciliation records a known ID over an unanswered attempt, without another publish", async (t) => {
  const f = fixture(t);
  await assert.rejects(publishOnce({ ...options(f), publish: async () => { throw new Error("response lost"); } }));
  f.store().finish("instagram", { mediaId: "found-on-account" });
  assert.equal(f.store().read().instagram.status, "succeeded");
  await publishOnce({ ...options(f), publish: async () => { throw new Error("must not publish"); } });
});

test("source dates are explicit; stale local result files are cleared before guard checks", (t) => {
  const f = fixture(t);
  assert.equal(sourceDate("output/coffee-20261202.mp4", []), DATE);
  assert.throws(() => sourceDate("output/coffee-20261202.mp4", ["--date=2026-12-03"]), /does not match/);
  assert.throws(() => withReceipts({ youtube: "old" }, { youtube: { result: { videoId: "other" } } }), /conflicts/);
  assert.throws(() => sourceDate("output/unknown.mp4", []), /date/);
  assert.throws(() => sourceDate("output/coffee-20260230.mp4", []), /date/);
  writeFileSync(join(f.root, "output/upload-result.json"), JSON.stringify({ videoId: "yesterday" }));
  writeFileSync(join(f.root, "output/instagram-result.json"), JSON.stringify({ mediaId: "yesterday" }));
  clearLocalResults(f.root);
  assert.throws(() => readFileSync(join(f.root, "output/upload-result.json")), /ENOENT/);
  restoreResults(f.root, { instagram: { status: "succeeded", result: { mediaId: "today" } } });
  assert.equal(JSON.parse(readFileSync(join(f.root, "output/instagram-result.json"))).mediaId, "today");
});

test("receipt recovery replaces rerender offset zero with the original measured cover and duration", (t) => {
  const f = fixture(t), output = join(f.root, "output");
  const original = { meta: { mode: "business", headline: "Original lesson" }, business: { references: [] }, episode: { learningObjective: "Original objective" }, render: { look: "business", seconds: 56.77, coverOffsetMs: 3500 } };
  writeFileSync(join(output, "render.json"), JSON.stringify({ look: "business", seconds: 57.2, coverOffsetMs: 0 }));
  writeFileSync(join(output, "trending-data.json"), JSON.stringify({ ...original, render: { look: "business", seconds: 57.2, coverOffsetMs: 0 } }));
  restoreResults(f.root, { youtube: { status: "succeeded", result: { videoId: "original-video" }, context: { "trending-data.json": original } } });
  const render = JSON.parse(readFileSync(join(output, "render.json"), "utf8"));
  assert.deepEqual(render, original.render);
  const entry = buildPostEntry({ date: DATE, uploadResult: { videoId: "original-video" }, trendingData: JSON.parse(readFileSync(join(output, "trending-data.json"), "utf8")), render });
  assert.equal(entry.coverOffsetMs, 3500); assert.equal(entry.durationSeconds, 57);
});

test("legacy body-only archive discards the new render and uses only its original audio context", (t) => {
  const f = fixture(t), output = join(f.root, "output");
  writeFileSync(join(output, "render.json"), JSON.stringify({ look: "business", seconds: 58, coverOffsetMs: 0 }));
  writeFileSync(join(output, "audio-durations.json"), JSON.stringify({ hook: 50 }));
  restoreResults(f.root, { youtube: { status: "succeeded", result: { videoId: "legacy-video" }, context: { "trending-data.json": { meta: { mode: "legacy" } }, "audio-durations.json": { hook: 4.8 } } } });
  assert.equal(existsSync(join(output, "render.json")), false);
  const entry = buildPostEntry({ date: DATE, uploadResult: { videoId: "legacy-video" }, trendingData: JSON.parse(readFileSync(join(output, "trending-data.json"))), audioDurations: JSON.parse(readFileSync(join(output, "audio-durations.json"))) });
  assert.equal(entry.durationSeconds, 5); assert.equal(entry.coverOffsetMs, null);
});

test("fresh publication preserves its current render and body context", async (t) => {
  const f = fixture(t), output = join(f.root, "output");
  const render = { look: "cards", seconds: 50, coverOffsetMs: 1500 };
  const data = { lesson: { id: "fresh" } };
  writeFileSync(join(output, "render.json"), JSON.stringify(render));
  writeFileSync(join(output, "trending-data.json"), JSON.stringify(data));
  await publishOnce({ ...options(f, "youtube"), publish: async () => ({ videoId: "fresh-video" }) });
  assert.deepEqual(JSON.parse(readFileSync(join(output, "render.json"))), render);
  assert.deepEqual(JSON.parse(readFileSync(join(output, "trending-data.json"))), data);
});

test("malformed stored render summaries fail before restoring an ID or replacing local context", (t) => {
  const f = fixture(t), output = join(f.root, "output");
  for (const render of [null, [], { look: "unknown", seconds: 50, coverOffsetMs: 3500 }, { look: "business", seconds: 60, coverOffsetMs: 3500 }, { look: "business", seconds: 50, coverOffsetMs: -1 }, { look: "business", seconds: 2, coverOffsetMs: 3500 }]) {
    assert.throws(() => restoreResults(f.root, { youtube: { status: "succeeded", result: { videoId: "must-not-restore" }, context: { "trending-data.json": { render } } } }), /Invalid archived render summary/);
    assert.equal(existsSync(join(output, "upload-result.json")), false);
  }
});

test("an archive without source context cannot borrow a new program's embedded render", (t) => {
  const f = fixture(t), output = join(f.root, "output");
  writeFileSync(join(output, "trending-data.json"), JSON.stringify({ render: { look: "business", seconds: 57, coverOffsetMs: 0 } }));
  assert.throws(() => restoreResults(f.root, { youtube: { status: "succeeded", result: { videoId: "unknown-context" } } }), /no original render context/);
  assert.equal(existsSync(join(output, "upload-result.json")), false);
});

test("successful receipt contexts with conflicting cover cues fail before any restore", (t) => {
  const f = fixture(t), output = join(f.root, "output");
  const context = (ms, seconds = 56.77) => ({ "trending-data.json": { render: { look: "business", seconds, coverOffsetMs: ms } } });
  assert.throws(() => restoreResults(f.root, { youtube: { status: "succeeded", result: { videoId: "yt" }, context: context(3500) }, instagram: { status: "succeeded", result: { mediaId: "ig" }, context: context(0) } }), /Conflicting archived cover cues/);
  assert.equal(existsSync(join(output, "upload-result.json")), false);
  assert.equal(existsSync(join(output, "instagram-result.json")), false);
  // Duration rounding is not an identity change when both saved cues agree.
  assert.doesNotThrow(() => restoreResults(f.root, { youtube: { status: "succeeded", result: { videoId: "yt" }, context: context(3500, 56.77) }, instagram: { status: "succeeded", result: { mediaId: "ig" }, context: context(3500, 56.78) } }));
});
