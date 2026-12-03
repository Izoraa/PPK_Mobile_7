import { collection, doc, limit, onSnapshot, orderBy, query, where, type Unsubscribe } from 'firebase/firestore';

import { getFirebaseAuth, getFirebaseFirestore } from '@/lib/firebase/client';
import { getConfirmedDocument } from '@/lib/firebase/serverRead';
import type { Result } from '@/types';
import { mapFirestoreReadError } from '@/utils/errors';
import { timestampToDate } from '@/utils/format';

type FineStatus = 'unpaid' | 'pending' | 'paid' | 'failed';

export type FineSession = {
  title: string | null;
  startsAt: Date | null;
};

export type StudentFine = {
  id: string;
  sessionId: string;
  status: FineStatus;
  orderId: string | null;
  sessionTitle: string | null;
  createdAt: Date | null;
  updatedAt?: number | null;
  lateMinutes: number;
  amount: number;
};

export type StudentFinesSnapshot = { fines: StudentFine[]; fromCache: boolean; hasMore: boolean };

function isFineStatus(value: unknown): value is FineStatus {
  return value === 'unpaid' || value === 'pending' || value === 'paid' || value === 'failed';
}

export function createFineSessionReader(studentId: string) {
  const reads = new Map<string, Promise<FineSession | null>>();
  return (sessionId: string) => {
    const auth = getFirebaseAuth();
    const user = auth.currentUser;
    if (!user || user.uid !== studentId) return Promise.resolve(null);
    const existing = reads.get(sessionId);
    if (existing) return existing;
    const read = getConfirmedDocument(doc(getFirebaseFirestore(), 'sessions', sessionId)).then((snapshot) => {
      const session = snapshot.data();
      if (auth.currentUser !== user || !session) return null;
      return {
        title: typeof session.title === 'string' ? session.title.trim() || null : null,
        startsAt: timestampToDate(session.startsAt),
      };
    }).catch(() => {
      reads.delete(sessionId);
      return null;
    });
    reads.set(sessionId, read);
    return read;
  };
}

function readError(error: unknown): Extract<Result<never>, { ok: false }> {
  return { ok: false, error: error instanceof Error ? mapFirestoreReadError(error) : { code: 'SERVICE_UNAVAILABLE', retryable: true } };
}

export function subscribeStudentFines(
  studentId: string,
  visibleCount: number,
  onChange: (result: Result<StudentFinesSnapshot>) => void,
): Unsubscribe {
  try {
    const auth = getFirebaseAuth();
    const user = auth.currentUser;
    const uid = user?.uid;
    if (!uid || uid !== studentId) {
      onChange({ ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } });
      return () => undefined;
    }

    const finesQuery = query(
      collection(getFirebaseFirestore(), 'fines'),
      where('studentId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(visibleCount + 1),
    );
    return onSnapshot(
      finesQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (auth.currentUser !== user) {
          onChange({ ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } });
          return;
        }
        if (snapshot.metadata.hasPendingWrites) {
          onChange({ ok: false, error: { code: 'SERVICE_UNAVAILABLE', retryable: true } });
          return;
        }

        const { fromCache } = snapshot.metadata;
        const fines: StudentFine[] = [];
        for (const fine of snapshot.docs.slice(0, visibleCount)) {
          const {
            studentId: ownerId, sessionId, status, latestOrderId, orderId: legacyOrderId,
            sessionTitle, createdAt, updatedAt, lateMinutes, amount, currency,
          } = fine.data();
          if (ownerId !== uid || typeof sessionId !== 'string' || !sessionId
            || sessionId.includes('/') || sessionId === '.' || sessionId === '..'
            || fine.id !== `${sessionId}_${uid}` || !isFineStatus(status)
            || typeof lateMinutes !== 'number' || !Number.isSafeInteger(lateMinutes) || lateMinutes <= 0
            || typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0
            || currency !== 'IDR') {
            onChange({ ok: false, error: { code: 'SERVICE_UNAVAILABLE', retryable: false } });
            return;
          }

          // Older fine documents use orderId. An explicit null in the current field clears the link.
          const orderId: unknown = latestOrderId === undefined ? legacyOrderId : latestOrderId;
          fines.push({
            id: fine.id,
            sessionId,
            status,
            orderId: typeof orderId === 'string' && orderId ? orderId : null,
            sessionTitle: typeof sessionTitle === 'string' ? sessionTitle.trim() || null : null,
            createdAt: timestampToDate(createdAt),
            updatedAt: timestampToDate(updatedAt)?.getTime() ?? null,
            lateMinutes,
            amount,
          });
        }

        onChange({ ok: true, data: { fines, fromCache, hasMore: snapshot.size > visibleCount } });
      },
      (error) => onChange(readError(error)),
    );
  } catch (error) {
    onChange(readError(error));
    return () => undefined;
  }
}
