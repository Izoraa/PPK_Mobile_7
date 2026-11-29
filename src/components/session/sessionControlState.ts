import type { SessionDoc } from '@/features/practicum';

export type SessionListenerStatus = 'loading' | 'ready' | 'error';

export function getSessionControlState(
  session: SessionDoc | null,
  listenerStatus: SessionListenerStatus,
  now = Date.now(),
) {
  const listenerReady = listenerStatus === 'ready';
  const startsAt = session?.startsAt;
  const startTime = startsAt
    ? typeof (startsAt as any)?.toDate === 'function'
      ? (startsAt as any).toDate().getTime()
      : new Date(startsAt as any).getTime()
    : null;
  const isStarted = startTime === null || Number.isNaN(startTime) || now >= startTime;

  return {
    listenerReady,
    canOpen: Boolean(session && session.status === 'not_open' && listenerReady && isStarted),
    openDisabled: !listenerReady || !isStarted,
    closeDisabled: !listenerReady,
    showRetry: listenerStatus === 'error',
  };
}
