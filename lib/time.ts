import type { TimeEntry, WakeSession } from './tracker.ts';

export const timeZone = 'Asia/Kuala_Lumpur';

const dateFormat = new Intl.DateTimeFormat('en-MY', {
  timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('en-MY', {
  timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const inputFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

export function localDate(value: string | number) {
  return dateFormat.format(new Date(value));
}

export function localTime(value: string | number) {
  return timeFormat.format(new Date(value));
}

export function localInput(value: string | number) {
  const parts = Object.fromEntries(inputFormat.formatToParts(new Date(value)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

export function parseLocalInput(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const seconds = value.length === 16 ? `${value}:00` : value;
  const instant = Date.parse(`${seconds}+08:00`);
  if (!Number.isFinite(instant) || localInput(instant) !== seconds) return null;
  return new Date(instant).toISOString();
}

export function shiftLocalDate(date: string, days: number) {
  const utc = new Date(`${date}T12:00:00Z`);
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

export function weekMonday(date: string) {
  return shiftLocalDate(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));
}

export function duration(seconds: number) {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export function stopwatch(seconds: number) {
  const total = Math.floor(Math.max(0, seconds));
  return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
    .map(part => String(part).padStart(2, '0')).join(':');
}

export type TimelineRow = {
  start: number;
  end: number;
  entry: TimeEntry | null;
};

export function timeline(session: WakeSession, entries: TimeEntry[], asOf: string) {
  const wake = Date.parse(session.wake_at);
  const cutoff = Date.parse(asOf);
  const end = Math.max(wake, Math.min(cutoff, session.ended_at ? Date.parse(session.ended_at) : cutoff));
  const rows: TimelineRow[] = [];
  let cursor = wake;
  let tracked = 0;
  const activeEntries = entries.filter(entry => entry.kind === 'activity' && entry.wake_session_id === session.id && !entry.voided_at);

  for (const entry of activeEntries.sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))) {
    const start = Math.max(cursor, Date.parse(entry.started_at));
    const stop = Math.min(end, entry.ended_at ? Date.parse(entry.ended_at) : end);
    if (stop <= start) continue;
    if (start > cursor) rows.push({ start: cursor, end: start, entry: null });
    rows.push({ start, end: stop, entry });
    tracked += stop - start;
    cursor = stop;
  }

  if (cursor < end) rows.push({ start: cursor, end, entry: null });
  return { rows, awake: (end - wake) / 1000, tracked: tracked / 1000, unknown: (end - wake - tracked) / 1000 };
}
