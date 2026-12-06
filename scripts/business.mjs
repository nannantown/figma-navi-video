/** Business education has its own content contract; AI lesson checks stay unchanged. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { todayJst } from "./enriched-schema.mjs";
import { BUSINESS_PROGRAM } from "./business-program.mjs";

export const BUSINESS_GENRE = "business-education";
export const BUSINESS_TRIAL = 6;
export const BUSINESS_SERIES = { format: "business", genre: BUSINESS_GENRE, trial: BUSINESS_TRIAL, episodesPath: "data/business-episodes.json" };
export const BUSINESS_STOCK_PATH = "data/business-stock.json";
export const DIAGRAM_KINDS = ["flow", "comparison", "equation", "map", "model"];
const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const bad = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u;
const key = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const text = (v, max = 500) => typeof v === "string" && v.trim().length > 0 && Array.from(v).length <= max && !bad.test(v);
const dateOK = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const read = (path) => JSON.parse(readFileSync(path, "utf8"));

/** One formal name may wrap across lines of the same visible scene. */
export function businessNameShown(scene, name) {
  if (typeof name?.text !== "string" || !Array.isArray(scene?.onScreen)) return false;
  const normalized = (s) => String(s).normalize("NFKC").replace(/\s+/g, " ").trim();
  const formal = normalized(name.text.split(/\s*=\s*/).at(-1));
  return normalized((scene?.onScreen ?? []).join(" ")).includes(formal);
}

export function businessFingerprint(episode) {
  const { date, ...content } = episode;
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}
export function businessNarrationHash(episode) {
  const narration = (Array.isArray(episode?.scenes) ? episode.scenes : []).map((s) => s?.narration ?? "").join("").normalize("NFKC").replace(/[\s、。・,.!?！？]/gu, "");
  return createHash("sha256").update(narration).digest("hex");
}

/** SHA-256 of the exact canonical JSON spec; visual version is part of it. */
export function businessPresentation(spec = BUSINESS_PROGRAM) {
  return { version: spec.version, hash: createHash("sha256").update(JSON.stringify(spec)).digest("hex") };
}
const presentationKey = (value) => value ? `${value.version}:${value.hash}` : "legacy-business-no-program";

