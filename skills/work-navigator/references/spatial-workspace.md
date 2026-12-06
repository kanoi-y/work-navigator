# Work Navigator v0.3 — Spatial Workspace 開発仕様書

- バージョン: 0.3
- 対象: Work Navigator v0.2 からの拡張
- ステータス: 実装仕様と運用
- 実行基盤: Claude Code Skill / GitHub Issues / ローカルHTML / Claude Artifacts

## 1. 背景と目的

AI主導開発では複数のプロジェクトやAIセッションが並列に進行する。一方、人間は原則として一つの認知的作業に集中したい。タスクの探索、優先順位の判断、現状の再整理、コンテキストの復元に人間の注意力を消費することは避けたい。

v0.2は複数プロジェクトの状態を集約し、Next Actionを提示する。さらに、Workspace / Project / Focus / 詳細を階層的に切り替えられる。しかし画面切り替えが中心であり、同じ仕事空間を連続的に移動しているという感覚は十分ではない。

v0.3では、Google Mapsのように、複数プロジェクトと個々の仕事が一つの連続した二次元座標空間に存在する **Spatial Workspace** を実現する。ズームアウトすれば全体を俯瞰でき、ズームインすればタスクや具体的な判断資料が現れる。

最上位の目的は、地図の探索そのものではなく、**人間が次の仕事を探さなくても、全体の中の現在地を理解しながら、一つの仕事に集中できること**である。

### 1.1 達成したい体験

- 始業時には現在の目標と次に行う仕事がすでに整理されている。
- 通常は現在の一件だけを見て仕事を進める。
- 必要な場合にだけズームアウトし、依存関係と全プロジェクトの状態を把握する。
- 現在の作業を終えると、何が前進したかが分かり、次の仕事へ案内される。
- 次の仕事の背景・図解・検証証拠が可能な範囲で事前に準備されている。
- AIの正常な進行は注意を奪わず、重大な問題や状態不明は隠さない。

## 2. 設計原則

| 原則 | 要求 |
|---|---|
| Spatial Continuity | 同一オブジェクトの位置は明示的な再配置を除き維持する。 |
| Semantic Zoom | 表示上の大きさと文脈に応じて情報の意味・粒度を変える。 |
| Focus + Context | 現在の仕事への集中と、全体内の位置の理解を両立する。 |
| Next Action First | 人間に一覧から次の仕事を探させない。 |
| Progressive Disclosure | 必要な情報だけを段階的に提示する。 |
| Calm Technology | 通常の進捗は控えめに、介入の必要性を優先する。 |
| Cognitive Prefetch | 次の1〜2件の資料を可能な範囲で事前準備する。 |
| Deterministic State | 状態・依存関係・順位・座標の計算を再現可能にする。 |
| Human Agency | 推薦と実行を区別し、保留・順序変更・探索・休憩を許可する。 |

空間記憶や連続ズームの有効性は設計仮説である。UIの複雑化や操作数の増加が認知負荷削減を妨げる場合は、簡潔な表現を優先する。

## 3. スコープ

### 3.1 v0.3 MVP（必須）

- 全プロジェクトを単一座標系に配置する。
- Project領域、Taskノード、Actionアンカー、Artifactアンカーを描画する。
- 任意のMilestoneによるグルーピングに対応する。
- 確認済み依存関係に基づく初期配置と、更新時の安定した増分配置を行う。
- レイアウトを保存・復元する。
- パン、カーソル中心ズーム、タッチ操作、キーボード移動を提供する。
- Semantic Zoomにより情報粒度を切り替える。
- Focus、現在地復帰、パンくず、折りたたみ可能なミニマップを提供する。
- v0.2のGlobal Next Action Engineを再利用し、作業中のActionとプロジェクト横断の推薦を表示する。
- 完了確認後の再取得・再計算に基づき、次のActionへのカメラ移動を提供する。
- Artifactの読み取り専用表示と根拠・鮮度の提示を行う。
- スナップショット生成時点の状態を表示し、古い情報や収集失敗を明示する。
- 既存Skillのコマンド、v1/v2スナップショット読み取り互換性を維持する。

### 3.2 MVP外

- OS常駐のAmbient Interface、通知配信、バックグラウンド収集。
- HTMLからGitHubへの直接書き込み、PR承認・マージ。
- Claude Desktopの既存セッションへの自動回答・再開・割当。
- リアルタイム差分配信、複数利用者による同時編集。
- WebGL、独自タイルサーバー、地理情報サービス。
- Anthropic APIの追加契約を必要とする実行基盤。

MVPはSkill起動時に状態を取得してHTMLを生成する方式とする。HTMLは正本に対して読み取り専用であり、表示上の操作と実際の業務状態の更新を混同しない。常駐・自動化は後続フェーズで実装する。

## 4. 空間モデル

### 4.1 階層と意味

```mermaid
flowchart TD
    W[Workspace: 仕事全体] --> P[Project: プロジェクト]
    P --> M[Milestone: 成果・機能群 任意]
    P --> T[Task: GitHub Issue]
    M --> T
    T --> A[Action: 人間またはAIの具体的行動]
    A --> R[Artifact: 判断・レビュー・検証資料]
```

TaskはProjectまたはMilestoneのいずれか一方を空間上の親とする。Projectは複数リポジトリを含められる。IssueはWorkspace内で一意のProjectに所属する。同じリポジトリを複数Projectで扱う場合、Issueの重複所属を禁止する。所属が不明なIssueは確認待ちとして扱う。

| Google Mapsの概念 | Work Navigatorの対応 |
|---|---|
| 地域 | Workspace |
| 都市 | Project |
| 地区 | Milestone |
| 建物 | Task |
| 施設 | Action |
| 施設の詳細 | Artifact |
| 道路 | 先行依存関係 |
| 現在地 | activeActionId |
| 目的地 | 承認済みの目標・達成条件 |
| 経路案内 | Next Action Engine |
| 渋滞 | 停滞・ボトルネック |

