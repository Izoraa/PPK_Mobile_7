import { useEffect, useState } from 'react';

import { subscribeAslabDashboard, subscribeAslabFinance } from './service';
import type { DashboardFinanceSnapshot, DashboardSnapshot } from './types';

const INITIAL: DashboardSnapshot = {
  laboratories: [],
  classes: [],
  sessions: [],
  memberships: [],
  sourceStatus: {
    laboratories: 'loading',
    classes: 'loading',
    sessions: 'loading',
    memberships: 'loading',
  },
  sourceErrors: {},
};

const INITIAL_FINANCE: DashboardFinanceSnapshot = {
  fines: [],
  paymentTransactions: [],
  sourceStatus: { fines: 'loading', paymentTransactions: 'loading' },
  sourceErrors: {},
};

export function useAslabDashboard() {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot>(INITIAL);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeAslabDashboard((next) => {
      if (active) setSnapshot(next);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [attempt]);

  return {
    snapshot,
    retry: () => setAttempt((value) => value + 1),
  };
}

export function useAslabFinance() {
  const [snapshot, setSnapshot] = useState<DashboardFinanceSnapshot>(INITIAL_FINANCE);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeAslabFinance((next) => {
      if (active) setSnapshot(next);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [attempt]);

  return {
    snapshot,
    retry: () => setAttempt((value) => value + 1),
  };
}
