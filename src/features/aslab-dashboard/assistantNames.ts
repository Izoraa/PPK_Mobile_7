import { useEffect, useMemo, useState } from 'react';

import { subscribeDashboardAssistantNames } from './service';

const EMPTY_NAMES: ReadonlyMap<string, string> = new Map();

export function useDashboardAssistantNames(assistantIds: readonly string[]) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; names?: ReadonlyMap<string, string>; error?: string }>();
  const ids = useMemo(() => JSON.stringify(
    [...new Set(assistantIds.filter((id) => id && !id.includes('/') && id !== '.' && id !== '..'))].sort(),
  ), [assistantIds]);
  const key = `${attempt}:${ids}`;

  useEffect(() => {
    if (ids === '[]') return;
    let active = true;
    const unsubscribe = subscribeDashboardAssistantNames(JSON.parse(ids) as string[], (names) => {
      if (active) setResult({ key, names });
    }, (error) => {
      if (active) setResult({ key, error });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [ids, key]);

  const current = result?.key === key ? result : undefined;
  return {
    names: current?.names ?? EMPTY_NAMES,
    loading: ids !== '[]' && !current,
    error: current?.error,
    retry: () => setAttempt((value) => value + 1),
  };
}
