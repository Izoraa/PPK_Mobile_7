import {
  Bytes,
  collection,
  documentId,
  endBefore,
  onSnapshot,
  orderBy,
  query,
  startAt,
  Timestamp,
  where,
  type DocumentData,
  type FirestoreError,
  type Query,
  type Unsubscribe,
} from 'firebase/firestore';

import { getFirebaseAuth, getFirebaseFirestore } from '@/lib/firebase/client';
import { requestPaymentReports, watchPaymentReports } from '@/features/payments/paymentReportService';
import { timestampToDate } from '@/utils/format';
import type {
  DashboardClass,
  DashboardFinanceSnapshot,
  DashboardFine,
  DashboardLaboratory,
  DashboardMembership,
  DashboardPaymentTransaction,
  DashboardSession,
  DashboardSnapshot,
  DashboardSource,
  JakartaPeriodBounds,
} from './types';
import { APP_TIME_ZONE } from '@/utils/timeZone';

const EMPTY_SNAPSHOT: DashboardSnapshot = {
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

function sourceError(error: FirestoreError): { status: 'permission-denied' | 'error'; message: string } {
  if (error.code === 'permission-denied') {
    return { status: 'permission-denied', message: 'Akses koleksi ini belum diizinkan oleh Firestore Rules.' };
  }
  if (error.code === 'unauthenticated') {
    return { status: 'error', message: 'Sesi autentikasi tidak tersedia.' };
  }
  return { status: 'error', message: 'Data belum dapat dimuat. Periksa koneksi lalu coba lagi.' };
}

function readCoordinate(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function mapLaboratory(id: string, data: DocumentData): DashboardLaboratory {
  const geoPoint = data.geoPoint as { latitude?: unknown; longitude?: unknown } | null | undefined;
  const latitude = readCoordinate(geoPoint?.latitude) ?? readCoordinate(data.latitude);
  const longitude = readCoordinate(geoPoint?.longitude) ?? readCoordinate(data.longitude);

  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    description: typeof data.description === 'string' ? data.description : '',
    // Course belongs to classes; retain the field only for compatibility with existing DTO fixtures.
    course: '',
    latitude,
    longitude,
    radiusMeters: readCoordinate(data.radiusMeters),
    geotagId: typeof data.geotagId === 'string' ? data.geotagId : null,
    isActive: data.isActive !== false,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function mapClass(id: string, data: DocumentData): DashboardClass {
  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    course: typeof data.course === 'string' ? data.course : '',
    labId: typeof data.labId === 'string' ? data.labId : null,
    assistantId: typeof data.assistantId === 'string' ? data.assistantId : undefined,
    isArchived: data.isArchived === true,
  };
}

function mapSession(id: string, data: DocumentData): DashboardSession {
  return {
    id,
    classId: typeof data.classId === 'string' ? data.classId : '',
    labId: typeof data.labId === 'string' ? data.labId : null,
    assistantId: typeof data.assistantId === 'string' ? data.assistantId : undefined,
    title: typeof data.title === 'string' ? data.title : '',
    room: typeof data.room === 'string' ? data.room : '',
    status: typeof data.status === 'string' ? data.status : 'not_open',
    isArchived: data.isArchived === true,
    startsAt: data.startsAt ?? null,
    endsAt: data.endsAt ?? null,
    closedAt: data.closedAt ?? null,
  };
}

function mapMembership(id: string, data: DocumentData): DashboardMembership {
  return {
    id,
    studentId: typeof data.studentId === 'string' ? data.studentId : '',
    isActive: data.isActive === true,
  };
}

export function mapFine(id: string, data: DocumentData): DashboardFine {
  const orderId: unknown = data.latestOrderId === undefined ? data.orderId : data.latestOrderId;
  return {
    id,
    studentName: typeof data.studentName === 'string' ? data.studentName : '',
    sessionTitle: typeof data.sessionTitle === 'string' ? data.sessionTitle : '',
    labName: typeof data.labName === 'string' ? data.labName : '',
    sessionId: typeof data.sessionId === 'string' ? data.sessionId : '',
    labId: typeof data.labId === 'string' ? data.labId : '',
    amount: typeof data.amount === 'number' ? data.amount : 0,
    lateMinutes: typeof data.lateMinutes === 'number' ? data.lateMinutes : 0,
    status: typeof data.status === 'string' ? data.status : 'unpaid',
    latestOrderId: typeof orderId === 'string' && orderId.trim() ? orderId : null,
    paymentReconciliationRequired: data.paymentReconciliationRequired === true,
    createdAt: data.createdAt ?? null,
    paidAt: data.paidAt ?? null,
  };
}

function mapPaymentTransaction(id: string, data: DocumentData): DashboardPaymentTransaction {
  return {
    id,
    orderId: typeof data.orderId === 'string' ? data.orderId : id,
    fineId: typeof data.fineId === 'string' ? data.fineId : '',
    sessionId: typeof data.sessionId === 'string' ? data.sessionId : '',
    sessionTitle: typeof data.sessionTitle === 'string' ? data.sessionTitle : '',
    labId: typeof data.labId === 'string' ? data.labId : '',
    amount: typeof data.amount === 'number' ? data.amount : 0,
    status: typeof data.status === 'string' ? data.status : 'pending',
    duplicateSettlementOf: typeof data.duplicateSettlementOf === 'string' ? data.duplicateSettlementOf : null,
    reconciliationStatus: data.reconciliationStatus === 'manual_review' || data.reconciliationStatus === 'retry_scheduled'
      || data.reconciliationStatus === 'verified' ? data.reconciliationStatus : null,
    createdAt: data.createdAt ?? null,
    paidAt: data.paidAt ?? null,
  };
}

function dateQueries(
  target: Query<DocumentData>, field: string, start: Date, end?: Date,
): Query<DocumentData>[] {
  const timestamp = query(target, where(field, '>=', Timestamp.fromDate(start)),
    ...(end ? [where(field, '<', Timestamp.fromDate(end))] : []));
  const milliseconds = query(target, where(field, '>=', start.getTime()),
    ...(end ? [where(field, '<', end.getTime())] : []));
  // Firestore sorts strings between the empty string and the first possible bytes value.
  // Parse legacy text locally because its formats do not share one chronological string ordering.
  const legacyText = query(target, orderBy(field), startAt(''), endBefore(Bytes.fromUint8Array(new Uint8Array(0))));
  return [timestamp, milliseconds, legacyText];
}

function listen<T extends { id: string }>(
  targets: Query<DocumentData>[],
  mapper: (id: string, data: DocumentData) => T | null,
  onData: (data: T[]) => void,
  onFailure: (error: FirestoreError) => void,
): Unsubscribe {
  const parts = new Map<number, T[]>();
  const stops: Unsubscribe[] = [];
  let failed = false;
  function fail(error: FirestoreError) {
    failed = true;
    onFailure(error);
  }
  try {
    targets.forEach((target, index) => {
      stops.push(onSnapshot(target, { includeMetadataChanges: true }, (snapshot) => {
        if (failed) return;
        const records = snapshot.docs.map((item) => mapper(item.id, item.data()));
        parts.set(index, records.filter((record): record is T => record !== null));
        if (parts.size !== targets.length) return;
        const merged = [...new Map([...parts.values()].flat().map((record) => [record.id, record])).values()];
        if (targets.length > 1) merged.sort((a, b) => a.id === b.id ? 0 : a.id < b.id ? -1 : 1);
        onData(merged);
      }, fail));
    });
  } catch (error) {
    fail(error as FirestoreError);
  }
  return () => stops.forEach((stop) => stop());
}

export function subscribeAslabDashboard(
  onChange: (snapshot: DashboardSnapshot) => void,
  bounds?: JakartaPeriodBounds,
  includeArchivedClasses = false,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const state: DashboardSnapshot = {
    ...EMPTY_SNAPSHOT,
    sourceStatus: { ...EMPTY_SNAPSHOT.sourceStatus },
    sourceErrors: {},
  };
  const unsubscribers: Unsubscribe[] = [];

  const emit = () => onChange({
    laboratories: [...state.laboratories],
    classes: [...state.classes],
    sessions: [...state.sessions],
    memberships: [...state.memberships],
    sourceStatus: { ...state.sourceStatus },
    sourceErrors: { ...state.sourceErrors },
  });

  const onData = <T,>(source: DashboardSource, data: T[]) => {
    if (source === 'laboratories') state.laboratories = data as DashboardLaboratory[];
    if (source === 'classes') state.classes = data as DashboardClass[];
    if (source === 'sessions') state.sessions = data as DashboardSession[];
    if (source === 'memberships') state.memberships = data as DashboardMembership[];
    state.sourceStatus[source] = 'ready';
    delete state.sourceErrors[source];
    emit();
  };

  const onFailure = (source: DashboardSource, error: FirestoreError) => {
    const mapped = sourceError(error);
    state.sourceStatus[source] = mapped.status;
    state.sourceErrors[source] = mapped.message;
    emit();
  };

  const sessions = query(collection(db, 'sessions'), where('isArchived', '==', false));
  const classes = collection(db, 'classes');
  const scheduleQueries = bounds ? [
    ...dateQueries(query(sessions, where('status', '==', 'closed')), 'startsAt', bounds.start, bounds.end),
    ...dateQueries(query(sessions, where('status', '==', 'not_open')), 'startsAt', bounds.start),
    query(sessions, where('status', '==', 'open')),
  ] : [sessions];
  function readSchedule(id: string, data: DocumentData) {
    const session = mapSession(id, data);
    if (!bounds || session.status === 'open') return session;
    const start = timestampToDate(session.startsAt);
    return start && start >= bounds.start && (session.status !== 'closed' || start < bounds.end) ? session : null;
  }
  const targets: [DashboardSource, Query<DocumentData>[], (id: string, data: DocumentData) => { id: string } | null][] = [
    ['laboratories', [query(collection(db, 'laboratories'), orderBy('name', 'asc'))], mapLaboratory],
    ['classes', [includeArchivedClasses ? classes : query(classes, where('isArchived', '==', false))], mapClass],
    ['sessions', scheduleQueries, readSchedule],
    ['memberships', [query(collection(db, 'memberships'), where('isActive', '==', true))], mapMembership],
  ];

  for (const [source, target, mapper] of targets) {
    try {
      unsubscribers.push(listen(target, mapper, (records) => onData(source, records), (error) => onFailure(source, error)));
    } catch (error) {
      onFailure(source, error as FirestoreError);
    }
  }

  emit();
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

const EMPTY_FINANCE_SNAPSHOT: DashboardFinanceSnapshot = {
  fines: [],
  paymentTransactions: [],
  sourceStatus: { fines: 'loading', paymentTransactions: 'loading' },
  sourceErrors: {},
};

function financeSourceError(error: FirestoreError) {
  if (error.code === 'permission-denied') {
    return { status: 'permission-denied' as const, message: 'Akses rekap keuangan belum diizinkan oleh Firestore Rules.' };
  }
  if (error.code === 'unauthenticated') {
    return { status: 'error' as const, message: 'Sesi autentikasi tidak tersedia.' };
  }
  return { status: 'error' as const, message: 'Rekap keuangan belum dapat dimuat. Periksa koneksi lalu coba lagi.' };
}

export function subscribeDashboardAssistantNames(
  ids: readonly string[],
  onChange: (names: ReadonlyMap<string, string>) => void,
  onError: (message: string) => void,
): Unsubscribe {
  if (!ids.length) return () => {};

  const users = collection(getFirebaseFirestore(), 'users');
  const targets = [];
  // Firestore permits up to 30 values in a single "in" filter.
  for (let offset = 0; offset < ids.length; offset += 30) {
    targets.push(query(users, where(documentId(), 'in', ids.slice(offset, offset + 30))));
  }

  return listen(targets, (id, data) => (
    typeof data.name === 'string' && data.name.trim() ? { id, name: data.name } : null
  ), (profiles) => {
    onChange(new Map(profiles.map(({ id, name }) => [id, name])));
  }, (error) => onError(sourceError(error).message));
}

export function subscribeAslabFinance(
  onChange: (snapshot: DashboardFinanceSnapshot) => void,
  bounds: JakartaPeriodBounds,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const state: DashboardFinanceSnapshot = {
    ...EMPTY_FINANCE_SNAPSHOT,
    sourceStatus: { ...EMPTY_FINANCE_SNAPSHOT.sourceStatus },
    sourceErrors: {},
  };
  const unsubscribers: Unsubscribe[] = [];
  const emit = () => onChange({
    fines: [...state.fines],
    paymentTransactions: [...state.paymentTransactions],
    sourceStatus: { ...state.sourceStatus },
    sourceErrors: { ...state.sourceErrors },
  });

  const user = getFirebaseAuth().currentUser;
  if (user) {
    const params = new URLSearchParams({ start: bounds.start.toISOString(), end: bounds.end.toISOString() });
    const watch = watchPaymentReports(user, (signal) =>
      requestPaymentReports(`/api/v1/payments/coordinator-report?${params}`, user, signal), (result) => {
      if (result.ok) {
        state.paymentTransactions = result.data.flatMap((record) =>
          typeof record.id === 'string' ? [mapPaymentTransaction(record.id, record)] : []);
        state.sourceStatus.paymentTransactions = 'ready';
        delete state.sourceErrors.paymentTransactions;
      } else {
        state.sourceStatus.paymentTransactions = result.error.code === 'FORBIDDEN' ? 'permission-denied' : 'error';
        state.sourceErrors.paymentTransactions = result.error.code === 'FORBIDDEN'
          ? 'Akses rekap pembayaran belum diizinkan.'
          : 'Rekap pembayaran belum dapat dimuat. Periksa koneksi lalu coba lagi.';
        if (!result.error.retryable) state.paymentTransactions = [];
      }
      emit();
    }, 60_000);
    watch.refresh();
    unsubscribers.push(watch.stop);
    let previousFineSignal: string | undefined;
    unsubscribers.push(listen(
      dateQueries(collection(db, 'fines'), 'createdAt', bounds.start, bounds.end),
      mapFine,
      (records) => {
        state.fines = filterFinanceRecordsByPeriod(records, bounds);
        state.sourceStatus.fines = 'ready';
        delete state.sourceErrors.fines;
        emit();
        const signal = JSON.stringify(state.fines.map((fine) => [fine.id, fine.status, fine.latestOrderId,
          fine.paidAt, fine.paymentReconciliationRequired]));
        if (previousFineSignal !== undefined && previousFineSignal !== signal) watch.refresh();
        previousFineSignal = signal;
      },
      (error) => {
        const mapped = financeSourceError(error);
        state.sourceStatus.fines = mapped.status;
        state.sourceErrors.fines = mapped.message;
        emit();
      },
    ));
  } else {
    state.sourceStatus = { fines: 'error', paymentTransactions: 'error' };
    state.sourceErrors = {
      fines: 'Sesi autentikasi tidak tersedia.',
      paymentTransactions: 'Sesi autentikasi tidak tersedia.',
    };
  }
  emit();
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

export { timestampToDate };

export function filterFinanceRecordsByPeriod<T extends { createdAt: unknown }>(records: T[], bounds: { start: Date; end: Date }) {
  return records.filter((record) => {
    const createdAt = timestampToDate(record.createdAt);
    return createdAt !== null && createdAt >= bounds.start && createdAt < bounds.end;
  });
}

function jakartaParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: value('year'), month: value('month'), day: value('day') };
}

export function getJakartaPeriodBounds(period: 'day' | 'week' | 'month', now = new Date()) {
  const parts = jakartaParts(now);
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (period === 'week') {
    const day = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() - day + 1);
  }
  if (period === 'month') date.setUTCDate(1);
  const next = new Date(date);
  if (period === 'month') next.setUTCMonth(next.getUTCMonth() + 1);
  else if (period === 'week') next.setUTCDate(next.getUTCDate() + 7);
  else next.setUTCDate(next.getUTCDate() + 1);
  // Asia/Jakarta is UTC+07:00 and has no DST.
  return {
    start: new Date(date.getTime() - 7 * 60 * 60 * 1000),
    end: new Date(next.getTime() - 7 * 60 * 60 * 1000),
  };
}