地図上の距離は時間・工数・重要度を直接表さない。横方向は原則として依存の順序、縦方向は機能群や関連する仕事のまとまりを表す。

### 4.2 論理構造と空間構造の分離

論理的な依存関係はGitHubの情報を正本とする。空間上の包含関係・表示座標はローカルのレイアウト情報とする。依存関係と包含関係は別のグラフであり、画面配置によってタスクの実行条件が変わってはならない。

## 5. Semantic Zoom

### 5.1 表示レベル

| レベル | 表示内容 | 非表示・抑制対象 |
|---|---|---|
| L0 Ambient | 人間の介入要否、対応候補数、取得状態 | 個別タスク名。MVPは画面内ヘッダーのみ。 |
| L1 Workspace | Project名、目標、完了件数、対応件数、横断依存の集約 | 個別Issue、Artifact本文 |
| L2 Project / Milestone | 機能群、残タスク、状態、依存関係、主要な停滞 | 詳細説明、判断資料本文 |
| L3 Task | Issueの目的、状態、完了条件、前後の依存、関連Action | 無関係な他プロジェクトの詳細 |
| L4 Action / Artifact | 現在の行動、WHY、DONE、図解、選択肢、検証証拠 | 現在の仕事と関係のない情報 |

L1〜L4は別ページに移動するのではなく、同じカメラと同じ座標空間を利用する。各オブジェクトの表示粒度は独立に決められる。L4の資料本文は可読性と操作性のため、地図にアンカーを持つ通常のDOMパネルで開く。

### 5.2 閾値・ヒステリシス

初期値として、対象の世界座標上の幅 × zoom（CSS px）によりLODを判定する。

| 画面上の幅 | 表現 |
|---|---|
| 48px未満 | 状態を表す記号または集約表示 |
| 48〜119px | 短い名称・状態 |
| 120〜279px | 名称・完了件数・主要情報 |
| 280〜479px | 目的・依存関係・完了条件 |
| 480px以上 | 詳細・Actionへの導線 |

上方向の切り替えは閾値到達時、下方向の切り替えは閾値の90%未満を初期値とする。例えば120pxで詳細を表示し、108px未満で戻す。多段階を一度にまたぐ場合は最終値に対応するレベルまで更新する。

親が集約表示中は子の細部を描画しない。ラベルの重複や読めない文字を避ける。選択対象、Focus対象、重大な異常、状態不明には例外的な情報表示を許可する。画面幅が狭い場合はカメラ倍率だけでなく、表示できる情報量に応じて短縮する。

レベルの変化によって世界座標や論理状態を変更してはならない。文字サイズの下限は原則12 CSS pxとし、それを満たせない場合は文字を省略する。

## 6. Spatial Layout Engine

### 6.1 Project領域

- 各Projectに安定した矩形の領域を割り当てる。
- 初期配置は安定ID順の決定論的な矩形配置とし、重複を避け、領域間に余白を確保する。
- 新規Projectは空き領域に追加し、既存Projectを移動させない。
- 優先度・進捗・実行状態の変更は領域位置に影響させない。
- Project内部の空き領域を優先し、必要なら他の領域に衝突しない方向へ拡張する。
- 拡張できない場合は、拡張領域への移動や再配置案を提示する。既存領域を無断で移動させない。
- 明示的なドラッグ操作・整理操作によるProject配置変更を許可する（書き込み先はローカルレイアウトのみ）。

### 6.2 Project内部のタスク配置

初期配置は確認済み依存関係を用いる階層型グラフとする。

1. Issue ID・所属・依存IDを検証する。
2. 確認済み依存関係の強連結成分を検出する。
3. 循環のない部分についてトポロジカル順序を計算する。循環成分は警告付きのまとまりとして表示し、実行可能性の推論には用いない。
4. 先行関係の深さから横方向のレイヤーを決定する。
5. Milestone等のグループを縦方向に配置し、同一条件では安定IDで順序を決める。
6. ノード重複とエッジ交差を減らし、直交ルーティングを優先する。
7. 決定したローカル座標・サイズを保存する。

強連結成分を縮約してレイヤーを求め、安定ID順にグリッドへ配置する。自動更新のたびに全ノードを再配置してはならない。

異なるProjectの依存関係は各Project内部のレイヤーを無理に変更せず、領域境界をまたぐエッジとして扱う。

### 6.3 増分配置

| イベント | 配置の挙動 |
|---|---|
| 状態・優先度・Active Action変更 | 座標・境界は変更しない。 |
| 新規Task | 関連ノード近傍の空きスロットへ決定論的に配置する。 |
| 新規依存関係 | 原則としてエッジだけ更新する。逆方向の線も許容する。 |
| 完了 | 同じ位置で完了として表示する。 |
| 取得範囲から消失 | 完了・削除とみなさない。状態不明として保持する。 |
| 確認済みの削除・アーカイブ | 非表示または要約ノードに集約する。再出現時の座標復元用情報を保持する。 |
| ユーザーの再整理 | 対象範囲だけ再計算し、変更案を明示する。 |

既存の座標を優先することと、全エッジを左から右へ向けることが衝突する場合、座標の安定を優先する。配置不能や衝突を黙って無視せず、要整理状態を表示する。

### 6.4 レイアウトの永続化

レイアウトのバージョン、Workspace ID、エンティティID、親ID、ローカル座標、サイズ、固定状態を保存する。正本のSnapshotと別ファイルに保存する。異なるWorkspaceの配置を流用しない。

初期状態、追加、削除、再配置について、同じ入力と同じ保存済みレイアウトから同じ結果が得られること。親の移動は子の世界座標に反映するが、子のローカル座標は維持する。

## 7. カメラと操作仕様

### 7.1 座標変換

Workspace全体で単一の二次元座標系を持つ。`Camera.x`, `Camera.y` は画面中心の世界座標、`zoom` は倍率とする。

```ts
interface Camera {
  x: number;
  y: number;
  zoom: number;
}
```

