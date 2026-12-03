import { getHistoricalClassLabel } from '@/features/practicum/historicalClass';
import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type DocumentData,
  type FirestoreError,
  type Query,
} from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useApp } from '@/state/AppContext';
import { mapFirestoreReadError } from '@/utils/errors';
import { timestampToDate } from '@/utils/format';

import {
  getAttendanceAuth,
  getAttendanceFirestore,
  getAttendanceParticipationReference,
  getAttendanceSessionReference,
} from './service';
import type {
  AttendanceError,
  AttendanceFine,
  AttendanceSessionMetadata,
  FirestoreAttendanceRecord,
  SessionParticipationSummary,
} from './types';

type SubscriptionState<T> = {
  status: 'loading' | 'ready' | 'error';
  records: T[];
  error: AttendanceError | null;
  fromCache: boolean;
  hasPendingWrites: boolean;
  retry: () => void;
};

const ATTENDANCE_HISTORY_PAGE_SIZE = 20;


function deferStateUpdate(update: () => void): void {
  void Promise.resolve().then(update);
}

function timestampToIso(value: unknown): string | null {
  return timestampToDate(value)?.toISOString() ?? null;
}

function readAttendanceRecord(
  snapshot: { id: string; data: () => DocumentData },
): FirestoreAttendanceRecord | null {
  const data = snapshot.data();
  const isLeave = data.kind === 'leave';
  const hasRejectedLeaveCheckIn = isLeave && data.status === 'rejected' && data.attendanceCheckedInAt;
  if (
    typeof data.sessionId !== 'string'
    || typeof data.classId !== 'string'
    || typeof data.studentId !== 'string'
    || typeof data.studentName !== 'string'
    || (typeof data.studentNumber !== 'string' && data.studentNumber !== null)
    || (data.kind !== 'attendance' && !isLeave)
    || (isLeave && !['pending', 'approved', 'rejected'].includes(data.status))
    || (isLeave && data.status !== 'rejected' && data.checkedInAt)
  ) return null;

  return {
    id: `${data.sessionId}_${data.studentId}`,
    sessionId: data.sessionId,
    classId: data.classId,
    studentId: data.studentId,
    studentName: data.studentName,
    studentNumber: data.studentNumber,
    kind: hasRejectedLeaveCheckIn ? 'attendance' : data.kind,
    leaveStatus: isLeave && (data.status === 'pending' || data.status === 'approved' || data.status === 'rejected')
      ? data.status
      : null,
    absenceType: data.absenceType === 'excused_absence' ? 'excused_absence' : null,
    fineExempt: typeof data.fineExempt === 'boolean' ? data.fineExempt : null,
    checkedInAt: data.kind === 'attendance' || hasRejectedLeaveCheckIn
      ? timestampToIso(data.kind === 'attendance' ? data.checkedInAt : data.attendanceCheckedInAt)
      : null,
    createdAt: timestampToIso(data.kind === 'attendance' ? data.createdAt : data.createdAt ?? data.attendanceCreatedAt),
    attendanceStatus: data.attendanceStatus === 'on_time' || data.attendanceStatus === 'late'
      ? data.attendanceStatus
      : null,
    lateMinutes: typeof data.lateMinutes === 'number' ? data.lateMinutes : null,
    fineId: typeof data.fineId === 'string' ? data.fineId : null,
  };
}

function readAttendanceFine(snapshot: { id: string; data: () => DocumentData }): AttendanceFine | null {
  const data = snapshot.data();
  if (typeof data.sessionId !== 'string' || typeof data.status !== 'string') return null;
  if (!['unpaid', 'pending', 'paid', 'failed'].includes(data.status)) return null;
  const status = data.status as NonNullable<AttendanceFine['status']>;
  return {
    id: snapshot.id,
    fineId: snapshot.id,
    sessionId: data.sessionId,
    amount: typeof data.amount === 'number' ? data.amount : null,
    status,
  };
}

