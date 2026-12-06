import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const cli = fileURLToPath(new URL('./workspace.mjs', import.meta.url));
const example = new URL('../examples/workspace.json', import.meta.url);
function workspace(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'navigator-v3-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const output = path.join(base, 'output');
  const source = path.join(base, 'snapshot.json');
  const snapshot = JSON.parse(fs.readFileSync(example, 'utf8'));
  snapshot.workspaceId = 'cli-test';
  snapshot.capturedAt = new Date().toISOString();
  for (const project of snapshot.projects) project.capturedAt = snapshot.capturedAt;
  return {
    output, snapshot,
    run(...options) {
      fs.writeFileSync(source, JSON.stringify(snapshot));
      return spawnSync(process.execPath, [cli, source, output, ...options], { encoding: 'utf8' });
    },
    read(name) { return fs.readFileSync(path.join(output, name), 'utf8'); },
  };
}

test('generation preserves layout and recovers the last valid layout when the primary is corrupt', t => {
  const workspaceFiles = workspace(t);
  assert.equal(workspaceFiles.run().status, 0);
  const layout = workspaceFiles.read('layout.json');
  assert.equal(workspaceFiles.run().status, 0);
  fs.writeFileSync(path.join(workspaceFiles.output, 'layout.json'), '{');
  const recovery = workspaceFiles.run();
  assert.equal(recovery.status, 0, recovery.stderr);
  assert.match(recovery.stderr, /layout\.json/);
  assert.equal(workspaceFiles.read('layout.json'), layout);
});

test('verified completion is recomputed across projects without closing the Issue', t => {
  const files = workspace(t);
  const [shop, other] = files.snapshot.projects;
  const action = shop.actions[0];
  files.snapshot.activeActionId = action.id;
  assert.equal(files.run().status, 0);
  assert.notEqual(files.run('--completed', action.id).status, 0);
  action.state = 'done';
  files.snapshot.activeActionId = null;
  other.priority = 3;
  files.snapshot.capturedAt = new Date(Date.parse(files.snapshot.capturedAt) + 1000).toISOString();
  for (const project of files.snapshot.projects) project.capturedAt = files.snapshot.capturedAt;
  const result = files.run('--completed', action.id);
  assert.equal(result.status, 0, result.stderr);
  const navigation = JSON.parse(files.read('navigation.json'));
  assert.equal(navigation.now.projectId, other.id);
  assert.equal(navigation.issues.find(issue => issue.id === action.issueId).state, 'human_wait');
  assert.match(files.read('navigator.html'), /"completedId":"action:example\/shop#142:decision"/);
});

test('packet versions are rechecked and local content stays outside the Sites bundle', t => {
  const files = workspace(t);
  const action = files.snapshot.projects[0].actions[0];
  action.version = 'current';
  action.artifacts = [{
    id: 'packet', title: 'Review notes', kind: 'review', generatedAt: files.snapshot.capturedAt,
    sourceVersion: 'previous', location: { kind: 'local', value: 'packets/decision.html' },
  }];
  fs.mkdirSync(path.join(files.output, 'packets'), { recursive: true });
  fs.writeFileSync(path.join(files.output, 'packets/decision.html'), '<h2>Local packet content</h2>');
  const result = files.run();
  assert.equal(result.status, 0, result.stderr);
  const html = files.read('navigator.html');
  assert.match(html, /"freshness":"stale"/);
  assert.match(html, /Local packet content/);
});

test('invalid initial view and corrupt layout without a backup preserve saved files', t => {
  const files = workspace(t);
  assert.equal(files.run().status, 0);
  const previous = files.read('navigation.json');
  assert.notEqual(files.run('--view', 'project:missing').status, 0);
  assert.equal(files.read('navigation.json'), previous);
  fs.writeFileSync(path.join(files.output, 'layout.json'), '{');
  assert.equal(files.run().status, 0);
  assert.equal(files.read('layout.json'), '{');
  assert.match(files.read('navigator.html'), /layout\.json/);
});

test('an imported view moves a Project and preserves its child coordinates and active state', t => {
  const files = workspace(t);
  const [shop] = files.snapshot.projects;
  files.snapshot.activeActionId = shop.actions[0].id;
  assert.equal(files.run().status, 0);
  const first = JSON.parse(files.read('layout.json'));
  const projectId = 'project:' + shop.id;
  const taskId = 'task:' + shop.issues[0].id;
  const importPath = path.join(files.output, 'view.json');
  fs.writeFileSync(importPath, JSON.stringify({
    version: 1, workspaceId: files.snapshot.workspaceId,
    camera: { x: -1900, y: -10, zoom: 0.7 },
    autoNext: false,
    projects: { [projectId]: { x: -2800, y: -400 } },
    activeActionId: 'untrusted',
  }));
  const result = files.run('--import-view', importPath, '--view', 'resume');
  assert.equal(result.status, 0, result.stderr);
  const updated = JSON.parse(files.read('layout.json'));
  assert.equal(updated.entities[projectId].bounds.x, -2800);
  assert.deepEqual(updated.entities[taskId].bounds, first.entities[taskId].bounds);
  assert.equal(JSON.parse(files.read('navigation.json')).activeActionId, files.snapshot.activeActionId);
  assert.equal(JSON.parse(files.read('navigation-state.json')).autoNext, false);
});

test('a second generation cannot overwrite files while the workspace is locked', t => {
  const files = workspace(t);
  assert.equal(files.run().status, 0);
  const before = files.read('navigation.json');
  const lock = path.join(files.output, '.workspace.lock');
  fs.writeFileSync(lock, 'test-lock');
  const result = files.run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /output is locked/);
  assert.equal(files.read('navigation.json'), before);
  assert.equal(fs.readFileSync(lock, 'utf8'), 'test-lock');
});

test('editing an earlier observation does not qualify as a refreshed completion', t => {
  const files = workspace(t);
  const action = files.snapshot.projects[0].actions[0];
  files.snapshot.activeActionId = action.id;
  assert.equal(files.run().status, 0);
  const previous = files.read('navigation.json');
  action.state = 'done';
  files.snapshot.activeActionId = null;
  const result = files.run('--completed', action.id);
  assert.notEqual(result.status, 0);
  assert.equal(files.read('navigation.json'), previous);
});