```text
screenX = (worldX - camera.x) * zoom + viewportWidth / 2
screenY = (worldY - camera.y) * zoom + viewportHeight / 2
worldX = (screenX - viewportWidth / 2) / zoom + camera.x
worldY = (screenY - viewportHeight / 2) / zoom + camera.y
```

カーソルの位置を `(sx, sy)`、ズーム前にその下にある世界座標を `(wx, wy)` とすると、変更後の倍率 `z2` において次のように中心座標を再計算する。

```text
camera2.x = wx - (sx - viewportWidth / 2) / z2
camera2.y = wy - (sy - viewportHeight / 2) / z2
```

これによりカーソル下の世界座標が変化しない。倍率は有限かつ正数に制限する。最小・最大倍率の初期値は0.05〜8とし、全体フィットとAction表示を阻害しないよう実装時に調整可能とする。

対象領域に移動する `fitBounds(bounds, padding)` を共通APIとする。ビューポートの幅・高さと固定UIによる余白を考慮し、対象の中心と適切な倍率を求める。

### 7.2 操作

| 入力 | 動作 |
|---|---|
| 背景ドラッグ / タッチドラッグ | パン |
| マウスホイール | ポインタ位置を中心としたズーム |
| トラックパッドのピンチ | ピンチ中心ズーム |
| トラックパッド2本指移動 | パン（ブラウザのイベント判別が可能な範囲で実装） |
| ノードクリック / Enter | 選択と概要表示 |
| ダブルクリック / 専用ボタン | 対象へズーム |
| 矢印キー | 地図を移動（地図にフォーカスがあるとき） |
| + / - | ビューポート中心ズーム |
| 現在地ボタン | 現在のAction、なければ推薦Actionへ移動 |
| 全体表示ボタン | 全Projectを収める |
| パンくず | 指定階層の領域へ移動 |
| 戻る / Escape | 詳細を閉じる、または直前のカメラ位置を復元 |

ブラウザ・OSによる入力デバイス判別の差を考慮し、ズームボタンとパン操作は常に利用可能とする。Artifact内部のスクロールやテキスト入力時には地図の操作を横取りしない。

### 7.3 カメラ遷移

同一プロジェクト内は対象領域へ滑らかに移動する。異なるProject間は、両方の領域が認識できる中間倍率へズームアウトし、移動先へパンし、ズームインする。全Workspaceを必ず経由する必要はない。

| 移動 | 初期時間 |
|---|---:|
| 同一Task内 | 150〜250ms |
| 同一Project内 | 250〜450ms |
| 異なるProject間 | 450〜750ms |
| 全体表示 | 250〜500ms |

移動中にユーザー入力を受けた場合は現在のカメラ位置で自動移動を中断する。`prefers-reduced-motion` またはユーザー設定が有効ならアニメーションなしで移動する。カメラ移動は業務状態の更新や作業開始を意味しない。

## 8. Focus / Navigation UX

### 8.1 初期表示と固定UI

通常起動時は有効なActive Actionにフォーカスする。未設定ならNext Action Engineの推薦先を表示するが、ユーザーが開始を選ぶまではActiveとして扱わない。候補がない場合は状態が確認済みか不明かを区別する。

固定UIは以下に絞る。

| 要素 | 表示・挙動 |
|---|---|
| NOW | 一件のAction、WHY、DONE、必要資料の状態。 |
| WHERE | 所属Project・目標・局所的な前後関係。 |
| NEXT | 最大2件の暫定候補。通常は折りたたむ。 |
| パンくず | Workspaceから現在閲覧中の対象まで。 |
| ミニマップ | Project領域、ビューポート、現在地。折りたたみ可能。 |
| 現在地 / 全体表示 | 直接移動できる固定ボタン。 |
| Ambient Status | 取得時刻、対応件数、緊急・不明状態。 |

Focus時は無関係なProjectやTaskの詳細を表示しない。地図上で近くに配置されているだけの無関係なノードも抑制対象とする。ただし、重大な異常と取得不全は集約表示で伝える。

### 8.2 作業・推薦・閲覧の状態分離

```ts
interface NavigationState {
  activeActionId: string | null;
  recommendedActionId: string | null;
  selectedEntityId: string | null;
  camera: Camera;
}
```

- active: 人間が実際に着手すると決めた行動。
- recommended: エンジンが最新Snapshotから推薦した行動。
- selected: 地図上で閲覧している対象。

選択・ズーム・カメラ移動はactiveを変更しない。通常の再計算でも有効なactiveを維持する。緊急候補が生じた場合は明示して提示するが、現在の作業を暗黙に完了・切替しない。

### 8.3 Next Action Engineとの連携

v0.2の候補抽出・順位付けを維持する。候補はhumanかつready、対象・根拠・必要な先行条件が確認済みのものに限定する。順位は緊急性、推薦順位内での有効なactiveの維持、Project優先度、Action優先度、直接解放される後続Issue数、文脈一致、待機時間、安定IDの順を基本とする。

AIによる推測依存は実行制約や解放件数に使用しない。確認できていない依存、古いプロジェクト、循環依存は実行可能性の断定を避ける。Actionの実行条件 `requires` とIssueの着手条件 `dependsOn` は個別に判定する。対象Issueの依存関係に未確認事項がある場合は候補から外す。完了と後続の解放も、対象ごとの条件に基づき判定する。

古い情報から推薦しないという既存ルールを維持する。初期鮮度上限は15分、未来時刻の許容は1分。部分取得の場合は確認済み範囲での推薦と表示する。生成済みHTMLは推薦に使った取得範囲のうち最初の期限が過ぎた時点で、次の判断に再取得が必要なことを表示する。

### 8.4 完了から次の行動へ

```mermaid
flowchart TD
    A[現在のAction] --> B[Claude Codeで done]
    B --> C{完了条件と権限を確認}
    C -->|不足| D[現在の仕事を維持・不足事項を表示]
    C -->|確認済み| E[許可された状態反映・再取得]
    E --> F{反映・取得成功}
    F -->|失敗| D
    F -->|成功| G[Snapshot差分とNext Action計算]
    G --> H[地図に完了・新規解放を表示]
    H --> I{次の候補と鮮度}
    I -->|なし| J[対応なし または 状態確認が必要]
    I -->|資料古い・不足| K[準備・再確認を案内]
    I -->|準備済み| L[次の候補へカメラ移動]
    L --> M[ユーザーが開始・保留・変更を選択]
```

