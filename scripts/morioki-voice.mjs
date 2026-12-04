/** The same mandatory voice for both lesson looks and every card format.
 * speedScale is AivisSpeech's multiplier, not Edge's rate string. Word offsets
 * remain seconds; the reviewed Aivis client derives them from the actual WAV.
 */
import { synthesizeOnce } from "./aivis-tts.mjs";

export const VOICE_NAME = "morioki";
export const VOICE_BUDGET_MS = 4 * 60_000;

export function requireMorioki({ env = process.env, voice = env.TTS_VOICE || VOICE_NAME } = {}) {
  if (voice.trim().toLowerCase() !== VOICE_NAME) throw new Error(`Voice must be morioki; refusing override ${voice}`);
  if (env.AIVIS_READY && env.AIVIS_READY !== "success") {
    throw new Error(`morioki is required: AivisSpeech Engine not ready (${env.AIVIS_READY}); nothing will be posted`);
  }
}

/** Keep the existing speed ladders: +12% → 1.12, +30% → 1.30, etc. */
export function speedScaleFor(rate) {
  const match = /^\+(\d+)%$/.exec(rate || "");
  if (!match) throw new Error(`Invalid narration rate ${JSON.stringify(rate)}`);
  const speed = 1 + Number(match[1]) / 100;
  if (speed < 1 || speed > 2) throw new Error("Narration speedScale must be between 1 and 2");
  return speed;
}

export async function moriokiSpeech(text, { rate, deadline, synthesize = synthesizeOnce, attempts = 2 } = {}) {
  requireMorioki();
  if (!Number.isFinite(deadline)) throw new Error("Finite morioki narration deadline required");
  const speedScale = speedScaleFor(rate);
  const errors = [];
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (deadline <= Date.now()) break;
    try {
      const result = await synthesize(text, { speakerName: VOICE_NAME, styleName: "ノーマル", speedScale, timeoutMs: 60_000, deadline });
      if (!result?.audio?.length) throw new Error("no audio from morioki");
      if (!result.words?.length) throw new Error("no word timings from morioki (the subtitles need them)");
      return result;
    } catch (error) {
      errors.push(error.message);
      console.error(`  morioki: TTS attempt ${attempt}/${attempts} failed: ${error.message}`);
      const left = deadline - Date.now();
      if (left <= 0) break;
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, Math.min(2000 * attempt, left)));
    }
  }
  throw new Error(`morioki narration failed within its time budget — ${errors.join(" / ") || "out of time"}`);
}
