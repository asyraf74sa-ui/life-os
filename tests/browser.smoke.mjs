import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { historicalSession } from './support/postgres.mjs';
import { listen, localPassword, localPublishableKey, startTestSupabase } from './support/supabase.mjs';

test('browser → LIFE OS API → Postgres preserves owner isolation and cross-midnight time', { timeout: 90_000 }, async t => {
  const backend = await startTestSupabase();
  t.after(() => backend.close());
  const probe = createServer();
  const port = await listen(probe);
  await new Promise(resolve => probe.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const next = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url)), 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_SUPABASE_URL: backend.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: localPublishableKey },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  t.after(() => { next.kill(); });
  let output = '';
  next.stdout.on('data', chunk => { output += chunk; });
  next.stderr.on('data', chunk => { output += chunk; });
  let ready = false;
  for (let attempt = 0; attempt < 60 && next.exitCode === null; attempt++) {
    if ((await fetch(`${base}/sign-in`).catch(() => null))?.ok) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(ready, output);

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  const viewport = { width: 320, height: 820 };
  const mobile = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
  const page = await mobile.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  const traffic = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.url().includes('/api/tracker')) traffic.push(`${response.request().method()} ${response.status()}`);
  });
  await page.goto(`${base}/`);
  await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  const denied = await mobile.request.get(`${base}/api/tracker`);
  assert.equal(denied.status(), 401);
  assert.match(denied.headers()['cache-control'], /no-store/);
  assert.equal((await mobile.request.get(`${base}/api/export`)).status(), 401);

  async function login(target, email) {
    await target.getByLabel('Email').fill(email);
    await target.getByLabel('Password').fill(localPassword);
    await target.getByRole('button', { name: 'Sign in' }).click();
  }

  await login(page, 'owner@example.invalid');
  await page.getByRole('heading', { name: 'Today' }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

  const isolated = await browser.newContext();
  const other = await isolated.newPage();
  await other.goto(`${base}/sign-in`);
  await login(other, 'stranger@example.invalid');
  await other.getByRole('heading', { name: 'Owner access required' }).waitFor();
  assert.equal((await isolated.request.get(`${base}/api/tracker`)).status(), 403);
  assert.equal((await isolated.request.get(`${base}/api/export`)).status(), 403);

  await page.goto(`${base}/timeline?session=${historicalSession}`);
  const totals = page.locator('dl').first();
  assert.match(await totals.innerText(), /Awake\s*3h 0m\s*Tracked\s*1h 45m\s*Unknown\s*1h 15m/);
  assert.match(await page.getByText(/08:00 · 7h 0m/).innerText(), /7h 0m/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.goto(`${base}/review?week=2026-11-23`);
  assert.match(await page.locator('dl').first().innerText(), /Awake\s*3h 0m\s*Tracked\s*1h 45m\s*Unknown\s*1h 15m/);
  const exported = await mobile.request.get(`${base}/api/export`);
  assert.equal(exported.status(), 200);
  assert.match(exported.headers()['content-disposition'], /attachment/);
  assert.match(exported.headers()['cache-control'], /no-store/);
  assert.equal((await exported.json()).time_entries.length, 3);

  await page.getByRole('link', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'I’m awake' }).click();
  await page.getByRole('button', { name: 'Start activity' }).waitFor().catch(async error => {
    throw new Error(`${error.message}\n${traffic.join('\n')}\n${errors.join('\n')}\n${await page.locator('main').innerText()}\n${output}`);
  });
  await page.getByLabel('Category').selectOption('leisure');
  await page.getByLabel('Activity (optional)').fill('Synthetic sample');
  await page.getByRole('button', { name: 'Start activity' }).click();
  await page.getByText('Synthetic sample').waitFor();

  await page.getByLabel('Category').selectOption('physical_health');
  await page.getByRole('button', { name: 'Switch activity' }).click();
  await page.getByText('Physical health', { exact: true }).and(page.locator('p')).waitFor();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.getByRole('button', { name: 'Start activity' }).waitFor();
  await page.getByRole('button', { name: 'Go to sleep' }).click();
  await page.getByRole('button', { name: 'Confirm sleep' }).click();
  await page.getByRole('heading', { name: 'Sleep in progress' }).waitFor();
  await page.getByRole('button', { name: 'I’m awake' }).click();
  await page.getByRole('button', { name: 'Start activity' }).waitFor();
  const snapshot = await (await mobile.request.get(`${base}/api/tracker`)).json();
  assert.equal(snapshot.revision, 6);
  assert.equal(snapshot.active_session.wake_at, snapshot.sleep[0].ended_at);

  await page.getByText('Adjust plan and objectives').click();
  await page.getByLabel('Mode').selectOption('D');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await page.getByText('D · Recovery', { exact: true }).filter({ visible: true }).waitFor();
  const updated = await (await mobile.request.get(`${base}/api/tracker`)).json();
  assert.equal(updated.revision, 7);

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByText('New project', { exact: true }).click();
  await page.getByLabel('Project name').fill('Synthetic project');
  await page.getByRole('combobox', { name: /Category/ }).selectOption('leisure');
  await page.getByRole('button', { name: 'Add project' }).click();
  await page.getByRole('heading', { name: 'Synthetic project' }).waitFor();
  await page.getByText('Queue a task', { exact: true }).click();
  await page.getByLabel('Task title').fill('Synthetic handoff');
  await page.getByLabel('Scope').fill('Check a synthetic item');
  await page.getByLabel('Expected output').fill('A synthetic result');
  await page.getByLabel('Acceptance checks').fill('Result exists');
  await page.getByRole('button', { name: 'Queue task' }).click();
  const task = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Synthetic handoff' }) });
  await task.waitFor();
  for (const [status, label] of [['in_progress', 'In progress'], ['awaiting_review', 'Awaiting review'], ['accepted', 'Accepted']]) {
    await task.getByText('Update task', { exact: true }).click();
    await task.getByLabel('Task status').selectOption(status);
    if (status === 'accepted') {
      await task.getByLabel('Review evidence').fill('Synthetic result checked');
      await task.getByRole('checkbox').check();
    }
    await task.getByRole('button', { name: 'Save task update' }).click();
    await task.locator('.mode-label').getByText(label, { exact: true }).waitFor();
    if (status !== 'accepted' && await task.locator('details[open]').count()) await task.getByText('Update task', { exact: true }).click();
  }
  await task.getByText('Manual AI usage', { exact: true }).click();
  await task.getByLabel('AI runtime (seconds)').fill('180');
  await task.getByLabel('Runtime basis').selectOption('estimated');
  await task.getByRole('button', { name: 'Record run' }).click();
  await task.getByText('180s estimated', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.ok(backend.refreshCount > 0);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  assert.equal((await mobile.request.get(`${base}/api/tracker`)).status(), 401);
  assert.deepEqual(errors, [], output);
});
