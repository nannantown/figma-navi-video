/** Measured morioki narration for the independently validated business format. */
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { moriokiSpeech, requireMorioki, VOICE_BUDGET_MS } from "./morioki-voice.mjs";
import { forSpeech } from "./tts-reading.mjs";
import { validateBusinessEpisode, businessNameShown } from "./business.mjs";

export const BUSINESS_FPS = 30;
// AAC can extend the container by ~0.06 s; ffprobe still enforces <= 59 s.
export const BUSINESS_MAX_FRAMES = 1767;
export const BUSINESS_RATES = ["+15%", "+25%", "+35%"];
export const businessFrames = (scenes) => scenes.reduce((n, s) => n + s.frames, 0);
const probe = (path) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], { encoding: "utf8", timeout: 10_000 }));

export async function voiceBusiness(episode, { root, synthesize, measure = probe, deadline = Date.now() + VOICE_BUDGET_MS, rates = BUSINESS_RATES } = {}) {
  const dir = join(root, "public/audio/business");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  requireMorioki();
  const errors = validateBusinessEpisode(episode, { requireDate: false });
  if (errors.length) throw new Error(errors.join("\n"));
  try {
    for (const rate of rates) {
      let from = 0;
      const scenes = [];
      for (const scene of episode.scenes) {
        if (Date.now() >= deadline) throw new Error("business narration exhausted its shared four-minute budget");
        const speech = forSpeech(scene.narration);
        const { audio, words } = await moriokiSpeech(speech.spoken, { rate, deadline, ...(synthesize ? { synthesize } : {}) });
        const audioPath = `audio/business/${scene.id}.mp3`;
        const path = join(root, "public", audioPath);
        writeFileSync(path, audio);
        const durationSeconds = measure(path);
        if (!(Number.isFinite(durationSeconds) && durationSeconds > 0 && durationSeconds < 59)) throw new Error(`invalid measured audio duration for ${scene.id}`);
        const subtitles = speech.restoreWords(words).map((w) => ({ text: w.text, start: w.offset, end: w.offset + w.duration }));
        if (!subtitles.length || subtitles.some((w) => !w.text || !Number.isFinite(w.start) || !Number.isFinite(w.end) || w.start < 0 || w.end <= w.start || w.end > durationSeconds + 0.2)) throw new Error(`invalid subtitle timings for ${scene.id}`);
        // Formal names get a dedicated reading interval, not an arbitrary fast flash.
        const namePanel = episode.englishNames.some((n) => businessNameShown(scene, n));
        const frames = Math.max(namePanel ? 210 : 90, Math.ceil((durationSeconds + 0.12) * BUSINESS_FPS));
        scenes.push({ id: scene.id, from, frames, durationSeconds, audioPath, words: subtitles });
        from += frames;
      }
      console.log(`morioki business ${rate}: ${scenes.length} measured scenes, ${(from / BUSINESS_FPS).toFixed(2)} s`);
      if (from <= BUSINESS_MAX_FRAMES) return { episode, scenes, fps: BUSINESS_FPS, durationInFrames: from };
    }
    throw new Error("business narration exceeds 58.9 s even at the final reviewed speed; split or shorten the script before publication");
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}
