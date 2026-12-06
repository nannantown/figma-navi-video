# 朝ルーチン — ビジネス教育

07:30 JST、mainの `docs/routine-prompt.md` → この手順へ。InstagramとYouTubeは同じbusiness動画。現在の入口はBPOなどの意味を普通の言葉と具体例で説明する教材で、抽象的な事業設計の導入ではない。

## 1. 当日とmainを確認

JSTの今日を確かめ、最新mainを読む。`docs/strategy.md`、`docs/genre-experiment.md`、`docs/business-format.md`、`data/content-format.json`、`data/business-episodes.json`、`data/business-stock.json`、`data/performance-history.json` を読む。formatがbusiness以外なら、この手順を使わない。編集済みのオーナー作業を上書きしない。隔離checkout/branch `routine-content-YYYY-MM-DD` を使う。

08:10以降は取り込みできない。08:15以降に当日原稿をpush・PR作成しない。ワークフローの手動実行や過去動画の再投稿で補わない。

## 2. 先に放送記録と教材順を見る

```sh
node scripts/business.mjs next
node scripts/pdca-summary.mjs
```

今日すでにどちらかの媒体で公開されていたら、新しい当日原稿を届けない。使用済みは実際の公開記録で判断し、原稿の存在だけでは判断しない。

初期カリキュラムは次の未使用stockの順で進める。最初はBPO。続けてD2C、B2B/B2C/D2Cの関係、BizDev、PdM、SaaS等を普通の言葉と具体例で説明する。stockの次の教材を当日原稿へ写すときは `date` だけ今日にし、既存のID・主題・意味・出典・図・クイズを勝手に変えない。出典を今日再確認していないのにcheckedOnだけ更新しない。

初期stockを使い終えた後、100テーマ案（`data/business-topics.json`）を参照して新しい回を作る。これは候補であって公開承認済み教材ではない。未確認の用語masterをそのまま読み上げない。まだstockがある段階でも残り7本以下なら、補充の必要性をレポートへ書く。stock補充はこの当日原稿PRに混ぜない。

## 3. 新しい教材を作る場合の出典と説明

- 1本で一つの意味、または混同しやすい二つ/三つの関係を説明する。略語の正式英語名を必ず画面に示し、構成語の意味を普通の日本語につなげる。
- 初めて学ぶ人へ、何をする仕事/仕組みか→身近な具体例→混同しやすい点、の順を基本にする。専門用語で専門用語を説明しない。自分の事業を設計するよう毎回求めない。
- 定義と英語名は一次資料で確認する。会社の例は公式資料、会計・数式は教育/公的資料等を読み、参照URL・title・checkedOn・claimScopeを残す。URLを並べただけで確認済みとしない。
- B2B/B2Cの取引相手、D2Cの経路、SaaSの提供方式、subscriptionの課金を混ぜない。PoC/MVPに固定の順序を置かない。仮想の数値は計算と前提を再確認する。
- 架空の例・金額・予測は画面にも示す。実績、予測、仮説を分ける。出典のない成功保証、体験談、需要の断定をしない。
- 図の関係はdiagramKind/nodes/edgesに明示する。最大4nodes、包含はlabel「含む」。因果を説明していない二つの事実に矢印を付けない。
- 英語正式名・日本語の意味、分類軸、学習目標、4〜8scene、実在/架空の注記、出典と確認日、適用クイズ・選択肢・正解・理由を付ける。`editorialReview` は出典と説明を見直した後に記録する。候補を自動的にreviewedへ上げない。
- チャンネル共通の冒頭・締めは `scripts/business-program.mjs` が一度だけ加える。原稿のscenesやnarrationへ案内文を混ぜない。用語と具体例の本文だけを書く。
- まず声を実測する前提の短い原稿にする。morioki以外へ切り替えたり、字幕を削って尺へ押し込まない。画面は大きな正式名と図を優先し、長い日本語説明を同時に詰め込まない。

## 4. 検査と当日レポート

当日分を `data/business-episodes.json` へ1本だけ追記。既存の原稿を削除・変更しない。

```sh
npm run validate:business
npm run validate:business-stock
npm test
npm run typecheck
```

`data/tts-readings.json` の読みを使う。新語の読み追加は、その回に現れる平易な単語を最大5件・かなのみ・既存変更なし。既存のcore語や番組名の読みは当日PRで変えない。

今日の `docs/pdca/YYYY-MM-DD.md` に、IG/YTを別にした数字、未取得数、今日の内容と出典、未使用stock数、事実/推測/提案を記す。累積viewsを72時間時点の値と呼ばない。配信不足だけで需要なしと決めない。目標値は提案値として扱い、合否はオーナーが判断する。

## 5. レビューして届ける

PRの許可範囲は `data/business-episodes.json` と今日のPDCA、任意で加算だけの `data/tts-readings.json`。strategy、workflow、credentials、stock、format、アカウント設定を当日PRで変えない。

全差分と出典をレビューしてからpushする。PRは開いた時点でmainの `merge-routine-content.yml` が取り込むことがある。mainのコードだけで日付・履歴・許可ファイル・読みを検証し、確認したSHAをsquash mergeする。PRのコードは実行しない。

```sh
node scripts/deliver-jev.mjs --pr=PR番号 --head=検証済みの40桁SHA --prepare
# 自動取り込みを待って、mainへの完全一致を確認:
node scripts/deliver-jev.mjs --pr=PR番号 --head=検証済みの40桁SHA
```

名前はJev時代のままだが、現在のbusiness形式では専用validatorとbusiness台帳を読む。取り込まれなければPR URL/実行状態/未着を報告し、dailyを手動起動しない。08:15は未使用stockから出る。当日stockが公開された後に別原稿をmergeしない。勝手な通知・DM・コメント送信は行わない。
