import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { calculateWorkspace } from './workspace.mjs';

export const fixture = () => JSON.parse(fs.readFileSync(new URL('../examples/workspace.json', import.meta.url), 'utf8'));
const now = Date.parse('2026-12-05T04:50:00Z');

test('unknown project coverage cannot validate a dependency or recommend its actions', () => {
  const snapshot = fixture();
  snapshot.projects[0].coverage = 'unknown';
  const navigation = calculateWorkspace(snapshot, now);
  assert.notEqual(navigation.now?.projectId, 'shop');
  assert.equal(navigation.issues.find(issue => issue.id === 'example/shop#10').state, 'unknown');
});

test('a ready action on an issue with unconfirmed prerequisites is excluded', () => {
  const snapshot = fixture();
  const [project] = snapshot.projects;
  project.issues.find(issue => issue.id === project.actions[0].issueId).dependencyStatus = 'unknown';
  const navigation = calculateWorkspace(snapshot, now);
  assert.ok(!navigation.candidates.some(action => action.id === project.actions[0].id));
});

test('cycles include every issue in a strongly connected component', () => {
  const snapshot = fixture();
  const [first, second, third] = snapshot.projects[0].issues;
  first.dependsOn = [second.id, third.id];
  second.dependsOn = [first.id];
  third.dependsOn = [second.id];
  const navigation = calculateWorkspace(snapshot, now);
  assert.ok(navigation.gaps.some(gap => gap.startsWith('循環依存') && gap.includes(third.id)));
});

test('spatial state retains active separately from an urgent recommendation', async () => {
  const { buildSpatialModel } = await import('./spatial-model.mjs');
  const snapshot = fixture();
  snapshot.activeActionId = snapshot.projects[1].actions[0].id;
  const urgent = snapshot.projects[2].actions[0];
  urgent.urgent = true;
  const model = buildSpatialModel(calculateWorkspace(snapshot, now));
  assert.equal(model.activeActionId, snapshot.activeActionId);
  assert.equal(model.recommendedActionId, urgent.id);
});

test('incremental layout retains disappeared tasks and stable positions', async () => {
  const { buildSpatialModel } = await import('./spatial-model.mjs');
  const { buildLayout, worldBounds } = await import('./layout.mjs');
  const snapshot = fixture();
  const model = () => buildSpatialModel(calculateWorkspace(snapshot, now));
  const before = buildLayout(model());
  const [project] = snapshot.projects;
  const first = project.issues[0];
  const added = { ...first, id: 'example/shop#190', dependsOn: [first.id], state: 'blocked' };
  project.issues.push(added);
  const removed = project.issues.splice(project.issues.findIndex(issue => issue.id === 'example/shop#147'), 1)[0];
  const after = buildLayout(model(), before);
  const old = worldBounds(before);
  const updated = worldBounds(after);
  assert.deepEqual(updated.get('task:' + first.id), old.get('task:' + first.id));
  assert.deepEqual(updated.get('task:' + removed.id), old.get('task:' + removed.id));
  assert.ok(updated.get('task:' + added.id));
});

test('zoom preserves the point beneath the pointer and LOD has hysteresis', async () => {
  const { screenToWorld, zoomAt, levelOfDetail } = await import('./camera.mjs');
  const camera = { x: 480, y: -120, zoom: 0.8 };
  const viewport = { width: 800, height: 500 };
  const point = { x: 580, y: 240 };
  assert.deepEqual(screenToWorld(zoomAt(camera, viewport, point, 1.6), viewport, point), screenToWorld(camera, viewport, point));
  assert.equal(levelOfDetail(120, 1), 2);
  assert.equal(levelOfDetail(110, 2), 2);
  assert.equal(levelOfDetail(107, 2), 1);
  assert.equal(levelOfDetail(480, 0), 4);
});

test('inferred prerequisites do not block action ranking or contribute to unlock counts', () => {
  const snapshot = fixture();
  const action = snapshot.projects[0].actions[0];
  const issue = snapshot.projects[0].issues.find(task => task.id === action.issueId);
  issue.suggestedDependsOn = ['example/platform#999'];
  action.unlocks.push('example/platform#999');
  const navigation = calculateWorkspace(snapshot, now);
  assert.equal(navigation.now.id, action.id);
  assert.deepEqual(navigation.now.unlocks, ['example/shop#144', 'example/shop#145']);
});

test('pending Issue implementation does not block a separately ready Action', () => {
  const snapshot = fixture();
  const project = snapshot.projects[0];
  const action = project.actions[0];
  project.issues[0].state = 'running';
  action.requires = [];
  const navigation = calculateWorkspace(snapshot, now);
  assert.ok(navigation.candidates.some(candidate => candidate.id === action.id));
});
