import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const cli = fileURLToPath(new URL('../skills/work-navigator/scripts/workspace.mjs', import.meta.url));
const sample = new URL('../skills/work-navigator/examples/workspace.json', import.meta.url);

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'navigator-e2e-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const input = path.join(root, 'snapshot.json');
  const out = path.join(root, 'output');
  const snapshot = JSON.parse(fs.readFileSync(sample, 'utf8'));
  snapshot.capturedAt = new Date().toISOString();
  for (const project of snapshot.projects) project.capturedAt = snapshot.capturedAt;
  snapshot.workspaceId = 'browser-fixture';
  const [shop, internal] = snapshot.projects;
  const active = shop.actions[0];
  snapshot.activeActionId = active.id;
  active.version = 'version-1';
  active.artifacts = [
    { id: 'decision', title: '判断メモ', kind: 'decision', generatedAt: snapshot.capturedAt,
      sourceVersion: active.version, location: { kind: 'local', value: 'packets/decision.html' } },
    { id: 'stale', title: '旧レビュー', kind: 'review', generatedAt: snapshot.capturedAt,
      sourceVersion: 'old-version', location: { kind: 'local', value: 'packets/decision.html' } },
  ];
  fs.mkdirSync(path.join(out, 'packets'), { recursive: true });
  fs.writeFileSync(path.join(out, 'packets/decision.html'), '<h2>資料本文</h2><p>境界条件</p>'
    + '<script>window.parent.packetRan = true</script><img src="https://example.invalid/private">');
  return {
    root, out, snapshot, shop, internal, active,
    generate(...args) {
      fs.writeFileSync(input, JSON.stringify(snapshot));
      execFileSync(process.execPath, [cli, input, out, ...args]);
      return pathToFileURL(path.join(out, 'navigator.html')).href;
    },
  };
}

async function launch(t, options = {}) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage(options);
  page.setDefaultTimeout(5000);
  return page;
}

test('offline Focus, keyboard, map overview and isolated artifact panels', { timeout: 25000 }, async t => {
  const files = fixture(t);
  const page = await launch(t, { reducedMotion: 'reduce', viewport: { width: 1280, height: 820 } });
  const errors = [];
  const outbound = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.url().startsWith('http')) outbound.push(request.url()); });
  await page.goto(files.generate());
  await page.locator('#map .node.task.recommended').waitFor();
  const activeTitle = files.active.title;
  assert.equal(await page.locator('#now h2').innerText(), activeTitle);
  assert.match(await page.locator('#now .tag').innerText(), /作業中/);
  assert.equal(await page.locator('#map .node.task[data-entity^="task:example/platform"]').count(), 0);
  await page.locator('#map').focus();
  const before = await page.locator('#scale').textContent();
  await page.keyboard.press('-');
  await page.waitForFunction(previous => document.getElementById('scale').textContent !== previous, before);
  await page.getByRole('button', { name: '全体地図' }).press('Enter');
  await page.locator('#map .node.project').nth(2).waitFor();
  assert.ok(await page.locator('#map .edge.aggregate').count());
  await page.locator('#directory-toggle').press('Enter');
  await page.locator('#directory-body').getByRole('button', { name: files.internal.name, exact: true }).press('Enter');
  await page.locator('#inspector').getByRole('heading', { name: files.internal.name, exact: true }).waitFor();
  assert.equal(await page.locator('#now h2').innerText(), activeTitle);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '現在地' }).press('Enter');
  await page.locator('#map .node.task.active').waitFor();
  const material = page.locator('#now').getByRole('button', { name: /旧レビュー/ });
  await material.press('Enter');
  await page.locator('#inspector').getByText(/古い資料/).waitFor();
  const frame = page.locator('#inspector iframe');
  assert.equal(await frame.getAttribute('sandbox'), '');
  await page.frameLocator('#inspector iframe').getByText('資料本文', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.packetRan), undefined);
  assert.deepEqual(outbound, []);
  await page.keyboard.press('Escape');
  assert.equal(await material.evaluate(element => element === document.activeElement), true);
  assert.deepEqual(errors, []);
  if (process.env.NAVIGATOR_SCREENSHOT) await page.screenshot({ path: process.env.NAVIGATOR_SCREENSHOT });
});

