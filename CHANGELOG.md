# 更新履歴

更新履歴はこのファイルに記録します。見出しは `v版（YYYY-MM-DD）` 形式です。

## v2.0.1（2026-12-09）

### 変更

- コード整形: `.editorconfig` と `.prettierrc.json`（2スペースインデント、LF、末尾改行、ダブルクォート、printWidth 100）を追加し、Web ファイル一式（HTML / CSS / JS / JSON / マニフェスト）を Prettier で統一整形した。挙動・保存形式は変更なし
- ディレクトリ構造: sabasute 等の他サイトと同じフラット構成（ルートに index.html / style.css / app.js / timer-core.js / sw.js、icons・tests は役割別フォルダ）を現行どおり正とし、変更していない
- Service Worker のキャッシュ名を `shuchuya-v3` に更新した（整形後のファイル配信を確実にするため）

## v2.0.0（2026-12-09）

### 変更

- HTML をセマンティック構造へ基礎から再設計（header / nav / main / section / footer、見出し階層、skip link を追加）。見出しの絵文字を廃止した
- CSS をデザイントークン→ベース→レイアウト→コンポーネント→ユーティリティの層構成で再構築。配色・雰囲気は維持し、ダーク／ライト両テーマでコントラスト 4.5:1 以上を確認した
- テーマ切り替えボタンの絵文字表示を SVG アイコン＋aria-pressed に置き換えた（テーマ保存形式は従来どおり）
- フッターをブランド＋説明＋ナビ構成に統一した
- JavaScript は DOM 接続部分の見出し整理のみで、タイマーロジック・保存形式・文言の意味は変更なし
- Service Worker のキャッシュ名を `shuchuya-v2` に更新した


## v1.0.0（2026-11-28）

### 追加

- 単体テストを追加（Web：`tests/`、timer-core.js のロジック 22 件／ Windows：`windows/tests/`、TimerLogic のロジック 53 項目）
- CI（GitHub Actions）を追加。手動実行（workflow_dispatch）にも対応
- DESIGN.md（設計・パリティ棚卸し・判断記録）を追加

### 変更

- リポジトリを同名で作り直し、バージョンを 1.0.0 にリセット。統一開発フロー（Issue → ブランチ → PR → CI → Rebase and merge、Conventional Commits＋英語件名）を採用
- 純粋ロジックを `timer-core.js`（Web）と `windows/TimerLogic.cs`（Windows）に分離（挙動・保存形式は従来どおり）
- Service Worker のキャッシュ名を `shuchuya-v1` に統一（旧コードは v2、旧 README は v1 と食い違っていた）
- GitHub Release はノートのみとし、Windows 版 exe を添付しない運用に変更
