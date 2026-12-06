/** One copy source for the Node narration pipeline and the React presentation. */
export const BUSINESS_PROGRAM_VERSION = "business-program-v2-speech-paced";
export const BUSINESS_INTRO_FRAMES = 60;
export const BUSINESS_PROGRAM = Object.freeze({
  version: BUSINESS_PROGRAM_VERSION,
  bodyTiming: Object.freeze({ mode: "speech", tailSeconds: 0.12 }),
  intro: Object.freeze({
    lines: Object.freeze(["英語と図で学ぶ", "ビジネスの基礎"]),
    frames: BUSINESS_INTRO_FRAMES,
  }),
  outro: Object.freeze({
    narration: "このチャンネルでは、こうした用語やビジネスの知識を、英語と図でやさしく紹介していきます。",
    lines: Object.freeze(["用語も、ビジネスの知識も。", "英語と図で、やさしく。"]),
    actions: Object.freeze(["保存", "フォロー"]),
    rate: "+15%",
    tailSeconds: 0.45,
  }),
});

/** Legacy props have no program and retain their original duration. */
export function programExtraFrames(program) {
  if (program == null) return 0;
  if (typeof program.version !== "string" || program.intro?.frames !== BUSINESS_INTRO_FRAMES || !Array.isArray(program.intro?.lines) || program.intro.lines.length !== 2 || !program.intro.lines.every((s) => typeof s === "string" && s.trim()) || !Number.isInteger(program.outro?.frames) || program.outro.frames < 1 || !Number.isFinite(program.outro?.durationSeconds) || program.outro.durationSeconds <= 0 || program.outro.durationSeconds * 30 > program.outro.frames + 0.01) {
    throw new Error("Invalid business program timing; never trim the spoken closing to fit");
  }
  return program.intro.frames + program.outro.frames;
}
