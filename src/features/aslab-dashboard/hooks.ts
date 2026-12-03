import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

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

export function useAslabDashboard(includeArchivedClasses = false) {
  const [result, setResult] = useState<{ key: string; snapshot: DashboardSnapshot }>();
  const [attempt, setAttempt] = useState(0);
  const key = `${attempt}:${includeArchivedClasses}`;

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeAslabDashboard((next) => {
      if (active) setResult({ key, snapshot: next });
    }, undefined, includeArchivedClasses);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [includeArchivedClasses, key]);

  return {
    snapshot: result?.key === key ? result.snapshot : INITIAL,
    retry: () => setAttempt((value) => value + 1),
  };
}

export function useAslabFinance({ start, end }: JakartaPeriodBounds, enabled = true) {
  const [result, setResult] = useState<{ key: string; snapshot: DashboardFinanceSnapshot }>();
  const [attempt, setAttempt] = useState(0);
  const startMs = start.getTime();
  const endMs = end.getTime();
  const key = `${startMs}:${endMs}:${attempt}`;

  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    let active = true;
    const unsubscribe = subscribeAslabFinance((next) => {
      if (active) setResult({ key, snapshot: next });
    }, { start: new Date(startMs), end: new Date(endMs) });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [enabled, endMs, key, startMs]));

  return {
    snapshot: enabled && result?.key === key ? result.snapshot : INITIAL_FINANCE,
    retry: () => setAttempt((value) => value + 1),
  };
}
