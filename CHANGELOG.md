# 📜 更新履歴

更新履歴はこのファイルに記録します。見出しは `v版（YYYY-MM-DD）` 形式です。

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
