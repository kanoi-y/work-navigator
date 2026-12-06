import { dependencyLayers } from './dependencies.mjs';
import { intersects, unionBounds } from './camera.mjs';

const kinds = {
  project: [null],
  milestone: ['project'],
  task: ['project', 'milestone'],
  action: ['task'],
  artifact: ['action'],
};
const projectGap = 96;
const inset = 30;
const taskWidth = 310;
const taskHeight = 156;
const column = 376;
const row = 184;
const limit = 1e8;
const sortIds = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

export function validateLayout(layout, workspaceId) {
  if (layout?.version !== 1 || layout.workspaceId !== workspaceId
    || !layout.entities || typeof layout.entities !== 'object' || Array.isArray(layout.entities)) {
    throw new Error('Layout version or workspace ID does not match');
  }
  const list = Object.entries(layout.entities);
  const entities = new Map(list);
  const siblings = new Map();
  for (const [id, entity] of list) {
    const { bounds, parentId, kind } = entity ?? {};
    const parent = entities.get(parentId);
    if (id !== entity?.id || !id.startsWith(kind + ':') || typeof entity.sourceId !== 'string'
      || !Object.hasOwn(kinds, kind) || (parentId !== null && !parent)
      || !kinds[kind].includes(parent?.kind ?? null)
      || typeof entity.pinned !== 'boolean' || !bounds
      || !['x', 'y', 'width', 'height'].every(key => Number.isFinite(bounds[key]) && Math.abs(bounds[key]) < limit)
      || bounds.width <= 0 || bounds.height <= 0) {
      throw new Error('Invalid layout entity: ' + id);
    }
    if (kind === 'action' || kind === 'artifact') continue;
    if (parent && (bounds.x < 0 || bounds.y < 0 || bounds.x + bounds.width > parent.bounds.width
      || bounds.y + bounds.height > parent.bounds.height)) throw new Error('Entity is outside its parent: ' + id);
    if (!siblings.has(parentId)) siblings.set(parentId, []);
    const group = siblings.get(parentId);
    if (group.some(other => intersects(bounds, other.bounds, parentId === null ? projectGap : 0))) {
      throw new Error('Layout entities overlap: ' + id);
    }
    group.push(entity);
  }
  return layout;
}

export function worldBounds(layout) {
  const absolute = new Map();
  function place(entity) {
    if (absolute.has(entity.id)) return absolute.get(entity.id);
    const parent = entity.parentId === null ? null : place(layout.entities[entity.parentId]);
    const bounds = {
      ...entity.bounds,
      x: entity.bounds.x + (parent?.x ?? 0),
      y: entity.bounds.y + (parent?.y ?? 0),
    };
    absolute.set(entity.id, bounds);
    return bounds;
  }
  for (const entity of Object.values(layout.entities)) place(entity);
  return absolute;
}

function entityFor(item, bounds) {
  const { id, sourceId, kind, parentId } = item;
  return { id, sourceId, kind, parentId, bounds, pinned: false };
}

function freeProject(bounds, roots) {
  const xs = [0, ...roots.map(root => root.x + root.width + projectGap)];
  const ys = [0, ...roots.map(root => root.y + root.height + projectGap)];
  const candidates = xs.flatMap(x => ys.map(y => ({ ...bounds, x, y })));
  candidates.sort((a, b) => a.x + a.y * 1.35 - b.x - b.y * 1.35 || a.y - b.y || a.x - b.x);
  return candidates.find(rect => rect.x <= 5000 && !roots.some(root => intersects(rect, root, projectGap)))
    ?? { ...bounds, x: 0, y: Math.max(...ys) };
}