test('verified done traverses projects and the user can cancel that transition', { timeout: 25000 }, async t => {
  const files = fixture(t);
  files.generate();
  const page = await launch(t, { viewport: { width: 1280, height: 820 } });
  files.active.state = 'done';
  files.snapshot.activeActionId = null;
  files.internal.priority = 3;
  files.snapshot.capturedAt = new Date(Date.parse(files.snapshot.capturedAt) + 1000).toISOString();
  for (const project of files.snapshot.projects) project.capturedAt = files.snapshot.capturedAt;
  const next = files.internal.actions[0];
  next.version = 'checked';
  next.artifacts = [{ id: 'ready', kind: 'decision', title: '次の資料', generatedAt: files.snapshot.capturedAt,
    sourceVersion: next.version, location: { kind: 'external', value: 'https://example.org/reference' } }];
  const url = files.generate('--completed', files.active.id);
  await page.goto(url);
  await page.locator('#transition').getByText('次の候補の資料は準備済みです').waitFor();
  await page.waitForFunction(id => document.querySelector('#crumbs').textContent.includes(id), next.title);
  await page.goto(url);
  await page.locator('#map').focus();
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(800);
  assert.ok((await page.locator('#crumbs').innerText()).includes(files.active.title));
  assert.ok(!(await page.locator('#crumbs').innerText()).includes(next.title));
});

test('mobile offers Now, an accessible hierarchy and touch pan/zoom', { timeout: 25000 }, async t => {
  const files = fixture(t);
  const page = await launch(t, { reducedMotion: 'reduce', isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  await page.goto(files.generate());
  await page.locator('#now').getByRole('heading', { name: files.active.title, exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.getByRole('button', { name: '全体地図' }).tap();
  await page.locator('#map').scrollIntoViewIfNeeded();
  const map = await page.locator('#map').boundingBox();
  const before = await page.locator('#scale').innerText();
  const session = await page.context().newCDPSession(page);
  const point = (x, id) => ({ x: map.x + x, y: map.y + 100, id });
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(140, 1), point(210, 2)] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(100, 1), point(258, 2)] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForFunction(previous => document.getElementById('scale').textContent !== previous, before);
  await page.locator('#directory-toggle').tap();
  await page.locator('#directory-body').getByRole('button', { name: files.internal.name, exact: true }).tap();
  await page.locator('#inspector').getByRole('heading', { name: files.internal.name, exact: true }).waitFor();
});

test('dragging a Project exports positions without recording work state', { timeout: 25000 }, async t => {
  const files = fixture(t);
  const page = await launch(t, { reducedMotion: 'reduce', viewport: { width: 1280, height: 820 } });
  await page.goto(files.generate('--view', 'workspace'));
  await page.getByLabel('表示設定', { exact: true }).click();
  await page.getByRole('button', { name: '配置を編集' }).click();
  await page.locator('#map').scrollIntoViewIfNeeded();
  const firstProject = page.locator('#map .node.project[data-entity="project:internal"]');
  const projectId = await firstProject.getAttribute('data-entity');
  const rect = await firstProject.locator('rect').boundingBox();
  await page.mouse.move(rect.x + 20, rect.y + 18);
  await page.mouse.down();
  await page.mouse.move(rect.x - 12, rect.y + 18, { steps: 5 });
  await page.mouse.up();
  await page.getByText('配置を変更しました').waitFor();
  await page.getByLabel('表示設定', { exact: true }).click();
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: '表示状態を保存' }).click();
  const saved = await (await downloadEvent).path();
  const view = JSON.parse(fs.readFileSync(saved, 'utf8'));
  assert.ok(view.projects[projectId]);
  assert.equal(view.activeActionId, undefined);
  assert.equal(JSON.parse(fs.readFileSync(path.join(files.out, 'navigation.json'), 'utf8')).activeActionId, files.active.id);
});

