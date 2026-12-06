/** Durable, per-day publication receipts, independent of the analytics-history push.
 * An immutable attempt is saved BEFORE an external publish; its absence is the
 * only permission to publish. An interrupted/unknown response leaves the attempt
 * behind and stops that date, without blocking a following date. Preparation of
 * an Instagram container is not publication and does not claim an attempt.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PREFIX = "aitools";
const PLATFORMS = ["youtube", "instagram"];
export function validateDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
    throw new Error("Explicit valid publication date YYYY-MM-DD required");
  }
  return date;
}
export function sourceDate(source, argv = process.argv) {
  const explicit = argv.find((a) => a.startsWith("--date="))?.slice(7);
  const match = /(\d{4})(\d{2})(\d{2})(?:-[^/]*)?\.mp4(?:$|\?)/.exec(source || "");
  const named = match && `${match[1]}-${match[2]}-${match[3]}`;
  if (explicit && named && explicit !== named) throw new Error("Explicit date does not match the video date");
  return validateDate(explicit || named);
}
export function receiptName(date, platform, kind = "result", attempt = 1) {
  validateDate(date);
  if (!PLATFORMS.includes(platform) || !["result", "publish-attempt", "publish-rejected"].includes(kind)) throw new Error("Invalid publication receipt kind");
  return `${PREFIX}-${date.replaceAll("-", "")}-${platform}-${kind}${kind === "result" ? "" : `-${attempt}`}.json`;
}
const idKey = (platform) => platform === "youtube" ? "videoId" : "mediaId";
function validateReceipt(value, date, platform, kind) {
  if (value?.schemaVersion !== 1 || value.date !== date || value.platform !== platform || value.kind !== kind) throw new Error(`Invalid ${platform} ${kind} receipt for ${date}; reconcile before posting`);
  if (kind === "result" && (typeof value.result?.[idKey(platform)] !== "string" || !value.result[idKey(platform)].trim())) throw new Error(`Missing ${platform} ID in publication receipt; reconcile before posting`);
  if (kind !== "result" && (!Number.isSafeInteger(value.attempt) || value.attempt < 1)) throw new Error("Invalid publication attempt number");
  if (kind === "publish-rejected" && (value.code !== 9007 || value.subcode !== 2207027)) throw new Error("Unverified publication rejection");
  return value;
}

function snapshot(rootDir) {
  const context = {};
  for (const name of ["trending-data.json", "captions.json", "audio-durations.json"]) {
    try { context[name] = JSON.parse(readFileSync(join(rootDir, "output", name), "utf-8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  return context;
}

export function receiptStore(rootDir, date, { env = process.env, exec = execFileSync } = {}) {
  validateDate(date);
  const tag = `v${date.replaceAll("-", "")}`;
  const run = (...args) => {
    const token = env.GH_TOKEN || env.GITHUB_TOKEN;
    if (!env.GITHUB_REPOSITORY || !token) throw new Error("GitHub archival credentials required before live publication");
    return exec("gh", [...args, "--repo", env.GITHUB_REPOSITORY],
      { cwd: rootDir, encoding: "utf-8", env: { ...env, GH_TOKEN: token } });
  };
  const read = () => {
    let assets;
    try { assets = JSON.parse(run("release", "view", tag, "--json", "assets")).assets; }
    catch (error) {
      if (/release not found/i.test(String(error.stderr || error.message))) return Object.fromEntries(PLATFORMS.map((p) => [p, { status: "not_started" }]));
      throw error; // Unreadable is not evidence that nothing was published.
    }
    if (!Array.isArray(assets)) throw new Error("Malformed Release assets response");
    return Object.fromEntries(PLATFORMS.map((platform) => {
      const has = (kind) => assets.some((a) => a.name === receiptName(date, platform, kind));
      if (has("result")) {
        const receipt = validateReceipt(JSON.parse(run("release", "download", tag, "-p", receiptName(date, platform), "-O", "-")), date, platform, "result");
        return [platform, { status: "succeeded", result: receipt.result, context: receipt.context }];
      }
      const pattern = new RegExp(`^${PREFIX}-${date.replaceAll("-", "")}-${platform}-publish-attempt-([1-9][0-9]*)\\.json$`);
      const attempts = assets.map((a) => pattern.exec(a.name)).filter(Boolean).map((m) => Number(m[1]));
      const rejectionPattern = new RegExp(`^${PREFIX}-${date.replaceAll("-", "")}-${platform}-publish-rejected-([1-9][0-9]*)\\.json$`);
      const rejections = assets.map((a) => rejectionPattern.exec(a.name)).filter(Boolean).map((m) => Number(m[1]));
      if (rejections.some((n) => !attempts.includes(n))) throw new Error("Publication rejection has no matching claim");
      if (attempts.length) {
        const attempt = Math.max(...attempts);
        if (new Set(attempts).size !== attempt) throw new Error("Publication attempt sequence has a gap");
        // Every earlier claim must have a matching definite rejection. A later
        // rejected claim cannot erase an earlier unanswered publish.
        for (let n = 1; n < attempt; n++) {
          const priorClaim = validateReceipt(JSON.parse(run("release", "download", tag, "-p", receiptName(date, platform, "publish-attempt", n), "-O", "-")), date, platform, "publish-attempt");
          const rejectedName = receiptName(date, platform, "publish-rejected", n);
          if (priorClaim.attempt !== n || !assets.some((a) => a.name === rejectedName)) return [platform, { status: "unknown", attempt: n, context: priorClaim.context }];
          const rejected = validateReceipt(JSON.parse(run("release", "download", tag, "-p", rejectedName, "-O", "-")), date, platform, "publish-rejected");
          if (rejected.attempt !== n) throw new Error("Publication rejection number mismatch");
        }
        const claim = validateReceipt(JSON.parse(run("release", "download", tag, "-p", receiptName(date, platform, "publish-attempt", attempt), "-O", "-")), date, platform, "publish-attempt");
        if (claim.attempt !== attempt) throw new Error("Publication claim number mismatch");
        const rejectedName = receiptName(date, platform, "publish-rejected", attempt);
        if (assets.some((a) => a.name === rejectedName)) {
          const rejected = validateReceipt(JSON.parse(run("release", "download", tag, "-p", rejectedName, "-O", "-")), date, platform, "publish-rejected");
          if (rejected.attempt !== attempt) throw new Error("Publication rejection number mismatch");
          return [platform, { status: "rejected", attempt, context: claim.context }];
        }
        return [platform, { status: "unknown", attempt, context: claim.context }];
      }
      return [platform, { status: "not_started" }];
    }));
  };
  const write = (platform, kind, result, extra = {}) => {
    const value = validateReceipt({ schemaVersion: 1, date, platform, kind, result, ...extra, recordedAt: new Date().toISOString() }, date, platform, kind);
    const directory = join(rootDir, "output");
    mkdirSync(directory, { recursive: true });
    const path = join(directory, receiptName(date, platform, kind, extra.attempt));
    writeFileSync(path, JSON.stringify(value, null, 2));
    // No --clobber: the server rejects a second claim from another checkout.
    run("release", "upload", tag, path);
    return value;
  };
  return { read,
    begin(platform) {
      const state = read()[platform];
      if (!["not_started", "rejected"].includes(state.status)) throw new Error(`${date} ${platform} already attempted; reconcile before posting`);
      const attempt = (state.attempt || 0) + 1;
      write(platform, "publish-attempt", undefined, { attempt, context: snapshot(rootDir) });
      return attempt;
    },
    finish(platform, result) {
      const state = read()[platform];
      if (state.status === "succeeded") {
        if (state.result[idKey(platform)] !== result[idKey(platform)]) throw new Error("Publication ID conflicts with the saved receipt");
        return;
      }
      write(platform, "result", result, { context: state.context || snapshot(rootDir) });
    },
    reject(platform, attempt) { write(platform, "publish-rejected", undefined, { attempt, code: 9007, subcode: 2207027 }); },
  };
}

export function clearLocalResults(rootDir) {
  for (const file of ["upload-result.json", "instagram-result.json"]) rmSync(join(rootDir, "output", file), { force: true });
}
function writeLocalResult(rootDir, platform, result) {
  mkdirSync(join(rootDir, "output"), { recursive: true });
  writeFileSync(join(rootDir, "output", platform === "youtube" ? "upload-result.json" : "instagram-result.json"), JSON.stringify(result, null, 2));
}
function archivedRender(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !["business", "reel", "cards"].includes(value.look) || !Number.isFinite(value.seconds) || value.seconds <= 0 || value.seconds > (value.look === "cards" ? 59.5 : 59) || !Number.isInteger(value.coverOffsetMs) || value.coverOffsetMs < 0 || value.coverOffsetMs >= value.seconds * 1000) {
    throw new Error("Invalid archived render summary; recover the original publication metadata");
  }
  return { look: value.look, seconds: value.seconds, coverOffsetMs: value.coverOffsetMs };
}
export function restoreResults(rootDir, state) {
  const known = PLATFORMS.filter((p) => state[p]?.status === "succeeded");
  if (!known.length) return;
  const files = ["trending-data.json", "captions.json", "audio-durations.json"];
  let data, hasData = false, savedCue;
  // Validate the complete archived context before replacing any local files.
  for (const platform of known) {
    const context = state[platform].context;
    if (context != null && (typeof context !== "object" || Array.isArray(context))) throw new Error("Invalid publication context");
    for (const [name, value] of Object.entries(context || {})) {
      if (!files.includes(name)) throw new Error("Invalid publication context file");
      if (name === "trending-data.json") {
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid archived publication data");
        if (Object.hasOwn(value, "render")) {
          const render = archivedRender(value.render);
          if (savedCue !== undefined && savedCue !== render.coverOffsetMs) throw new Error("Conflicting archived cover cues; reconcile the original publications");
          savedCue = render.coverOffsetMs;
        }
        data = value; hasData = true;
      }
    }
  }
  const output = join(rootDir, "output");
  if (!hasData) {
    let current;
    try { current = JSON.parse(readFileSync(join(output, "trending-data.json"), "utf8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    if (current && Object.hasOwn(current, "render")) throw new Error("Archived publication has no original render context; do not reuse the newly rendered metadata");
  }
  mkdirSync(output, { recursive: true });
  // Missing legacy metadata means unknown, never the new daily render. Fresh
  // publication writes only its ID through writeLocalResult below.
  for (const name of [...files, "render.json"]) rmSync(join(output, name), { force: true });
  for (const platform of known) {
    for (const [name, value] of Object.entries(state[platform].context || {})) writeFileSync(join(output, name), JSON.stringify(value, null, 2));
    writeLocalResult(rootDir, platform, state[platform].result);
  }
  if (hasData && Object.hasOwn(data, "render")) writeFileSync(join(output, "render.json"), JSON.stringify(archivedRender(data.render), null, 2));
}
export function assertKnownOrUnattempted(state, date, posted = {}) {
  const unknown = PLATFORMS.filter((platform) => state[platform]?.status === "unknown" && !posted[platform]);
  if (unknown.length) throw new Error(`${date}: publication result unknown for ${unknown.join(", ")}; check the account before retrying. The following day is unaffected.`);
}
export function withReceipts(posted, state) {
  for (const platform of PLATFORMS) {
    const archived = state[platform]?.result?.[idKey(platform)];
    if (posted[platform] && archived && posted[platform] !== archived) throw new Error(`${platform} ID conflicts between history and Release; reconcile before posting`);
  }
  return { youtube: posted.youtube || state.youtube?.result?.videoId || null,
    instagram: posted.instagram || state.instagram?.result?.mediaId || null };
}

/** The caller invokes this immediately before videos.insert/media_publish. */
export async function publishOnce({ rootDir, date, platform, publish, store = receiptStore(rootDir, date) }) {
  const prior = store.read();
  if (prior[platform]?.status === "succeeded") {
    restoreResults(rootDir, { [platform]: prior[platform] });
    return prior[platform].result;
  }
  if (prior[platform]?.status === "unknown") throw new Error(`${date} ${platform} publication result unknown; not publishing twice`);
  const attempt = store.begin(platform); // A failure here cannot authorize an external publish.
  let result;
  try { result = await publish(); } // Response loss leaves immutable attempt + no result.
  catch (error) {
    // Meta documents this exact pair as "container not ready"; no publication took place.
    if (platform === "instagram" && error.graphCode === 9007 && error.graphSubcode === 2207027) store.reject(platform, attempt);
    throw error;
  }
  const receipt = validateReceipt({ schemaVersion: 1, date, platform, kind: "result", result }, date, platform, "result");
  let localError;
  try { writeLocalResult(rootDir, platform, receipt.result); }
  catch (error) { localError = error; }
  store.finish(platform, receipt.result); // Still persist remotely if the local file failed.
  if (localError) throw localError;
  return receipt.result;
}