MVPでは `/work-navigator done` を実行することが状態更新の入口となる。HTML内に正本の完了を確定するボタンを実装しない。新HTML生成時に前のレイアウトとカメラ、完了したAction、新しい推薦の情報を引き継ぎ、差分表示後に次の候補への移動を行う。ユーザー設定で自動移動を無効にできる。古いHTMLを開き続けても更新が自動配信されるとは表示しない。

Action完了後にIssueを閉じる、PRを承認・マージする、Claudeを再開する等は、明示的な委任と既存の権限・品質ゲートに従う。

## 9. 視覚表現

### 9.1 ステータス

| v2 Issue状態 | 表示 | 色の初期案 |
|---|---|---|
| done | ✓ 完了 | 緑・控えめ |
| canceled | — 中止 | グレー |
| running / verifying | ▶ AI実行中 / 検証中 | 青 |
| human_wait | ! 人間待ち | アンバー |
| blocked | 鍵・依存待ち | グレー |
| ready | ○ 実行可能 | 中立色 |
| unknown | ? 状態不明 | グレー・破線 |

重大な異常は既存ポリシーと確認済み根拠がある場合のみ赤で強調する。状態とは独立したactive/selected/recommendedの枠・アイコンを用意する（現在地と推薦を誤認させない）。色だけで意味を伝えない。正常なノードを点滅させない。

### 9.2 エッジ

- 向きは先行Issue → 後続Issue。
- 確認済み依存は実線。Project横断は線種または専用ラベルで区別する。
- AIが推測した依存は点線と「未確認」表示。計算には使わない。
- 現在の停滞に関係する確認済み依存のみアクセント色を付ける。
- WorkspaceレベルはProject間の集約エッジと件数。Projectレベルでは個別のTask依存に展開する。
- ノード外の依存・循環・未取得の関係は省略によって存在を隠さない。

完了済みのタスクは淡色で残し、現在の仕事が全体のどこから来たのか分かるようにする。過去の完了群は必要に応じて要約ノードへ集約する。

## 10. Artifact統合

### 10.1 種別と表示

Decision / Review / Architecture / Research / Evidence / Customの種別を扱う。ArtifactをActionの子アンカーとし、地図上には名称・種別・鮮度のみを表示する。詳細は地図に紐づいたDOMパネルで表示する。閉じると元のカメラ状態に戻る。

外側の操作・ナビゲーション・配色の意味を固定し、内側の図・比較・シミュレーション等をClaudeが生成する。

### 10.2 鮮度と根拠

Artifactの生成日時、対象Issue/Action、根拠URL、Issue更新時刻、必要に応じてPR head SHA・対象commit SHAを保存する。最新のバージョンとの照合ができない場合は「未確認」、相違がある場合は「古い資料」と表示する。レビュー資料の古いhead SHAで承認を勧めない。

Cognitive PrefetchはNext候補1〜2件を対象とする。現行Skillの呼び出し内で完了・検証できた資料のみ準備済みとする。バックグラウンドで処理しているとは主張しない。

### 10.3 安全性

MVPでは読み取り専用。AI生成HTMLを本体DOMに直接挿入しない。ローカルで利用可能な静的資料はサンドボックス付きiframe等の分離環境で表示し、外部ネットワークや親DOMへのアクセスを原則禁止する。スクリプトが不要なら無効化し、必要な場合も `allow-same-origin` を組み合わせない。CSPで通信・外部リソース・フォーム送信を制限する。リンクは許可されたhttp(s)の根拠URLとして扱い、未承認の公開・共有を行わない。

Claudeの実際のArtifactが埋め込みを許容しない場合は、安全なリンクまたはClaude側で開く案内を表示する。認証情報や任意ファイルへのアクセスを許可しない。後続フェーズの操作連携は型付きの許可された操作のみとし、任意のJavaScriptから状態更新できないようにする。

## 11. データモデルと互換性

### 11.1 既存スナップショット契約

v0.2の `schemaVersion: 2`、`projects[].issues`、`projects[].actions` を維持する。IssueとActionの既存フィールド名・列挙値を変更しない。単一Projectのv1も従来どおり読み取り、v2形式相当の内部モデルへ正規化する。

```ts
type Coverage = 'complete' | 'partial' | 'unknown';
type IssueState = 'done' | 'canceled' | 'ready' | 'running' |
  'verifying' | 'human_wait' | 'blocked' | 'unknown';

interface IssueV2 {
  id: string; // OWNER/REPO#123
  title: string;
  url: string;
  state: IssueState;
  dependsOn: string[];
  dependencyStatus: 'known' | 'unknown';
  suggestedDependsOn?: string[];
  milestone?: string;
}

interface ActionV2 {
  id: string;
  issueId: string;
  title: string;
  kind: 'decision' | 'review' | 'planning' | 'external' | 'investigation';
  owner: 'human' | 'ai' | 'unknown';
  state: 'ready' | 'pending' | 'done' | 'deferred' | 'unknown';
  priority: number; // 0..3
  urgent: boolean;
  readySince: string | null;
  requires: string[];
  unlocks: string[];
  contextMatch: boolean;
  why: string;
  doneWhen: string;
  evidence: string[];
  version: string | null;
  packetStatus: 'ready' | 'missing' | 'stale';
  packetPath?: string;
}
```

上記は実装検討用の主要フィールドの型であり、完全な既存契約は `references/state-contract.md` と `references/workspace.md` を参照する。

### 11.2 Spatial Workspace用の内部モデル

既存Snapshotから以下の描画用モデルを導出する。GitHub Issuesや既存Snapshotの正本性を変更しない。

