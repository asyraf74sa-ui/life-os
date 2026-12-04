'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { makeRequest, type TrackerSnapshot, type TrackingInput, type TrackingRequest } from '@/lib/tracker';

export function useTracker(initial: TrackerSnapshot, sessionId?: string) {
  const [state, setState] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [unconfirmed, setUnconfirmed] = useState<TrackingRequest | null>(null);
  const busy = useRef(false);
  if (initial.revision > state.revision) setState(initial);

  const refresh = useCallback(async () => {
    const url = sessionId ? `/api/tracker?session=${encodeURIComponent(sessionId)}` : '/api/tracker';
    const response = await fetch(url, { cache: 'no-store' }).catch(() => null);
    if (response?.status === 401 || response?.status === 403) {
      window.location.replace('/sign-in');
      return false;
    }
    if (!response?.ok) return false;
    const latest: TrackerSnapshot = await response.json();
    setState(previous => latest.revision > previous.revision || (latest.revision === previous.revision
      && Date.parse(latest.as_of) >= Date.parse(previous.as_of)) ? latest : previous);
    return true;
  }, [sessionId]);

  useEffect(() => {
    const onReturn = () => { if (document.visibilityState === 'visible' && !busy.current) void refresh(); };
    window.addEventListener('focus', onReturn);
    window.addEventListener('online', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      window.removeEventListener('online', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [refresh]);

  async function send(request: TrackingRequest) {
    if (busy.current) return false;
    if (!navigator.onLine) {
      setMessage('You’re offline. Reconnect to save this change or add the activity later from Timeline.');
      return false;
    }
    busy.current = true;
    setSaving(true);
    setMessage('');
    try {
      const response = await fetch('/api/tracker', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
        signal: AbortSignal.timeout(12000),
      });
      if (response.status >= 500) throw new Error('Unconfirmed response');
      if (response.status === 401) {
        window.location.replace('/sign-in');
        return false;
      }
      if (!response.ok) {
        const error = await response.json();
        setUnconfirmed(null);
        setMessage(error.error);
        if (response.status === 409 && !await refresh()) {
          setMessage('The tracker changed. Refresh this page before trying again.');
        }
        return false;
      }
      if (!await refresh()) throw new Error('Saved state was not read back');
      setUnconfirmed(null);
      return true;
    } catch {
      setUnconfirmed(request);
      setMessage('Checking saved state. Retry to confirm this same change.');
      await refresh().catch(() => false);
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return {
    state, saving, message, unconfirmed: Boolean(unconfirmed),
    save: (input: TrackingInput) => unconfirmed ? Promise.resolve(false) : send(makeRequest(input, state)),
    retry: () => unconfirmed ? send(unconfirmed) : Promise.resolve(false),
  };
}