export function summarizeParticipationData(records: DocumentData[]): SessionParticipationSummary {
  const summary: SessionParticipationSummary = {
    attendanceCount: 0,
    lateCount: 0,
    pendingLeaveCount: 0,
    approvedLeaveCount: 0,
    rejectedLeaveCount: 0,
  };

  const attendanceRecords = records.filter((data) => data.kind === 'attendance' || (
    data.kind === 'leave'
    && data.status === 'rejected'
    && data.attendanceCheckedInAt
  ));
  const hasUnavailableAttendanceStatus = attendanceRecords.some((data) => (
    data.attendanceStatus !== 'on_time' && data.attendanceStatus !== 'late'
  ));
  if (hasUnavailableAttendanceStatus) summary.lateCount = null;

  records.forEach((data) => {
    if (data.kind === 'attendance' || (
      data.kind === 'leave'
      && data.status === 'rejected'
      && data.attendanceCheckedInAt
    )) {
      summary.attendanceCount += 1;
      if (summary.lateCount !== null && data.attendanceStatus === 'late') {
        summary.lateCount += 1;
      }
    } else if (data.kind === 'leave') {
      if (data.status === 'pending') summary.pendingLeaveCount += 1;
      if (data.status === 'approved') summary.approvedLeaveCount += 1;
      if (data.status === 'rejected') summary.rejectedLeaveCount += 1;
    }
  });

  return summary;
}

function useAttendanceSubscription(
  buildQuery: () => Query<DocumentData>,
  enabled: boolean,
  maxRecords?: number,
): SubscriptionState<FirestoreAttendanceRecord> & { snapshotSize: number; resolvedQuery: typeof buildQuery | null } {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<SubscriptionState<FirestoreAttendanceRecord>, 'retry'> & {
    snapshotSize: number;
    resolvedQuery: typeof buildQuery | null;
  }>({
    status: enabled ? 'loading' : 'ready',
    records: [],
    snapshotSize: 0,
    resolvedQuery: null,
    error: null,
    fromCache: false,
    hasPendingWrites: false,
  });

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};

    if (!enabled) {
      deferStateUpdate(() => {
        if (!active) return;

        setState({
          status: 'ready',
          records: [],
          snapshotSize: 0,
          resolvedQuery: null,
          error: null,
          fromCache: false,
          hasPendingWrites: false,
        });
      });

      return () => { active = false; };
    }

    try {
      unsubscribe = onSnapshot(
        buildQuery(),
        { includeMetadataChanges: true },
        (snapshot) => {
          const documents = maxRecords === undefined ? snapshot.docs : snapshot.docs.slice(0, maxRecords);
          const records = documents
            .map(readAttendanceRecord)
            .filter((record): record is FirestoreAttendanceRecord => record !== null);
          if (active) setState({
            status: 'ready',
            records,
            snapshotSize: snapshot.size,
            resolvedQuery: buildQuery,
            error: null,
            fromCache: snapshot.metadata.fromCache,
            hasPendingWrites: snapshot.metadata.hasPendingWrites
              || snapshot.docs.some((document) => document.metadata.hasPendingWrites),
          });
        },
        (error: FirestoreError) => {
          if (active) setState((previous) => ({ ...previous, status: 'error', error: mapFirestoreReadError(error) }));
        },
      );
    } catch (error) {
      deferStateUpdate(() => {
        if (!active) return;

        setState({
          status: 'error',
          records: [],
          snapshotSize: 0,
          resolvedQuery: null,
          fromCache: false,
          hasPendingWrites: false,
          error: {
            code: error instanceof Error
              && error.message.toLowerCase().includes('permission')
              ? 'FORBIDDEN'
              : 'SERVICE_UNAVAILABLE',
            retryable: true,
          },
        });
      });
    }

    return () => {
      active = false;
      unsubscribe();
    };
  }, [buildQuery, enabled, attempt, maxRecords]);

  const retry = useCallback(() => {
    setState((previous) => ({ ...previous, status: 'loading', error: null }));
    setAttempt((value) => value + 1);
  }, []);

  return { ...state, retry };
}

export function useSessionAttendance(sessionId: string | null): SubscriptionState<FirestoreAttendanceRecord> {
  const buildQuery = useCallback(() => {
    // Check-ins after a rejected leave keep kind: 'leave' on the participation.
    return collection(getAttendanceFirestore(), 'sessions', sessionId ?? '__missing__', 'participations');
  }, [sessionId]);

  const state = useAttendanceSubscription(buildQuery, Boolean(sessionId));
  return {
    ...state,
    records: [...state.records].sort((first, second) => {
      const firstTime = first.checkedInAt ?? first.createdAt ?? '';
      const secondTime = second.checkedInAt ?? second.createdAt ?? '';
      return firstTime.localeCompare(secondTime);
    }),
  };
}

