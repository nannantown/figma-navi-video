import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mockReleaseCli } from "./test-support/mock-release.mjs";
import { receiptStore } from "./posting-receipts.mjs";

const here = dirname(fileURLToPath(import.meta.url));
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "publication-path-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ["scripts", "output"]) mkdirSync(join(root, dir));
  for (const name of ["upload-instagram.mjs", "posting-receipts.mjs", "ig-cover.mjs", "cover-frame.mjs", "ig-auto-retry.mjs"]) copyFileSync(join(here, name), join(root, "scripts", name));
  const env = { ...process.env, ...mockReleaseCli(root), INSTAGRAM_ACCESS_TOKEN: "fixture", INSTAGRAM_USER_ID: "ig-fixture", FACEBOOK_PAGE_ID: "page-fixture", GITHUB_OUTPUT: join(root, "step-output") };
  const git = join(root, "mock-bin/git");
  writeFileSync(git, '#!/usr/bin/env node\nif (process.argv[2] === "show") process.stdout.write("{\\"videos\\":[]}");\n');
  chmodSync(git, 0o755);
  writeFileSync(join(root, "output/captions.json"), JSON.stringify({ instagram: "original episode caption" }));
  // A 1 second moov/mvhd header: only the retry length checker reads it.
  const mp4 = Buffer.alloc(116);
  mp4.writeUInt32BE(116); mp4.write("moov", 4); mp4.writeUInt32BE(108, 8); mp4.write("mvhd", 12);
  mp4.writeUInt32BE(1000, 28); mp4.writeUInt32BE(1000, 32);
  writeFileSync(join(root, "output/coffee-20261202.mp4"), mp4);
  const preloader = join(root, "fetch-fixture.mjs");
  writeFileSync(preloader, `
import { appendFileSync } from "node:fs";
globalThis.fetch = async (url) => {
 const path = new URL(url).pathname;
 let data;
 if (path.endsWith("/page-fixture")) data = { access_token: "fixture-page-token" };
 else if (path.endsWith("/media_publish")) {
   appendFileSync("publish-calls", "called\\n");
   if (process.env.MODE === "unknown") throw new Error("response lost");
   data = process.env.MODE === "not-ready" ? { error: { message: "not ready", code: 9007, error_subcode: 2207027 } } : { id: "ig-once" };
 } else if (path.endsWith("/ig-fixture/media")) {
   data = process.env.ACCOUNT ? { data: process.env.ACCOUNT === "posted" ? [{ id: "ig-found", caption: "original episode caption", timestamp: "2026-12-01T23:30:00Z" }] : process.env.ACCOUNT === "other" ? [{ id: "other", caption: "different", timestamp: "2026-12-02T01:00:00Z" }] : [] } : { id: "container-fixture" };
 } else if (path.endsWith("/container-fixture")) data = { status_code: process.env.MODE === "prepare-failed" ? "ERROR" : "FINISHED" };
 else throw new Error("Unexpected fixture URL: " + url);
 return { json: async () => data };
};
`);
  const run = (args, extra = {}) => {
    writeFileSync(env.GITHUB_OUTPUT, "");
    const result = spawnSync(process.execPath, ["--import", preloader, ...args], { cwd: root, env: { ...env, ...extra }, encoding: "utf-8" });
    return { ...result, outputs: readFileSync(env.GITHUB_OUTPUT, "utf-8") };
  };
  const upload = (mode) => run(["scripts/upload-instagram.mjs", "--url=https://example.test/coffee-20261202.mp4"], { MODE: mode });
  const check = (account) => run(["scripts/ig-auto-retry.mjs", "check", "--file=output/coffee-20261202.mp4", "--captions=output/captions.json", "--stamp=20261202", "--post-time=08:30"], { ACCOUNT: account });
  const store = receiptStore(root, "2026-12-02", { env });
  return { root, env, store, run, upload, check,
    calls: () => { try { return readFileSync(join(root, "publish-calls"), "utf-8").trim().split("\n").length; } catch { return 0; } } };
}

test("real IG uploader: preparing failure is retryable; known publish never publishes a second time", (t) => {
  const f = fixture(t);
  assert.equal(f.upload("prepare-failed").status, 1);
  assert.equal(f.calls(), 0);
  assert.equal(f.store.read().instagram.status, "not_started");
  const success = f.upload("success");
  assert.equal(success.status, 0, success.stderr);
  assert.equal(f.upload("success").status, 0);
  assert.equal(f.calls(), 1);
});

test("real IG retry: unknown reply stays red until account reconciliation finds its ID", (t) => {
  const f = fixture(t);
  assert.equal(f.upload("unknown").status, 1);
  const blocked = f.check("empty");
  assert.equal(blocked.status, 1, blocked.stderr);
  assert.match(blocked.outputs, /stop=.*publish response is unknown/);
  const found = f.check("posted");
  assert.equal(found.status, 0, found.stderr);
  assert.match(found.outputs, /posted=true/);
  assert.equal(f.store.read().instagram.result.mediaId, "ig-found");
  assert.equal(f.upload("success").status, 0);
  assert.equal(f.calls(), 1);
});

test("real IG uploader: documented not-ready refusal preserves a later safe retry", (t) => {
  const f = fixture(t);
  assert.equal(f.upload("not-ready").status, 1);
  assert.equal(f.store.read().instagram.status, "rejected");
  const next = f.upload("success");
  assert.equal(next.status, 0, next.stderr);
  assert.equal(f.store.read().instagram.result.mediaId, "ig-once");
  assert.equal(f.calls(), 2);
});

test("legacy retry still proceeds without a claim; an unrelated account post still stops it", (t) => {
  const f = fixture(t);
  const legacy = f.check("empty");
  assert.equal(legacy.status, 0, legacy.stderr);
  assert.match(legacy.outputs, /posted=false/);
  const other = f.check("other");
  assert.equal(other.status, 1);
  assert.match(other.outputs, /stop=.*different caption/);
});

test("real retry gate restores receipt-only success and signals history repair even when no upload is needed", (t) => {
  const f = fixture(t);
  f.store.finish("youtube", { videoId: "yt-known" });
  f.store.finish("instagram", { mediaId: "ig-known" });
  const gate = f.run(["scripts/ig-auto-retry.mjs", "gate", "--records=data/performance-history.json", "--post-time=08:30", "--last-slot=7 12 * * *", "--date=20261202"], { GITHUB_EVENT_NAME: "schedule", EVENT_SCHEDULE: "7 12 * * *" });
  assert.equal(gate.status, 0, gate.stderr);
  assert.match(gate.outputs, /go=false/);
  assert.match(gate.outputs, /recovered=true/);
  assert.equal(JSON.parse(readFileSync(join(f.root, "output/upload-result.json"))).videoId, "yt-known");
  assert.equal(JSON.parse(readFileSync(join(f.root, "output/instagram-result.json"))).mediaId, "ig-known");
  const workflow = readFileSync(join(here, "../.github/workflows/post-today-instagram.yml"), "utf-8");
  assert.match(workflow, /steps\.gate\.outputs\.recovered == 'true'/);
  assert.match(workflow, /node scripts\/record-upload\.mjs --date=/);
});
