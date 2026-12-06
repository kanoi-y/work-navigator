// This function runs in the offline navigator document.
export function spatialApp(data, geometry, createMapView, artifactDocument) {
  const { model, options } = data;
  const { fitBounds, zoomAt, screenToWorld, unionBounds, intersects } = geometry;
  const byId = id => document.getElementById(id);
  const map = byId('map');
  const inspector = byId('inspector');
  const mini = byId('mini-map');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const storageKey = 'work-navigator:v3:' + model.id;
  const labels = {
    done: '✓ 完了', canceled: '— 中止', ready: '○ 着手候補', running: '▶ AI実行中',
    verifying: '◎ 検証中', human_wait: '! 人間待ち', blocked: '○ 依存待ち',
    unknown: '? 状態未確認', pending: '準備待ち', deferred: '保留',
    stale: '古い資料', missing: '資料なし',
  };
  const materialStatus = { ready: '準備済み', stale: '古い資料', missing: '資料なし', unknown: '鮮度未確認' };
  const artifactKinds = {
    decision: '判断', review: 'レビュー', architecture: '設計', research: '調査',
    evidence: '検証証拠', custom: '資料',
  };
  const nodes = new Map();
  const children = new Map();
  const dependenciesByTask = new Map();
  function register(item) {
    nodes.set(item.id, item);
    if (!children.has(item.parentId)) children.set(item.parentId, []);
    children.get(item.parentId).push(item);

  }
  const projects = model.projects.map(project => ({
    ...project, projectId: project.sourceId,
    state: project.stale || project.coverage !== 'complete' ? 'unknown' : 'ready',
    statusText: project.stale ? '要更新' : (project.coverage === 'complete' ? '' : '取得範囲未確認 · ')
      + project.doneCount + '/' + project.totalCount + ' 完了 · ' + project.candidateCount + '件対応',
    subtitle: project.goal ?? '目標未確認',
  }));
  for (const item of projects) register(item);
  for (const item of model.milestones) register({ ...item, statusText: 'マイルストーン' });
  for (const item of model.tasks) {
    const statusText = (item.cycle ? '循環依存 · ' : '')
      + (item.state === 'ready' && !item.canStart ? '? 前提確認待ち' : labels[item.state]);
    register({ ...item, statusText, mark: statusText[0],
      subtitle: typeof item.description === 'string' ? item.description : item.sourceId });
  }
  for (const item of model.actions) register({ ...item, statusText: labels[item.state] });
  for (const item of model.artifacts) register({ ...item, statusText: (artifactKinds[item.artifactKind] ?? '資料') + ' · ' + materialStatus[item.freshness] });
  // Positions survive missing observations. Missing items carry no execution state.
  let layout = structuredClone(data.layout);
  for (const entity of Object.values(layout.entities)) {
    if (nodes.has(entity.id) || !['project', 'milestone', 'task'].includes(entity.kind)) continue;
    let root = entity;
    while (root.parentId) root = layout.entities[root.parentId];
    register({
      ...entity, title: entity.sourceId, projectId: root.sourceId,
      state: 'unknown', statusText: '? 取得範囲外', mark: '?', absent: true,
    });
  }
  for (const edge of model.dependencies) {
    for (const id of new Set([edge.from, edge.to])) {
      if (!dependenciesByTask.has(id)) dependenciesByTask.set(id, []);
      dependenciesByTask.get(id).push(edge);
    }
  }

  const lookupAction = id => id ? nodes.get('action:' + id) : null;
  const active = lookupAction(model.validActiveActionId);
  const recommended = lookupAction(model.recommendedActionId);
  const current = active ?? recommended;
  const view = createMapView(map, mini, model, geometry, nodes);
  const viewport = () => ({ width: map.clientWidth, height: map.clientHeight });
  const preferences = readPreferences();
  const missingCount = [...nodes.values()].filter(item => item.absent && ['project', 'task'].includes(item.kind)).length;
  let autoNext = preferences.autoNext ?? (options.autoNext !== false);
  let camera;
  let selected = null;
  let focused = false;
  let inspectorOrigin;
  let inspectorState;
  let returnFocusId;
  let editing = false;
  let transition = options.transition;
  const workspaceObservedAt = Date.parse(model.capturedAt);
  const observedTimes = model.projects.filter(project => !project.stale && project.coverage !== 'unknown')
    .map(project => Date.parse(project.capturedAt)).filter(Number.isFinite);
  // An open document cannot re-rank against a new snapshot when one observation expires.
  const expiresAt = Math.min(workspaceObservedAt, ...observedTimes) + 900001;
  const openedAt = Date.now();
  let ageStale = model.stale || !Number.isFinite(expiresAt) || openedAt >= expiresAt
    || Math.max(workspaceObservedAt, ...observedTimes) - openedAt > 60000;
  let drawing = 0;
  let animation = 0;
  let transitionTimer = 0;
  let savedTimer = 0;
  const history = [];
  const pointers = new Map();
  let drag = null;
  let suppressClick = false;

  function readPreferences() {
    if (!options.personal) return {};
    try {
      const record = JSON.parse(localStorage.getItem(storageKey)) ?? {};
      return record.workspaceId === model.id && (!options.layoutToken || record.layoutToken === options.layoutToken) ? record : {};
    } catch {
      return {};
    }
  }
  function exportView() {
    const projects = Object.fromEntries(Object.values(layout.entities)
      .filter(item => item.kind === 'project' && item.pinned)
      .map(item => [item.id, { x: item.bounds.x, y: item.bounds.y }]));
    return { version: 1, workspaceId: model.id, layoutToken: options.layoutToken, camera, autoNext, projects };
  }
  function persist() {
    if (!options.personal) return;
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => {
      try { localStorage.setItem(storageKey, JSON.stringify(exportView())); } catch { /* File storage varies by browser. */ }
    }, 160);
  }
  function validCamera(value) {
    return value && Number.isFinite(value.x) && Number.isFinite(value.y) && Math.abs(value.x) < 1e8
      && Math.abs(value.y) < 1e8 && Number.isFinite(value.zoom) && value.zoom >= 0.000001 && value.zoom <= 8;
  }
  function applySavedProjects(saved) {
    const proposed = Object.values(layout.entities).filter(item => item.kind === 'project').map(item => {
      const position = saved?.[item.id];
      if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)
        || Math.abs(position.x) >= 1e8 || Math.abs(position.y) >= 1e8) return item;
      return { ...item, pinned: true, bounds: { ...item.bounds, x: position.x, y: position.y } };
    });
    if (proposed.some((item, index) => proposed.slice(index + 1).some(other => intersects(item.bounds, other.bounds, 96)))) return;
    for (const item of proposed) layout.entities[item.id] = item;
  }

  function element(tag, className, label) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (label !== undefined && label !== null) item.textContent = label;
    return item;
  }
  function button(label, handler, className) {
    const control = element('button', className, label);
    control.type = 'button';
    control.addEventListener('click', handler);
    return control;
  }
  function link(url, label) {
    const anchor = element('a', '', label ?? url);
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    return anchor;
  }
  function itemButton(item, label = item.title, zoom = true) {
    return button(label, event => show(item.id, { zoom, origin: event.currentTarget }));
  }
  function list(items, container, fallback) {
    if (!items.length && fallback) container.append(element('p', 'sub', fallback));
    if (!items.length) return;
    const group = element('div', 'list');
    group.append(...items);
    container.append(group);
  }
  function heading(parent, title) { parent.append(element('h3', '', title)); }
  function actionMaterials(item) { return children.get(item.id) ?? []; }

  function renderStatus() {
    const urgent = model.candidateIds.map(lookupAction).filter(action => action?.urgent);
    const counts = element('strong', '', ageStale ? '取得情報の更新が必要'
      : model.candidateIds.length + '件 対応候補 · ' + model.tasks.filter(task => ['running', 'verifying'].includes(task.state)).length + '件 AI実行・検証');
    const date = element('p', '', '取得 ' + model.capturedAt.replace('T', ' ').replace('Z', ' UTC'));
    const warning = [];
    if (model.coverage !== 'complete' || model.gaps.length || missingCount) warning.push('取得範囲に未確認あり');
    if (urgent.length && !ageStale) warning.push('緊急 ' + urgent.length + '件');
    byId('status').replaceChildren(counts, date);
    if (warning.length) byId('status').append(element('p', 'warning', warning.join(' · ')));
  }

  function renderWork() {
    const now = byId('now');
    const where = byId('where');
    const next = byId('next');
    now.replaceChildren();
    where.replaceChildren();
    next.replaceChildren();
    const kicker = element('div', 'kicker', 'NOW');
    now.append(kicker);
    const action = ageStale ? null : current;
    if (action) {
      kicker.append(element('span', 'tag', active ? '作業中' : '推薦'));
      now.append(element('h2', '', action.title));
      const reason = element('div', 'whydone');
      heading(reason, 'WHY · なぜ今か');
      reason.append(element('p', '', action.why));
      heading(reason, 'DONE · 完了条件');
      reason.append(element('p', '', action.doneWhen));
      now.append(reason);
      const packets = actionMaterials(action);
      const summary = packets.length ? [...new Set(packets.map(artifact => materialStatus[artifact.freshness]))].join(' · ')
        : materialStatus[action.packetStatus === 'ready' ? 'unknown' : action.packetStatus] ?? '資料なし';
      now.append(element('small', '', summary));
      list(packets.map(artifact => itemButton(artifact, artifact.title + ' ↗')), now);
      if (!packets.length) list([itemButton(action, 'Action の根拠を見る')], now);
      const task = nodes.get(action.taskId);
      const project = nodes.get('project:' + action.projectId);
      where.append(element('div', 'kicker', 'WHERE'), element('h3', '', project.title),
        element('p', 'sub', project.goal ?? '目標未確認'));
      const nearby = (dependenciesByTask.get(task.id) ?? []).filter(edge => edge.confidence === 'confirmed');
      const before = nearby.filter(edge => edge.to === task.id).map(edge => nodes.get(edge.from)?.title ?? edge.sourceId);
      const after = nearby.filter(edge => edge.from === task.id).map(edge => nodes.get(edge.to)?.title).filter(Boolean);
      if (before.length) where.append(element('small', '', '先行 ' + before.slice(0, 2).join('、')));
      where.append(itemButton(task));
      if (after.length) where.append(element('small', '', '後続 ' + after.slice(0, 2).join('、')));
      const candidates = model.candidateIds.map(lookupAction).filter(item => item && item.id !== action.id);
      next.append(element('summary', '', 'NEXT · 暫定候補 ' + Math.min(2, candidates.length) + '件'));
      list(candidates.slice(0, 2).map(item => itemButton(item, (item.urgent ? '緊急 · ' : '') + item.title)), next, '追加候補なし');
    } else {
      now.append(element('h2', '', ageStale ? '状態を再取得してください' : model.message));
      where.append(element('div', 'kicker', 'WHERE'), element('p', 'sub', model.name));
      next.append(element('summary', '', 'NEXT · 暫定候補'), element('p', 'sub', '表示できる候補はありません'));
    }
    if (!ageStale && model.coverage !== 'complete') now.append(element('small', '', '確認できた範囲での案内'));
    if (model.activeActionId && !active) now.append(element('small', '', '記録上の作業中 Action は再確認が必要です'));
    const notice = byId('alerts');
    const details = [...model.gaps, ...data.warnings, ...layout.issues,
      ...(missingCount ? ['以前の取得対象 ' + missingCount + '件の状態が未確認です'] : []),
      ...layout.unplaced.map(id => (nodes.get(id)?.title ?? id) + ' の空き領域がありません')];
    notice.hidden = !details.length;
    notice.replaceChildren(element('summary', '', '確認事項 ' + details.length + '件'));
    for (const detail of details) notice.append(element('p', '', detail));
  }

  function renderTransition() {
    const notice = byId('transition');
    notice.hidden = !transition;
    if (!transition) return;
    notice.replaceChildren(element('h3', '', 'Action 完了'),
      element('p', '', nodes.get(transition.completedId)?.title ?? transition.completedId));
    if (transition.unlocked.length) notice.append(element('p', '', '新たに着手可能 ' + transition.unlocked.length + '件'));
    const target = nodes.get(transition.nextId);
    if (target && !ageStale) {
      notice.append(element('p', '', transition.ready ? '次の候補の資料は準備済みです' : '次の候補の資料を準備・再確認してください'));
      notice.append(itemButton(target, '次の候補を見る'));
    } else if (ageStale || model.gaps.length || model.coverage !== 'complete') {
      notice.append(element('p', '', '次の作業は状態の確認後に案内できます'));
    } else notice.append(element('p', '', '取得時点で次の対応候補はありません'));
  }

  function breadcrumbs() {
    const trail = [];
    let item = nodes.get(selected);
    while (item) {
      trail.unshift(item);
      item = nodes.get(layout.entities[item.id]?.parentId ?? item.parentId);
    }
    const crumbs = byId('crumbs');
    crumbs.replaceChildren(button(model.name, overview));
    for (const entry of trail) {
      crumbs.append(element('span', '', '›'), button(entry.title, event => {
        show(entry.id, { zoom: true, origin: event.currentTarget, inspect: false });
      }));
    }
  }

  function details(item) {
    const body = byId('inspector-body');
    body.replaceChildren(element('h2', '', item.title));
    const label = ageStale && item.kind === 'artifact' && item.freshness === 'ready' ? '鮮度の再確認が必要'
      : ageStale && item.kind !== 'artifact' ? '取得情報は要更新' : item.statusText;
    body.append(element('p', 'sub', label));
    if (item.absent) return;
    if (item.kind === 'project' || item.kind === 'milestone') {
      if (item.goal) body.append(element('p', '', item.goal));
      if (item.capturedAt) body.append(element('small', '', '取得 ' + item.capturedAt + ' · ' + item.coverage));
      const own = children.get(item.id) ?? [];
      list(own.filter(child => !child.hidden).map(child => itemButton(child)), body, '取得したタスクはありません');
    }
    if (item.kind === 'task') {
      if (item.url) body.append(link(item.url, 'GitHub Issue ↗'));
      if (typeof item.description === 'string') body.append(element('p', '', item.description));
      if (Array.isArray(item.acceptanceCriteria)) {
        heading(body, '受け入れ条件');
        for (const criterion of item.acceptanceCriteria) {
          if (typeof criterion === 'string') body.append(element('p', '', criterion));
        }
      }
      const edges = dependenciesByTask.get(item.id) ?? [];
      for (const [direction, title] of [['to', '先行条件'], ['from', '後続タスク']]) {
        heading(body, title);
        const related = edges.filter(edge => edge[direction] === item.id).map(edge => {
          const other = nodes.get(direction === 'to' ? edge.from : edge.to);
          const uncertain = edge.confidence === 'inferred' ? ' · 推測・未確認' : '';
          return other ? itemButton(other, other.title + uncertain + (other.projectId !== item.projectId ? ' · 横断' : ''))
            : element('p', 'sub', '? ' + edge.sourceId + uncertain);
        });
        list(related, body, item.dependencyStatus === 'unknown' ? '依存関係が未確認' : '登録なし');
      }
      heading(body, 'Action');
      list((children.get(item.id) ?? []).map(action => itemButton(action)), body, '登録なし');
    }
    if (item.kind === 'action') {
      heading(body, 'WHY');
      body.append(element('p', '', item.why));
      heading(body, 'DONE');
      body.append(element('p', '', item.doneWhen));
      for (const source of item.evidence) body.append(link(source, '根拠 ↗'), element('br'));
      heading(body, '判断・検証資料');
      list(actionMaterials(item).map(artifact => itemButton(artifact)), body, '資料なし');
      body.append(element('small', '', '開始・保留・完了の指示は Skill のチャットで行います。'));
    }
    if (item.kind === 'artifact') {
      body.append(element('p', 'sub', (artifactKinds[item.artifactKind] ?? '資料') + ' · ' + (item.generatedAt ?? '生成日時未確認')));
      for (const version of item.revisions) body.append(element('small', '', version), element('br'));
      for (const source of item.evidence) body.append(link(source, '根拠 ↗'), element('br'));
      if (item.external) body.append(link(item.external, '資料を開く ↗'));
      if (item.body) {
        const frame = element('iframe');
        frame.title = item.title;
        frame.setAttribute('sandbox', '');
        frame.referrerPolicy = 'no-referrer';
        frame.srcdoc = artifactDocument(item.body);
        body.append(frame);
      } else if (item.local) {
        body.append(element('small', '', 'Skill で開く · ' + item.local));
      } else if (!item.external) body.append(element('p', 'sub', 'この表示先から開ける資料はありません'));
    }
  }

  function scheduleDraw(force = false) {
    if (drawing) return;
    drawing = requestAnimationFrame(() => {
      drawing = 0;
      if (!camera) return;
      byId('scale').textContent = Number((camera.zoom * 100).toFixed(1)) + '%';
      const size = viewport();
      const overviewZoom = fitBounds(view.area(), size, 55, 0.9).zoom;
      view.draw({ camera, selected, focus: focused, overview: !focused && !selected && camera.zoom <= overviewZoom * 1.12,
        current, active, recommended, transition, ageStale }, size, { force });
      if (returnFocusId) {
        const replacement = [...map.querySelectorAll('[data-entity]')].find(node => node.dataset.entity === returnFocusId);
        if (replacement || !animation) {
          (replacement ?? map).focus({ preventScroll: true });
          returnFocusId = null;
        }
      }
    });
  }
  function cancelMotion() {
    cancelAnimationFrame(animation);
    clearTimeout(transitionTimer);
    animation = transitionTimer = 0;
  }
  function move(target, { cross, duration = 320 } = {}) {
    cancelMotion();
    if (!camera || reduced.matches || !duration) {
      camera = target;
      scheduleDraw(true);
      persist();
      return;
    }
    const start = camera;
    const started = performance.now();
    const frames = [{ at: 0, value: start }];
    if (cross) {
      const fit = fitBounds(unionBounds(cross), viewport(), 72);
      const zoom = Math.min(fit.zoom, start.zoom, target.zoom);
      frames.push({ at: 0.34, value: { ...start, zoom } }, { at: 0.68, value: { ...target, zoom } });
    }
    frames.push({ at: 1, value: target });
    function tick(time) {
      const progress = Math.max(0, Math.min(1, (time - started) / duration));
      const endIndex = frames.findIndex(frame => frame.at >= progress && frame.at !== 0);
      const from = frames[endIndex - 1];
      const to = frames[endIndex];
      const portion = (progress - from.at) / (to.at - from.at);
      const mix = portion * portion * (3 - 2 * portion);
      camera = {
        x: from.value.x + (to.value.x - from.value.x) * mix,
        y: from.value.y + (to.value.y - from.value.y) * mix,
        zoom: from.value.zoom * Math.pow(to.value.zoom / from.value.zoom, mix),
      };
      scheduleDraw();
      if (progress < 1) animation = requestAnimationFrame(tick);
      else {
        animation = 0;
        persist();
      }
    }
    animation = requestAnimationFrame(tick);
  }

  function remember() {
    if (!camera) return;
    history.push({ camera, selected, focused });
    if (history.length > 30) history.shift();
    byId('back').disabled = false;
  }
  function closeDetail(restore = true) {
    if (inspector.hidden) return;
    inspector.hidden = true;
    byId('inspector-body').replaceChildren();
    if (restore && inspectorState) {
      ({ selected, focused } = inspectorState);
      if (inspectorState.camera) move(inspectorState.camera, { duration: 180 });
      breadcrumbs();
    }
    if (restore) {
      if (inspectorOrigin?.dataset.entity) {
        returnFocusId = inspectorOrigin.dataset.entity;
        scheduleDraw();
      } else if (inspectorOrigin?.isConnected && !inspectorOrigin.closest('[hidden]')) {
        inspectorOrigin.focus({ preventScroll: true });
      } else map.focus({ preventScroll: true });
    }
    inspectorState = inspectorOrigin = null;
  }
  function back() {
    cancelMotion();
    if (!inspector.hidden) {
      closeDetail();
      return;
    }
    const previous = history.pop();
    if (!previous) return;
    ({ selected, focused } = previous);
    move(previous.camera, { duration: 240 });
    breadcrumbs();
    byId('back').disabled = !history.length;
  }

  function show(id, { zoom = false, focus = false, initial = false, origin, inspect = true } = {}) {
    const item = nodes.get(id);
    if (!item || item.hidden) return;
    returnFocusId = null;
    const previous = nodes.get(selected);
    if (!initial && (selected !== id || zoom)) remember();
    if (inspect && inspector.hidden) {
      inspectorState = { camera, selected, focused };
      inspectorOrigin = origin ?? document.activeElement;
    }
    selected = id;
    focused = focus || (focused && item.projectId === current?.projectId
      && (item.id === current?.taskId || item.taskId === current?.taskId));
    breadcrumbs();
    if (inspect) {
      details(item);
      inspector.hidden = false;
      byId('close-inspector').focus({ preventScroll: true });
    } else closeDetail(false);
    const bounds = view.bounds(item.taskId ?? id) ?? view.bounds('project:' + item.projectId);
    if (zoom && bounds) {
      const cross = previous?.projectId && previous.projectId !== item.projectId
        ? [view.bounds('project:' + previous.projectId), view.bounds('project:' + item.projectId)].filter(Boolean)
        : null;
      const target = fitBounds(bounds, viewport(), focus ? 82 : 62, item.kind === 'project' ? 1.5 : focus ? 1.65 : 2.1);
      move(target, { cross: cross?.length === 2 ? cross : null,
        duration: initial ? 0 : cross?.length === 2 ? 650 : previous?.taskId && previous.taskId === item.taskId ? 190 : 320 });
    } else {
      scheduleDraw(true);
      persist();
    }
  }
  function overview(initial = false) {
    returnFocusId = null;
    if (initial !== true) remember();
    selected = null;
    focused = false;
    closeDetail(false);
    breadcrumbs();
    move(fitBounds(view.area(), viewport(), 55, 0.9), { duration: initial === true ? 0 : 380 });
  }
  function focusCurrent(initial = false) {
    if (current && !ageStale) show(current.id, { zoom: true, focus: true, initial: initial === true, inspect: false });
    else overview(initial);
  }

  function center() { return { x: map.clientWidth / 2, y: map.clientHeight / 2 }; }
  function point(event) {
    const rect = map.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  function userMove(next) {
    cancelMotion();
    camera = next;
    scheduleDraw(true);
    persist();
  }
  function zoomBy(factor, pivot = center()) {
    const next = zoomAt(camera, viewport(), pivot, camera.zoom * factor);
    if (focused && next.zoom * (view.bounds(current?.taskId)?.width ?? 0) < 260) {
      focused = false;
      selected = null;
      breadcrumbs();
    }
    userMove(next);
  }
  function pan(dx, dy) { userMove({ ...camera, x: camera.x - dx / camera.zoom, y: camera.y - dy / camera.zoom }); }

  function pointerMetrics() {
    const [a, b] = pointers.values();
    if (!b) return { center: a, distance: 0 };
    return { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  map.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !camera || pointers.size >= 2) return;
    cancelMotion();
    if (!pointers.size) suppressClick = false;
    pointers.set(event.pointerId, point(event));
    const id = event.target.closest('[data-entity]')?.dataset.entity;
    const entity = layout.entities[id];
    drag = pointers.size === 1 && editing && entity?.kind === 'project'
      ? { id, origin: point(event), bounds: { ...entity.bounds } } : null;
    // Delay capture for a mouse click on a node so the click still reaches it.
    if (!id || event.pointerType !== 'mouse' || pointers.size > 1) map.setPointerCapture(event.pointerId);
  });
  map.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId) || !camera) return;
    const before = pointerMetrics();
    pointers.set(event.pointerId, point(event));
    const after = pointerMetrics();
    if (drag) {
      const dx = after.center.x - drag.origin.x;
      const dy = after.center.y - drag.origin.y;
      if (Math.hypot(dx, dy) > 4) {
        suppressClick = true;
        map.setPointerCapture(event.pointerId);
        const item = layout.entities[drag.id];
        const bounds = { ...drag.bounds, x: drag.bounds.x + dx / camera.zoom, y: drag.bounds.y + dy / camera.zoom };
        const collision = Object.values(layout.entities).some(other => other.kind === 'project'
          && other.id !== item.id && intersects(other.bounds, bounds, 96));
        if (!collision) {
          item.bounds = bounds;
          item.pinned = true;
          view.configure(layout);
          scheduleDraw();
          byId('layout-status').textContent = '配置を変更しました';
        } else byId('layout-status').textContent = '領域が重なるため配置できません';
      }
      return;
    }
    const dx = after.center.x - before.center.x;
    const dy = after.center.y - before.center.y;
    if (!suppressClick && pointers.size === 1 && Math.hypot(dx, dy) < 2) return;
    suppressClick = true;
    map.setPointerCapture(event.pointerId);
    map.classList.add('dragging');
    const panned = { ...camera, x: camera.x - dx / camera.zoom, y: camera.y - dy / camera.zoom };
    userMove(before.distance > 0 && after.distance > 0
      ? zoomAt(panned, viewport(), after.center, panned.zoom * after.distance / before.distance) : panned);
  });
  function endPointer(event) {
    const wasDown = pointers.delete(event.pointerId);
    if (!wasDown) return;
    if (event.type === 'pointerup' && !suppressClick && event.pointerType !== 'mouse') {
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-entity]');
      if (target && map.contains(target)) {
        suppressClick = true;
        show(target.dataset.entity, { origin: target });
      }
    }
    if (!pointers.size) {
      drag = null;
      map.classList.remove('dragging');
      persist();
    }
  }
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  map.addEventListener('wheel', event => {
    event.preventDefault();
    if (!camera) return;
    if (!event.ctrlKey && event.deltaMode === 0 && (event.deltaX !== 0 || Math.abs(event.deltaY) % 1 !== 0)) {
      pan(-event.deltaX, -event.deltaY);
    } else zoomBy(Math.exp(-event.deltaY * (event.deltaMode ? 0.035 : 0.002)), point(event));
  }, { passive: false });
  map.addEventListener('click', event => {
    if (suppressClick) { suppressClick = false; return; }
    const node = event.target.closest('[data-entity]');
    if (node) show(node.dataset.entity, { origin: node });
  });
  map.addEventListener('dblclick', event => {
    if (!editing) {
      const node = event.target.closest('[data-entity]');
      if (node) show(node.dataset.entity, { zoom: true, origin: node });
    }
  });
  map.addEventListener('keydown', event => {
    const node = event.target.closest('[data-entity]');
    const keys = { ArrowLeft: [70, 0], ArrowRight: [-70, 0], ArrowUp: [0, 70], ArrowDown: [0, -70] };
    if (Object.hasOwn(keys, event.key)) pan(...keys[event.key]);
    else if (['+', '='].includes(event.key)) zoomBy(1.25);
    else if (event.key === '-') zoomBy(0.8);
    else if (node && ['Enter', ' '].includes(event.key)) show(node.dataset.entity, { zoom: event.shiftKey, origin: node });
    else return;
    event.preventDefault();
  });
  // Interrupt previous motion before map shortcuts can start a new animation.
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (settings.open) {
        settings.open = false;
        byId('settings-toggle').focus({ preventScroll: true });
      } else if (!closeDirectory(true)) back();
    } else if (animation || transitionTimer) cancelMotion();
  }, { capture: true });
  document.addEventListener('pointerdown', event => {
    returnFocusId = null;
    if (!map.contains(event.target)) cancelMotion();
    if (!settings.contains(event.target)) settings.open = false;
    if (!directory.contains(event.target) && !directoryToggle.contains(event.target)) closeDirectory();
  });
  mini.addEventListener('click', event => {
    const transform = mini.getScreenCTM();
    if (!transform) return;
    const target = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
    remember();
    focused = false;
    userMove({ ...camera, x: target.x, y: target.y });
  });

  byId('overview').addEventListener('click', overview);
  byId('focus').addEventListener('click', focusCurrent);
  byId('back').addEventListener('click', back);
  byId('fit-selection').addEventListener('click', () => {
    const destination = selected;
    if (!destination) return;
    show(destination, { zoom: true, focus: focused, inspect: false });
    returnFocusId = destination;
  });
  byId('close-inspector').addEventListener('click', () => closeDetail());
  byId('zoom-in').addEventListener('click', () => zoomBy(1.25));
  byId('zoom-out').addEventListener('click', () => zoomBy(0.8));
  byId('edit').addEventListener('click', event => {
    editing = !editing;
    event.currentTarget.setAttribute('aria-pressed', editing);
    map.classList.toggle('editing', editing);
    byId('layout-status').textContent = editing ? 'Project 領域をドラッグして移動できます' : '';
    if (editing && focused) overview();
  });
  byId('export').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(exportView(), null, 2)], { type: 'application/json' }));
    const download = element('a');
    download.href = url;
    download.download = 'workspace-view.json';
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const toggle = byId('auto-next');
  toggle.checked = autoNext;
  toggle.addEventListener('change', () => {
    autoNext = toggle.checked;
    if (!autoNext) cancelMotion();
    persist();
  });

  const settings = byId('display-settings');
  const directory = byId('directory');
  const directoryToggle = byId('directory-toggle');
  settings.addEventListener('toggle', () => {
    if (settings.open) closeDirectory();
  });

  function closeDirectory(restoreFocus = false) {
    if (directory.hidden) return false;
    directory.hidden = true;
    directoryToggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) directoryToggle.focus({ preventScroll: true });
    return true;
  }

  let directoryBuilt = false;
  directoryToggle.addEventListener('click', () => {
    if (closeDirectory()) return;
    settings.open = false;
    if (!directoryBuilt) {
      directoryBuilt = true;
      function branch(item) {
        const li = element('li');
        li.append(button(item.title, () => {
          closeDirectory();
          show(item.id, { zoom: true, origin: directoryToggle });
        }));
        const descendants = (children.get(item.id) ?? []).filter(child => !child.hidden);
        if (descendants.length) {
          const ul = element('ul');
          ul.append(...descendants.map(branch));
          li.append(ul);
        }
        return li;
      }
      const ul = element('ul');
      ul.append(...[...nodes.values()].filter(node => node.kind === 'project').map(branch));
      byId('directory-body').replaceChildren(ul);
    }
    directory.hidden = false;
    directoryToggle.setAttribute('aria-expanded', 'true');
    directory.querySelector('button')?.focus({ preventScroll: true });
  });

  function initialize() {
    if (!viewport().width || !viewport().height) return;
    if (camera) { scheduleDraw(); return; }
    applySavedProjects(preferences.projects);
    view.configure(layout);
    renderStatus();
    renderWork();
    renderTransition();
    const restore = preferences.camera ?? options.camera;
    if (transition) {
      show(transition.completedId, { zoom: true, initial: true, inspect: false });
      if (validCamera(restore)) camera = restore;
      if (autoNext && transition.ready && transition.nextId && !ageStale) {
        transitionTimer = setTimeout(() => show(transition.nextId, { zoom: true, focus: true, inspect: false }), reduced.matches ? 0 : 450);
      }
    } else if (options.view === 'workspace') overview(true);
    else if (options.view.startsWith('project:')) show(options.view, { zoom: true, initial: true, inspect: false });
    else if (options.view === 'resume' && validCamera(restore)) {
      overview(true);
      camera = restore;
    } else focusCurrent(true);
    if (!camera) overview(true);
  }
  new ResizeObserver(initialize).observe(map);
  initialize();
  if (!ageStale) {
    setTimeout(() => {
      ageStale = true;
      cancelMotion();
      focused = false;
      renderStatus();
      renderWork();
      renderTransition();
      if (!inspector.hidden && nodes.has(selected)) details(nodes.get(selected));
      scheduleDraw();
    }, Math.max(0, expiresAt - Date.now()));
  }
}
