# Work Navigator v0.2

Claude Code用の統合Skill。GitHub Issuesを正本として、NOW（次の行動）・WHERE（現在地）・NEXT（暫定候補）を提示します。Anthropic APIキーの追加契約は不要です。Claude Codeの既存認証・利用枠を使い、GitHubは既存のghまたはMCP認証を使います。

## インストール

Git と Claude Code が必要です。付属スクリプトには Node.js 18 以降を推奨します。追加の npm パッケージは不要です。

### 個人用（すべてのプロジェクト）

macOS・Linux のターミナルで実行します。

```sh
git clone --depth 1 https://github.com/kanoi-y/work-navigator.git "$HOME/.claude/skills/work-navigator"
```

Windows の PowerShell で実行する場合は、次のコマンドを使います。

```powershell
git clone --depth 1 https://github.com/kanoi-y/work-navigator.git "$env:USERPROFILE/.claude/skills/work-navigator"
```

### プロジェクト用

対象の Git リポジトリのルートで実行します。個人用とプロジェクト用のどちらかを選んでください。

```sh
git clone --depth 1 https://github.com/kanoi-y/work-navigator.git .claude/skills/work-navigator
```

`SKILL.md` と、実行に使う `scripts/`・`references/` がまとめて入ります。このリポジトリは `SKILL.md` を直下に置く構成のため、GitHub CLI のリポジトリ指定による `gh skill install` では検出できない場合があります。

### 起動と更新

1. GitHub CLI を使う場合は、`gh auth status` で認証を確認し、必要なら `gh auth login` を実行します。同等の情報を取得できる GitHub MCP も使えます。
2. 対象リポジトリを Claude Code（Claude Desktop では Code タブ）で開き、`/work-navigator` を実行します。コマンドが表示されない場合は、新しいセッションを開いてください。
3. 完了報告に合わせて利用を促したい場合は、[CLAUDE.addendum.md](CLAUDE.addendum.md) から必要な項目を対象リポジトリの `CLAUDE.md` に追記します。

クローンで導入した個人用 Skill は、`git -C "$HOME/.claude/skills/work-navigator" pull --ff-only` で更新できます。Windows ではパスの `$HOME` を `$env:USERPROFILE` に、プロジェクト用ではパス全体を `.claude/skills/work-navigator` に置き換えます。

ZIP などから導入した旧版がある場合は、既存の Skill ディレクトリを `.claude/skills/` の外にバックアップしてからクローンしてください。既存の運用設定やキャッシュは元の保存先に残してください。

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

| ファイル | 内容 |
|---|---|
| [SKILL.md](SKILL.md)・[CLAUDE.addendum.md](CLAUDE.addendum.md) | Skill の手順と、既存運用への追記例 |
| [references/](references/) | 状態取得、スキーマ、順位付け、UX、自動化の指針 |
| [scripts/navigate.mjs](scripts/navigate.mjs)・[scripts/workspace.mjs](scripts/workspace.mjs) | 単一・複数プロジェクトの候補を計算し、HTML を生成 |
| [scripts/](scripts/) の `*.test.mjs` | Node.js 標準のテスト |
| [examples/](examples/) | 架空データの JSON と、生成済みの単一・複数プロジェクトの HTML |

## ローカルでの確認

Skill のディレクトリで、同梱のテストを実行できます。

```sh
node --test scripts/*.test.mjs
```

生成済みの [単一プロジェクト版](examples/navigator.html) と [複数プロジェクト版](examples/workspace.html) は、手元のブラウザで開けます。実データから出力する場合は、目的に応じて次のコマンドを使ってください。

```sh
node scripts/navigate.mjs path/to/snapshot.json path/to/output
node scripts/workspace.mjs path/to/workspace.json path/to/output
```

サンプル JSON は取得日時が固定されているため、そのまま再計算すると古いデータとして扱われます。

## 実装範囲と制限

- 実装済み: 順位計算、候補選別、依存サイクル/欠落/鮮度の検査、HTML生成（v2では全体・プロジェクト・タスク・判断資料の階層移動）。
- Claudeに依存する部分: GitHub/セッションの情報取得・JSON正規化、目標の解釈、判断資料の生成、認可された状態更新、Skillの起動。順位計算は入力が正しいことが前提で、LLMの分類誤りを完全には防げない。
- 未実装: 常駐プロセス、Hooksの自動インストール、OSのAmbient表示、リアルタイム更新、連続アニメーション型ズームキャンバス、他セッションの自動起動・自動回答、GitHubへのHTMLからの書き込み。HTMLは読み取り専用スナップショット。Artifactが使えない場合はローカルHTMLを使用。
- 旧版と複数プロジェクトの単体テストを実行できます。Claude Desktop実機や実リポジトリでのE2E確認は未実施。優先順位、15分の鮮度閾値は初期設定で、最適性を実証したものではない。

## 参考

- https://code.claude.com/docs/en/skills
- https://code.claude.com/docs/en/desktop
- https://code.claude.com/docs/en/hooks
- https://docs.github.com/en/rest/issues/issue-dependencies
