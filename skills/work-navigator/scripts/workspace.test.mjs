import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {calculateWorkspace,renderWorkspace} from './workspace.mjs';
const fixture=()=>JSON.parse(fs.readFileSync(new URL('../examples/workspace.json',import.meta.url),'utf8'));const now=Date.parse('2026-12-05T04:50:00Z');
test('global now, project metadata and all candidates',()=>{const n=calculateWorkspace(fixture(),now);assert.equal(n.now.projectId,'shop');assert.equal(n.projects.length,3);assert.equal(n.candidateCount,5);assert.equal(n.projects[1].candidates.length,1)});
test('global project priority can change ordering',()=>{const s=fixture();s.projects[0].priority=0;assert.notEqual(calculateWorkspace(s,now).now.projectId,'shop')});
test('active action maintained across projects; urgent overrides',()=>{const s=fixture();s.activeActionId=s.projects[1].actions[0].id;assert.equal(calculateWorkspace(s,now).now.id,s.activeActionId);s.projects[2].actions[0].urgent=true;assert.equal(calculateWorkspace(s,now).now.projectId,'platform')});
test('stale project excluded, other projects remain available',()=>{const s=fixture();s.projects[0].capturedAt='2026-12-04T12:00:00Z';const n=calculateWorkspace(s,now);assert.notEqual(n.now.projectId,'shop');assert.equal(n.projects[0].candidates.length,0);assert.ok(n.gaps.length);assert.equal(n.projects[0].issues[0].state,'unknown')});
test('cross-project dependencies block until done',()=>{const s=fixture();s.projects[1].actions[0].requires.push('example/platform#23');let n=calculateWorkspace(s,now);assert.equal(n.projects[1].candidates.length,0);s.projects[2].issues[2].state='done';n=calculateWorkspace(s,now);assert.equal(n.projects[1].candidates.length,1)});
test('cross-project cycle is detected',()=>{const s=fixture();s.projects[0].issues[0].dependsOn=['example/platform#21'];s.projects[2].issues[0].dependsOn=['example/shop#10'];assert.ok(calculateWorkspace(s,now).gaps.some(g=>g.includes('循環依存')))});
test('duplicate ownership rejected',()=>{const s=fixture();s.projects[1].repositories.push('example/shop');s.projects[1].issues.push(s.projects[0].issues[0]);assert.throws(()=>calculateWorkspace(s,now))});
test('global stale suppresses now',()=>{assert.equal(calculateWorkspace(fixture(),now+3600000).now,null)});
test('HTML defaults to Focus and serializes untrusted strings as text',()=>{const s=fixture();s.projects[1].name='<script>alert(1)</script>';const html=renderWorkspace(calculateWorkspace(s,now));assert.match(html,/"view":"focus"/);assert.match(html,/"id":"task:example\/platform#23"/);assert.ok(html.includes('\\u003cscript\\u003ealert(1)'));assert.ok(!html.includes('<script>alert'))});

const workspaceScript = fileURLToPath(new URL('./workspace.mjs', import.meta.url));
const workspaceExample = fileURLToPath(new URL('../examples/workspace.json', import.meta.url));

test('Sites export contains the interactive map without local view state or JSON files', (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'work-navigator-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const local = path.join(temp, 'local');
  const site = path.join(temp, 'site');

  for (const args of [[local], [site, '--site']]) {
    const result = spawnSync(process.execPath, [workspaceScript, workspaceExample, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }

  assert.deepEqual(fs.readdirSync(local).sort(), ['layout.json', 'navigation.json', 'navigator.html']);
  assert.deepEqual(fs.readdirSync(site), ['dist']);
  assert.deepEqual(fs.readdirSync(path.join(site, 'dist')), ['index.html']);
  const html = fs.readFileSync(path.join(site, 'dist/index.html'), 'utf8');
  assert.match(html, /id="map"/);
  assert.match(html, /"personal":false/);
  assert.match(fs.readFileSync(path.join(local, 'navigator.html'), 'utf8'), /"personal":true/);
  assert.match(html, /script-src 'sha256-/);
});

test('Sites export refuses an existing directory without changing its contents', (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'work-navigator-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  fs.writeFileSync(path.join(temp, 'private.json'), '{}');

  const result = spawnSync(process.execPath, [workspaceScript, workspaceExample, temp, '--site'], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /new output directory/);
  assert.deepEqual(fs.readdirSync(temp), ['private.json']);
});

test('Sites export omits local decision-packet paths for both snapshot formats', (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'work-navigator-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const privatePath = '/private/work-navigator/decision.md';

  for (const filename of ['snapshot.json', 'workspace.json']) {
    const input = new URL('../examples/' + filename, import.meta.url);
    const snapshot = JSON.parse(fs.readFileSync(input, 'utf8'));
    snapshot.capturedAt = new Date().toISOString();
    for (const project of snapshot.projects ?? [snapshot]) {
      project.capturedAt = snapshot.capturedAt;
      for (const action of project.actions) action.packetPath = privatePath;
    }
    const source = path.join(temp, filename);
    fs.writeFileSync(source, JSON.stringify(snapshot));
    const local = path.join(temp, filename + '-local');
    const site = path.join(temp, filename + '-site');

    for (const args of [[local], [site, '--site']]) {
      const result = spawnSync(process.execPath, [workspaceScript, source, ...args], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
    }

    assert.ok(fs.readFileSync(path.join(local, 'navigator.html'), 'utf8').includes(privatePath));
    assert.ok(!fs.readFileSync(path.join(site, 'dist/index.html'), 'utf8').includes(privatePath));
  }
});
