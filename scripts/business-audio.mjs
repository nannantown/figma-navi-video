/** Measured morioki narration for the independently validated business format. */
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { moriokiSpeech, requireMorioki, VOICE_BUDGET_MS } from "./morioki-voice.mjs";
import { forSpeech } from "./tts-reading.mjs";
import { BUSINESS_PROGRAM, programExtraFrames } from "./business-program.mjs";
import { businessPresentation, validateBusinessEpisode, businessNameShown } from "./business.mjs";

export const BUSINESS_FPS = 30;
// AAC can extend the container by ~0.06 s; ffprobe still enforces <= 59 s.
export const BUSINESS_MAX_FRAMES = 1767;
export const BUSINESS_RATES = ["+15%", "+25%", "+35%"];
export const businessFrames = (scenes) => scenes.reduce((n, s) => n + s.frames, 0);
const probe = (path) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], { encoding: "utf8", timeout: 10_000 }));

export async function voiceBusiness(episode, { root, synthesize, measure = probe, deadline = Date.now() + VOICE_BUDGET_MS, rates = BUSINESS_RATES, maxFrames = BUSINESS_MAX_FRAMES, timing = null } = {}) {
  if (!Number.isInteger(maxFrames) || maxFrames < 1 || maxFrames > BUSINESS_MAX_FRAMES) throw new Error("Finite business narration frame budget required");
  if (timing != null && (timing.mode !== "speech" || !Number.isFinite(timing.tailSeconds) || timing.tailSeconds < 0 || timing.tailSeconds > 0.5)) throw new Error("Invalid business speech timing");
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
        // New lessons advance with the complete audio instead of waiting on a
        // fixed reading panel. Missing timing preserves legacy archive behavior.
        const minimum = timing ? 1 : episode.englishNames.some((n) => businessNameShown(scene, n)) ? 210 : 90;
        const frames = Math.max(minimum, Math.ceil((durationSeconds + (timing?.tailSeconds ?? 0.12)) * BUSINESS_FPS));
        scenes.push({ id: scene.id, from, frames, durationSeconds, audioPath, words: subtitles });
        from += frames;
      }
      console.log(`morioki business ${rate}: ${scenes.length} measured scenes, ${(from / BUSINESS_FPS).toFixed(2)} s`);
      if (from <= maxFrames) return { episode, scenes, fps: BUSINESS_FPS, durationInFrames: from, rate };
    }
    throw new Error("business narration exceeds its reserved frame budget even at the final reviewed speed; split or shorten the script before publication");
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

/** Intro/outro live outside the authored lesson and are added exactly once. */
export async function voiceBusinessProgram(episode, { root, programSpec = BUSINESS_PROGRAM, synthesize, measure = probe, deadline = Date.now() + VOICE_BUDGET_MS, rates = BUSINESS_RATES } = {}) {
  if (programSpec == null) return voiceBusiness(episode, { root, synthesize, measure, deadline, rates });
  if (JSON.stringify(programSpec) !== JSON.stringify(BUSINESS_PROGRAM)) throw new Error("Unsupported business presentation; use the archived original video for recovery");
  requireMorioki();
  const dir = join(root, "public/audio/business-program");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  try {
    const speech = forSpeech(programSpec.outro.narration);
    const { audio, words } = await moriokiSpeech(speech.spoken, { rate: programSpec.outro.rate, deadline, ...(synthesize ? { synthesize } : {}) });
    const audioPath = "audio/business-program/outro.mp3";
    const path = join(root, "public", audioPath);
    writeFileSync(path, audio);
    const durationSeconds = measure(path);
    if (!(Number.isFinite(durationSeconds) && durationSeconds > 0 && durationSeconds < 59)) throw new Error("Invalid measured closing duration");
    const subtitles = speech.restoreWords(words).map((w) => ({ text: w.text, start: w.offset, end: w.offset + w.duration }));
    if (!subtitles.length || subtitles.some((w) => !w.text || !Number.isFinite(w.start) || !Number.isFinite(w.end) || w.start < 0 || w.end <= w.start || w.end > durationSeconds + 0.2)) throw new Error("Invalid closing subtitle timings");
    const presentation = businessPresentation(programSpec);
    const program = {
      ...presentation,
      intro: { ...programSpec.intro, lines: [...programSpec.intro.lines] },
      outro: { narration: programSpec.outro.narration, lines: [...programSpec.outro.lines], actions: [...programSpec.outro.actions], frames: Math.max(90, Math.ceil((durationSeconds + programSpec.outro.tailSeconds) * BUSINESS_FPS)), durationSeconds, audioPath, words: subtitles },
    };
    const extra = programExtraFrames(program);
    const body = await voiceBusiness(episode, { root, synthesize, measure, deadline, rates, maxFrames: BUSINESS_MAX_FRAMES - extra, timing: programSpec.bodyTiming });
    const durationInFrames = body.durationInFrames + extra;
    console.log(`morioki program: silent intro ${program.intro.frames}f + body ${body.durationInFrames}f + closing ${program.outro.frames}f = ${(durationInFrames / BUSINESS_FPS).toFixed(2)} s`);
    return { ...body, program, durationInFrames };
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    rmSync(join(root, "public/audio/business"), { recursive: true, force: true });
    throw error;
  }
}

/** The topic cover follows the silent program opener; explicit operator offsets remain effective. */
export function businessCoverCue(props, { env = process.env } = {}) {
  const frames = businessFrames(props.scenes) + programExtraFrames(props.program);
  const raw = env.INSTAGRAM_THUMB_OFFSET_MS;
  const provided = typeof raw === "string" && raw.trim() !== "";
  const offsetMs = provided ? Number(raw) : ((props.program?.intro.frames ?? 0) + Math.min(45, props.scenes[0].frames - 1)) / BUSINESS_FPS * 1000;
  const frame = Math.round(offsetMs / 1000 * BUSINESS_FPS);
  if (!Number.isFinite(offsetMs) || offsetMs < 0 || frame >= frames) throw new Error("Business cover offset must be within the measured video");
  return { frame, offsetMs: Math.round(offsetMs) };
}
