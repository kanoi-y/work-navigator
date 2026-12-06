import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateLayout } from './layout.mjs';

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function atomicWrite(file, contents) {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, contents, { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

export function withOutputLock(directory, write) {
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, '.workspace.lock');
  let fd;
  try {
    fd = fs.openSync(file, 'wx', 0o600);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('Workspace output is locked: ' + file);
    throw error;
  }
  try {
    fs.writeFileSync(fd, String(process.pid));
    return write();
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(file);
  }
}

export function readLayout(directory, workspaceId, warnings) {
  const primary = path.join(directory, 'layout.json');
  const backup = path.join(directory, 'layout.previous.json');
  let primaryCorrupt = false;
  for (const file of [primary, backup]) {
    try {
      const value = validateLayout(readJson(file), workspaceId);
      return { value, primaryValid: file === primary, canWrite: true };
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      if (file === primary) primaryCorrupt = true;
      warnings.push(path.basename(file) + ' を使えません。' + error.message);
    }
  }
  // Keep the damaged primary intact until the user replaces it or supplies a verified view.
  return { primaryValid: false, canWrite: !primaryCorrupt };
}

export function importView(file, layout) {
  const view = readJson(file);
  if (view?.version !== 1 || view.workspaceId !== layout.workspaceId) {
    throw new Error('View version or workspace ID does not match');
  }
  if (view.layout) return { layout: validateLayout(view.layout, layout.workspaceId) };
  const { projects, camera, autoNext } = view;
  if (camera && (!Number.isFinite(camera.x) || !Number.isFinite(camera.y) || Math.abs(camera.x) >= 1e8
    || Math.abs(camera.y) >= 1e8 || !Number.isFinite(camera.zoom) || camera.zoom < 0.000001 || camera.zoom > 8)) {
    throw new Error('Invalid saved camera');
  }
  if (autoNext !== undefined && typeof autoNext !== 'boolean') throw new Error('Invalid auto-next setting');
  if (projects && (typeof projects !== 'object' || Array.isArray(projects))) throw new Error('Invalid project positions');
  for (const [id, point] of Object.entries(projects ?? {})) {
    const project = Object.hasOwn(layout.entities, id) && layout.entities[id];
    if (!project || project.kind !== 'project' || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) {
      throw new Error('Invalid project position: ' + id);
    }
    project.bounds = { ...project.bounds, x: point.x, y: point.y };
    project.pinned = true;
  }
  return { camera, autoNext, layout: validateLayout(layout, layout.workspaceId) };
}

export function completionTransition(previous, model, actionId) {
  const before = previous?.actions?.find(action => action.id === actionId);
  const done = model.actions.find(action => action.sourceId === actionId);
  const project = model.projects.find(item => item.sourceId === done?.projectId);
  const formerProject = previous?.projects?.find(item => item.id === before?.projectId);
  const priorTimestamp = formerProject?.capturedAt ?? previous?.capturedAt;
  const refreshed = Date.parse(project?.capturedAt) > Date.parse(priorTimestamp)
    && Date.parse(model.capturedAt) > Date.parse(previous?.capturedAt);
  const belongs = previous?.workspaceId ?? previous?.workspace ?? previous?.repository;
  if (before?.state !== 'ready' || previous.activeActionId !== actionId || belongs !== model.id
    || !done || !done.evidence.length || done.state !== 'done' || done.issueId !== before.issueId
    || (done.completedVersion ?? done.version ?? null) !== (before.version ?? null)
    || !refreshed || project.stale || project.coverage === 'unknown') {
    throw new Error('Action completion could not be confirmed from the previous navigation and refreshed snapshot: ' + actionId);
  }
  const oldTasks = new Map(previous.issues.map(issue => [issue.id, issue]));
  return {
    completedId: done.id,
    completedTaskId: done.taskId,
    nextId: model.recommendedActionId ? 'action:' + model.recommendedActionId : null,
    unlocked: model.tasks.filter(task => {
      const old = oldTasks.get(task.sourceId);
      return old && !old.canStart && !['done', 'canceled', 'unknown'].includes(old.state) && task.canStart;
    }).map(task => task.id),
  };
}
