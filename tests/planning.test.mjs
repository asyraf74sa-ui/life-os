import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { createTestDatabase, owner, stranger } from './support/postgres.mjs';

test('plan reset, task evidence, run provenance, and export stay owner-scoped', async () => {
  const db = await createTestDatabase();
  const asUser = async (id, sql, params = [], database = db) => database.transaction(async transaction => {
    await transaction.exec(id ? 'set local role authenticated' : 'set local role anon');
    await transaction.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(id ? { sub: id } : {})]);
    return transaction.query(sql, params);
  });
  try {
    const wake = await asUser(owner, "select public.change_tracker($1, 0, 'wake') as result", [randomUUID()]);
    const session = wake.rows[0].result.session_id;
    const plan = async () => (await asUser(owner, 'select public.read_plan($1) as result', [session])).rows[0].result;
    assert.equal((await plan()).latest.mode, 'B');

    const { rows: [project] } = await asUser(owner, "insert into public.projects (title, category) values ('Synthetic project','leisure') returning id");
    const save = (id, request, sequence, mode, reset, available, committed, purposeful, objectives) => asUser(id,
      'select public.save_plan($1,$2,$3,$4,$5,$6,$7,$8,null,$9) as result',
      [request, session, sequence, mode, reset, available, committed, purposeful, JSON.stringify(objectives)]);
    const initial = [{ slot: 1, title: 'Synthetic essential', status: 'completed', project_id: project.id }, { slot: 2, title: 'Synthetic optional', status: 'active' }];
    const request = randomUUID();
    const saved = await save(owner, request, 1, 'B', false, 480, 300, 120, initial);
    assert.deepEqual((await save(owner, request, 1, 'B', false, 480, 300, 120, initial)).rows, saved.rows);
    await assert.rejects(save(stranger, randomUUID(), 2, 'A', true, 200, 100, 50, []), { code: '42501' });
    await assert.rejects(save(owner, randomUUID(), 1, 'C', true, 200, 100, 50, []), { code: '40001' });
    await save(owner, randomUUID(), 2, 'D', true, 100, 0, 0, []);
    const afterReset = await plan();
    assert.equal(afterReset.initial.committed_minutes, 300);
    assert.equal(afterReset.latest.committed_minutes, 0);
    assert.equal(afterReset.latest.period, 'remaining');
    assert.deepEqual(afterReset.objectives.map(item => item.status), ['completed', 'parked']);

    const { rows: [task] } = await asUser(owner, `insert into public.delegated_tasks (title, scope, expected_output,
      acceptance_checks, project_id, manual_fallback) values ('Synthetic task','Scope','Output','Checks',$1,'Manual') returning id`, [project.id]);
    const transition = status => asUser(owner, 'update public.delegated_tasks set status = $1 where id = $2', [status, task.id]);
    await assert.rejects(transition('accepted'), { code: '22023' });
    await assert.rejects(transition('blocked'), { code: '23514' });
    await asUser(owner, "update public.delegated_tasks set status = 'blocked', next_action = 'Manual fallback' where id = $1", [task.id]);
    await transition('queued');
    await transition('in_progress');
    await transition('awaiting_review');
    await transition('in_progress');
    await transition('awaiting_review');
    await assert.rejects(transition('accepted'), { code: '23514' });
    const { rows: [accepted] } = await asUser(owner, "update public.delegated_tasks set status = 'accepted', evidence = 'Checked' where id = $1 returning status,accepted_at", [task.id]);
    assert.equal(accepted.status, 'accepted');
    assert.ok(accepted.accepted_at);
    await assert.rejects(asUser(owner, 'insert into public.ai_runs (task_id,runtime_seconds) values ($1,120)', [task.id]), { code: '23514' });
    await asUser(owner, "insert into public.ai_runs (task_id,runtime_seconds,runtime_provenance,source_reference) values ($1,120,'estimated','synthetic-run')", [task.id]);
    await assert.rejects(asUser(owner, "insert into public.ai_runs (task_id,source_reference) values ($1,'synthetic-run')", [task.id]), { code: '23505' });

    await assert.rejects(asUser(null, 'select public.export_life_os()'), { code: '42501' });
    assert.deepEqual((await asUser(stranger, 'select * from public.delegated_tasks')).rows, []);
    assert.equal((await asUser(stranger, 'select public.export_life_os() as result')).rows[0].result, null);
    const exported = (await asUser(owner, 'select public.export_life_os() as result')).rows[0].result;
    assert.equal(exported.format_version, 1);
    assert.equal(exported.ai_runs[0].runtime_provenance, 'estimated');
    assert.equal(exported.ai_runs[0].amount, null);
    assert.equal(exported.delegated_tasks[0].evidence, 'Checked');
    assert.equal(exported.time_entries.length, 0);
    assert.equal(Object.hasOwn(exported, 'mutation_receipts'), false);
    assert.equal(JSON.stringify(exported).includes(owner), false);

    const start = await asUser(owner, `select public.change_tracker($1, 3, 'start', $2, null, 'leisure',
      'Synthetic briefing', null, null, null, null, $3, $4, true, 'briefing', true) as result`,
    [randomUUID(), session, project.id, task.id]);
    await asUser(owner, "select public.change_tracker($1, 4, 'stop', $2, $3)", [randomUUID(), session, start.rows[0].result.entry_id]);
    const withBriefing = (await asUser(owner, 'select public.export_life_os() as result')).rows[0].result;
    assert.equal(withBriefing.time_entries.length, 1);
    assert.equal(withBriefing.time_entries[0].delegated_task_id, task.id);
    assert.equal(withBriefing.time_entries[0].ai_involvement, 'briefing');

    const backup = await db.dumpDataDir('gzip');
    const restored = await PGlite.create({ loadDataDir: backup, extensions: { btree_gist } });
    try {
      assert.equal((await asUser(stranger, 'select public.export_life_os() as result', [], restored)).rows[0].result, null);
      const copy = (await asUser(owner, 'select public.export_life_os() as result', [], restored)).rows[0].result;
      assert.deepEqual({ ...copy, as_of: null }, { ...withBriefing, as_of: null });
    } finally {
      await restored.close();
    }
  } finally {
    await db.close();
  }
});
