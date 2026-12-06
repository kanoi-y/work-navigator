import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { artifactDocument, loadArtifact } from './artifacts.mjs';
import * as geometry from './camera.mjs';
import { createMapView } from './map-view.mjs';
import { spatialApp } from './spatial-app.mjs';

const styles = fs.readFileSync(new URL('./spatial.css', import.meta.url), 'utf8');
const html = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const scriptJson = value => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, char =>
  '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));

export function renderSpatial(model, layout, {
  showLocalPaths = true, outputDirectory, view = 'focus', camera, autoNext, transition, importedView = false, warnings = [],
} = {}) {
  const artifactInputs = model.artifacts.map(artifact => loadArtifact(artifact, outputDirectory, showLocalPaths));
  const finalTransition = transition && {
    ...transition,
    ready: artifactInputs.some(artifact => artifact.parentId === transition.nextId && artifact.freshness === 'ready'
      && (artifact.body || artifact.external)),
  };
  const layoutToken = importedView
    ? createHash('sha256').update(JSON.stringify({ layout, camera, autoNext })).digest('hex') : undefined;
  const data = {
    model: { ...model, artifacts: artifactInputs }, layout,
    options: { view, camera, autoNext, layoutToken, transition: finalTransition, personal: showLocalPaths },
    warnings,
  };
  const helpers = Object.values(geometry).map(method => method.toString()).join('\n');
  const script = '"use strict";\n' + helpers + '\n(' + spatialApp.toString() + ')(' + scriptJson(data) + ',{'
    + Object.keys(geometry).join(',') + '},' + createMapView.toString() + ',' + artifactDocument.toString() + ');';
  const hash = createHash('sha256').update(script).digest('base64');
  const initial = model.actions.find(action => action.sourceId === (model.validActiveActionId ?? model.recommendedActionId));
  return `<!doctype html>
<html lang="ja"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; frame-src about:; base-uri 'none'; form-action 'none'">
<title>${html(model.name)} · Work Navigator</title><style>${styles}</style>
</head><body>
<header class="header">
  <div class="brand"><span class="brand-mark" aria-hidden="true"></span><div><h1>Work Navigator</h1><p>${html(model.name)}</p></div></div>
  <div class="header-actions">
    <div class="status" id="status" role="status">取得 ${html(model.capturedAt)}</div>
    <details class="settings" id="display-settings" ${showLocalPaths ? '' : 'hidden'}>
      <summary id="settings-toggle" aria-label="表示設定" title="表示設定"><span aria-hidden="true">⚙︎</span></summary>
      <div class="card settings-panel">
        <h2>表示設定</h2>
        <label><input id="auto-next" type="checkbox" checked> 完了後に次の候補へ移動</label>
        <div class="row"><button id="edit" aria-pressed="false">配置を編集</button><button id="export">表示状態を保存</button></div>
      </div>
    </details>
  </div>
</header>
<main class="shell">
  <aside class="work stack" aria-label="現在の仕事">
    <section class="card" id="now"><div class="kicker">NOW</div><h2>${html(initial?.title ?? model.message)}</h2></section>
    <section class="card" id="where"></section>
    <details class="card" id="next"><summary>NEXT</summary></details>
    <section class="card notice" id="transition" aria-live="polite" hidden></section>
    <details class="card notice" id="alerts" hidden><summary>確認事項</summary></details>
    <p><small>読み取り専用 · 取得時点の状態</small></p>
  </aside>
  <section class="workspace" aria-label="作業地図">
    <div class="bar">
      <nav class="controls" aria-label="地図操作">
        <button id="overview">全体地図</button><button id="focus" class="primary">現在地</button>
        <button id="back" aria-label="戻る" disabled>←</button>
        <button id="zoom-in" aria-label="拡大">＋</button><button id="zoom-out" aria-label="縮小">−</button>
        <button id="directory-toggle" type="button" aria-expanded="false" aria-controls="directory">プロジェクトとタスクの一覧</button>
      </nav>
      <nav class="crumbs" id="crumbs" aria-label="パンくず"></nav>
    </div>
    <div class="map-frame">
      <svg id="map" tabindex="0" aria-label="作業地図。矢印キーで移動、プラスとマイナスでズーム">
        <defs>
          <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="#486b64"/></marker>
          <marker id="inferred-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="none" stroke="#486b64"/></marker>
        </defs>
        <g id="regions"></g><g id="edges" aria-hidden="true"></g><g id="nodes"></g>
      </svg>
      <output id="scale" class="scale" aria-label="地図の倍率"></output>
      <small id="layout-status" class="layout-status" role="status"></small>
      <section class="card directory" id="directory" aria-labelledby="directory-toggle" hidden><div id="directory-body"></div></section>
      <details class="mini" open><summary>ミニマップ</summary><svg id="mini-map" aria-label="ワークスペース内の現在の表示範囲" role="img"></svg></details>
      <section class="card inspector" id="inspector" aria-label="地図の詳細" hidden>
        <header><small>選択中の詳細</small><div class="row"><button id="fit-selection" type="button">対象へ移動</button><button id="close-inspector" type="button" aria-label="詳細を閉じる">閉じる</button></div></header>
        <div class="stack" id="inspector-body"></div>
      </section>
    </div>
  </section>
</main>
<noscript><p>地図を操作するには JavaScript に対応したローカルブラウザで開いてください。</p></noscript>
<script>${script}</script></body></html>`;
}