export function validateBusinessEpisode(ep, { today = todayJst(), requireDate = true } = {}) {
  const errors = [];
  if (!ep || typeof ep !== "object" || Array.isArray(ep)) return ["business episode must be an object"];
  const need = (ok, message) => { if (!ok) errors.push(message); };
  need(!Object.hasOwn(ep, "status") && !Object.hasOwn(ep, "publicationReady") && !Object.hasOwn(ep, "timing"), "proposal status/publicationReady/timing must be normalized out of the active content contract");
  need(key.test(ep.id ?? "") && key.test(ep.topic_key ?? ""), "id and topic_key must be stable lower-case keys");
  if (requireDate) need(dateOK(ep.date) && ep.date <= today, "episode date must be a real day, not in the future");
  need(text(ep.title, 45) && !/[<>]/.test(ep.title), "title must be 1-45 safe characters");
  need(text(ep.learningObjective, 160), "learningObjective is required");
  need(text(ep.classificationAxis, 100), "classificationAxis is required (do not mix customer, delivery and pricing axes)");
  need(Array.isArray(ep.primaryTermIds) && ep.primaryTermIds.length >= 1 && ep.primaryTermIds.length <= 4 && ep.primaryTermIds.every((v) => key.test(v)), "primaryTermIds: 1-4 knowledge IDs required");
  need(Array.isArray(ep.englishNames) && ep.englishNames.length >= 1 && ep.englishNames.length <= 4 && ep.englishNames.every((v) => text(v?.text, 85) && text(v?.meaning, 80)), "englishNames: full English names and Japanese meanings required");
  need(typeof ep.fictionalExample === "boolean" && text(ep.fictionalNote, 100), "example must explicitly identify fictional or real evidence");
  need(ep.editorialReview?.status === "reviewed" && dateOK(ep.editorialReview?.checkedOn) && ep.editorialReview.checkedOn <= today && text(ep.editorialReview?.note, 200), "editorial source review and checkedOn required; candidate terms are not publishable stock");
  const scenes = Array.isArray(ep.scenes) ? ep.scenes : [];
  need(Array.isArray(scenes) && scenes.length >= 4 && scenes.length <= 8, "scenes: 4-8 required");
  const ids = new Set();
  for (const [i, s] of (Array.isArray(scenes) ? scenes : []).entries()) {
    const at = `scene ${i + 1}`;
    need(key.test(s?.id ?? "") && !ids.has(s.id), `${at}: unique safe id required`); ids.add(s?.id);
    need(text(s?.narration, 200), `${at}: narration 1-200 characters required`);
    need(Array.isArray(s?.onScreen) && s.onScreen.length >= 1 && s.onScreen.length <= 5 && s.onScreen.every((v) => text(v, 85)), `${at}: 1-5 short onScreen lines required`);
    need(DIAGRAM_KINDS.includes(s?.diagramKind), `${at}: explicit diagramKind required`);
    need(text(s?.diagram, 240), `${at}: diagram explanation required`);
    need(Array.isArray(s?.diagramNodes) && s.diagramNodes.length >= 1 && s.diagramNodes.length <= 4 && s.diagramNodes.every((v) => text(v, 65)), `${at}: 1-4 explicit diagramNodes required`);
    need(Array.isArray(s?.diagramEdges) && s.diagramEdges.length <= 5 && s.diagramEdges.every((e) => Number.isInteger(e?.from) && Number.isInteger(e?.to) && e.from >= 0 && e.to >= 0 && e.from < (s.diagramNodes?.length ?? 0) && e.to < (s.diagramNodes?.length ?? 0) && e.from !== e.to && (e.label == null || text(e.label, 12))), `${at}: diagramEdges must point at existing nodes`);
    if (s?.diagramKind === "model") need(s.diagramNodes?.length === 4, `${at}: model has exactly four questions`);
  }
  const narration = scenes.map((s) => s?.narration ?? "").join("\n");
  need(Array.from(narration).length <= 780, "narration too long; split the topic before rendering");
  need(!narration.includes(BUSINESS_PROGRAM.outro.narration), "shared channel closing belongs in the program, never in the lesson script");
  need(!/(?:必ず|絶対に)(?:儲か|成功|稼げ)|元本保証/u.test(narration), "unsupported guaranteed financial outcomes are forbidden");
  const shown = scenes.flatMap((s) => Array.isArray(s?.onScreen) ? s.onScreen : []).join("\n");
  for (const n of Array.isArray(ep.englishNames) ? ep.englishNames : []) need(scenes.some((s) => businessNameShown(s, n)), `full English name must appear together on one scene: ${n?.text}`);
  if (ep.fictionalExample) need(/架空|仮想|説明用|仮定/u.test(shown), "fictional examples/numbers must be identified on screen");
  const refs = Array.isArray(ep.references) ? ep.references : [];
  need(Array.isArray(refs) && refs.length >= 1 && refs.length <= 5, "references: 1-5 checked sources required");
  for (const r of refs ?? []) {
    let url; try { url = new URL(r.url); } catch { /* error below */ }
    need(url?.protocol === "https:" && !url.username && !url.password && !["localhost", "127.0.0.1"].includes(url.hostname), "reference URL must be public HTTPS without credentials");
    need(text(r?.title, 180) && text(r?.claimScope, 220) && dateOK(r?.checkedOn) && r.checkedOn <= today, "each source needs title, claimScope and checkedOn");
  }
  const q = ep.applicationQuiz;
  need(text(q?.question, 140) && Array.isArray(q?.options) && q.options.length >= 2 && q.options.length <= 4 && q.options.every((v) => text(v, 100)) && Number.isInteger(q?.correctIndex) && q.correctIndex >= 0 && q.correctIndex < (q.options?.length ?? 0) && text(q?.explanation, 220), "applicationQuiz needs a question, answer choices, valid answer and explanation");
  return errors;
}

