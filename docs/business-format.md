# ビジネス教育 — AI Ground の専用形式

2026-12-06 オーナー決定「ビジネス教育へ全面転換する」。Instagram @ai_ground_school と YouTube @ai_ground_daily の両方へ、同じ動画を1日1本出す。既存のアカウントID・接続・@は維持する。プロフィールの実設定はこの変更に含めない。

同日の訂正「最初はBPOとは何かとかそういう感じの説明でいこうよ」を優先する。入口は **BPO / D2C / B2BとB2Cの関係 / BizDev / PdM / SaaS**。普通の言葉と具体例で「何をすることか」「どこが違うか」を説明する。抽象的なビジネスモデルの定義や「自分の事業を設計しよう」を初回にしない。略語の羅列・綴りの暗記で終わらせない。

## データと検査

- `data/content-format.json` の `format: business` が現在の入口。旧lesson/news/jev/pickupは休止で残す。AI lessonの必須条件を緩めてbusinessを通す経路は作らない。
- 当日の原稿は `data/business-episodes.json`。日付順の追記だけ。過去の放送内容はfingerprintで保護する。
- 当日原稿がないときは `data/business-stock.json` の、まだ実際に公開していない先頭の確認済み教材を使う。原稿が書かれただけでは使用済みにしない。ID・topic_key・ナレーションのhashを照合して再掲を防ぐ。
- stockは検証済みの初期教材だけ。編集資料のstatus/publicationReady/timingはactive形式へ持ち込まず、editorialReview.status=reviewedを出典・概念のgateにする。音声・映像・尺のruntime検査は別に必須。候補masterには未確認語が多数あり、候補一覧をそのままstockや公開原稿として使わない。
- `scripts/business.mjs` が正式英語名と日本語の意味、分類軸、出典URL・確認日・支える主張、実在/架空の明示、適用クイズと正解理由、図のnodes/edgesを必須にする。出典を読んだ事実と内容の正確さは原稿レビューでも確かめる。
- 正式英語名は必ず表示する。`diagramKind` はflow/comparison/equation/map/model。矢印・包含はデータで明示し、描画時に説明文から推測しない。初回にmodelの4問を固定しない。
- 仮想例・仮想数値は画面にも明示。公式製品の機能は確認日現在の実在例として区別する。誇大な成功・利益の保証はしない。

検査:

```sh
npm run validate:business-stock
node scripts/business.mjs next
# 当日原稿を追記してから:
npm run validate:business
npm test
npm run typecheck
```

## 映像と声

`BusinessEducation` compositionが専用の図解を描く。声はmoriokiノーマル固定、旧声へのfallbackはしない。4分の共通音声予算内で1.15→1.25→1.35倍を試し、実音声のffprobe計測からsceneを組む。正式名の場面は少なくとも7秒、各sceneは少なくとも3秒を確保する。

compositionは1767frames/30fps（58.9秒）以内。AAC末尾の余裕を取り、完成MP4もffprobeで **59秒以内** を必須にする。声・字幕・尺・描画が成立しなければ投稿前に停止し、旧AI仕事術の動画へ置き換えない。カバーは先頭の問いが読めるframe45、同じ位置をIG thumb_offsetに記録する。

正式名の見やすさと字幕量は実際のスマートフォン相当の画面で確認する。台本の編集用秒数を実測値と呼ばない。

## 毎朝と回復

既存の07:30原稿routineは `docs/routine-prompt.md` を読み、この形式の手順へ進む。別の自動化を重複作成しない。原稿の自動取り込みは08:10まで、配信clockは08:15、GitHub cronは08:46のbackup。共有キュー・broadcast-day guard・公開前journal・既知ID照合・Instagramのarchive retryを維持する。

初回日は固定しない。main統合後の次の08:15で実際に最初のbusiness動画が公開された日をS/Fとする。朝の稼働中に切り替えない。当日に旧形式がどちらかへ公開済みなら、dailyの再実行で新businessをもう片方へ出さず停止する。

Instagramのみ失敗した場合は `post-today-instagram.yml` が同じ動画・同じcaptionをarchiveから回復する。captionの一致するartifactがない場合の再生成は、今日・既知のbusiness fingerprint一致に限る。過去動画に今の原稿を付けない。公開済みの行は、後から生成した別形式のmetadataで上書きしない。

businessの実公開identityは、予備stock・routine台帳のどちら経由でも90日を過ぎて保持する。stock枯渇・未確認教材・未知の公開結果は停止理由として明示し、再掲で埋めない。

## 計測と戻し方

`node scripts/pdca-summary.mjs` はbusiness専用集計へ進む。IG/YTを別にし、旧AIやProduct Huntと混ぜない。未取得はnull。現在の履歴は累積値なので、公開72時間後のスナップショットによる合否を自動判定しない。検証目標値は企画上の提案で、業界相場や需要の実証ではない。

戻すときは、稼働中のrunがない時間に `data/content-format.json` を旧 `lesson` へ戻すPRをレビューする。businessのreader・履歴保持・fingerprint・当日content照合は残す。当日分を別形式で再投稿しない。S/Fと終了日は実公開に合わせて台帳へ記録する。プロフィールの変更はオーナーの別操作。