export type FineSubscriptionState = {
  status: 'loading' | 'ready' | 'error';
  records: AttendanceFine[];
  error: AttendanceError | null;
  retry: () => void;
};

export function useSessionFines(sessionId: string | null, enabled = true): FineSubscriptionState {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<FineSubscriptionState, 'retry'>>({
    status: enabled && sessionId ? 'loading' : 'ready',
    records: [],
    error: null,
  });

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    if (!enabled || !sessionId) {
      deferStateUpdate(() => {
        if (active) setState({ status: 'ready', records: [], error: null });
      });
      return () => { active = false; };
    }

    const user = getAttendanceAuth().currentUser;
    if (!user) {
      deferStateUpdate(() => {
        if (active) setState({ status: 'ready', records: [], error: null });
      });
      return () => { active = false; };
    }

    deferStateUpdate(() => {
      if (active) setState({ status: 'loading', records: [], error: null });
    });
    try {
      unsubscribe = onSnapshot(
        query(
          collection(getAttendanceFirestore(), 'fines'),
          where('sessionId', '==', sessionId),
        ),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (!active || getAttendanceAuth().currentUser !== user) return;
          setState({
            status: 'ready',
            records: snapshot.metadata.fromCache ? [] : snapshot.docs
              .map(readAttendanceFine)
              .filter((record): record is AttendanceFine => record !== null),
            error: null,
          });
        },
        (error: FirestoreError) => {
          if (active) setState({ status: 'error', records: [], error: mapFirestoreReadError(error) });
        },
      );
    } catch (error) {
      deferStateUpdate(() => {
        if (active) setState({
          status: 'error',
          records: [],
          error: {
            code: error instanceof Error && error.message.toLowerCase().includes('permission')
              ? 'FORBIDDEN'
              : 'SERVICE_UNAVAILABLE',
            retryable: true,
          },
        });
      });
    }
    return () => {
      active = false;
      unsubscribe();
    };
  }, [enabled, sessionId, attempt]);

  const retry = useCallback(() => {
    setState((previous) => ({ ...previous, status: 'loading', error: null }));
    setAttempt((value) => value + 1);
  }, []);

  return { ...state, retry };
}

export function useMyAttendanceHistory(studentId: string) {
  const [pageSize, setPageSize] = useState(ATTENDANCE_HISTORY_PAGE_SIZE);
  const buildQuery = useCallback(() => {
    const uid = getAttendanceAuth().currentUser?.uid;
    if (uid !== studentId) throw new Error('unauthenticated');

    return query(
      collectionGroup(getAttendanceFirestore(), 'participations'),
      where('studentId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(pageSize + 1),
    );
  }, [pageSize, studentId]);

  const { snapshotSize, resolvedQuery, records, ...state } = useAttendanceSubscription(buildQuery, true, pageSize);
  const hasMore = snapshotSize > pageSize;
  const loadingMore = state.status === 'ready' && resolvedQuery !== buildQuery;
  return {
    ...state,
    hasMore,
    loadingMore,
    loadMore: () => {
      if (hasMore && !loadingMore) setPageSize(pageSize + ATTENDANCE_HISTORY_PAGE_SIZE);
    },
    // Leave documents still count toward the query window, even if no attendance is displayed.
    records: records.filter((record) => record.kind === 'attendance'),
  };
}

type ConfirmedSessionAttendance =
  | { status: 'loading' | 'unconfirmed' | 'error' }
  | { status: 'ready'; checkedInAt: string | null };

export function useMyConfirmedSessionAttendance(sessionId: string): ConfirmedSessionAttendance {
  const [state, setState] = useState<ConfirmedSessionAttendance>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    const showError = () => {
      if (active) setState({ status: 'error' });
    };

    try {
      const uid = getAttendanceAuth().currentUser?.uid;
      if (!uid) {
        deferStateUpdate(showError);
      } else {
        unsubscribe = onSnapshot(
          getAttendanceParticipationReference(sessionId, uid),
          { includeMetadataChanges: true },
          (snapshot) => {
            if (!active) return;
            if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
              setState({ status: 'unconfirmed' });
              return;
            }

            const attendance = snapshot.exists() ? readAttendanceRecord(snapshot) : null;
            setState(attendance && !attendance.checkedInAt
              ? { status: 'unconfirmed' }
              : { status: 'ready', checkedInAt: attendance?.checkedInAt ?? null });
          },
          showError,
        );
      }
    } catch {
      deferStateUpdate(showError);
    }

    return () => {
      active = false;
      unsubscribe();
    };
  }, [sessionId]);

  return state;
}

