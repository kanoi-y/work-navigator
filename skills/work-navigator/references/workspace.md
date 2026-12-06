# Workspace v2（複数プロジェクト）

## 対象範囲と正本
ユーザーが明示したプロジェクトだけを登録する。組織の全リポジトリを無断で探索しない。プロジェクトIDは安定した任意の文字列、表示名・対象リポジトリ・承認済み目標・プロジェクト間優先度を記録する。1プロジェクトは複数リポジトリを含められる。同じリポジトリを異なるプロジェクトで使う場合はIssueの所属を重複させない。所属不明は未確認にする。GitHub Issues/PR/CIが正本、JSONは読み取りモデル。優先度はユーザー方針に基づく0〜3（未指定は2の暫定値、gapsで明示）。複数プロジェクトで比較できる基準を使用する。

個人用Skillは Codex なら `~/.agents/skills/work-navigator/`、Claude Code なら `~/.claude/skills/work-navigator/` に置く。ワークスペースの対象設定・スナップショットはSkill本体とは別の、ユーザー承認済みローカルディレクトリ（例 `~/.local/share/work-navigator/<workspace-id>/`）に保存する。単一プロジェクトのキャッシュと分離し、Managerのみが統合スナップショットを更新する。既存の保存先を無断移行しない。機密が混在する可能性があるのでローカル限定。Artifactの共有やSitesへの掲載は、対象の内容と閲覧範囲の許可を確認する。

## 収集とデータ契約
各プロジェクトを collection.md に従って独立収集。GitHub CLIでは `gh issue list --repo OWNER/REPO ...` など明示的に対象を指定。対象外依存は許可済みの範囲でのみ確認し、取得不可ならIDを残して未確認とする。各プロジェクトの `capturedAt` は実際の取得時刻。失敗したプロジェクトを消さず、partial/unknownとgapsに記録し、古い時刻を更新しない。古いプロジェクトの候補や実行状況を最新扱いしない。

`examples/workspace.json` が完全な例。トップレベルは `schemaVersion: 2`, `workspace`（表示名）, `capturedAt`（統合時刻）, `coverage`, `gaps`, `activeActionId`（全体で1件またはnull）, `projects`。
各project: `id`, `name`, `repositories`（OWNER/REPO配列）, `goal`（文字列またはnull）, `priority`（0〜3）, `capturedAt`, `coverage`, `gaps`, `issues`, `actions`。Issue/Actionの内部契約は state-contract.md を継承。全Issue ID・Action IDはワークスペース内で一意。依存IDはプロジェクトをまたげる。projectIdとprojectPriorityはスクリプトが所属から導出し、入力の同名値を信用しない。coverage=completeは設定対象すべてが取得できたことを意味し、全社の完全把握を意味しない。

## 順位・集中維持
全体でHuman Actionを1件選ぶ。緊急性、現在の有効なActionの固定（緊急例外）、プロジェクト優先度、Action優先度、確認済みの直接解放件数、文脈の一致、待機時間、安定IDの順。ユーザーが優先度を変更できる。古いプロジェクト（15分超、未来1分超、時刻無効）はIssue/Actionをunknownにして候補から除外し、他プロジェクトの依存判定でも完了扱いしない。全体が古い場合は候補を表示しない。部分取得のときは確認済みの候補であって全体最適とは断言しない。activeActionIdが無効なときは勝手に完了扱いせず、再確認を促す。閲覧のズーム操作はAction選択・優先順位・正本の状態を変えない。

## Semantic Zoom
- Focus（初期表示）: 全体で選ばれたNOW 1件、WHY、DONE、所属プロジェクトの目標、局所的な現在地、折りたたんだNEXT。無関係な他プロジェクトの個別情報は表示しない。
- Workspace: プロジェクト単位のカード、目標、確認済みの完了件数、候補件数、横断依存関係。クリックでプロジェクトへ。
- Project: 当該プロジェクトのWork Map（確認済み先行関係）、残タスク、候補、横断依存。ノードクリック/キーボードでIssue詳細へ。
- Task: 先行・後続、状態、関連Action、根拠のIssue。
- Action: WHY、DONE、検証根拠リンク、生成済み資料の場所。ローカル資料は起動したチャットから開く。Sites向けにはローカルパスを省く。

パンくずと戻るボタンを常時表示。Focusと全体地図へ直接移動できる。DOMの切り替えだけで情報の粒度を変える（連続アニメーション式ズームは未実装）。画面上のボタンは読み取り専用。次のActionを完了させるには、Codexでは `$work-navigator done`、Claude Codeでは `/work-navigator done` を使う。根拠と権限の確認後、全プロジェクトを再取得する。古いHTMLのボタンは状態を書き換えない。Ambientはヘッダーの集約状態のみ。OS常駐・バックグラウンド収集は未実装。ブラウザ/Artifact環境でJavaScriptが制限されると階層移動できないため、ローカルブラウザまたはJavaScriptに対応する表示先を使う。
