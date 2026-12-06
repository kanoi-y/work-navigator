# Work Navigator v0.2

Claude Code用の統合Skill。GitHub Issuesを正本として、NOW（次の行動）・WHERE（現在地）・NEXT（暫定候補）を提示します。Anthropic APIキーの追加契約は不要です。Claude Codeの既存認証・利用枠を使い、GitHubは既存のghまたはMCP認証を使います。

## 導入

ZIPを展開し、`work-navigator` ディレクトリ全体を以下のいずれかへコピーします。v0.1を利用中なら旧Skillをバックアップしたうえでディレクトリごと置き換えてください。既存の運用設定やキャッシュは保持してください。

- 個人用（全プロジェクト）: `~/.claude/skills/work-navigator/`
- プロジェクト用: `<repo>/.claude/skills/work-navigator/`
- Windowsの個人用: `%USERPROFILE%\.claude\skills\work-navigator\`

`SKILL.md` が上記ディレクトリ直下にあることを確認。既存のClaude Desktop Codeセッションから見つからない場合は新しいセッションを開く。Node.js 18以降を推奨（外部npmパッケージ不要）。GitHub CLIは `gh auth status` で確認。MCPで同等の取得が可能なら利用してもよい。

Claude DesktopのCodeタブで対象リポジトリを開き、`/work-navigator` を実行する。既存のCLAUDE.mdに `CLAUDE.addendum.md` の必要な項目を追記すれば、自然な完了報告のタイミングでも利用を促せる（強制ではない）。

## 複数プロジェクトの初期設定

Claudeに `/work-navigator workspace` と指示し、管理対象のリポジトリ、プロジェクト名、目標、優先度を伝えます。例：EC (OWNER/shop)、社内ツール (OWNER/internal)、共通基盤 (OWNER/platform)。未指定の対象は勝手に探索しません。登録済みワークスペースがある場合、通常の `/work-navigator` は全体から次の1件を選びます。詳細は `references/workspace.md`。

## 操作

| コマンド | 内容 |
|---|---|
| `/work-navigator` | 状態を再取得し、現在地・次の行動を表示 |
| `/work-navigator next` | 今取り組む行動を確認・提示 |
| `/work-navigator done` | 完了の証拠と権限を確認し、反映後に次の行動を提示 |
| `/work-navigator map` | 残タスクと依存関係を俯瞰 |
| `/work-navigator focus` | 現在の行動を固定し、他の情報を抑える |
| `/work-navigator workspace` | 複数プロジェクトを横断更新し全体地図へ |
| `/work-navigator project ID` | プロジェクトにズーム（現在Actionは維持） |
| `/work-navigator repo OWNER/REPO` | 対象リポジトリを指定 |

## 初回にClaudeへ渡す指示例

> `/work-navigator` を実行し、既存のIssue、PR、CI、依存関係、確認できるClaudeセッションから現在の状態を整理してください。現在の目標と残タスク、私の次の行動をHTMLのArtifactで表示してください。既存の運用規約を維持し、初回はGitHubに書き込まないでください。今後、私が行動を完了したら再計算して次の行動を提示してください。

## 付属ファイル

- `SKILL.md`: 統合ワークフロー
- `CLAUDE.addendum.md`: 既存運用への追記例
- `references/`: 状態取得、スキーマ、順位付け、UX、自動化の指針
- `scripts/navigate.mjs`: 正規化済みJSONから決定論的に候補を計算し、HTMLを描画
- `scripts/navigate.test.mjs`: Node標準テスト8件
- `examples/snapshot.json`: 架空のデータ（固定時刻）
- `examples/navigator.html`: 架空データによるプレビュー。実データとは接続しない。

## ローカルでの確認

Skillのディレクトリで `node --test scripts/*.test.mjs` を実行。固定時刻のサンプルHTMLは `examples/navigator.html` をブラウザで開く。実際のスナップショットを計算するには `node scripts/workspace.mjs path/to/snapshot.json path/to/output` を実行する。サンプルJSONは固定時刻なので現在時刻で実行すると古いデータとして表示される（意図した安全動作）。実データに対して日時を書き換えて鮮度を偽装しない。

## 実装範囲と制限

- 実装済み: 順位計算、候補選別、依存サイクル/欠落/鮮度の検査、HTML生成（v2では全体・プロジェクト・タスク・判断資料の階層移動）。
- Claudeに依存する部分: GitHub/セッションの情報取得・JSON正規化、目標の解釈、判断資料の生成、認可された状態更新、Skillの起動。順位計算は入力が正しいことが前提で、LLMの分類誤りを完全には防げない。
- 未実装: 常駐プロセス、Hooksの自動インストール、OSのAmbient表示、リアルタイム更新、連続アニメーション型ズームキャンバス、他セッションの自動起動・自動回答、GitHubへのHTMLからの書き込み。HTMLは読み取り専用スナップショット。Artifactが使えない場合はローカルHTMLを使用。
- 旧版と複数プロジェクトの単体テストを実行できます。Claude Desktop実機や実リポジトリでのE2E確認は未実施。優先順位、15分の鮮度閾値は初期設定で、最適性を実証したものではない。

## v0.2 追加ファイル

- `scripts/workspace.mjs`: v2計算・階層型HTML（v1も処理可能）
- `scripts/workspace.test.mjs`: 複数プロジェクトの回帰テスト
- `examples/workspace.json`: 3プロジェクトの架空データ
- `examples/workspace.html`: 操作可能なデモ（読み取り専用）
- `references/workspace.md`: スコープ・優先順位・状態契約・UX

## 参考
- https://code.claude.com/docs/en/skills
- https://code.claude.com/docs/en/desktop
- https://code.claude.com/docs/en/hooks
- https://docs.github.com/en/rest/issues/issue-dependencies
