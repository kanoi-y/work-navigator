# Work Navigator

Codex・Claude Code用のSkillです。GitHub Issuesを正本として、NOW（次の行動）、WHERE（現在地）、NEXT（暫定候補）を提示します。GitHubの情報取得には既存のGitHub CLIまたはMCPの認証を使います。

## インストール

[GitHub CLI](https://cli.github.com/) の `gh skill` が使えるバージョンが必要です。`gh auth status` で認証を確認し、必要なら `gh auth login` を実行してください。付属スクリプトには Node.js 18 以降を推奨します。追加の npm パッケージは不要です。

### Codex

```sh
gh skill install kanoi-y/work-navigator work-navigator --agent codex --scope user
```

対象プロジェクトだけで使う場合は、その Git リポジトリのルートで `--scope project` を指定します。インストール後は対象プロジェクトで新しいチャットを開き、`$work-navigator` を選ぶか「Work Navigatorで次の仕事を確認して」と依頼します。

### Claude Code

```sh
gh skill install kanoi-y/work-navigator work-navigator --agent claude-code --scope user
```

対象プロジェクトだけで使う場合は、その Git リポジトリのルートで `--scope project` を指定します。Claude Code（Claude Desktop では Code タブ）で対象リポジトリを開き、`/work-navigator` を実行します。表示されない場合は新しいセッションを開いてください。

### 更新と運用設定

`gh skill install` で入れたSkillは `gh skill update work-navigator` で更新できます。ZIPやクローンから導入した旧版は、Skillの検索対象外の場所にバックアップしてからインストールしてください。既存の運用設定やキャッシュは元の保存先に残してください。

作業完了時にも使う場合は、Codexでは既存の `AGENTS.md` に「判断待ち、レビュー待ち、作業完了の報告時に Work Navigator を使う」と追記できます。Claude Codeでは [CLAUDE.addendum.md](skills/work-navigator/CLAUDE.addendum.md) を参照してください。

公開バージョンと変更履歴は [GitHub Releases](https://github.com/kanoi-y/work-navigator/releases) で確認できます。

## 複数プロジェクトの初期設定

Codexで `$work-navigator workspace`、Claude Codeで `/work-navigator workspace` を呼び出し、管理対象のリポジトリ、プロジェクト名、目標、優先度を伝えます。例：EC (OWNER/shop)、社内ツール (OWNER/internal)、共通基盤 (OWNER/platform)。未指定の対象は勝手に探索しません。登録済みワークスペースがある場合、通常の呼び出しでは全体から次の1件を選びます。詳細は [複数プロジェクトの設定](skills/work-navigator/references/workspace.md) を参照してください。

## 操作

表はClaude Codeの書式です。Codexでは先頭を `$work-navigator` にするか、同じ操作を自然な言葉で依頼できます。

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

## 初回の指示例

> Work Navigatorで、既存のIssue、PR、CI、依存関係と、確認できる作業状況を整理してください。目標・残タスク・私の次の行動を表示してください。今回はGitHubには書き込まないでください。

## CodexでSitesに表示する

Codexでは通常、生成したローカルHTMLを開きます。Sitesが利用できる環境では「Work Navigatorの全体地図をSites用にプレビューして」のように指定できます。Sitesに載せる情報と閲覧範囲を確認してから保存・公開できます。Sitesが使えない場合はローカルHTMLを使います。

Skillのディレクトリから、サンプルを使ってSites用のHTMLを書き出せます。

```sh
node scripts/workspace.mjs examples/workspace.json work-navigator-site --site
```

新しい出力先の `dist/index.html` を静的サイトとして使います。ソースのJSONやローカル資料のパスは同梱されません。表示されるIssue名や根拠URLは掲載前に確認してください。詳しくは [Sitesでの表示](skills/work-navigator/references/ux.md#sitesでの表示) を参照してください。

## 付属ファイル

| ファイル | 内容 |
|---|---|
| [SKILL.md](skills/work-navigator/SKILL.md)・[CLAUDE.addendum.md](skills/work-navigator/CLAUDE.addendum.md) | Skill の手順と、既存運用への追記例 |
| [references/](skills/work-navigator/references/) | 状態取得、スキーマ、順位付け、UX、自動化の指針 |
| [scripts/navigate.mjs](skills/work-navigator/scripts/navigate.mjs)・[scripts/workspace.mjs](skills/work-navigator/scripts/workspace.mjs) | 単一・複数プロジェクトの候補を計算し、HTML を生成 |
| [scripts/](skills/work-navigator/scripts/) の `*.test.mjs` | Node.js 標準のテスト |
| [examples/](skills/work-navigator/examples/) | 架空データの JSON と、生成済みの単一・複数プロジェクトの HTML |

## ローカルでの確認

クローンした場合は `skills/work-navigator/`、インストール済みの場合は Codex の `.agents/skills/work-navigator/` または Claude Code の `.claude/skills/work-navigator/`（個人用はホームディレクトリ配下）を開きます。Skill のディレクトリで、同梱のテストを実行できます。

```sh
node --test scripts/*.test.mjs
```

生成済みの [単一プロジェクト版](skills/work-navigator/examples/navigator.html) と [複数プロジェクト版](skills/work-navigator/examples/workspace.html) は、手元のブラウザで開けます。実データから出力する場合は、目的に応じて次のコマンドを使ってください。

```sh
node scripts/navigate.mjs path/to/snapshot.json path/to/output
node scripts/workspace.mjs path/to/workspace.json path/to/output
```

サンプル JSON は取得日時が固定されているため、そのまま再計算すると古いデータとして扱われます。

## 実装範囲と制限

- 実装済み: 順位計算、候補選別、依存サイクル/欠落/鮮度の検査、HTML生成（v2では全体・プロジェクト・タスク・判断資料の階層移動）。
- エージェントが担当する部分: GitHub/セッションの情報取得・JSON正規化、目標の解釈、判断資料の生成、認可された状態更新、Skillの起動。順位計算は入力が正しいことが前提で、LLMの分類誤りを完全には防げない。
- 未実装: 常駐プロセス、Hooksの自動インストール、OSのAmbient表示、リアルタイム更新、連続アニメーション型ズームキャンバス、他セッションの自動起動・自動回答、GitHubへのHTMLからの書き込み。HTMLは読み取り専用スナップショット。Sitesに置いた画面も、最新の取得結果を再生成して反映するまで更新されません。
- 旧版と複数プロジェクトの単体テストを実行できます。Claude Desktop実機や実リポジトリでのE2E確認は未実施。優先順位、15分の鮮度閾値は初期設定で、最適性を実証したものではない。

## 参考

- [GitHub CLI の Skill インストール](https://cli.github.com/manual/gh_skill_install)
- [CodexのSkills](https://learn.chatgpt.com/docs/build-skills)
- [ChatGPT Sitesの作成](https://learn.chatgpt.com/docs/sites/creating-a-site)
- https://code.claude.com/docs/en/skills
- https://code.claude.com/docs/en/desktop
- https://code.claude.com/docs/en/hooks
- https://docs.github.com/en/rest/issues/issue-dependencies