test('500-task workspace loads and zooms while keeping the overview aggregated', { timeout: 25000 }, async t => {
  const files = fixture(t);
  const original = files.snapshot.projects[0];
  files.snapshot.activeActionId = null;
  files.snapshot.projects = Array.from({ length: 30 }, (_, index) => {
    const repo = 'example/project-' + index;
    const count = index < 20 ? 17 : 16;
    const issues = Array.from({ length: count }, (_, offset) => ({
      id: repo + '#' + (offset + 1), title: 'タスク ' + (offset + 1),
      url: 'https://github.com/' + repo + '/issues/' + (offset + 1),
      state: 'ready', dependencyStatus: 'known', dependsOn: offset > 0 ? [repo + '#' + offset] : [],
      milestone: { id: 'phase-' + (offset % 3), title: 'マイルストーン ' + (offset % 3) },
    }));
    return { ...original, id: 'project-' + index, name: 'プロジェクト ' + index, repositories: [repo], issues, actions: [] };
  });
  const beforeGenerate = performance.now();
  const url = files.generate('--view', 'workspace');
  const generationMs = performance.now() - beforeGenerate;
  const page = await launch(t, { reducedMotion: 'reduce', viewport: { width: 1280, height: 820 } });
  const beforeLoad = performance.now();
  await page.goto(url);
  await page.locator('#map .node.project').nth(29).waitFor();
  const loadMs = performance.now() - beforeLoad;
  assert.equal(await page.locator('#map .node.task').count(), 0);
  const rect = await page.locator('#map').boundingBox();
  await page.mouse.move(rect.x + 120, rect.y + 120);
  const beforeZoom = await page.locator('#scale').innerText();
  const start = performance.now();
  await page.mouse.wheel(0, -270);
  await page.waitForFunction(previous => document.getElementById('scale').textContent !== previous, beforeZoom);
  const zoomMs = performance.now() - start;
  t.diagnostic(JSON.stringify({ projects: 30, tasks: 500, generationMs: Math.round(generationMs),
    firstMapMs: Math.round(loadMs), zoomMs: Math.round(zoomMs) }));
});

test('recommendation expires when the project observation ages out before the workspace', { timeout: 15000 }, async t => {
  const files = fixture(t);
  const captured = Date.parse(files.snapshot.capturedAt);
  files.shop.capturedAt = new Date(captured - 880000).toISOString();
  const url = files.generate();
  const page = await launch(t, { reducedMotion: 'reduce' });
  await page.clock.install({ time: new Date(captured) });
  await page.goto(url);
  await page.locator('#now').getByRole('heading', { name: files.active.title, exact: true }).waitFor();
  await page.clock.fastForward(21000);
  await page.locator('#now').getByRole('heading', { name: '状態を再取得してください', exact: true }).waitFor();
  await page.waitForFunction(() => !document.querySelector('#map .node.active, #map .node.recommended'));
  await page.reload();
  await page.locator('#now').getByRole('heading', { name: '状態を再取得してください', exact: true }).waitFor();
});

test('Escape restores keyboard focus to the redrawn map node', { timeout: 15000 }, async t => {
  const files = fixture(t);
  const page = await launch(t, { reducedMotion: 'reduce' });
  await page.goto(files.generate());
  const id = 'task:' + files.active.issueId;
  const node = page.locator('#map [data-entity="' + id + '"]');
  await node.waitFor();
  const original = await node.elementHandle();
  await node.press('Enter');
  await page.locator('#inspector h2').waitFor();
  await page.waitForFunction(prior => !prior.isConnected, original);
  await page.keyboard.press('Escape');
  await page.waitForFunction(entity => document.activeElement?.dataset.entity === entity, id);
});