export function buildLayout(model, previous, { reorganize } = {}) {
  if (previous) validateLayout(previous, model.id);
  const entities = new Map(Object.entries(previous ? structuredClone(previous.entities) : {}));
  const unplaced = [];
  const issues = [];
  const children = new Map();
  function add(entity) {
    entities.set(entity.id, entity);
    if (!children.has(entity.parentId)) children.set(entity.parentId, []);
    children.get(entity.parentId).push(entity);
  }
  if (reorganize) {
    if (!model.projects.some(project => project.id === reorganize)) throw new Error('Unknown project: ' + reorganize);
    for (const [id, item] of entities) {
      let root = item;
      while (root.parentId) root = previous.entities[root.parentId];
      if (root.id === reorganize && id !== root.id) entities.delete(id);
    }
  }
  for (const entity of entities.values()) add(entity);

  const siblings = parentId => children.get(parentId) ?? [];
  // Grow only at the right or bottom edge. Check the entire chain before changing a boundary.
  function growth(parentId, inner) {
    const changes = [];
    while (parentId) {
      const parent = entities.get(parentId);
      const bounds = {
        ...parent.bounds,
        width: Math.max(parent.bounds.width, inner.x + inner.width + inset),
        height: Math.max(parent.bounds.height, inner.y + inner.height + inset),
      };
      if (bounds.width === parent.bounds.width && bounds.height === parent.bounds.height) break;
      const gap = parent.kind === 'project' ? projectGap : 0;
      if (siblings(parent.parentId).some(other => other.id !== parentId && intersects(bounds, other.bounds, gap))) return null;
      changes.push([parent, bounds]);
      inner = bounds;
      parentId = parent.parentId;
    }
    return changes;
  }

  function place(item, candidates) {
    let expansion = null;
    for (const bounds of candidates) {
      if (siblings(item.parentId).some(other => intersects(bounds, other.bounds, 14))) continue;
      const changes = growth(item.parentId, bounds);
      if (!changes) continue;
      if (!changes.length) {
        add(entityFor(item, bounds));
        return;
      }
      expansion ??= { bounds, changes };
    }
    if (expansion) {
      for (const [parent, bounds] of expansion.changes) parent.bounds = bounds;
      add(entityFor(item, expansion.bounds));
    } else {
      unplaced.push(item.id);
    }
  }

  for (const project of [...model.projects].sort(sortIds)) {
    const oldProject = entities.get(project.id);
    const roots = () => siblings(null).filter(root => root.id !== project.id).map(root => root.bounds);
    const tasks = model.tasks.filter(task => task.projectId === project.sourceId && !task.hidden);
    const groups = model.milestones.filter(group => group.projectId === project.sourceId).sort(sortIds);
    const layers = dependencyLayers(tasks.map(task => ({ ...task, id: task.sourceId })));
    const fresh = !oldProject || reorganize === project.id;
    const layersWide = Math.max(1, ...layers.values()) + 1;
    const widthFor = taskList => Math.max(taskWidth + 2 * inset,
      ...taskList.map(task => 2 * inset + taskWidth + layers.get(task.sourceId) * column));
    const numRows = taskList => {
      const counts = new Map();
      for (const task of taskList) {
        const layer = layers.get(task.sourceId);
        counts.set(layer, (counts.get(layer) ?? 0) + 1);
      }
      return Math.max(1, ...counts.values());
    };
    const standalone = tasks.filter(task => !task.milestoneId);
    const height = 100 + (standalone.length ? numRows(standalone) * row : 0)
      + groups.reduce((sum, group) => sum + 100 + numRows(tasks.filter(task => task.parentId === group.id)) * row, 0);
    if (fresh) {
      let bounds = { x: oldProject?.bounds.x ?? 0, y: oldProject?.bounds.y ?? 0,
        width: Math.max(800, widthFor(tasks) + 2 * inset + 44), height: Math.max(550, height + 60) };
      if (!oldProject || roots().some(root => intersects(bounds, root, projectGap))) bounds = freeProject(bounds, roots());
      if (oldProject) oldProject.bounds = bounds;
      else add(entityFor(project, bounds));
    }
    const allTasks = [...tasks].sort((a, b) => layers.get(a.sourceId) - layers.get(b.sourceId) || sortIds(a, b));

    function addTasks(taskList, parentId, top) {
      for (const task of taskList) {
        const saved = entities.get(task.id);
        if (saved) {
          if (saved.parentId !== parentId) issues.push(task.sourceId + ' の所属変更は「整理案」で反映できます');
          continue;
        }
        const parent = entities.get(parentId);
        if (!parent) {
          unplaced.push(task.id);
          continue;
        }
        const dependencies = task.dependsOn.map(id => entities.get('task:' + id))
          .filter(item => item?.parentId === parentId);
        const preferredColumn = fresh || !dependencies.length ? layers.get(task.sourceId)
          : Math.max(...dependencies.map(dep => Math.round((dep.bounds.x - inset) / column))) + 1;
        const preferredRow = !fresh && dependencies.length
          ? Math.min(tasks.length + 1, Math.max(0, Math.round((dependencies[0].bounds.y - top) / row))) : 0;
        const columns = Math.max(layersWide, preferredColumn + 1,
          Math.min(tasks.length + 2, Math.ceil(parent.bounds.width / column)));
        const rows = Math.min(tasks.length + 2, Math.ceil(parent.bounds.height / row) + 1);
        function* slots() {
          if (fresh) {
            for (let y = 0; y <= taskList.length; y++) yield [preferredColumn, y];
            return;
          }
          for (let distance = 0; distance <= 2 * columns + rows + preferredRow; distance++) {
            for (let dx = -Math.floor(distance / 2); dx <= Math.floor(distance / 2); dx++) {
              const x = preferredColumn + dx;
              if (x < 0 || x >= columns) continue;
              const dy = distance - 2 * Math.abs(dx);
              const top = preferredRow - dy;
              const bottom = preferredRow + dy;
              if (top >= 0 && top <= rows) yield [x, top];
              if (dy > 0 && bottom <= rows) yield [x, bottom];
            }
          }
          yield [Math.ceil(parent.bounds.width / column), preferredRow];
          yield [preferredColumn, Math.max(0, Math.ceil((parent.bounds.height - top) / row))];
        }
        function* candidates() {
          for (const [x, y] of slots()) {
            yield { x: inset + x * column, y: top + y * row, width: taskWidth, height: taskHeight };
          }
        }
        place(task, candidates());
      }
    }
    addTasks(allTasks.filter(task => !task.milestoneId), project.id, 100);
    for (const group of groups) {
      const grouped = allTasks.filter(task => task.parentId === group.id);
      if (!entities.has(group.id)) {
        const existing = siblings(project.id);
        const bottom = Math.max(100, ...existing.map(item => item.bounds.y + item.bounds.height + inset));
        const width = fresh ? widthFor(grouped) + 30 : Math.max(390, Math.min(widthFor(grouped) + 30, entities.get(project.id).bounds.width - inset * 2));
        const groupHeight = 82 + numRows(grouped) * row;
        const tops = [...new Set([100, ...existing.map(item => item.bounds.y + item.bounds.height + inset), bottom])].sort((a, b) => a - b);
        place(group, tops.map(y => ({ x: inset, y, width, height: groupHeight })));
      }
      addTasks(grouped, group.id, 74);
    }
  }

  for (const collection of [model.actions, model.artifacts]) {
    for (const item of [...collection].sort(sortIds)) {
      if (entities.has(item.id) || !entities.has(item.parentId)) continue;
      const used = siblings(item.parentId);
      const artifact = item.kind === 'artifact';
      const slot = used.length;
      if (slot >= (artifact ? 5 : 18)) {
        unplaced.push(item.id);
        continue;
      }
      const bounds = artifact
        ? { x: slot * 4, y: 18, width: 4, height: 6 }
        : { x: 16 + slot % 9 * 31, y: 83 + Math.floor(slot / 9) * 35, width: 22, height: 19 };
      add(entityFor(item, bounds));
    }
  }
  return { version: 1, workspaceId: model.id, entities: Object.fromEntries(entities), unplaced, issues };
}

export function projectBounds(layout) {
  return unionBounds(Object.values(layout.entities).filter(entity => entity.kind === 'project').map(entity => entity.bounds));
}
