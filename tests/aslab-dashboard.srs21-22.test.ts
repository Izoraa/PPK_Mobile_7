import { onSnapshot as firestoreOnSnapshot } from 'firebase/firestore';
import {
  countActiveStudents,
  countCurrentOpenSessions,
  getActiveLaboratories,
  getLaboratoryStatus,
  getPeriodSessions,
} from '@/features/aslab-dashboard/selectors';
import { getJakartaPeriodBounds, subscribeAslabDashboard } from '@/features/aslab-dashboard/service';
import type {
  DashboardClass,
  DashboardLaboratory,
  DashboardMembership,
  DashboardSnapshot,
  DashboardSession,
} from '@/features/aslab-dashboard/types';

jest.mock('@/lib/firebase/client', () => ({
  getFirebaseFirestore: jest.fn(() => ({})),
}));

jest.mock('firebase/firestore', () => ({
  collection: jest.fn((...args: unknown[]) => ({ kind: 'collection', args })),
  onSnapshot: jest.fn(),
  orderBy: jest.fn((...args: unknown[]) => ({ kind: 'orderBy', args })),
  query: jest.fn((...args: unknown[]) => ({ kind: 'query', args })),
  where: jest.fn((...args: unknown[]) => ({ kind: 'where', args })),
}));

const timestamp = (value: string) => new Date(value);

function laboratory(id: string, isActive = true): DashboardLaboratory {
  return { id, name: id, description: '', course: '', latitude: null, longitude: null, isActive };
}

function session(
  id: string,
  status: DashboardSession['status'],
  startsAt: string,
  options: Partial<DashboardSession> = {},
): DashboardSession {
  return {
    id,
    classId: 'class-1',
    labId: 'lab-1',
    title: id,
    room: 'Lab',
    status,
    isArchived: false,
    startsAt: timestamp(startsAt),
    endsAt: timestamp('2026-03-10T03:00:00.000Z'),
    ...options,
  };
}

describe('S4-SRS-30 Aslab dashboard KPI and period helpers', () => {
  test('counts available active laboratories and excludes inactive ones', () => {
    expect(getActiveLaboratories([laboratory('lab-1'), laboratory('lab-2', false)])).toHaveLength(1);
  });

  test('counts only open, non-archived sessions for the live KPI', () => {
    expect(countCurrentOpenSessions([
      session('open', 'open', '2026-03-02T01:00:00.000Z'),
      session('closed', 'closed', '2026-03-02T01:00:00.000Z'),
      session('upcoming', 'not_open', '2026-03-02T01:00:00.000Z'),
      session('archived-open', 'open', '2026-03-02T01:00:00.000Z', { isArchived: true }),
    ])).toBe(1);
  });

  test('deduplicates active practitioners by studentId', () => {
    const memberships: DashboardMembership[] = [
      { id: 'm1', studentId: 'student-1', isActive: true },
      { id: 'm2', studentId: 'student-1', isActive: true },
      { id: 'm3', studentId: 'student-2', isActive: true },
      { id: 'm4', studentId: 'student-3', isActive: false },
      { id: 'm5', studentId: '', isActive: true },
    ];

    expect(countActiveStudents(memberships)).toBe(2);
  });

  test('derives laboratory status with live taking precedence over scheduled', () => {
    const classes: DashboardClass[] = [{ id: 'class-1', name: 'Class', course: 'Course', labId: 'lab-1', isArchived: false }];
    const now = new Date('2026-03-02T02:00:00.000Z');

    expect(getLaboratoryStatus('lab-1', [
      session('future', 'not_open', '2026-03-02T04:00:00.000Z'),
    ], classes, now)).toBe('scheduled');
    expect(getLaboratoryStatus('lab-1', [
      session('future', 'not_open', '2026-03-02T04:00:00.000Z'),
      session('live', 'open', '2026-03-02T01:00:00.000Z'),
    ], classes, now)).toBe('live');
    expect(getLaboratoryStatus('lab-1', [
      session('past', 'not_open', '2026-03-02T01:00:00.000Z'),
    ], classes, now)).toBe('idle');
  });

  test.each([
    ['day', '2026-03-01T17:00:00.000Z', '2026-03-02T17:00:00.000Z'],
    ['week', '2026-03-01T17:00:00.000Z', '2026-03-08T17:00:00.000Z'],
    ['month', '2026-02-28T17:00:00.000Z', '2026-03-31T17:00:00.000Z'],
  ] as const)('uses Asia/Jakarta bounds for %s', (period, start, end) => {
    const bounds = getJakartaPeriodBounds(period, new Date('2026-03-02T03:00:00.000Z'));
    expect(bounds.start.toISOString()).toBe(start);
    expect(bounds.end.toISOString()).toBe(end);
  });

  test('uses the half-open [start, end) interval', () => {
    const bounds = getJakartaPeriodBounds('day', new Date('2026-03-02T03:00:00.000Z'));
    const inRange = session('in', 'not_open', bounds.start.toISOString());
    const atEnd = session('end', 'not_open', bounds.end.toISOString());

    expect(getPeriodSessions([inRange, atEnd], bounds).map((item) => item.id)).toEqual(['in']);
  });
});

describe('S4-SRS-30 Aslab dashboard Firestore subscription', () => {
  const onSnapshot = jest.mocked(firestoreOnSnapshot);

  beforeEach(() => {
    onSnapshot.mockReset();
  });

  test('keeps permission failures explicit instead of producing zero-valued data', () => {
    const snapshots: DashboardSnapshot[] = [];
    subscribeAslabDashboard((snapshot) => snapshots.push(snapshot));

    const permissionFailure = onSnapshot.mock.calls[0][3] as (error: unknown) => void;
    permissionFailure({ code: 'permission-denied' });

    const latest = snapshots.at(-1);
    expect(latest?.sourceStatus.laboratories).toBe('permission-denied');
    expect(latest?.sourceErrors.laboratories).toContain('Rules');
    expect(latest?.laboratories).toEqual([]);
  });

  test('returns one cleanup function that unsubscribes every source listener', () => {
    const unsubscribers = Array.from({ length: 4 }, () => jest.fn());
    onSnapshot.mockImplementation(() => unsubscribers[onSnapshot.mock.calls.length - 1]);

    const unsubscribe = subscribeAslabDashboard(() => undefined);
    unsubscribe();

    expect(onSnapshot).toHaveBeenCalledTimes(4);
    unsubscribers.forEach((cleanup) => expect(cleanup).toHaveBeenCalledTimes(1));
  });
});
