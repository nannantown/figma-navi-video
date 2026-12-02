import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { videoDate, postedOn, postPlan, liveHistory, HISTORY_PATH } from "./posted-guard.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const history = {
  videos: [
    { date: "2026-12-01", videoId: "yt1", instagram: { mediaId: "ig1" } },
    { date: "2026-12-02", videoId: "yt2", instagram: null },
    { date: "2026-12-03", videoId: null, instagram: { mediaId: "ig3" } },
    { date: "2026-12-04", skip: { reason: "no news" } },
  ],
};

test("videoDate reads the day from the file name, else today", () => {
  assert.equal(videoDate("/x/output/coffee-20261202.mp4"), "2026-12-02");
  assert.equal(videoDate("output/aitools-20261201.mp4"), "2026-12-01");
  assert.equal(videoDate(null, new Date(2026, 11, 5, 8, 30)), "2026-12-05");
});

test("already posted on both → nothing is posted", () => {
  const plan = postPlan(postedOn(history, "2026-12-01"));
  assert.deepEqual([plan.youtube, plan.instagram], [false, false]);
  assert.match(plan.why, /not posting twice/);
});

test("YouTube posted, Instagram missing → nothing here (the Instagram retry workflow posts it)", () => {
  const plan = postPlan(postedOn(history, "2026-12-02"));
  assert.deepEqual([plan.youtube, plan.instagram], [false, false]);
  assert.match(plan.why, /retry/);
});

test("only Instagram posted → YouTube only", () => {
  const plan = postPlan(postedOn(history, "2026-12-03"));
  assert.deepEqual([plan.youtube, plan.instagram], [true, false]);
});

test("not posted yet (no entry, or a skip-day entry) → both, as before", () => {
  for (const date of ["2026-12-04", "2026-12-09"]) {
    assert.deepEqual(postPlan(postedOn(history, date)), { youtube: true, instagram: true, why: null });
  }
  assert.equal(postPlan(postedOn(undefined, "2026-12-09")).why, null);
});

test("liveHistory reads origin/main in Actions", () => {
  const calls = [];
  const exec = (cmd, args) => { calls.push(args.join(" ")); return args[0] === "show" ? JSON.stringify(history) : ""; };
  const got = liveHistory("/nowhere", { env: { GITHUB_ACTIONS: "true" }, exec });
  assert.equal(postedOn(got, "2026-12-01").youtube, "yt1");
  assert.deepEqual(calls, ["fetch --quiet origin main", `show origin/main:${HISTORY_PATH}`]);
});

test("liveHistory falls back to the checked-out copy (with a warning) when main can't be read", () => {
  const root = mkdtempSync(join(tmpdir(), "posted-guard-"));
  mkdirSync(join(root, "data"));
  writeFileSync(join(root, HISTORY_PATH), JSON.stringify(history));
  let tries = 0;
  const warnings = [];
  const exec = () => { tries++; throw new Error("network down"); };
  const got = liveHistory(root, { env: { GITHUB_ACTIONS: "true" }, exec, warn: (m) => warnings.push(m) });
  assert.equal(tries, 3);
  assert.equal(postedOn(got, "2026-12-02").youtube, "yt2");
  assert.match(warnings[0], /network down/);
  assert.deepEqual(liveHistory(join(root, "missing"), { env: {} }), { videos: [] });
});

test("post-sns.mjs asks the guard before the Release and the uploads", () => {
  const src = readFileSync(join(here, "post-sns.mjs"), "utf-8");
  const guard = src.indexOf("postPlan(");
  assert.ok(guard > 0, "post-sns.mjs calls postPlan");
  assert.ok(guard < src.indexOf("await createGitHubRelease("), "guard runs before the Release");
  assert.match(src, /plan\.youtube \? await uploadYouTube/);
  assert.match(src, /plan\.instagram \? await uploadInstagram/);
});

test("the day's record is written under the rendered day (--date from pipeline.mjs)", () => {
  assert.match(readFileSync(join(here, "pipeline.mjs"), "utf-8"), /record-upload\.mjs --date=\$\{dateStr\}/);
});

test("the backup workflow calls the tested gate", () => {
  const yml = readFileSync(join(here, "../.github/workflows/daily-video.yml"), "utf-8");
  assert.match(yml, /run: node scripts\/backup-gate\.mjs/);
  assert.match(yml, /contents: read/);
  assert.doesNotMatch(yml, /minutes ago|12 hours ago/);
});

test("Release day comes from the video just like the posted guard and recorder", () => {
  const src = readFileSync(join(here, "post-sns.mjs"), "utf-8");
  assert.match(src, /const dateStr = videoDate\(videoPath\)\.replaceAll\("-", ""\)/);
});
