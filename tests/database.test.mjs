import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createTestDatabase, owner, stranger, historicalSession } from './support/postgres.mjs';

test('Postgres protects the enrolled owner and has atomic, idempotent tracking', async () => {
  const db = await createTestDatabase();
  try {
    assert.match((await db.query('show server_version')).rows[0].server_version, /^17\./);
    await assert.rejects(db.query('insert into public.profiles (owner_id) values ($1)', [stranger]), { code: '23505' });

    async function authenticate(user, isAnonymous = false) {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claims', $1, false)", [
        JSON.stringify(user ? { sub: user, is_anonymous: isAnonymous } : {}),
      ]);
      await db.exec(user ? 'set role authenticated' : 'set role anon');
    }

    async function snapshot(session = null) {
      const { rows } = await db.query('select public.tracker_snapshot($1) as snapshot', [session]);
      return rows[0].snapshot;
    }

    function change(op, overrides = {}) {
      const args = {
        requestId: randomUUID(), revision: 0, session: null, entry: null, category: null, label: null,
        targetSession: null, targetEntry: null, start: null, end: null, ...overrides,
      };
      return db.query('select public.change_tracker($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as receipt', [
        args.requestId, args.revision, op, args.session, args.entry, args.category, args.label,
        args.targetSession, args.targetEntry, args.start, args.end,
      ]).then(result => result.rows[0].receipt);
    }

    await authenticate(null);
    await assert.rejects(snapshot(), { code: '42501' });
    await assert.rejects(change('wake'), { code: '42501' });
    await assert.rejects(db.query('select * from public.time_entries'), { code: '42501' });

    await authenticate(stranger);
    assert.equal(await snapshot(), null);
    assert.deepEqual((await db.query('select * from public.profiles')).rows, []);
    await assert.rejects(db.query('insert into public.profiles (owner_id) values ($1)', [stranger]), { code: '42501' });
    await assert.rejects(change('wake'), { code: '42501' });
    await assert.rejects(db.query('select * from life_os_private.mutation_receipts'), { code: '42501' });

    await authenticate(owner, true);
    assert.equal(await snapshot(), null);
    await assert.rejects(change('wake'), { code: '42501' });

    await authenticate(owner);
    const requestId = randomUUID();
    const wake = await change('wake', { requestId });
    assert.equal(wake.revision, 1);
    assert.deepEqual(await change('wake', { requestId }), wake);
    await assert.rejects(change('end', { requestId }), { code: '23505' });
    await assert.rejects(change('wake'), { code: '40001' });
    const session = wake.session_id;
    const start = await change('start', { revision: 1, session, category: 'leisure' });
    await assert.rejects(change('switch', { revision: 2, session, entry: start.entry_id }), { code: '22023' });
    assert.equal((await snapshot()).open_entry.id, start.entry_id);
    const switched = await change('switch', { revision: 2, session, entry: start.entry_id, category: 'physical_health' });
    const afterSwitch = await snapshot();
    assert.equal(afterSwitch.activities[0].ended_at, afterSwitch.activities[1].started_at);
    assert.equal(afterSwitch.open_entry.id, switched.entry_id);
    await assert.rejects(change('stop', { revision: 2, session, entry: start.entry_id }), { code: '40001' });
    const stop = await change('stop', { revision: 3, session, entry: switched.entry_id });
    const sleep = await change('sleep', { revision: stop.revision, session });
    const afterSleep = await snapshot();
    assert.equal(afterSleep.active_session, null);
    assert.equal(afterSleep.session.ended_at, afterSleep.open_entry.started_at);
    assert.equal(afterSleep.open_entry.wake_session_id, null);
    const next = await change('wake', { revision: sleep.revision, entry: sleep.entry_id });
    assert.equal((await snapshot()).sleep[0].ended_at, (await snapshot()).active_session.wake_at);
    assert.equal(next.revision, 6);

    await db.exec('reset role');
    await db.query(`insert into public.wake_sessions (owner_id, id, wake_at, ended_at, timezone)
      values ($1, $2, '2026-11-27 22:00:00+08', '2026-11-28 01:00:00+08', 'Asia/Kuala_Lumpur')`, [owner, historicalSession]);
    await authenticate(owner);
    await assert.rejects(db.query('update public.profiles set state_revision = 0'), { code: '42501' });
    await assert.rejects(db.query('delete from public.time_entries'), { code: '42501' });

    const historical = { session: next.session_id, targetSession: historicalSession, category: 'leisure' };
    const first = await change('add', {
      ...historical, revision: 6, start: '2026-11-27T22:30:00+08:00', end: '2026-11-27T23:30:00+08:00',
    });
    const second = await change('add', {
      ...historical, revision: 7, start: '2026-11-27T23:30:00+08:00', end: '2026-11-28T00:15:00+08:00',
    });
    await assert.rejects(change('edit', {
      ...historical, revision: 8, targetEntry: first.entry_id,
      start: '2026-11-27T22:30:00+08:00', end: '2026-11-27T23:31:00+08:00',
    }), { code: '23P01' });
    assert.equal((await snapshot(historicalSession)).revision, 8);
    assert.equal((await snapshot(historicalSession)).session.wake_date, '2026-11-27');
    assert.equal((await snapshot(historicalSession)).activities.length, 2);
    await change('void', { ...historical, revision: 8, targetEntry: second.entry_id });
    assert.equal((await snapshot(historicalSession)).activities.length, 1);
    const audit = await db.query('select operation, before_record, after_record from public.entry_revisions where entry_id = $1 order by recorded_at', [second.entry_id]);
    assert.deepEqual(audit.rows.map(row => row.operation), ['add', 'void']);
    assert.equal(audit.rows[1].before_record.voided_at, null);
    assert.ok(audit.rows[1].after_record.voided_at);
    const correction = { revision: 9, session: next.session_id, targetSession: historicalSession };
    await assert.rejects(change('edit_window', { ...correction, start: '2026-11-27T22:45:00+08:00' }), { code: '23P01' });
    await assert.rejects(change('add_sleep', {
      ...correction, start: '2026-11-28T00:25:00+08:00', end: '2026-11-28T02:00:00+08:00',
    }), { code: '23P01' });
    await change('edit_window', { ...correction, end: '2026-11-28T00:30:00+08:00' });
    const manualSleep = await change('add_sleep', {
      ...correction, revision: 10, start: '2026-11-28T00:30:00+08:00', end: '2026-11-28T07:30:00+08:00',
    });
    await change('edit_sleep', { ...correction, revision: 11, targetEntry: manualSleep.entry_id, end: '2026-11-28T07:15:00+08:00' });
    const archivedWindow = await snapshot(historicalSession);
    assert.equal(Date.parse(archivedWindow.session.ended_at), Date.parse('2026-11-28T00:30:00+08:00'));
    assert.equal(Date.parse(archivedWindow.sleep.find(entry => entry.id === manualSleep.entry_id).ended_at), Date.parse('2026-11-28T07:15:00+08:00'));

    await authenticate(stranger);
    assert.deepEqual((await db.query('select * from public.time_entries')).rows, []);
    assert.deepEqual((await db.query('select * from public.entry_revisions')).rows, []);
    assert.equal(await snapshot(historicalSession), null);
    await assert.rejects(change('void', { ...historical, revision: 12, targetEntry: first.entry_id }), { code: '42501' });
  } finally {
    await db.close();
  }
});
