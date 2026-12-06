// Embedded in the generated document by render.mjs.
export function createMapView(map, mini, model, geometry, nodes) {
  const { worldToScreen, levelOfDetail, intersects, unionBounds } = geometry;
  const svg = (tag, attrs = {}, content) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    if (content !== undefined) element.textContent = content;
    return element;
  };
  const regions = map.querySelector('#regions');
  const edgesLayer = map.querySelector('#edges');
  const nodesLayer = map.querySelector('#nodes');
  const lod = new Map();
  let world = new Map();
  let layout;
  let parents = [];
  let content = [];
  let area;
  let miniRegions;
  let miniMarker;
  let miniViewport;
  function configure(nextLayout) {
    layout = nextLayout;
    world = new Map();
    function absolute(id) {
      if (world.has(id)) return world.get(id);
      const { bounds, parentId } = layout.entities[id];
      const parent = parentId ? absolute(parentId) : { x: 0, y: 0 };
      const rect = { ...bounds, x: bounds.x + parent.x, y: bounds.y + parent.y };
      world.set(id, rect);
      return rect;
    }
    for (const id of Object.keys(layout.entities)) absolute(id);
    parents = [...nodes.values()].filter(item => world.has(item.id) && ['project', 'milestone'].includes(item.kind));
    parents.sort((a, b) => Number(a.kind === 'milestone') - Number(b.kind === 'milestone'));
    content = [...nodes.values()].filter(item => world.has(item.id) && !item.hidden && !['project', 'milestone'].includes(item.kind));
    area = unionBounds(parents.filter(item => item.kind === 'project').map(item => world.get(item.id)));
    mini.setAttribute('viewBox', [area.x, area.y, area.width, area.height].join(' '));
    miniRegions = svg('g');
    miniViewport = svg('rect', { fill: '#14675712', stroke: '#146757', 'stroke-width': 1.3, 'vector-effect': 'non-scaling-stroke' });
    miniMarker = svg('circle', { fill: '#146757', r: Math.max(area.width / 60, area.height / 60) });
    for (const parent of parents.filter(item => item.kind === 'project')) {
      miniRegions.append(svg('rect', { ...world.get(parent.id), fill: parent.state === 'unknown' ? '#dbc9b3' : '#c3d9cf' }));
    }
    mini.replaceChildren(miniRegions, miniViewport, miniMarker);
  }

  function line(from, to, viewport, style, caption, ordinary, offset = 0) {
    const forward = to.x + to.width / 2 >= from.x + from.width / 2;
    const x1 = forward ? from.x + from.width : from.x;
    const x2 = forward ? to.x - 4 : to.x + to.width + 4;
    const y1 = from.y + from.height / 2;
    const y2 = to.y + to.height / 2;
    let points;
    const overlapsX = Math.abs(x2 - x1) < 20 || (forward ? x2 < x1 : x1 < x2);
    if (overlapsX) {
      const side = Math.max(from.x + from.width, to.x + to.width) + 14 + offset;
      points = [[from.x + from.width, y1], [side, y1], [side, y2], [to.x + to.width + 4, y2]];
      if (from === to) {
        points = [[from.x + from.width, y1], [side, y1], [side, from.y - 16],
          [from.x + from.width / 2, from.y - 16], [from.x + from.width / 2, from.y - 4]];
      }
    } else {
      const turn = (x1 + x2) / 2 + offset;
      points = [[x1, y1], [turn, y1], [turn, y2], [x2, y2]];
    }
    if (!points.slice(1).some(([x, y], index) => {
      const [oldX, oldY] = points[index];
      return intersects({ x: Math.min(x, oldX) - 2, y: Math.min(y, oldY) - 2,
        width: Math.abs(oldX - x) + 4, height: Math.abs(oldY - y) + 4 }, viewport);
    })) return;
    const path = svg('path', {
      d: 'M' + points.map(p => p.join(',')).join(' L'), class: 'edge ' + style,
      'marker-end': ordinary ? 'url(#arrow)' : 'url(#inferred-arrow)',
    });
    path.append(svg('title', {}, caption));
    edgesLayer.append(path);
    if (style.includes('aggregate') || !ordinary) {
      const [x, y] = points[1];
      const label = svg('text', { x: x + 4, y: y - 5, class: 'edge-label', 'font-size': 12 }, caption);
      edgesLayer.append(label);
    }
  }

  function draw(state, viewport, options) {
    const { camera, selected, focus, overview, current, active, recommended, transition, ageStale } = state;
    const { force } = options;
    const priorFocus = document.activeElement?.dataset.entity;
    const extent = { x: 0, y: 0, width: viewport.width, height: viewport.height };
    const boxes = new Map();
    const visible = new Set();
    const navigationPath = new Set();
    const relatedTasks = new Set(current ? [current.taskId] : []);
    if (current) {
      for (const dependency of model.dependencies) {
        if (dependency.confidence !== 'confirmed') continue;
        if (dependency.to === current.taskId) relatedTasks.add(dependency.from);
        if (dependency.from === current.taskId) relatedTasks.add(dependency.to);
      }
    }
    let trail = nodes.get(selected);
    while (trail) {
      navigationPath.add(trail.id);
      trail = nodes.get(layout.entities[trail.id]?.parentId ?? trail.parentId);
    }
    const screen = id => {
      if (!boxes.has(id)) {
        const rect = world.get(id);
        if (!rect) return null;
        boxes.set(id, { ...worldToScreen(camera, viewport, rect), width: rect.width * camera.zoom, height: rect.height * camera.zoom });
      }
      return boxes.get(id);
    };
    const region = id => nodes.get('project:' + nodes.get(id)?.projectId);
    const parentLevel = id => lod.get(id) ?? 0;
    const permits = item => {
      if (item.hidden) return false;
      if (item.kind === 'project') return true;
      if (overview) return false;
      if (item.kind === 'milestone') return !focus || item.projectId === current?.projectId;
      if (focus && (item.projectId !== current?.projectId || !relatedTasks.has(item.taskId ?? item.id))) return false;
      const parentId = layout.entities[item.id]?.parentId;
      if (item.kind === 'task') return parentLevel(parentId) >= 2 || navigationPath.has(item.id)
        || item.id === current?.taskId || item.cycle;
      if (item.kind === 'action') return parentLevel(parentId) >= 3 || item.id === current?.id || navigationPath.has(item.id);
      const taskLod = parentLevel(item.taskId);
      return taskLod >= 4 || item.parentId === current?.id || navigationPath.has(item.id);
    };

    function drawNode(item, layer) {
      const rect = screen(item.id);
      if (!permits(item)) return;
      const level = levelOfDetail(rect.width, parentLevel(item.id));
      lod.set(item.id, level);
      if (!intersects(rect, extent)) return;
      const parentId = layout.entities[item.id]?.parentId;
      if (item.kind === 'milestone' && parentLevel(parentId) < 2 && !navigationPath.has(item.id)) return;
      visible.add(item.id);
      const currentPath = item.id === current?.id || item.id === current?.taskId;
      const status = ageStale ? 'unknown' : item.state;
      const badges = [
        !ageStale && (item.id === active?.id || item.id === active?.taskId) ? 'active' : '',
        !ageStale && (item.id === recommended?.id || item.id === recommended?.taskId) ? 'recommended' : '',
        item.id === selected ? 'selected' : '',
        transition?.completedId === item.id || transition?.completedTaskId === item.id ? 'completed' : '',
        transition?.unlocked?.includes(item.id) ? 'unlocked' : '',
      ];
      const designation = badges.includes('active') ? ' · 作業中' : badges.includes('recommended') ? ' · 推薦' : '';
      const title = item.title + designation + (item.statusText ? ' · ' + (ageStale ? '要更新' : item.statusText) : '');
      const node = svg('g', {
        class: ['node', item.kind, status, ...badges].filter(Boolean).join(' '),
        'data-entity': item.id, 'data-lod': level, 'aria-label': title, role: 'button', tabindex: 0,
      });
      node.append(svg('title', {}, title));
      if (item.kind === 'action' || item.kind === 'artifact') {
        const radius = item.kind === 'action' ? 7 : 4;
        node.append(svg('circle', { cx: rect.x + rect.width / 2, cy: rect.y + rect.height / 2, r: radius }));
        if (item.kind === 'action' && (currentPath || parentLevel(parentId) >= 4) && rect.width > 25) {
          node.append(svg('text', { x: rect.x + rect.width / 2 - 4, y: rect.y + rect.height / 2 + 4, 'font-size': 12 }, '›'));
        }
        layer.append(node);
        return;
      }
      node.append(svg('rect', { ...rect, rx: Math.min(10, rect.height / 5) }));
      const x = rect.x + (level < 2 ? 6 : 11);
      const truncate = (value, size) => {
        const letters = [...value];
        const available = Math.floor((rect.width - (x - rect.x) - 8) / size);
        return available <= 0 ? '' : letters.length > available ? letters.slice(0, Math.max(1, available - 1)).join('') + '…' : value;
      };
      if (level >= 1 && rect.height > 18) {
        const size = level >= 3 ? 15 : 12;
        node.append(svg('text', { x, y: rect.y + (rect.height > 28 ? 20 : 15), 'font-size': size, 'font-weight': 700 }, truncate(item.title, size)));
      } else if (rect.width >= 14 && rect.height >= 15) {
        const mark = item.kind === 'project' ? (status === 'unknown' ? '?' : '·') : item.mark ?? '·';
        node.append(svg('text', { x, y: rect.y + 12, 'font-size': 12 }, mark));
      }
      if (level >= 2 && rect.height >= 42) {
        const summary = ageStale ? '要更新' : item.statusText;
        if (summary) node.append(svg('text', { x, y: rect.y + 38, class: 'secondary', 'font-size': 12 }, truncate(summary, 12)));
      }
      if (level >= 3 && rect.height >= 63 && item.subtitle) {
        node.append(svg('text', { x, y: rect.y + 56, class: 'secondary', 'font-size': 12 }, truncate(item.subtitle, 12)));
      }
      layer.append(node);
    }

    regions.replaceChildren();
    edgesLayer.replaceChildren();
    nodesLayer.replaceChildren();
    for (const item of parents) drawNode(item, regions);
    for (const item of content) drawNode(item, nodesLayer);
    const aggregates = new Map();
    for (const dependency of model.dependencies) {
      const { from, to } = dependency;
      const fromRegion = region(from);
      const toRegion = region(to);
      const cross = fromRegion && toRegion && fromRegion.id !== toRegion.id;
      const verified = dependency.confidence === 'confirmed';
      if (focus && !(relatedTasks.has(from) && relatedTasks.has(to))) continue;
      const source = screen(from);
      const target = screen(to);
      if (!target || !permits(nodes.get(to))) continue;
      if (!source && visible.has(to) && parentLevel(to) >= 1) {
        const external = { x: target.x - 32, y: target.y, width: 2, height: target.height };
        line(external, target, extent, 'inferred', '?', false);
      } else if (source && permits(nodes.get(from))) {
        const style = [cross ? 'cross' : '', verified ? '' : 'inferred',
          nodes.get(from)?.cycle && nodes.get(to)?.cycle ? 'cycle' : '',
          focus && (from === current?.taskId || to === current?.taskId) ? 'focused' : ''].join(' ');
        line(source, target, extent, style, verified ? nodes.get(from).title + ' → ' + nodes.get(to).title : '未確認', verified);
      }
    }
    if (!focus) {
      for (const { from, to, confidence } of model.dependencies) {
        const a = region(from);
        const b = region(to);
        if (!a || !b || a.id === b.id || (permits(nodes.get(from)) && permits(nodes.get(to)))) continue;
        const key = JSON.stringify([a.id, b.id, confidence]);
        const entry = aggregates.get(key) ?? { a: a.id, b: b.id, confidence, count: 0 };
        entry.count++;
        aggregates.set(key, entry);
      }
      for (const { a, b, confidence, count } of aggregates.values()) {
        const verified = confidence === 'confirmed';
        line(screen(a), screen(b), extent, 'cross aggregate ' + (verified ? '' : 'inferred'),
          count + '件' + (verified ? '' : ' 未確認'), verified, a < b ? -8 : 8);
      }
    }
    if (priorFocus && visible.has(priorFocus)) {
      Array.from(map.querySelectorAll('[data-entity]')).find(element => element.dataset.entity === priorFocus)?.focus({ preventScroll: true });
    } else if (priorFocus && force) map.focus({ preventScroll: true });

    const miniBox = { x: camera.x - viewport.width / (2 * camera.zoom),
      y: camera.y - viewport.height / (2 * camera.zoom),
      width: viewport.width / camera.zoom, height: viewport.height / camera.zoom };
    for (const [key, value] of Object.entries(miniBox)) miniViewport.setAttribute(key, value);
    const marker = current && world.get(current.id);
    miniMarker.setAttribute('visibility', marker && !ageStale ? 'visible' : 'hidden');
    if (marker) {
      miniMarker.setAttribute('cx', marker.x);
      miniMarker.setAttribute('cy', marker.y);
    }
  }

  return { configure, draw, bounds: id => world.get(id), area: () => area };
}
