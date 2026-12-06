# スナップショット契約 v1

`examples/snapshot.json` が完全な例。JSONのトップレベル:

| フィールド | 意味 |
|---|---|
| schemaVersion | 1 |
| repository | OWNER/REPO |
| goal | 承認済み目標。なければ null |
| capturedAt | ISO 8601 UTC取得時刻 |
| coverage | complete / partial / unknown（対象目標の範囲） |
| gaps | 未確認事項の文字列配列 |
| activeActionId | 現在の人間アクションID、なければ null |
| issues | 対象Issue、先行Issueの配列 |
| actions | 人間に関係し得る行動の配列 |

Issue: `id` は `OWNER/REPO#123` 等の一意ID、`title`, `url`, `state`（done / canceled / ready / running / verifying / human_wait / blocked / unknown）、`dependsOn`（確認済みの先行Issue ID配列）、`dependencyStatus`（known / unknown）。`suggestedDependsOn` は任意であり、実際の先行条件に使わない。`milestone` は任意。配列に未収録の依存先は unknown と扱う。循環依存も要確認。実行可能と表示するには先行依存が確認済みかつすべて done であること。

Action: `id`（一意で安定、例 `repo#142:decision:access`）、`issueId`、`title`、`kind`（decision / review / planning / external / investigation）、`owner`（human / ai / unknown）、`state`（ready / pending / done / deferred / unknown）、`priority`（0〜3、3が最重要）、`urgent`（真偽、即時介入ポリシーに合致する根拠がある場合のみ true）、`readySince`（ISO 8601または null）、`requires`（先行Issue ID）、`unlocks`（この行動で直接着手可能になると確認したIssue ID。単なる将来的影響は含めない）、`contextMatch`（現在の作業と同一文脈なら true）、`why`、`doneWhen`、`evidence`（実際のIssue/PR/CI等のURL配列）、`version`（PR SHAまたはIssue updatedAt等、null可）、`packetStatus`（ready / missing / stale）、`packetPath`（任意、ローカルの資料の場所）。

- ready は行動に必要な情報・権限・前提がそろった状態。判断資料の準備状態とは別。reviewは必須ゲート確認済みの場合のみready。
- `unlocks` は手入力の推測ではなく、実際の依存関係と他の前提から確かめたもの。仕様判断で先行Issue全体が完了しないなら、そのIssueの後続すべてをunlock扱いしない。
- activeActionId はユーザーが現在取り組むと決めたもの。提案しただけで自動設定しない。deferred はユーザーが再開を選ぶまで候補外。
- スナップショットに秘密、全文ログ、認証情報を格納しない。URLは http(s) の根拠リンクのみ。