export function validateBusinessLedger(file, { date = todayJst(), today = todayJst(), pickLatest = false, history = null } = {}) {
  const errors = [], eps = file?.episodes;
  if (!Array.isArray(eps)) return { errors: ["episodes must be an array"], warnings: [], episode: null };
  const dates = new Set(), keys = new Set(), ids = new Set(), narration = new Set();
  let last = "";
  for (const ep of eps) {
    errors.push(...validateBusinessEpisode(ep, { today }).map((e) => `${ep?.date ?? "?"}: ${e}`));
    if (!ep || typeof ep !== "object" || Array.isArray(ep)) continue;
    if (dates.has(ep.date) || ep.date < last) errors.push("ledger days must be unique and ascending");
    if (keys.has(ep.topic_key) || ids.has(ep.id) || narration.has(businessNarrationHash(ep))) errors.push("ledger must not repeat a topic_key, id or narration");
    narration.add(businessNarrationHash(ep));
    dates.add(ep.date); keys.add(ep.topic_key); ids.add(ep.id); last = ep.date;
  }
  const episode = pickLatest ? eps.at(-1) : eps.find((e) => e.date === date);
  if (!episode) errors.push(`no episode for ${date}`);
  for (const v of history?.videos ?? []) {
    if (v.genre !== BUSINESS_GENRE || v.skip || !v.business) continue;
    if (v.date < date && episode && (v.business.topicKey === episode.topic_key || v.business.id === episode.id || v.business.narrationHash === businessNarrationHash(episode))) errors.push(`topic was already posted on ${v.date}`);
    if (v.date === date && episode && v.business.fingerprint !== businessFingerprint(episode)) errors.push(`today already aired a different business episode; close the late routine PR`);
    if (!v.business.fallback && v.date < date && !eps.some((e) => e.date === v.date && e.topic_key === v.business.topicKey && businessFingerprint(e) === v.business.fingerprint)) errors.push(`posted ledger episode ${v.date} must not be removed, re-keyed or rewritten`);
  }
  return { errors, warnings: [], episode: episode ?? null };
}

export function unusedBusinessStock(stock, file, history, today = todayJst()) {
  // A written ledger is not proof of publication. A failed day's first lesson
  // remains available; only a recorded live post consumes an evergreen episode.
  const used = new Set(), ids = new Set(), hashes = new Set();
  for (const v of history?.videos ?? []) if (v.genre === BUSINESS_GENRE && !v.skip && v.date <= today) {
    used.add(v.business?.topicKey); ids.add(v.business?.id); hashes.add(v.business?.narrationHash);
  }
  return (stock?.episodes ?? []).filter((e) => !used.has(e.topic_key) && !ids.has(e.id) && !hashes.has(businessNarrationHash(e)));
}

export function selectBusinessEpisode(file, stock, history, { today = todayJst(), verification = false } = {}) {
  if (!verification && !Array.isArray(history?.videos)) throw new Error("business publication history is unavailable; stopped rather than treating it as unused stock");
  if (!verification && (history?.videos ?? []).some((v) => v.date === today && v.genre !== BUSINESS_GENRE && (v.videoId || v.instagram?.mediaId))) throw new Error("a different format already aired today; wait for the next 08:15, or use the archived Instagram retry");
  const posted = (history?.videos ?? []).find((v) => v.date === today && v.genre === BUSINESS_GENRE && v.business && !v.skip);
  if (posted && !verification) {
    const same = [...(file?.episodes ?? []), ...(stock?.episodes ?? [])].map((e) => ({ ...e, date: today })).find((e) => businessFingerprint(e) === posted.business.fingerprint);
    if (!same) throw new Error("today's posted business content changed or is unavailable; use the archived Instagram retry");
    const errors = validateBusinessEpisode(same, { today });
    if (errors.length) throw new Error(errors.join("\n"));
    const presentation = posted.business.presentation;
    if (presentation && presentationKey(presentation) !== presentationKey(businessPresentation())) throw new Error("today's business presentation changed; recover the archived original video and captions");
    return { episode: same, fallback: posted.business.fallback, programSpec: presentation ? BUSINESS_PROGRAM : null };
  }
  if (verification) {
    const episode = (file?.episodes?.at(-1) ?? stock?.episodes?.[0]);
    const errors = validateBusinessEpisode(episode, { today, requireDate: false });
    if (errors.length) throw new Error(errors.join("\n"));
    return { episode: { ...episode, date: today }, fallback: false };
  }
  const checked = validateBusinessLedger(file, { date: today, today, history });
  if (!checked.errors.length) {
    const started = (history?.videos ?? []).some((v) => v.genre === BUSINESS_GENRE && !v.skip && (v.videoId || v.instagram?.mediaId));
    const first = stock?.episodes?.find((e) => e.id === stock.requiredFirstId);
    if (!started && first && businessFingerprint(checked.episode) !== businessFingerprint(first)) {
      console.log(`::warning title=初回教材の順序::the first business publication must be ${first.id}; the reviewed first stock takes precedence`);
      return { episode: { ...first, date: today }, fallback: true };
    }
    return { episode: checked.episode, fallback: false };
  }
  // An invalid submitted ledger is not hidden by a stock post. Only a missing day
  // in an otherwise valid append-only ledger may take the next reviewed lesson.
  if (checked.errors.some((e) => e !== `no episode for ${today}`)) throw new Error(checked.errors.join("\n"));
  const episode = unusedBusinessStock(stock, file, history, today)[0];
  if (!episode) throw new Error("business stock exhausted; research and review a new episode before posting");
  const dated = { ...episode, date: today };
  const errors = validateBusinessEpisode(dated, { today });
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(`::warning title=予備のビジネス教材::${today}: reviewed stock ${episode.id} (today's routine was not delivered)`);
  return { episode: dated, fallback: true };
}

