/** Keep business evidence separate from prior AI formats and from the other platform. */
import { BUSINESS_GENRE, BUSINESS_TRIAL } from "./business.mjs";
const add = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const median = (values) => { const a = values.filter(Number.isFinite).sort((a, b) => a - b); return a.length ? (a[Math.floor((a.length - 1) / 2)] + a[Math.ceil((a.length - 1) / 2)]) / 2 : null; };
const fmt = (v) => v == null ? "未取得" : String(v);

export function businessWindow(history, { today, days }) {
  const from = add(today, -days), to = add(today, -1);
  const rows = (history.videos ?? []).filter((v) => v.genre === BUSINESS_GENRE && !v.skip && v.date >= from && v.date <= to && (v.videoId || v.instagram?.mediaId));
  const igViews = rows.map((r) => r.instagram?.views).filter(Number.isFinite);
  const saves = rows.map((r) => r.instagram?.saved).filter(Number.isFinite);
  const shares = rows.map((r) => r.instagram?.shares).filter(Number.isFinite);
  const ytViews = rows.filter((r) => r.stats?.updatedAt).map((r) => r.stats.views).filter(Number.isFinite);
  return { from, to, posts: rows.length, ig: { n: igViews.length, median: median(igViews), savedN: saves.length, saved: saves.length ? saves.reduce((n, v) => n + v, 0) : null, sharesN: shares.length, shares: shares.length ? shares.reduce((n, v) => n + v, 0) : null }, yt: { n: ytViews.length, median: median(ytViews) } };
}

export function renderBusinessPdca(history, { today }) {
  const actual = (history.videos ?? []).filter((r) => r.genre === BUSINESS_GENRE && !r.skip && (r.videoId || r.instagram?.mediaId)).sort((a, b) => a.date.localeCompare(b.date));
  const first = actual[0]?.date ?? null;
  const lines = ["## ビジネス教育の投稿と検証", "", `試行 #${BUSINESS_TRIAL}。開始日 S/F: ${first ?? "未開始（最初の実投稿で確定）"}。${first ? `最初の14日レビュー: ${add(first, 14)}。` : "予定日を固定しない。"}`, "", "| 完了日の窓 | 投稿数 | IG views中央値（取得n） | IG保存合計（取得n） | IGシェア合計（取得n） | YT views中央値（取得n） |", "|---|---:|---:|---:|---:|---:|"];
  for (const days of [14, 30]) {
    const r = businessWindow(history, { today, days });
    lines.push(`| ${r.from}〜${r.to} | ${r.posts} | ${fmt(r.ig.median)} (${r.ig.n}) | ${fmt(r.ig.saved)} (${r.ig.savedN}) | ${fmt(r.ig.shares)} (${r.ig.sharesN}) | ${fmt(r.yt.median)} (${r.yt.n}) |`);
  }
  lines.push("", "IGとYTは別々に評価。上表は期間中投稿の保存済み累積値で、アカウントの期間内総再生ではない。公開72時間時点の定点値は現状保存していないので、72時間条件の合否をこの表だけで判定しない。未取得は0と扱わない。旧AI仕事術・旧Product Huntの投稿や合格閾値を混ぜない。", "", "判定はオーナー。保存・シェア、対象者の回答、無料復習への自発的再訪を確かめ、再生不足だけで需要なしとは結論しない。", "", "### 投稿した教材", "", ...actual.slice(-30).map((r) => `- ${r.date}: ${r.business?.id ?? "ID不明"} / ${r.business?.topicKey ?? "topic不明"}${r.business?.fallback ? "（予備stock）" : ""}`));
  return lines.join("\n");
}