```ts
interface WorkspaceModel {
  id: string;
  name: string;
  observedAt: string;
  coverage: Coverage;
  projects: ProjectModel[];
  milestones: MilestoneModel[];
  tasks: TaskModel[];
  dependencies: DependencyModel[];
  actions: ActionModel[];
  artifacts: ArtifactModel[];
}

interface ProjectModel {
  id: string;
  name: string;
  repositories: string[];
  goal: string | null;
  priority: number;
  observedAt: string;
  coverage: Coverage;
  gaps: string[];
}

interface MilestoneModel {
  id: string;
  projectId: string;
  title: string;
}

interface TaskModel extends IssueV2 {
  projectId: string;
  milestoneId?: string;
  description?: string;
  acceptanceCriteria?: string[];
}

interface DependencyModel {
  fromTaskId: string;
  toTaskId: string;
  kind: 'blocks';
  confidence: 'confirmed' | 'inferred';
  sourceUrl?: string;
}

interface ActionModel extends ActionV2 {
  artifactIds: string[];
  estimatedHumanMinutes?: number;
}

interface ArtifactModel {
  id: string;
  actionId: string;
  kind: 'decision' | 'review' | 'architecture' | 'research' | 'evidence' | 'custom';
  title: string;
  generatedAt: string | null;
  sourceVersion: string | null;
  commitSha?: string;
  prHeadSha?: string;
  issueUpdatedAt?: string;
  evidenceUrls: string[];
  location: { kind: 'local' | 'external'; value: string };
  freshness: 'ready' | 'stale' | 'unknown' | 'missing';
}
```

未取得のdescriptionやacceptanceCriteriaをAIの推測で確定値として生成しない。Artifactメタデータが不明な既存packetは未確認扱いとする。Workspace IDとMilestone IDの互換ルールは20節を参照する。

### 11.3 空間データ

```ts
interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SpatialEntity {
  id: string; // 種別名前空間を含む安定ID
  kind: 'project' | 'milestone' | 'task' | 'action' | 'artifact';
  sourceId: string;
  parentId: string | null;
  bounds: Bounds; // 親の原点基準のローカル座標
  pinned: boolean;
}

interface SpatialLayout {
  version: 1;
  workspaceId: string;
  entities: Record<string, SpatialEntity>;
}
```

IDの例: `project:shop`、`task:owner/repo#142`、`action:owner/repo#142:decision:access`。包含関係に循環がないこと、数値が有限でサイズが正であることを検証する。Action/ArtifactのアンカーはTaskの位置と相対関係を保持し、展開時に他のTaskを押し出さない。

### 11.4 正本と保存先

| データ | 正本 |
|---|---|
| タスク・要件・完了状態 | GitHub Issues |
| 実装成果・検証結果 | GitHub PR・CI |
| AI実行状態 | 取得可能なClaude Codeの状態情報 |
| 推薦順位 | Next Action Engineの結果 |
| 配置・カメラ | ローカルSpatial Layout / Navigation State |
| 判断資料 | 対応するArtifactとバージョン情報 |

保存例（既存の承認済み保存先があればそれを優先する）:

```text
~/.local/share/work-navigator/<workspace-id>/
├── config.json
├── snapshot.json
├── navigation.json
├── layout.json
├── navigation-state.json
├── previous-navigation.json
├── navigator.html
└── packets/
```

Skill本体とは分離し、Git管理・公開対象に含めない。統合Snapshot・レイアウトの更新は単一のManagerを基本とする。書き込みは一時ファイルからのアトミックな置換を用い、破損時は前回の有効データから復旧する。

HTML内でのカメラ状態・手動配置は、利用可能な場合に限りブラウザのローカルストレージに保持する。ブラウザによって `file://` のストレージの扱いが異なるため、永続化を保証しない。確実な引き継ぎ手段として、レイアウト・カメラ状態をJSONでエクスポートし、次のSkill実行時に検証して取り込めるようにする。正本のactiveActionIdはHTMLのローカルストレージから上書きしない。

## 12. アーキテクチャと技術選定

```mermaid
flowchart TD
    GH[GitHub Issues / PR / CI] --> PS[Project State Engine: 既存]
    CC[Claude Code: 取得可能な状態] --> PS
    PS --> NA[Next Action Engine: 既存]
    PS --> LA[Spatial Layout Engine: 新規]
    LS[(Layout JSON)] <--> LA
    NA --> R[Spatial Workspace Renderer]
    LA --> R
    PS --> R
    AF[Artifacts] --> R
    R --> C[Camera Controller]
    R --> SZ[Semantic Zoom / LOD]
    R --> F[Focus / Minimap / Ambient]
    R --> AV[Artifact Viewer]
```

| モジュール | 責務 |
|---|---|
| Project State Engine | 状態収集・正規化・鮮度・依存検証。既存を再利用。 |
| Next Action Engine | 全Project横断の候補抽出・順位付け。既存を再利用。 |
| Spatial Layout Engine | Project領域・座標・増分配置・エッジルーティング。 |
| Camera Controller | 座標変換、fitBounds、パン・ズーム・遷移・履歴。 |
| Semantic Zoom Engine | 表示粒度・ヒステリシス・集約。 |
| Graph Renderer | Project領域・Task・Actionアンカー・依存線。 |
| Focus Controller | active/recommended/selectedの分離、表示抑制。 |
| Minimap / Ambient | 位置・状態の集約表示。 |
| Artifact Viewer | 資料表示・安全性・鮮度。 |

Next Action EngineとSpatial Layout Engineは独立させる。カメラ・描画イベントは状態取得・書き込みを直接実行しない。座標計算、状態判定、順位付けは純粋関数に寄せ、I/OとDOM処理を分離する。

### 12.1 推奨技術

| 項目 | 採用方針 |
|---|---|
| Skill / 状態取得 | 既存Claude Code Skill・gh CLI・MCP |
| スクリプト | Node.js、既存ESMを維持 |
| UI | Node.js ESM から JavaScript と CSS を自己完結する HTML に同梱 |
| 地図描画 | SVG（MVP）、詳細はHTML / DOM |
| カメラ | Pointer Events と requestAnimationFrame、ピンチとカーソル中心ズーム |
| 初期配置 | 強連結成分の縮約、レイヤーと空きスロットを使った決定論的な配置 |
| 永続化 | JSON、既存Snapshot契約 |
| テスト | 既存Node.js Test Runner + Playwright E2E |

