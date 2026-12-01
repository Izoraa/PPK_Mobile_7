import type { SessionDoc } from '@/features/practicum';

export type SessionListenerStatus = 'loading' | 'ready' | 'error';

export function getSessionControlState(
  session: SessionDoc | null,
  listenerStatus: SessionListenerStatus,
  now = Date.now(),
) {
  const listenerReady = listenerStatus === 'ready';
  const startTime = session?.startsAt?.toDate().getTime();
  const isStarted = Boolean(session?.endsAt) && startTime !== undefined && now >= startTime;

  return {
    listenerReady,
    canOpen: Boolean(session && session.status === 'not_open' && listenerReady && isStarted),
    openDisabled: !listenerReady || !isStarted,
    closeDisabled: !listenerReady,
    showRetry: listenerStatus === 'error',
  };
}
