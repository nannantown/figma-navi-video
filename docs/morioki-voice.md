# AI Ground の声を morioki に統一する

2026-12-04 オーナー指示「その他声を使っているのも全部」により、新しく作る動画の声を morioki（ノーマル）に固定する。AI 仕事術の手順型リール・4 枚のカードと、休止中の news / Jev / pickup のカードも同じ声を使う。

- 手順型は `scripts/reel.mjs`、カードは `scripts/generate-audio.mjs` が共通の `morioki-voice.mjs` と AivisSpeech クライアントを使う。Edge の import・自動切り替えはない。`TTS_VOICE=edge`・`--voice=keita` 等も拒否する。Engine の準備・合成に失敗したら描画・公開の前に赤で止まる。
- 旧速度の意味を倍率に変換する。手順型は 1.12 → 1.20 → 1.28、カードは 1.30 → 1.40 → 1.50。58 秒以下を目指し、手順型の上限 59 秒（mp4 の実測も確認）・カードの上限 59.5 秒を維持する。1 区間最大 2 回、各見た目の速度違いも合算して音声全体 4 分以内。リールの映像を作れなかった日のカードへの切り替えも同じ声。
- 読み辞書は音声だけに適用し、字幕の表記は元の原稿に戻す。AivisSpeech は語の実測時刻を返さないため、実音声の発話区間をモーラ数で配分して秒の時刻を作る。字幕・打鍵・カーソルは従来と同じ秒の形式を読む。細かな語の時刻は推定値なので、実動画も確認する。
- Engine は AI Trend Daily で確認済みの `scripts/aivis-engine.mjs`（公式 Docker `cpu-1.3.0`、morioki モデル UUID `baaae3c0-7b22-4605-8ba5-80c959b41a48`）。画像取得は最大 3 回、準備開始から morioki の初期化まで合計 5 分。背景で準備を終えて結果を atomic rename で保存し、apt/npm が遅くても準備済みの Engine を誤って期限切れにしない。モデル・BERT を Actions cache に保存する。
- 5 分の Engine 準備と、リールの 8 分の書き出しが失敗した後にもカード音声を作る余地を確保するため、ジョブ上限を 20 → 30 分にした。投稿済み判定・公開記録・Instagram の再試行・投稿先・原稿は変更しない。再試行は保存した動画をそのまま使う。

## 確認

Actions の `daily-video.yml` を **作業ブランチ**で `dry_run=true`、`sample=lesson` にして起動し、`lesson_look=reel` と `lesson_look=cards` の 2 通りを見る。`lesson_look` は検証時だけ適用し、本番は `data/content-format.json` に従う。検証は SNS 資格情報・書き込み用の GitHub token を渡さず、投稿・履歴 commit はしない。

ログの `Voice: morioki (AivisSpeech, reel, …)` / `morioki: reel narration ready`（または cards）と、最後の `Done! … (reel / cards, … s)` を見る。リールがカードに切り替わっていないこと、字幕・打鍵・カーソルのタイミングも artifact の動画で確認する。

`npm test` は Engine 失敗・旧声指定の拒否、カード CLI の音声と元の字幕、リールの音声・秒の時刻、準備の再試行・期限切れを外部通信なしで確認する。`npm run typecheck` も行う。

## 戻し方

この変更を revert する PR を作る。旧声が復活するため、オーナーが音声方針を変えたときだけ行う。見た目を cards に戻しても声は morioki のまま。

一次資料（2026-12-04 確認）: [AivisSpeech Engine 公式 README](https://github.com/Aivis-Project/AivisSpeech-Engine)、[Docker の pull policy](https://docs.docker.com/reference/cli/docker/container/run/#set-the-pull-policy---pull)。