描画ライブラリは開発時に導入してもよいが、配布物は自己完結したHTML/バンドルとし、利用時のnpm install・CDN接続を要求しない。外部ライブラリを使用する場合はバージョンを固定しライセンスを同梱する。Canvas/WebGLへの移行は実測による性能上の必要性が判明してから判断する。

## 13. Skillの変更仕様

既存コマンドは維持する。

| コマンド | v0.3での動作 |
|---|---|
| `/work-navigator` / `refresh` | 収集・再計算・配置復元・Focus表示 |
| `next` | 現在の有効なActionを維持、なければ次の候補へ案内 |
| `done` | 完了条件・権限確認、再取得、差分と次の案内 |
| `map` / `workspace` | 全体の地図をフィット表示 |
| `project ID` | 対象Projectへカメラ移動。activeは不変 |
| `focus` | 現在の仕事または推薦先へ復帰 |
| `repo OWNER/REPO` | 指定リポジトリの読み取り閲覧。全体のactiveを上書きしない |

既存 `scripts/workspace.mjs <snapshot.json> <output-directory>` のCLI契約と `navigation.json` / `navigator.html` の出力を維持する。必要に応じて追加オプションまたは補助スクリプトでlayoutの読み込み・保存を行う。破損レイアウト、取得失敗、対象不明時は既存データの上書きを避け、原因を表示する。

ユーザーが自然言語で現状整理や次の仕事を求めた場合も既存Skillの指示に従う。Artifact表示が利用できない環境では生成HTMLのローカルパスを提示する。

## 14. 状態更新・性能・アクセシビリティ

### 14.1 更新

```text
新Snapshot → 検証 → 前Snapshotとの差分 → Next Action再計算
           → 新規ノードのみ配置 / エッジ更新 → HTML生成
           → 前回位置を復元 / 必要時のみ次のActionへ遷移
```

v0.3は再生成方式なので、実行中のブラウザDOMへのライブパッチは必須ではない。レイアウトの増分更新は再生成時にも適用する。将来のイベント駆動更新に備え、状態差分計算を描画から独立させる。状態取得失敗、欠落、時刻不正をunknownとして扱い、古い時刻を更新して新しく見せない。

### 14.2 Level of Detailと性能目標

- 画面外のノード・エッジをカリングする。交差する可視エッジは必要に応じて残す。
- ズームアウト時はProject/Milestone単位の集約を用いる。
- 読めないテキストは描画しない。
- Artifact本文は必要時のみ読み込む。
- カメラ操作はrequestAnimationFrame等で描画をまとめ、重いレイアウト計算を毎フレーム行わない。

| 項目 | 初期設計目標 |
|---|---:|
| Project数 | 10〜30 |
| Issue数 | 最大500程度 |
| パン・ズーム | 60fpsを目標 |
| 通常操作応答 | 100ms以内を目標 |
| カメラ移動 | 原則750ms以内 |
| 初期描画 | Snapshot取得を除き2秒以内を目標 |

性能は端末・ブラウザに依存する。基準環境とデータセットを記録し、実測で評価する。上記は実測結果ではない。

### 14.3 アクセシビリティ

色に依存しないラベルと状態アイコン、可視フォーカス、キーボード操作、ボタンのアクセシブルネームを提供する。地図を操作できない場合に備え、階層化したテキスト一覧から同じ対象へ移動できる代替手段を用意する。縮小表示で画面外に隠した要素へTabフォーカスが迷い込まないようにする。詳細を閉じた場合は起点へフォーカスを戻す。モバイル幅でもNOWと基本操作を利用できるようにする。

## 15. Ambient Interface（後続フェーズ）

MVPでは画面内ヘッダーに、取得時点のAI実行確認数、人間対応候補数、緊急状態、取得不明を集約する。「現在の正常稼働」をライブ監視しているかのように表示しない。

将来はメニューバー・画面端の常駐UIを追加する。通常は静的な集約状態のみ、対応待ちは次の作業区切りで確認できる表示、緊急事象のみ既存ポリシーに基づき通知する。常駐UIを開くと現在のActionまたは前回のカメラ位置へ戻る。実装にはHooksやローカルプロセス等が必要で、Skill単体の範囲外とする。

## 16. 実装計画

| フェーズ | 作業 | 完了条件 |
|---|---|---|
| 1. Spatial Foundation | v2変換層、座標計算、Project・Task初期配置、増分配置、保存復元、パン・ズーム | 同じ空間で複数Projectを移動できる。 |
| 2. Semantic Zoom | LOD、集約、カリング、可読性、状態表現、Milestone | ズームによって情報が段階的に変化する。 |
| 3. Navigation | Focus、パンくず、ミニマップ、カメラ履歴、推薦・完了後の案内 | 現在地に戻れ、次の候補へ移動できる。 |
| 4. Artifact Integration（読み取り専用部分） | アンカー、表示パネル、鮮度、隔離、既存資料へのリンク | 現在のActionから判断資料を確認できる。 |
| 5. Live & Ambient（MVP外） | Hooks、イベント収集、ライブ更新、常駐、認可済み操作連携 | 別途仕様化する。 |

v0.3のリリース条件はPhase 1〜3およびPhase 4の読み取り専用部分の完了と、後述の受け入れ条件の合格とする。

### 16.1 ディレクトリ構成案

