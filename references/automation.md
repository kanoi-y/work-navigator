# 自動化への拡張（未導入）

Skillのみでは手動呼び出し/Claudeが関連時に呼ぶ動作。最初はこれで検証する。

1. 既存 CLAUDE.md に同梱 `CLAUDE.addendum.md` の必要部分を追記（既存規約を上書きしない）。実装担当が終了/判断待ちになる時に状態を報告し、Managerが必要時に refresh する。
2. Claude Codeの対応する Hooks（SessionStart、Stop、TaskCompleted 等）の公式仕様を確認。Stopは単なるターン終了なので、完了とは見なさない。フックは状態変化を記録するのみとし、無限ループ、毎ターンのLLM再実行、勝手なGitHub更新を避ける。
3. 常駐表示が必要ならローカルのcollectorを導入し、GitHubの定期取得/イベントとセッション状態を集約。認証は既存の公式手段に任せる。デバウンス、排他制御、エラー時の stale 表示を行う。
4. 次の資料の自動生成は対応環境のスケジュール実行またはセッション間通信などを検討。実行権限、プラン制限、情報公開範囲を確認。更新イベントと人間の承認を混同しない。
5. AmbientをOSのメニューバー等に常駐させる場合は別UIが必要。通常通知は抑制、重大な事象だけ明示的なポリシーで割り込み。ユーザーが停止できること。

参考: https://code.claude.com/docs/en/hooks / https://code.claude.com/docs/en/desktop / https://code.claude.com/docs/en/skills