export async function getAttendanceSessionMetadata(
  sessionId: string,
): Promise<AttendanceSessionMetadata | null> {
  try {
    let snapshot;
    try {
      snapshot = await getDocFromServer(getAttendanceSessionReference(sessionId));
    } catch {
      snapshot = await getDoc(getAttendanceSessionReference(sessionId));
    }
    if (!snapshot.exists()) return null;
    const data = snapshot.data();
    if (
      typeof data.title !== 'string'
      || typeof data.room !== 'string'
      || typeof data.timeZone !== 'string'
    ) return null;
    let className: string | null = null;
    if (typeof data.className === 'string' && data.className.trim()) {
      className = data.className.trim();
    } else if (typeof data.course === 'string' && data.course.trim()) {
      className = data.course.trim();
    }
    if (!className && typeof data.classId === 'string' && data.classId) {
      try {
        const classRef = doc(getAttendanceFirestore(), 'classes', data.classId);
        let classSnapshot;
        try {
          classSnapshot = await getDoc(classRef);
        } catch {
          classSnapshot = await getDocFromServer(classRef);
        }
        if (classSnapshot.exists()) {
          const classData = classSnapshot.data();
          const name = typeof classData?.name === 'string' && classData.name.trim() ? classData.name.trim() : null;
          const course = typeof classData?.course === 'string' && classData.course.trim() ? classData.course.trim() : null;
          className = name || course || (typeof classData?.code === 'string' && classData.code.trim() ? `Kelas ${classData.code.trim()}` : null);
        }
      } catch {
        const label = await getHistoricalClassLabel(sessionId).catch(() => null);
        className = label?.name?.trim() || label?.course?.trim()
          || (label?.code?.trim() ? `Kelas ${label.code.trim()}` : null);
      }
    }
    return {
      id: sessionId,
      className,
      title: data.title,
      room: data.room,
      startsAt: timestampToIso(data.startsAt),
      endsAt: timestampToIso(data.endsAt),
      timeZone: data.timeZone,
    };
  } catch {
    return null;
  }
}

export function useAttendanceClassNames(
  classIds: string[],
): Record<string, string> {
  const [classNames, setClassNames] = useState<Record<string, string>>({});
  const classIdsKey = [...new Set(classIds.filter(Boolean))].sort().join('|');

  useEffect(() => {
    let active = true;
    const uniqueIds = classIdsKey ? classIdsKey.split('|') : [];
    if (uniqueIds.length === 0) {
      deferStateUpdate(() => {
        if (active) setClassNames({});
      });
      return () => { active = false; };
    }

    const db = getAttendanceFirestore();
    void Promise.all(
      uniqueIds.map(async (classId) => {
        try {
          let classSnap;
          try {
            classSnap = await getDoc(doc(db, 'classes', classId));
          } catch {
            classSnap = await getDocFromServer(doc(db, 'classes', classId));
          }
          if (classSnap.exists()) {
            const classData = classSnap.data();
            const name = typeof classData?.name === 'string' && classData.name.trim() ? classData.name.trim() : null;
            const course = typeof classData?.course === 'string' && classData.course.trim() ? classData.course.trim() : null;
            const label = name || course || (typeof classData?.code === 'string' && classData.code.trim() ? `Kelas ${classData.code.trim()}` : null);
            if (label) return [classId, label] as const;
          }
        } catch {
          // ignore error
        }
        return [classId, ''] as const;
      })
    ).then((entries) => {
      if (active) {
        const next: Record<string, string> = {};
        for (const [id, label] of entries) {
          if (label) next[id] = label;
        }
        setClassNames(next);
      }
    });

    return () => { active = false; };
  }, [classIdsKey]);

  return classNames;
}