export function toBusinessVideoData(episode, { fallback = false, programSpec = BUSINESS_PROGRAM } = {}) {
  return {
    meta: { mode: "business", genre: BUSINESS_GENRE, trial: BUSINESS_TRIAL, date: episode.date, headline: episode.title, sourceLabel: "確認済みの一次資料", titleTag: "ビジネス基礎" },
    tools: [],
    business: { id: episode.id, topicKey: episode.topic_key, primaryTermIds: episode.primaryTermIds, classificationAxis: episode.classificationAxis, references: episode.references, fingerprint: businessFingerprint(episode), narrationHash: businessNarrationHash(episode), fallback, ...(programSpec ? { presentation: businessPresentation(programSpec) } : {}) },
    episode,
    ...(programSpec ? { programSpec: structuredClone(programSpec) } : {}),
  };
}

/** Both platforms on one day must keep the identity of the first live post. */
export function assertBusinessPostIdentity(data, { history, receipts = {}, date }) {
  const existing = (history?.videos ?? []).find((v) => v.date === date && (v.videoId || v.instagram?.mediaId));
  const contexts = Object.values(receipts).filter((s) => s.status === "succeeded").map((s) => s.context?.["trending-data.json"]);
  if (data?.meta?.mode !== "business" && existing?.genre !== BUSINESS_GENRE && !contexts.some((c) => c?.meta?.mode === "business")) return;
  if (!Array.isArray(history?.videos)) throw new Error("live business publication history is unavailable; do not publish from a stale or missing record");
  const fingerprint = data?.business?.fingerprint;
  if (data?.meta?.mode !== "business" || data.meta.genre !== BUSINESS_GENRE || data.meta.date !== date || data.episode?.date !== date || !fingerprint || fingerprint !== businessFingerprint(data.episode) || data.business.id !== data.episode.id || data.business.topicKey !== data.episode.topic_key || data.business.narrationHash !== businessNarrationHash(data.episode)) throw new Error("business publication identity is invalid; use the archived retry");
  const presentation = data.programSpec ? businessPresentation(data.programSpec) : null;
  if (presentationKey(data.business.presentation) !== presentationKey(presentation)) throw new Error("business presentation hash does not match its shared copy and visual version");
  for (const prior of history.videos) {
    if (prior.date >= date || prior.genre !== BUSINESS_GENRE || !(prior.videoId || prior.instagram?.mediaId)) continue;
    if (!prior.business?.id || !prior.business.topicKey || !prior.business.narrationHash) throw new Error("a prior business publication has unknown content identity; reconcile its record first");
    if (prior.business.id === data.episode.id || prior.business.topicKey === data.episode.topic_key || prior.business.narrationHash === businessNarrationHash(data.episode)) throw new Error(`business content already aired on ${prior.date}; live history overrides the stale checkout`);
  }
  if (existing && (existing.genre !== BUSINESS_GENRE || existing.business?.fingerprint !== fingerprint)) throw new Error("different content already aired today; never pair a new business video with the other platform's old lesson");
  if (existing && presentationKey(existing.business?.presentation) !== presentationKey(presentation)) throw new Error("different business presentation already aired today; use the original archived video");
  if (contexts.some((c) => c?.meta?.mode !== "business" || c.business?.fingerprint !== fingerprint)) throw new Error("saved publication receipt belongs to different or unknown content; use the archived retry");
  if (contexts.some((c) => presentationKey(c.business?.presentation) !== presentationKey(presentation))) throw new Error("saved receipt has another business presentation; preserve the archived original");
  // A known YouTube post skips both uploads and must still restore its original
  // context. Only an Instagram-only success can add a newly rendered YouTube.
  const addsYouTube = !(existing?.videoId || receipts.youtube?.result?.videoId) && Boolean(existing?.instagram?.mediaId || receipts.instagram?.result?.mediaId);
  if (addsYouTube) {
    const cue = data.render?.coverOffsetMs;
    const differs = (saved) => Number.isInteger(cue) && Number.isInteger(saved) && cue !== saved;
    if (existing && differs(existing.coverOffsetMs)) throw new Error("business cover cue differs from the saved publication; use its original archived video");
    if (contexts.some((c) => differs(c?.render?.coverOffsetMs))) throw new Error("business cover cue differs from the saved receipt; use its original archived video");
  }
}

