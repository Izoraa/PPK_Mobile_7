import { useCallback, useState, useSyncExternalStore } from 'react';

import { createSubscriptionSnapshot } from './subscriptionSnapshot';

import type { Role } from '@/types';

import { subscribeAccessibleLabSessions, type LabSessionActivity } from './activityService';
import type { GeotagError } from './geotagService';

export type LabActivitiesState = {
  status: 'loading' | 'ready' | 'error';
  sessions: LabSessionActivity[];
  error: GeotagError | null;
  retry: () => void;
};

type Snapshot = Omit<LabActivitiesState, 'retry'>;
const loading: Snapshot = { status: 'loading', sessions: [], error: null };
const signedOut: Snapshot = {
  status: 'error',
  sessions: [],
  error: {
    code: 'UNAUTHENTICATED',
    retryable: false,
    message: 'Silakan masuk untuk melihat aktivitas praktikum.',
  },
};

function createStore(uid: string | null, role: Role | null) {
  return createSubscriptionSnapshot<Snapshot>(
    uid && role ? loading : signedOut,
    (publish) => {
      if (!uid || !role) return () => {};
      let receivedData = false;
      try {
        return subscribeAccessibleLabSessions(
          uid,
          role,
          (sessions) => {
            receivedData = true;
            publish(() => ({ status: 'ready', sessions, error: null }));
          },
          (error) => publish((previous) => ({
            status: 'error',
            sessions: receivedData ? previous.sessions : [],
            error,
          })),
        );
      } catch {
        publish(() => ({
          status: 'error',
          sessions: [],
          error: {
            code: 'SERVICE_UNAVAILABLE',
            retryable: true,
            message: 'Listener aktivitas praktikum gagal dimulai.',
          },
        }));
        return () => {};
      }
    },
  );
}

export function useLabActivities(uid: string | null, role: Role | null): LabActivitiesState {
  const [subscription, setSubscription] = useState(() => ({ uid, role, store: createStore(uid, role) }));
  const retry = useCallback(() => setSubscription({ uid, role, store: createStore(uid, role) }), [uid, role]);
  if (subscription.uid !== uid || subscription.role !== role) {
    setSubscription({ uid, role, store: createStore(uid, role) });
  }
  const { store } = subscription;
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getInitialSnapshot);

  return { ...state, retry };
}
