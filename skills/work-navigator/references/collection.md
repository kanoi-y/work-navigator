# 状態取得（読み取り）

## 対象
現在の git remote / `gh repo view --json nameWithOwner,url` で対象を確認。ユーザー指定があれば優先。`gh auth status` の結果を確認し、認証情報やトークンを出力しない。GitHub MCPが利用できれば同等の読み取りを使ってよい。アクセス拒否を回避しない。

## 取得するもの
- 目標、既存のマイルストーン・親Issue・承認済み計画。複数目標ならユーザーの現行目標を優先。
- `gh issue list --state all --limit 100 --json number,title,state,stateReason,url,labels,assignees,milestone,updatedAt` を出発点にする。100件で打ち切らない。対象範囲に応じて `gh api --paginate` 等を使い、すべて取得できなければ partial と記録。
- 関連Issueの本文・コメントは `gh issue view NUMBER --json number,title,body,comments,state,stateReason,url,updatedAt`。対象範囲に必要なものを読む。個人情報・秘密情報をHTMLに複製しない。
- 先行依存は `gh api --paginate repos/OWNER/REPO/issues/NUMBER/dependencies/blocked_by`。新しいghなら `gh issue view NUMBER --json blockedBy,blocking` も使用可能。依存先が対象外なら状態を別途取得するか unknown にする。親子関係は依存関係とは別。
- `gh pr list --state all --limit 100 --json number,title,state,isDraft,headRefName,headRefOid,url,reviewDecision,statusCheckRollup,closingIssuesReferences,updatedAt`。対象PRの最新SHAと必須チェック・レビュー条件を確認。チェックがないことを全合格としない。PRとIssueの紐付けは明示的な参照を優先。Draftや失敗中のPRを人間の通常レビューへ送らない。
- 現在のホストで、対象セッションを読み取る機能が使えるか確認する。Codexでは、利用可能なら対象が特定できるチャットの状態を参照する。Claude Codeでは対応するセッション情報を使う。関係のないチャットやローカルの履歴ファイルを横断検索しない。対象Issueとの明示的な紐付けと、現在の状態・最後の更新時刻を取得。使えない場合は Issue/PR上の明示的な報告に限定し、稼働状況を unknown とする。Stopイベントだけで完了と判定しない。

## 正規化
既存のラベル・Projectフィールド・運用規約を優先し、追加ラベルを自動作成しない。closed + completed は完了候補だが、目標の受け入れ条件が未達なら done としない。not_planned は canceled とし、成功数に含めない。Issueの優先度が未指定なら default 2（仮）と明示。AIの依存関係・優先度の提案は確認済み値と分ける。未知を正常・完了・待機と同一視しない。

## 保存
既存の作業ツリーやGitHubを汚さない。原則 git の共通ディレクトリ（`git rev-parse --path-format=absolute --git-common-dir`）配下の `work-navigator/` へ保存し、書き込みが許可されない場合はユーザーの承認したローカルディレクトリを使う。リポジトリをまたいで共有しない。並列更新は別ファイルに保存し、Managerセッションだけが現在のスナップショットを置き換える。機密を含む可能性があるため公開しない。過去スナップショットは根拠の補助であり、正本ではない。

参考: https://docs.github.com/en/rest/issues/issue-dependencies / https://cli.github.com/manual/gh_issue_view / https://cli.github.com/manual/gh_pr_view
