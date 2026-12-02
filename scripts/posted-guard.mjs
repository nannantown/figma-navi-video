/**
 * Never post the same day twice.
 *
 * 2026-12-02: coffee's 12/2 episode went out at 00:13 and again at 08:30, and AI Ground's
 * 12/1 episode again at 21:14 — a late `schedule` backup started 12–15 h late, its gate only
 * looked back 12 h, and nothing checked the day's record before posting. AI Trend Daily
 * (github-trending-video post-sns.mjs) refuses a date it already has a post for; this is the
 * same stop for this repo, judged per platform from data/performance-history.json on the
 * live main (a run queued behind another, or started hours late, has an older checkout):
 *   - YouTube recorded        → post nothing. A missing Instagram is the Instagram retry
 *                               workflow's job (same video, same caption); a second daily run
 *                               would render a new video and put YouTube out twice.
 *   - only Instagram recorded → YouTube only.
 *   - nothing recorded        → both, as before.
 * Same file in coffee-daily-video and figma-navi-video. Back out: revert the commit that added
 * it (post-sns.mjs then posts unconditionally again).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const HISTORY_PATH = "data/performance-history.json";

/** "YYYY-MM-DD" of the day a video file is for (…-20261202.mp4), else of `now` (local = JST in Actions). */
export function videoDate(videoPath, now = new Date()) {
  const m = /(\d{4})(\d{2})(\d{2})\.mp4$/.exec(videoPath || "");
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** What the record says already went out on `date` (ids or null). */
export function postedOn(history, date) {
  const entry = (history?.videos || []).find((v) => v && v.date === date);
  return { youtube: entry?.videoId || null, instagram: entry?.instagram?.mediaId || null };
}

/** Which platforms this run may post to; `why` explains a skip (null = post as usual). */
export function postPlan({ youtube, instagram }) {
  if (youtube && instagram) return { youtube: false, instagram: false, why: `already on YouTube (${youtube}) and Instagram (${instagram}) — not posting twice` };
  if (youtube) return { youtube: false, instagram: false, why: `already on YouTube (${youtube}) — not posting twice; the Instagram retry workflow posts the missing Instagram from the same video` };
  if (instagram) return { youtube: true, instagram: false, why: `already on Instagram (${instagram}) — posting YouTube only` };
  return { youtube: true, instagram: true, why: null };
}

/**
 * The record on origin/main in Actions (3 tries), else the checked-out file. When main can't
 * be read the checked-out file still decides (with a warning) — the daily post must not stop.
 */
export function liveHistory(rootDir, { env = process.env, exec = execFileSync, warn = console.warn } = {}) {
  const local = () => {
    const path = join(rootDir, HISTORY_PATH);
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf-8")) : { videos: [] };
  };
  if (env.GITHUB_ACTIONS !== "true") return local();
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      exec("git", ["fetch", "--quiet", "origin", "main"], { cwd: rootDir, stdio: "inherit" });
      return JSON.parse(exec("git", ["show", `origin/main:${HISTORY_PATH}`], { cwd: rootDir, encoding: "utf-8" }));
    } catch (err) {
      last = err;
    }
  }
  warn(`::warning title=Posted check::could not read ${HISTORY_PATH} on origin/main (${last?.message}) — checking the checked-out copy instead`);
  return local();
}