```text
work-navigator/
├── SKILL.md
├── README.md
├── CLAUDE.addendum.md
├── scripts/
│   ├── navigate.mjs           # 既存エンジン
│   ├── workspace.mjs          # 既存CLIを拡張
│   ├── layout.mjs             # 増分配置・保存
│   └── render.mjs             # HTML生成
├── src/
│   ├── core/
│   │   ├── project-state/
│   │   ├── next-action/
│   │   └── dependency-graph/
│   ├── spatial/
│   │   ├── layout/
│   │   ├── coordinate/
│   │   └── edge-routing/
│   └── workspace/
│       ├── camera/
│       ├── semantic-zoom/
│       ├── renderer/
│       ├── focus/
│       ├── minimap/
│       └── artifacts/
├── references/
│   ├── spatial-workspace.md
│   ├── state-contract.md
│   └── ux.md
├── examples/
│   ├── workspace.json
│   └── spatial-workspace.html
└── tests/
    ├── unit/
    ├── integration/
    └── e2e/
```

これは推奨構成であり、既存コードの不要な全面移動を要求しない。既存テストと互換性を保ちつつ段階的に分割する。ビルド済み成果物をSkill配布物に含める。

## 17. テスト・受け入れ条件

### 17.1 機能要件

| ID | 受け入れ条件 |
|---|---|
| AC-01 | ズーム・パン操作前後で全ノードの世界座標が変化しない。 |
| AC-02 | 閾値をまたぐと情報粒度が変化し、ヒステリシスにより境界でちらつかない。 |
| AC-03 | ステータス・順位更新後に既存ノードの配置が不変である。 |
| AC-04 | 新規Taskの追加時、既存領域・ノードを無断で移動させず重複も発生しない。配置不能時は明示する。 |
| AC-05 | Project間の依存を集約・個別の両方で表示できる。 |
| AC-06 | 別Projectの閲覧中もactiveActionIdは変化しない。 |
| AC-07 | 現在地ボタンで有効なactive、なければ推薦先へ戻れる。 |
| AC-08 | doneの完了確認・再取得後、全Projectから次の候補を計算する。Action完了をIssue完了と混同しない。 |
| AC-09 | 異なるProjectの候補へカメラ移動でき、ユーザー入力で中断できる。 |
| AC-10 | HTML再生成時に保存済み配置が復元される。 |
| AC-11 | PR head SHA等が変化した古いArtifactを最新資料として扱わない。 |
| AC-12 | 推測依存は候補除外・実行制約・解放件数の計算に使用しない。 |
| AC-13 | 取得失敗・古い情報・欠落・循環依存を明示し、確認済み完了とみなさない。 |
| AC-14 | キーボードのみで全体表示、対象選択、ズーム、現在地復帰、詳細表示が可能。 |
| AC-15 | 視覚効果軽減設定が有効な場合、不要なアニメーションを実行しない。 |
| AC-16 | Artifact内から本体DOM、認証情報、GitHub書き込み操作へ無断アクセスできない。 |
| AC-17 | カーソル中心ズームの前後でポインタ下の世界座標が許容誤差内で一致する。 |
| AC-18 | Focus時、無関係なプロジェクトの個別情報は表示されず、緊急・不明の集約は残る。 |
| AC-19 | HTML内の操作だけで正本やactiveActionIdを書き換えない。 |
| AC-20 | v1/v2 Snapshotと既存CLIに対する回帰テストが合格する。 |
| AC-21 | 候補なし・部分取得・資料不足を区別して表示する。 |
| AC-22 | レイアウト破損時に既存有効データを保護し、復旧または要確認を明示する。 |

### 17.2 テスト戦略

- 単体: 座標変換の往復、アンカー固定ズーム、fitBounds、LOD境界、循環検出、増分配置、重複検出、順位の安定性、鮮度、データ移行。
- 結合: Snapshot v1/v2 → 内部モデル → Next Action → Layout → HTML。状態差分、前回配置、部分取得、外部依存、Artifactメタデータを含む。
- E2E: Playwrightで初期Focus、ズームアウト、別Project探索、現在地復帰、Artifact開閉、完了後の差分と推薦移動（再生成済みfixture）、キーボード、reduced motion、モバイル、古い資料、悪意あるHTMLの隔離を確認する。
- 回帰: 既存v0.2のテストをすべて維持する。現在のCLI出力・優先順位・active維持・状態不明の扱いが破壊されていないことを確認する。
- 実環境: Claude Desktopと利用許可済みGitHubリポジトリで手動結合確認する。未実施の検証を合格扱いしない。

### 17.3 UX効果の検証

v0.2とv0.3を同じタスクデータで比較する。小規模、中規模、大規模（例: 5 / 20 / 50以上のTask）を用意し、順序効果を避けるため比較順を入れ替える。

| 指標 | 測定方法 |
|---|---|
| 次の仕事の特定時間 | 現在の完了から次の行動の理解まで |
| 現在地把握時間 | 所属Projectと目標を説明できるまで |
| 依存関係の理解 | 停滞理由・影響先を正しく回答できる割合 |
| 操作数 | 次の仕事を開始するまでのクリック・キー操作数 |
| 画面確認回数 | 集中作業中に全体表示を開いた回数 |
| コンテキスト復帰時間 | 次の仕事の本質的な作業に着手するまで |
| メンタルモデル | 画面を閉じた後に構造を説明できるか |
| 主観的負荷 | NASA-TLX等で比較 |

見た目の印象だけで採否を決めない。特に自由探索が増え、次の仕事への到達時間が悪化していないかを評価する。品質・判断精度を犠牲にした速度向上を成功とみなさない。

## 18. 最終的な利用シナリオ

1. `/work-navigator` を実行する。GitHubの状態が取得され、現在のActionまたは推薦Actionへカメラが移動する。
2. 現在のActionに集中し、必要に応じてArtifactを開く。ほかのProjectは詳細を表示しない。
3. 全体像が必要になった場合だけズームアウトする。Projectの位置は前回と同じである。
4. 関連するTaskや別Projectを閲覧しても、現在の作業は維持される。
5. Claudeで `/work-navigator done` を実行し、完了条件・権限を確認する。
6. 状態反映後に新しいHTMLが生成される。完了・新たに着手可能となった仕事が地図上で短く示される。
7. 次のActionが別Projectなら一度引いた視点から移動先にズームする。準備済み資料があれば表示する。
8. ユーザーは開始、保留、順序変更、休憩を選べる。候補がない場合は追加作業を捏造しない。

