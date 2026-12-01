import { useEffect, useState } from 'react';

import { subscribeAslabDashboard, subscribeAslabFinance } from './service';
import type { DashboardFinanceSnapshot, DashboardSnapshot, JakartaPeriodBounds } from './types';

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

export function useAslabDashboard({ start, end }: JakartaPeriodBounds) {
  const [result, setResult] = useState<{ key: string; snapshot: DashboardSnapshot }>();
  const [attempt, setAttempt] = useState(0);
  const startMs = start.getTime();
  const endMs = end.getTime();
  const key = `${startMs}:${endMs}:${attempt}`;

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeAslabDashboard((next) => {
      if (active) setResult({ key, snapshot: next });
    }, { start: new Date(startMs), end: new Date(endMs) });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [endMs, key, startMs]);

  return {
    snapshot: result?.key === key ? result.snapshot : INITIAL,
    retry: () => setAttempt((value) => value + 1),
  };
}

export function useAslabFinance({ start, end }: JakartaPeriodBounds) {
  const [result, setResult] = useState<{ key: string; snapshot: DashboardFinanceSnapshot }>();
  const [attempt, setAttempt] = useState(0);
  const startMs = start.getTime();
  const endMs = end.getTime();
  const key = `${startMs}:${endMs}:${attempt}`;

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeAslabFinance((next) => {
      if (active) setResult({ key, snapshot: next });
    }, { start: new Date(startMs), end: new Date(endMs) });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [endMs, key, startMs]);

  return {
    snapshot: result?.key === key ? result.snapshot : INITIAL_FINANCE,
    retry: () => setAttempt((value) => value + 1),
  };
}
