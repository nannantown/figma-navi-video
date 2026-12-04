/**
 * Generate card narration with the mandatory morioki voice (AivisSpeech Engine).
 * Failure stops before rendering/publishing; no other voice is substituted.
 * Output: public/audio/*.mp3 + output/audio-durations.json
 *
 * Usage:
 *   node scripts/generate-audio.mjs                         # use hardcoded defaults
 *   node scripts/generate-audio.mjs --data=output/trending-data.json  # from data file
 */

import { moriokiSpeech, requireMorioki, VOICE_BUDGET_MS } from "./morioki-voice.mjs";
import { forSpeech } from "./tts-reading.mjs";
import { readFileSync, writeFileSync, mkdirSync, statSync, rmSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, "..");
const audioDir = join(rootDir, "public", "audio");
const outputDir = join(rootDir, "output");

const voiceArg = process.argv.find((a) => a.startsWith("--voice="));
const requestedVoice = voiceArg?.slice("--voice=".length) || process.env.TTS_VOICE || "morioki";

// Speaking rate. +30% matches AI Trend Daily's TOP5 videos; pipeline.mjs
// re-runs with a faster rate if the rendered video would pass 58 s.
const rateArg = process.argv.find((a) => a.startsWith("--rate="));
const speakingRate = rateArg ? rateArg.slice("--rate=".length) : "+30%";
const deadlineArg = process.argv.find((a) => a.startsWith("--deadline="));
const deadline = deadlineArg ? Number(deadlineArg.slice("--deadline=".length)) : Date.now() + VOICE_BUDGET_MS;

// Fallback narrations used only when --data= is not passed (local smoke
// test). Production always uses --data=output/trending-data.json, built from
// the Claude Routine's data/enriched-ai-tools.json.
const defaultNarrations = [
  { filename: "opening", text: "新作AIツールを5つ紹介します。" },
  { filename: "tool-1", text: "会議の要点を自動でまとめるAIツールです。議事録づくりの時間がほぼゼロになります。" },
  { filename: "tool-2", text: "文章の下書きを数秒で作るAIアシスタントです。メールの書き出しで迷わなくなります。" },
  { filename: "tool-3", text: "画像から不要な物を消せるAI編集ツールです。ブラウザだけで手軽に試せます。" },
  { filename: "tool-4", text: "資料をアップするだけで要約してくれるツールです。長いPDFも3行でつかめます。" },
  { filename: "tool-5", text: "作業の自動化をノーコードで組めるサービスです。定型業務を毎日の手間から外せます。" },
  { filename: "ending", text: "気になるツールは保存して、あとで試してみてください。" },
];

function loadNarrations() {
  const dataArg = process.argv.find((a) => a.startsWith("--data="));
  if (!dataArg) return defaultNarrations;

  const dataPath = dataArg.split("=")[1];
  const data = JSON.parse(readFileSync(dataPath, "utf-8"));

  const narrations = [];
  if (data.openingNarration && data.openingNarration.trim()) {
    narrations.push({ filename: "opening", text: data.openingNarration });
  }
  data.tools.forEach((t, i) => {
    narrations.push({ filename: `tool-${i + 1}`, text: t.narration });
  });
  narrations.push({ filename: "ending", text: data.endingNarration });

  return narrations;
}

function getAudioDuration(filePath) {
  // The Aivis client encodes MP3 at 48kbps CBR = ~6000 bytes/sec.
  const size = statSync(filePath).size;
  return Math.round((size / 6000) * 100) / 100;
}

async function synthesize(text, outputPath) {
  const speech = forSpeech(text);
  const { audio, words } = await moriokiSpeech(speech.spoken, { rate: speakingRate, deadline });
  writeFileSync(outputPath, audio);
  return { bytes: audio.length, wordBoundaries: speech.restoreWords(words) };
}

async function main() {
  mkdirSync(audioDir, { recursive: true });
  mkdirSync(outputDir, { recursive: true });

  // A failed run cannot leave an earlier success manifest for a later render.
  for (const name of ["audio-durations.json", "subtitles.json"]) rmSync(join(outputDir, name), { force: true });
  requireMorioki({ voice: requestedVoice });

  const narrations = loadNarrations();

  console.log(`Voice: morioki (AivisSpeech, rate ${speakingRate})`);
  console.log(`Output: ${audioDir}\n`);

  const durations = {};
  const subtitles = {};

  for (let i = 0; i < narrations.length; i++) {
    const { filename, text } = narrations[i];
    const outputPath = join(audioDir, `${filename}.mp3`);

    process.stdout.write(`[${i + 1}/${narrations.length}] ${filename}... `);
    const result = await synthesize(text, outputPath);
    const duration = getAudioDuration(outputPath);
    durations[filename] = duration;
    subtitles[filename] = {
      text,
      words: result.wordBoundaries,
    };
    console.log(`${(result.bytes / 1024).toFixed(0)} KB (${duration}s, ${result.wordBoundaries.length} words)`);
  }

  // Write durations for Remotion composition
  const durationsPath = join(outputDir, "audio-durations.json");
  writeFileSync(durationsPath, JSON.stringify(durations, null, 2));
  console.log(`\nDurations → ${durationsPath}`);

  // Write subtitle timing data
  const subtitlesPath = join(outputDir, "subtitles.json");
  writeFileSync(subtitlesPath, JSON.stringify(subtitles, null, 2));
  console.log(`Subtitles → ${subtitlesPath}`);
  console.log(`morioki: cards narration ready (${narrations.length} clips)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
