# 📐 設計メモ（DESIGN）

しゅうちゅうやの設計と、作り直し（2026-11-28）にあたっての
パリティ棚卸し・判断記録をまとめる。

## 概要

ポモドーロ式の集中タイマー。Web 版（静的サイト＋PWA）と
Windows 版（.NET 8 / WinForms）の2実装で、タイマーの仕様・
統計の持ち方をそろえている。

- タイマーは終了時刻（endAt）ベース。残り時間は
  `round((endAt - now) / 1000)` で算出するため、タブが
  バックグラウンドでも誤差が蓄積しない。
- フェーズは 集中 → 休憩 → 集中… と自動で切り替わり続ける。
  集中フェーズの完了時にだけ、その日の統計へ
  「セッション +1 / 分数 += 完了時点の設定分数」を記録する。
- 設定変更は、待機・一時停止中なら現在のフェーズへ即時反映
  （残り時間を新しい長さにリセット）、実行中なら次フェーズから反映。

## パリティ棚卸し（旧実装 → 再実装）

### 維持したもの

- 画面構成・文言・DOM id（phaseLabel / ringFg / timeText / stateText /
  startPauseBtn / resetBtn / workInput / breakInput / todaySessions /
  todayMinutes / weekChart / themeToggle）
- タイマー仕様：集中 5〜90分（初期25）/ 休憩 1〜30分（初期5）、
  200ms 間隔の再計算、秒の四捨五入、フェーズ自動切り替え、
  一時停止時の残り時間確定、リセットで集中フェーズ初期状態へ
- 通知音：Web Audio サイン波2音。集中終了 [880, 1174.66] Hz、
  休憩終了はその逆順。間隔 0.22 秒、ゲイン包絡
  （0 → 0.22 を 0.02 秒、指数減衰で +0.35 秒に 0.001、+0.4 秒で停止）
- タブタイトル：待機中のみ既定タイトル、それ以外は
  `MM:SS 集中｜しゅうちゅうや` / `MM:SS 休憩｜しゅうちゅうや`
- 状態ラベル（実行中 / 一時停止中 / 待機中）とボタンラベル
  （▶ 開始 / ⏸ 一時停止 / ▶ 再開）
- プログレスリング：SVG r=88、stroke-dashoffset = 円周 × (1 − 残り/全体)
- 統計表示：今日のセッション数・集中分数、直近7日の棒グラフ
  （高さ = round(分数 / 最大値 × 100)%、最大値は最低1、今日の棒は緑、
  ラベルは `M/D(曜)`、値ラベルは 0 分の日は空）
- localStorage キーと保存形式（**互換性のため不変**）：
  - `shuchuya-settings-v1` = `{"work":..,"break":..}`
  - `shuchuya-stats-v1` = `{"YYYY-MM-DD":{"sessions":..,"minutes":..}}`
  - `shuchuya-theme` = `light` / `dark`（既定ダーク、描画前スクリプトで反映）
- PWA：マニフェスト内容（name / short_name / theme_color #b34a12 /
  background_color #faf4ef / standalone / start_url ./index.html /
  scope ./ / lang ja / アイコン 192・512）は同一。
  Service Worker はインストール時に中核ファイルをキャッシュし、
  同一オリジン GET をキャッシュ優先（なければ取得して保存）で返す
- アイコン PNG（icons/icon-192.png / icon-512.png）はバイナリアセット
  として引き継ぎ（MD5: 192 = 850d860a9e6f07c28f6e6e444f2d9ba7、
  512 = 1947c401b826c31ef82d845d44c91de3）
- Windows 版：フォーム寸法・部品配置・色、GDI+ リング描画
  （トラック #263650、集中 #6a8dff、休憩 #2dd4bf、線幅12、−90°起点）、
  棒グラフ（通常 #384c78、今日は #6a8dff）、今日ラベル
  （`セッション: N 回` / `集中時間: N分`）、タイトルバー表示、
  フェーズ終了音（集中終了 = Exclamation、休憩終了 = Asterisk）、
  保存先 `%APPDATA%\Shuchuya\data.json` と JSON 形式
  （`{"Work":..,"Break":..,"Stats":{...}}`）

### 意図的に変えたもの

- 純粋ロジックの分離（判断記録 #1）
- Service Worker のキャッシュ名を `shuchuya-v1` にした（判断記録 #2）
- CSS の互換エイリアス変数（--surface など、参照されないもの）を
  整理し、休憩色は --accent-2 を直接参照するようにした（見た目は不変）
- テストと CI を新規に追加（判断記録 #3, #4）
- GitHub Release に Windows 版 exe を添付しない運用にした（判断記録 #5）

### 落としたもの

- 機能としての削除はない。

## 判断記録

### #1 純粋ロジックを timer-core.js / TimerLogic.cs に分離した（2026-11-28）

旧 Web 版は app.js 単一ファイルに計算と DOM 操作が混在し、
テストがなかった。再実装では計算だけを `timer-core.js`
（ブラウザでは window.ShuchuyaCore、Node では require 可能）に、
Windows 版も画面に依存しない `TimerLogic.cs`（+ 状態機械
FocusTimer、時刻は注入可能）に分離し、両方に単体テストを付けた。
挙動・保存形式は旧仕様どおりに保っている。

### #2 SW キャッシュ名を shuchuya-v1 に戻した（2026-11-28）

旧実装は README に `shuchuya-v1`、コードは `shuchuya-v2` と
食い違っていた。今回のバージョンリセット（1.0.0）に合わせ、
キャッシュ名も `shuchuya-v1` にそろえた。Service Worker の
有効化時に旧キャッシュは削除されるため、利用者側の影響はない。

### #3 統一開発フローを採用した（2026-11-28）

Issue → ブランチ → PR（Closes #n）→ CI → Rebase and merge、
コミットは Conventional Commits＋英語件名、という横断統一フロー
（aegis-bot で確立）に合わせた。CI（.github/workflows/ci.yml）は
workflow_dispatch でも実行できるようにしてある。

### #4 Windows ロジックテストはコンソールの小プロジェクトにした（2026-11-28）

テストフレームワークを入れず、`windows/tests/` に
TimerLogic.cs をリンクするコンソールアプリとして実装し、
失敗時に終了コード 1 を返す形にした。アプリ本体の csproj からは
`tests/**` を除外し、本体ビルドに混入しないようにしている。

### #5 Release はノートのみとし、exe を添付しない（2026-11-28）

旧リポジトリでは Release v1.0.0 に Windows 版 exe を添付していたが、
横断方針（Release はノートのみ、リリースビルドは各自が
ビルドスクリプトで実施）に合わせて添付しない。Windows 版は
`windows/build.bat` / `windows/build.sh` から各自ビルドする。

### #6 保存形式とキーは互換維持を原則とする（2026-11-28）

localStorage キー・統計形式・Windows の data.json 形式は
既存利用者の設定と実績が乗っているため、再実装でも変更しない。
変更が必要になった場合は移行処理とセットで Issue 化する。
