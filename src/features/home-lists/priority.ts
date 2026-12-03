import { timestampToDate } from '@/utils/format';

export const HOME_LIST_LIMIT = 5;

type SessionActivity = {
  id: string;
  status: string;
  startsAt: unknown;
  endsAt: unknown;
  closedAt?: unknown;
};

function time(value: unknown) {
  return timestampToDate(value)?.getTime();
}

export function isUpcomingSession(session: SessionActivity, now: number) {
  const start = time(session.startsAt);
  return session.status === 'not_open' && start !== undefined && start >= now;
}

export function orderSessions<T extends SessionActivity>(sessions: readonly T[], now: number): T[] {
  return sessions.map((session) => {
    const start = time(session.startsAt);
    if (session.status === 'open') return { session, priority: 0, order: start };
    if (isUpcomingSession(session, now)) return { session, priority: 1, order: start };
    if (session.status === 'closed') {
      const completed = time(session.closedAt) ?? time(session.endsAt) ?? start;
      return { session, priority: 2, order: completed === undefined ? undefined : -completed };
    }
    return { session, priority: 3, order: start === undefined ? undefined : -start };
  }).sort((first, second) => (
    first.priority - second.priority
    || (first.order ?? Infinity) - (second.order ?? Infinity)
    || first.session.id.localeCompare(second.session.id)
  )).map(({ session }) => session);
}

type DatedItem = { id: string; createdAt?: unknown; updatedAt?: unknown };

export function newestFirst(first: DatedItem, second: DatedItem) {
  const date = (item: DatedItem) => time(item.createdAt) ?? time(item.updatedAt) ?? -Infinity;
  return date(second) - date(first) || first.id.localeCompare(second.id);
}

export function orderBySessionActivity<T extends DatedItem, S extends SessionActivity>(
  items: readonly T[],
  orderedSessions: readonly S[],
  getItemId: (session: S) => string | null,
  now: number,
  getActivityId: (item: T) => string = (item) => item.id,
): T[] {
  const ranks = new Map<string, number>();
  orderedSessions.forEach((session, index) => {
    if (session.status !== 'open' && session.status !== 'closed' && !isUpcomingSession(session, now)) return;
    const id = getItemId(session);
    if (id && !ranks.has(id)) ranks.set(id, index);
  });
  return [...items].sort((first, second) => (
    (ranks.get(getActivityId(first)) ?? Infinity) - (ranks.get(getActivityId(second)) ?? Infinity)
    || newestFirst(first, second)
  ));
}