export function buildBusinessCaptions(data, { today = todayJst() } = {}) {
  const errors = validateBusinessEpisode(data.episode, { today });
  if (errors.length || data.episode?.date !== data.meta?.date) throw new Error(`invalid business captions: ${errors.join(" / ") || "date mismatch"}`);
  const e = data.episode, day = data.meta.date, names = e.englishNames.map((n) => `${n.text}：${n.meaning}`).join("\n");
  const body = [e.title, "", names, "", `分類する軸：${e.classificationAxis}`, e.learningObjective, "", e.fictionalNote, "", `確かめる問い：${e.applicationQuiz.question}`, ...e.applicationQuiz.options.map((o, i) => `${i + 1}. ${o}`), `答え：${e.applicationQuiz.correctIndex + 1}。${e.applicationQuiz.explanation}`, "", "保存して、あとで見返してみてください。", "", "出典：", ...e.references.map((r) => `${r.title}（確認 ${r.checkedOn}）\n${r.url}`), "", "#ビジネス基礎 #事業づくり #図解で学ぶ"].join("\n");
  const title = `【ビジネス基礎】${e.title}｜${day.replaceAll("-", "/")} #Shorts`;
  if (title.length > 100 || /[<>]/.test(title) || Buffer.byteLength(body) > 5000 || Array.from(body).length > 2200) throw new Error("business captions exceed platform limits; shorten the reviewed episode, never drop its evidence");
  return { date: { full: day.replaceAll("-", "/"), compact: day.replaceAll("-", "") }, youtube: { title, titleTemplate: "business", description: body, tags: ["ビジネス基礎", "事業づくり", "図解", "Shorts"], categoryId: "27" }, instagram: body };
}

export function loadBusinessInputs(root = rootDir, env = process.env, verification = false) {
  if (env.BUSINESS_EPISODES_PATH && !verification) throw new Error("BUSINESS_EPISODES_PATH is verification-only");
  const path = env.BUSINESS_EPISODES_PATH || BUSINESS_SERIES.episodesPath;
  return { file: read(isAbsolute(path) ? path : join(root, path)), stock: read(join(root, BUSINESS_STOCK_PATH)) };
}

function cli(args) {
  const cmd = args[0] || "validate";
  const file = read(join(rootDir, BUSINESS_SERIES.episodesPath)), stock = read(join(rootDir, BUSINESS_STOCK_PATH));
  const historyPath = join(rootDir, "data/performance-history.json"), history = existsSync(historyPath) ? read(historyPath) : { videos: [] };
  if (cmd === "next") { console.log(JSON.stringify({ today: todayJst(), stockLeft: unusedBusinessStock(stock, file, history).length, next: unusedBusinessStock(stock, file, history)[0]?.id ?? null }, null, 2)); return; }
  const errors = cmd === "validate-stock" ? (stock.episodes ?? []).flatMap((e) => validateBusinessEpisode(e, { requireDate: false }).map((p) => `${e.id}: ${p}`)) : validateBusinessLedger(file, { history }).errors;
  if (cmd === "validate-stock" && (!stock.episodes?.length || new Set(stock.episodes.map((e) => e.topic_key)).size !== stock.episodes.length || new Set(stock.episodes.map((e) => e.id)).size !== stock.episodes.length || new Set(stock.episodes.map(businessNarrationHash)).size !== stock.episodes.length)) errors.push("stock must be nonempty with unique topics, IDs and narration");
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(`OK business ${cmd}`);
}
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try { cli(process.argv.slice(2)); } catch (err) { console.error(err.message); process.exitCode = 1; }
}
