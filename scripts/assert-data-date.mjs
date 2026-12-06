/**
 * Guard for the recovery workflow (post-today-instagram.yml).
 *
 * That workflow can download an older day's video from its GitHub Release, but
 * generate-data.mjs / generate-caption.mjs always read the working tree's
 * data/enriched-ai-tools.json — which holds *today's* script. Posting an older
 * video with today's tool descriptions is worse than not posting at all, so the
 * run stops here instead.
 *
 * Usage: node scripts/assert-data-date.mjs 20260917
 */
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { readContentFormat, seriesOf, resolveEpisodesPath, LESSON_GENRE } from "./jev.mjs";
import { loadHistory } from "./history.mjs";
import { todayJst } from "./enriched-schema.mjs";
import { loadBusinessInputs, selectBusinessEpisode, BUSINESS_GENRE } from "./business.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export function assertDataDate(tag, dataDate) {
  if (!/^\d{8}$/.test(tag ?? "")) return `date tag must be YYYYMMDD, got ${JSON.stringify(tag)}`;
  const want = `${tag.slice(0, 4)}-${tag.slice(4, 6)}-${tag.slice(6, 8)}`;
  if (dataDate === want) return null;
  return `the script data holds ${dataDate ?? "no date"}, but this run posts the ${want} video — the captions would describe different tools than the video shows. Re-post today's video instead, or check out the commit of ${want} first.`;
}

export function businessRecoveryDate(tag, { file, stock, history, today = todayJst() }) {
  const want = /^\d{8}$/.test(tag ?? "") ? `${tag.slice(0, 4)}-${tag.slice(4, 6)}-${tag.slice(6, 8)}` : null;
  if (want !== today) throw new Error("business recovery without matching captions is today-only; use the original artifact for an older video");
  if (!(history?.videos ?? []).some((v) => v.date === today && v.genre === BUSINESS_GENRE && v.business && (v.videoId || v.instagram?.mediaId))) throw new Error("business video's original content identity is unknown; do not invent captions from the next stock episode");
  return selectBusinessEpisode(file, stock, history, { today }).episode.date;
}

const entry = process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop() ?? "");
if (entry) {
  let dataDate = null;
  // Ledger formats (news / jev): generate-data.mjs renders the ledger's episode
  // for today, so the latest episode is what the captions would describe.
  const format = readContentFormat(root);
  if (format === "business") {
    try {
      const { file, stock } = loadBusinessInputs(root);
      const day = businessRecoveryDate(process.argv[2], { file, stock, history: loadHistory(root) });
      console.log(`Business captions retain the recorded content identity of ${day}`);
    } catch (err) {
      console.error(`::error title=No matching business captions::${err.message}`);
      process.exitCode = 1;
    }
  } else {
  const series = seriesOf(format);
  const jev = Boolean(series);
  const dataPath = jev ? resolveEpisodesPath(root, process.env, series) : join(root, "data/enriched-ai-tools.json");
  try {
    const data = JSON.parse(readFileSync(dataPath, "utf-8"));
    dataDate = jev ? data.episodes?.at(-1)?.date : data.date;
  } catch (err) {
    console.error(`::error title=No script to post::${dataPath} could not be read (${err.message})`);
    process.exit(1);
  }
  // A lesson day posted from the stock (generate-data.mjs falls back the same way again).
  const tagDate = /^\d{8}$/.test(process.argv[2] ?? "") ? `${process.argv[2].slice(0, 4)}-${process.argv[2].slice(4, 6)}-${process.argv[2].slice(6, 8)}` : null;
  // Today only: generate-data.mjs always builds today's lesson, never an earlier day's.
  if (series?.format === "lesson" && tagDate === todayJst() && dataDate !== tagDate && (loadHistory(root)?.videos || []).some((v) => v?.genre === LESSON_GENRE && v.date === tagDate && v.jev?.fallback)) dataDate = tagDate;
  const problem = assertDataDate(process.argv[2], dataDate);
  if (problem) {
    console.error(`::error title=Date mismatch::${problem}`);
    process.exit(1);
  }
  console.log(`Captions and video both belong to ${dataDate}`);
  }
}
