import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localDate, localInput, parseLocalInput, timeline } from '../lib/time.ts';
import type { TimeEntry, WakeSession } from '../lib/tracker.ts';

const session: WakeSession = {
  id: 'session', wake_at: '2026-11-27T22:00:00+08:00', ended_at: '2026-11-28T01:00:00+08:00',
  timezone: 'Asia/Kuala_Lumpur', wake_date: '2026-11-27',
};

function entry(id: string, started_at: string, ended_at: string | null): TimeEntry {
  return {
    id, kind: 'activity', wake_session_id: session.id, started_at, ended_at,
    category: 'leisure', label: null, source: 'manual', updated_at: started_at, voided_at: null,
  };
}

test('Malaysia-local input round-trips and rejects invalid dates', () => {
  assert.equal(parseLocalInput('2026-11-28T00:15'), '2026-11-27T16:15:00.000Z');
  assert.equal(localInput('2026-11-27T16:15:58.000Z'), '2026-11-28T00:15:58');
  assert.equal(parseLocalInput('2026-02-30T00:00'), null);
  assert.equal(parseLocalInput('2026-11-27T24:00'), null);
  assert.notEqual(localDate(session.wake_at), localDate(session.ended_at!));
});

test('cross-midnight totals reconcile and omit separately observed sleep', () => {
  const first = entry('one', '2026-11-27T22:30:00+08:00', '2026-11-27T23:30:00+08:00');
  const second = entry('two', '2026-11-27T23:30:00+08:00', '2026-11-28T00:15:00+08:00');
  const sleep = { ...entry('sleep', session.ended_at!, '2026-11-28T08:00:00+08:00'), kind: 'sleep' as const };
  const totals = timeline(session, [second, sleep, first], '2026-11-28T08:00:00+08:00');
  assert.deepEqual([totals.awake, totals.tracked, totals.unknown], [180, 105, 75].map(n => n * 60));
  assert.deepEqual(totals.rows.map(row => [row.entry?.id ?? 'unknown', (row.end - row.start) / 60_000]), [
    ['unknown', 30], ['one', 60], ['two', 45], ['unknown', 45],
  ]);
});

test('a running record stops at one server cutoff and voiding restores unknown time', () => {
  const open = { ...session, ended_at: null };
  const timer = entry('live', '2026-11-27T23:00:00+08:00', null);
  const asOf = '2026-11-28T00:00:00+08:00';
  const visible = timeline(open, [timer], asOf);
  const voided = timeline(open, [{ ...timer, voided_at: asOf }], asOf);
  assert.deepEqual([visible.awake, visible.tracked, visible.unknown], [7200, 3600, 3600]);
  assert.equal(visible.rows.at(-1)?.end, Date.parse(asOf));
  assert.equal(voided.unknown, 7200);
});