## 19. 参考資料・仕様上の留意点

- Pad++: Zoomable User Interface / Semantic Zoom の研究（空間的連続性と情報粒度の考え方）。
- ELK Layered: https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html
- d3-zoom: https://d3js.org/d3-zoom
- NASA-TLX: https://humansystems.arc.nasa.gov/groups/tlx/
- 既存仕様: `references/state-contract.md`, `references/workspace.md`, `references/priority.md`, `SKILL.md`（v0.2）。

本書の座標配置方式、閾値、アニメーション時間、性能目標、ライブラリ候補は初期仕様であり、実装とUX評価で調整する。前段の概念仕様に対して、v0.2の実際のデータ契約を確認し、破壊的変更ではなく描画用内部モデルの追加として整理した。また、読み取り専用HTMLの制約と、再生成時のナビゲーションの引き継ぎを明示した。既存の入力契約とCLIを使った実装上の取り決めを20節に記載する。

---

**最上位の設計目標: タスク管理そのものを仕事にしない。**

Spatial Memory（空間記憶）、Semantic Focus（意味的な集中）、Work Navigation（仕事の案内）を組み合わせ、人間が全体を常に考えなくても、必要なときに全体を把握できる仕事環境を実現する。


## 20. 実装と運用

### 入力と現在地

`workspace.mjs` は v1・v2 のどちらからも Spatial Workspace を生成する。従来の単一プロジェクト専用 `navigate.mjs` も使用できる。`navigation.json` の `now` は従来の推薦順位を保つ。画面の NOW と現在地は有効な `activeActionId` を優先する。緊急の推薦はヘッダーと NEXT に表示する。開始・保留・完了と順序変更は Skill のチャットで扱う。

名前を変更するワークスペースでは、v2 入力に固定の `workspaceId` を指定する。未指定の v2 は既存の `workspace`、v1 はリポジトリ名を保存の識別子に使う。旧来の文字列 `milestone` はその文字列を識別子に使う。名称変更後も同じ位置にする場合は `milestone: { "id": "stable-id", "title": "表示名" }` を使う。タスクのマイルストーン所属変更は既存の座標を優先し、整理案を適用すると地図の包含関係に反映する。

### CLI

```sh
node scripts/workspace.mjs snapshot.json output
node scripts/workspace.mjs snapshot.json output --view workspace
node scripts/workspace.mjs snapshot.json output --view project:shop
node scripts/workspace.mjs snapshot.json output --import-view workspace-view.json --view resume
node scripts/workspace.mjs snapshot.json output --preview-reorganize shop > workspace-proposal.json
node scripts/workspace.mjs snapshot.json output --import-view workspace-proposal.json --view project:shop
node scripts/workspace.mjs snapshot.json output --completed 'owner/repo#142:decision:access'
node scripts/workspace.mjs snapshot.json new-site-output --site
```

通常の生成は作業中の Action や推薦へフォーカスする。前のカメラを復元する場合は `--view resume` を使用する。PC 表示の操作は1画面に収める。地図の操作バーからプロジェクトとタスクの一覧を開ける。ヘッダーの歯車から表示設定を開き、プロジェクトの配置編集や表示状態 JSON の保存ができる。`file://` でローカルストレージが使えない場合も JSON の取り込みで引き継げる。配置が衝突した場合は画面に理由を表示する。整理案は標準出力に出し、適用前に確認できる。レイアウトの主ファイルが壊れた場合は前回の有効なバックアップを検証して復元する。バックアップが使えない場合は主ファイルを保護したまま暫定地図を生成する。

`--completed` は状態収集や更新を実行しない。前回の出力に作業中の Action があり、前回より新しい時刻で対象のプロジェクトとワークスペースを取得し、同じ Action と対象、根拠、完了状態を確認できた場合に限り差分を生成する。認可済みの Issue 更新でバージョンが更新された場合、Skill が照合した完了対象の旧バージョンを `completedVersion` に記録できる。次の候補に照合済みで開ける資料があり、自動移動が有効なときは移動する。利用者が操作すると移動を中断する。入力不正の統合スナップショットは、原因を表示して既存出力を保護する。プロジェクト個別の不正な日時は未確認として表す。

### 資料

Action の `artifacts` 配列に `id`、`title`、`kind`、`generatedAt` と `location: { "kind": "local", "value": "packets/decision.html" }` などを格納する。`sourceVersion` は Action の `version` と照合する。必要に応じて `prHeadSha`、`commitSha`、`issueUpdatedAt`、`evidenceUrls` も記録する。照合に使う現在値は Action の `prHeadSha`・`commitSha`、Issue の `updatedAt`。レビューでは `prHeadSha` がなければ Action の `version` を使える。現行値未取得なら鮮度未確認、値の不一致は古い資料として表示する。

自己完結した HTML で使うローカル本文は出力先の `packets/` の配下に置く。対応形式は 256 KiB 以下のテキスト、Markdown のテキスト表示、静的 HTML の基本的な文書要素。文書の許可されたタグだけを属性なしで再構成し、サンドボックス付き iframe を開いた時点で描画する。図や動画、スクリプトを使う資料は外部の許可済み URL か生成元のチャットで開く。Sites 向け出力にはローカル本文やパスを含めない。

Claude Desktop と実リポジトリでの受け入れ確認、および17.3節の利用者比較は、ローカルの自動テストと別に記録する。

### ローカル検証の記録

macOS arm64、Node.js 24.14.1、ヘッドレス Chrome 158 の 1280 × 820 CSS px で、30 Project・500 Issue の合成データを測定した。計測時はスナップショットが作成済み。

| 項目 | 1回の計測値 |
|---|---:|
| CLI 起動を含む HTML 生成 | 72 ms |
| ファイルを開いて全 30 領域を表示 | 68 ms |
| ホイール入力から倍率表示の更新まで | 43 ms |

長時間操作時のフレームレートと実際の作業における効果は、この合成データ計測の範囲外。