test('対象へ移動 closes details and keeps the map zoomed to the selected project', { timeout: 15000 }, async t => {
  const files = fixture(t);
  const page = await launch(t, { reducedMotion: 'reduce', viewport: { width: 1280, height: 820 } });
  await page.goto(files.generate('--view', 'workspace'));
  const id = 'project:' + files.internal.id;
  const node = page.locator('#map [data-entity="' + id + '"]');
  const scale = page.locator('#scale');
  await node.waitFor();
  const overviewZoom = parseFloat(await scale.innerText());
  await node.press('Enter');
  const inspector = page.locator('#inspector');
  await inspector.getByRole('heading', { name: files.internal.name, exact: true }).waitFor();
  await inspector.getByRole('button', { name: '対象へ移動' }).click();
  await inspector.waitFor({ state: 'hidden' });
  await page.waitForFunction(entity => document.activeElement?.dataset.entity === entity, id);
  assert.ok(parseFloat(await scale.innerText()) > overviewZoom);
  assert.match(await page.locator('#crumbs').innerText(), new RegExp(files.internal.name));
});

test('desktop keeps the map, task directory and header settings within one viewport', { timeout: 15000 }, async t => {
  const files = fixture(t);
  files.active.why = (files.active.why + ' ').repeat(35);
  const page = await launch(t, { reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } });
  await page.goto(files.generate('--view', 'workspace'));
  const directory = page.getByRole('button', { name: 'プロジェクトとタスクの一覧' });
  const settings = page.locator('.header').getByLabel('表示設定', { exact: true });
  const map = page.locator('#map');

  for (const viewport of [{ width: 1280, height: 720 }, { width: 1024, height: 600 }]) {
    await page.setViewportSize(viewport);
    const initialMap = await map.boundingBox();
    assert.ok(initialMap.height > 200);
    assert.ok(initialMap.y + initialMap.height <= viewport.height);
    assert.equal(await map.evaluate(() => document.documentElement.scrollHeight), viewport.height);
    assert.ok((await directory.boundingBox()).y < initialMap.y);
    assert.ok((await settings.boundingBox()).y < initialMap.y);
    assert.equal(await page.locator('.work').evaluate(work => work.scrollHeight > work.clientHeight), true);

    await directory.click();
    const directoryPanel = page.locator('#directory');
    await directoryPanel.getByRole('button', { name: files.internal.name, exact: true }).waitFor();
    assert.equal(await directoryPanel.evaluate(panel => panel.scrollHeight > panel.clientHeight), true);
    const directoryBounds = await directoryPanel.boundingBox();
    assert.ok(directoryBounds.y + directoryBounds.height <= viewport.height);
    assert.deepEqual(await map.boundingBox(), initialMap);

    await settings.click();
    await page.getByLabel('完了後に次の候補へ移動').waitFor();
    await directoryPanel.waitFor({ state: 'hidden' });
    assert.equal(await map.evaluate(() => window.scrollY), 0);
    assert.deepEqual(await map.boundingBox(), initialMap);
    await page.keyboard.press('Escape');
    await page.getByLabel('完了後に次の候補へ移動').waitFor({ state: 'hidden' });
    assert.equal(await settings.evaluate(control => control === document.activeElement), true);
  }
});

test('Shift+Enter and Shift+Space animate the map to the selected project', { timeout: 15000 }, async t => {
  const files = fixture(t);
  const page = await launch(t, { reducedMotion: 'no-preference', viewport: { width: 1280, height: 820 } });
  const url = files.generate('--view', 'workspace');
  const node = page.locator('#map [data-entity="project:' + files.internal.id + '"]');
  const scale = page.locator('#scale');

  for (const shortcut of ['Shift+Enter', 'Shift+Space']) {
    await page.goto(url);
    await node.waitFor();
    const overviewZoom = parseFloat(await scale.innerText());

    await node.press(shortcut);

    await page.locator('#inspector').getByRole('heading', { name: files.internal.name, exact: true }).waitFor();
    await page.waitForFunction(({ overviewZoom, projectId }) => {
      const zoom = parseFloat(document.getElementById('scale').textContent);
      const map = document.getElementById('map').getBoundingClientRect();
      const region = document.querySelector('[data-entity="project:' + projectId + '"] rect').getBoundingClientRect();
      return zoom > overviewZoom && Math.abs(region.x + region.width / 2 - (map.x + map.width / 2)) < 1
        && Math.abs(region.y + region.height / 2 - (map.y + map.height / 2)) < 1;
    }, { overviewZoom, projectId: files.internal.id });
  }
});