export function useAttendanceSessionMetadata(
  sessionIds: string[],
): Record<string, AttendanceSessionMetadata | null> {
  const [metadata, setMetadata] = useState<Record<string, AttendanceSessionMetadata | null>>({});
  const sessionIdsKey = [...new Set(sessionIds)].join('|');

  useEffect(() => {
    let active = true;
    const uniqueIds = sessionIdsKey ? sessionIdsKey.split('|') : [];
    if (uniqueIds.length === 0) {
      deferStateUpdate(() => {
        if (active) setMetadata({});
      });
      return () => { active = false; };
    }

    void Promise.all(uniqueIds.map(async (sessionId) => (
      [sessionId, await getAttendanceSessionMetadata(sessionId)] as const
    ))).then((entries) => {
      if (active) setMetadata(Object.fromEntries(entries));
    });

    return () => { active = false; };
  }, [sessionIdsKey]);

  return metadata;
}

export function subscribeSessionParticipationSummary(
  sessionId: string,
  onChange: (summary: SessionParticipationSummary, metadata: { fromCache: boolean; hasPendingWrites: boolean }) => void,
  onError: (error: AttendanceError) => void,
): () => void {
  try {
    return onSnapshot(
      collection(getAttendanceFirestore(), 'sessions', sessionId, 'participations'),
      { includeMetadataChanges: true },
      (snapshot) => {
        const summary = summarizeParticipationData(snapshot.docs.map((document) => document.data()));

        onChange(summary, {
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites
            || snapshot.docs.some((document) => document.metadata.hasPendingWrites),
        });
      },
      (error: FirestoreError) => onError(mapFirestoreReadError(error)),
    );
  } catch (error) {
    onError({
      code: error instanceof Error && error.message.toLowerCase().includes('permission')
        ? 'FORBIDDEN'
        : 'SERVICE_UNAVAILABLE',
      retryable: true,
    });
    return () => {};
  }
}

export type SessionParticipationSummaryMap = Record<string, SessionParticipationSummary>;

export type SessionParticipationSummaryMapError = {
  sessionId: string;
  error: AttendanceError;
};

export function subscribeSessionParticipationSummaries(
  sessionIds: string[],
  onChange: (summaries: SessionParticipationSummaryMap, metadata: { fromCache: boolean; hasPendingWrites: boolean }) => void,
  onError: (error: SessionParticipationSummaryMapError) => void,
  enabled = true,
): () => void {
  if (!enabled) return () => {};

  const uniqueSessionIds = [...new Set(sessionIds)];
  const summaries: SessionParticipationSummaryMap = {};
  const metadataBySession = new Map<string, { fromCache: boolean; hasPendingWrites: boolean }>();
  const unsubscribers = uniqueSessionIds.map((sessionId) => (
    subscribeSessionParticipationSummary(
      sessionId,
      (summary, metadata) => {
        summaries[sessionId] = summary;
        metadataBySession.set(sessionId, metadata);
        onChange({ ...summaries }, {
          fromCache: [...metadataBySession.values()].some((item) => item.fromCache),
          hasPendingWrites: [...metadataBySession.values()].some((item) => item.hasPendingWrites),
        });
      },
      (error) => onError({ sessionId, error }),
    )
  ));

  return () => {
    unsubscribers.forEach((unsubscribe) => unsubscribe());
  };
}

export type SessionParticipationSummaryMapState = {
  status: 'loading' | 'ready' | 'error';
  summaries: SessionParticipationSummaryMap;
  errors: Record<string, AttendanceError>;
  fromCache: boolean;
  hasPendingWrites: boolean;
  retry: () => void;
};

type SummarySubscription = {
  stop: () => void;
  summary?: SessionParticipationSummary;
  error?: AttendanceError;
  fromCache?: boolean;
  hasPendingWrites?: boolean;
};

const EMPTY_SUMMARIES: Omit<SessionParticipationSummaryMapState, 'retry'> = {
  status: 'ready', summaries: {}, errors: {}, fromCache: false, hasPendingWrites: false,
};

