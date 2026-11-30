import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
  type DocumentData,
  type FirestoreError,
  type Query,
  type Unsubscribe,
} from 'firebase/firestore';

import { getFirebaseFirestore } from '@/lib/firebase/client';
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
} from './types';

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
  };
}

function mapClass(id: string, data: DocumentData): DashboardClass {
  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    course: typeof data.course === 'string' ? data.course : '',
    labId: typeof data.labId === 'string' ? data.labId : null,
    isArchived: data.isArchived === true,
  };
}

function mapSession(id: string, data: DocumentData): DashboardSession {
  return {
    id,
    classId: typeof data.classId === 'string' ? data.classId : '',
    labId: typeof data.labId === 'string' ? data.labId : null,
    title: typeof data.title === 'string' ? data.title : '',
    room: typeof data.room === 'string' ? data.room : '',
    status: typeof data.status === 'string' ? data.status : 'not_open',
    isArchived: data.isArchived === true,
    startsAt: data.startsAt ?? null,
    endsAt: data.endsAt ?? null,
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
    latestOrderId: typeof data.latestOrderId === 'string' && data.latestOrderId.trim()
      ? data.latestOrderId
      : null,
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
    createdAt: data.createdAt ?? null,
    paidAt: data.paidAt ?? null,
  };
}

function listen<T>(
  source: DashboardSource,
  target: Query<DocumentData>,
  mapper: (id: string, data: DocumentData) => T,
  onData: (source: DashboardSource, data: T[]) => void,
  onFailure: (source: DashboardSource, error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    target,
    { includeMetadataChanges: true },
    (snapshot) => onData(source, snapshot.docs.map((item) => mapper(item.id, item.data()))),
    (error) => onFailure(source, error),
  );
}

export function subscribeAslabDashboard(
  onChange: (snapshot: DashboardSnapshot) => void,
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

  const targets: Array<[DashboardSource, Query<DocumentData>, (id: string, data: DocumentData) => unknown]> = [
    ['laboratories', query(collection(db, 'laboratories'), orderBy('name', 'asc')), mapLaboratory],
    ['classes', query(collection(db, 'classes'), where('isArchived', '==', false)), mapClass],
    ['sessions', query(collection(db, 'sessions'), where('isArchived', '==', false)), mapSession],
    ['memberships', query(collection(db, 'memberships'), where('isActive', '==', true)), mapMembership],
  ];

  for (const [source, target, mapper] of targets) {
    try {
      unsubscribers.push(listen(source, target, mapper, onData, onFailure));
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

export function subscribeAslabFinance(
  onChange: (snapshot: DashboardFinanceSnapshot) => void,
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

  const listen = <T,>(
    source: 'fines' | 'paymentTransactions',
    mapper: (id: string, data: DocumentData) => T,
    onData: (data: T[]) => void,
  ) => {
    try {
      unsubscribers.push(onSnapshot(
        collection(db, source),
        { includeMetadataChanges: true },
        (snapshot) => {
          onData(snapshot.docs.map((item) => mapper(item.id, item.data())));
          state.sourceStatus[source] = 'ready';
          delete state.sourceErrors[source];
          emit();
        },
        (error) => {
          const mapped = financeSourceError(error);
          state.sourceStatus[source] = mapped.status;
          state.sourceErrors[source] = mapped.message;
          emit();
        },
      ));
    } catch (error) {
      const mapped = financeSourceError(error as FirestoreError);
      state.sourceStatus[source] = mapped.status;
      state.sourceErrors[source] = mapped.message;
    }
  };

  listen('fines', mapFine, (data) => { state.fines = data; });
  listen('paymentTransactions', mapPaymentTransaction, (data) => { state.paymentTransactions = data; });
  emit();
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

export function timestampToDate(value: unknown): Date | null {
  if (value && typeof value === 'object' && 'toDate' in value) {
    const date = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

export function filterFinanceRecordsByPeriod<T extends { createdAt: unknown }>(records: T[], bounds: { start: Date; end: Date }) {
  return records.filter((record) => {
    const createdAt = timestampToDate(record.createdAt);
    return createdAt !== null && createdAt >= bounds.start && createdAt < bounds.end;
  });
}

function jakartaParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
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