export function useSessionParticipationSummaries(
  sessionIds: string[],
  enabled = true,
): SessionParticipationSummaryMapState {
  const { currentUser } = useApp();
  const scope = enabled && currentUser ? JSON.stringify([currentUser.role, currentUser.id]) : null;
  const [attempt, setAttempt] = useState(0);
  const [published, setPublished] = useState({ scope: null as string | null, state: EMPTY_SUMMARIES });
  const subscriptions = useRef(new Map<string, SummarySubscription>());
  const previousAttempt = useRef(attempt);
  const sessionIdsKey = JSON.stringify([...new Set(sessionIds)].sort());

  useEffect(() => {
    const entries = subscriptions.current;
    return () => {
      entries.forEach((entry) => entry.stop());
      entries.clear();
    };
  }, [scope]);

  useEffect(() => {
    let active = true;
    const entries = subscriptions.current;
    const selected = new Set<string>(scope ? JSON.parse(sessionIdsKey) : []);
    const retrying = previousAttempt.current !== attempt;
    previousAttempt.current = attempt;

    function publish() {
      const summaries: SessionParticipationSummaryMap = Object.create(null);
      const errors: Record<string, AttendanceError> = Object.create(null);
      let fromCache = false;
      let hasPendingWrites = false;
      for (const [id, entry] of entries) {
        if (entry.summary) summaries[id] = entry.summary;
        if (entry.error) errors[id] = entry.error;
        fromCache ||= entry.fromCache === true;
        hasPendingWrites ||= entry.hasPendingWrites === true;
      }
      const status = Object.keys(errors).length > 0 ? 'error'
        : Object.keys(summaries).length < entries.size ? 'loading' : 'ready';
      setPublished({ scope, state: { status, summaries, errors, fromCache, hasPendingWrites } });
    }

    for (const [id, entry] of entries) {
      if (selected.has(id) && !(retrying && entry.error)) continue;
      entries.delete(id);
      entry.stop();
    }
    for (const id of selected) {
      if (entries.has(id)) continue;
      const entry: SummarySubscription = { stop: () => undefined };
      entries.set(id, entry);
      entry.stop = subscribeSessionParticipationSummary(id, (summary, metadata) => {
        if (entries.get(id) !== entry) return;
        Object.assign(entry, metadata, { summary, error: undefined });
        publish();
      }, (error) => {
        if (entries.get(id) !== entry) return;
        entry.error = error;
        publish();
      });
    }
    deferStateUpdate(() => { if (active) publish(); });
    return () => { active = false; };
  }, [attempt, scope, sessionIdsKey]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const state = published.scope === scope ? published.state
    : { ...EMPTY_SUMMARIES, status: scope && sessionIds.length > 0 ? 'loading' as const : 'ready' as const };
  return { ...state, retry };
}

export function useSessionParticipationSummary(
  sessionId: string | null,
  enabled = true,
): SubscriptionState<SessionParticipationSummary> {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<SubscriptionState<SessionParticipationSummary>, 'retry'>>({
    status: enabled && sessionId ? 'loading' : 'ready',
    records: [],
    error: null,
    fromCache: false,
    hasPendingWrites: false,
  });

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};

    if (!enabled || !sessionId) {
      deferStateUpdate(() => {
        if (!active) return;

        setState({
          status: 'ready',
          records: [],
          error: null,
          fromCache: false,
          hasPendingWrites: false,
        });
      });

      return () => { active = false; };
    }

    deferStateUpdate(() => {
      if (!active) return;

      setState({
        status: 'loading',
        records: [],
        error: null,
        fromCache: false,
        hasPendingWrites: false,
      });
    });
    unsubscribe = subscribeSessionParticipationSummary(
      sessionId,
      (summary, metadata) => {
        if (active) setState({ status: 'ready', records: [summary], error: null, ...metadata });
      },
      (error) => {
        if (active) setState((previous) => ({ ...previous, status: 'error', records: [], error }));
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [enabled, sessionId, attempt]);

  const retry = useCallback(() => {
    setState((previous) => ({ ...previous, status: 'loading', records: [], error: null }));
    setAttempt((value) => value + 1);
  }, []);

  return {
    status: state.status,
    records: state.records,
    error: state.error,
    fromCache: state.fromCache,
    hasPendingWrites: state.hasPendingWrites,
    retry,
  };
}
