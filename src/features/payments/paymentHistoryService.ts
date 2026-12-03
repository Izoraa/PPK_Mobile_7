import { collection, doc, onSnapshot, query, Timestamp, where, type Unsubscribe } from 'firebase/firestore';

import { getFirebaseAuth, getFirebaseFirestore } from '@/lib/firebase/client';
import { getConfirmedDocument } from '@/lib/firebase/serverRead';
import type { Result } from '@/types';
import { timestampToDate } from '@/utils/format';
import { invalidPaymentReport, requestPaymentReports, watchPaymentReports } from './paymentReportService';

import { isPaymentAttemptStatus, type PaymentAttemptStatus } from './paymentStatusService';

export type PaymentHistoryTransaction = {
  orderId: string;
  fineId: string;
  sessionTitle: string | null;
  amount: number;
  createdAt: Date;
  status: PaymentAttemptStatus;
};

export type PaymentHistorySnapshot = { transactions: PaymentHistoryTransaction[]; fromCache: boolean; hasMore: boolean };
export type PaymentHistoryFine = { sessionTitle: string | null; createdAt: Date | null };

export function subscribePaymentHistory(
  studentId: string,
  visibleCount: number,
  onChange: (result: Result<PaymentHistorySnapshot>) => void,
): Unsubscribe {
  const user = getFirebaseAuth().currentUser;
  if (!user || user.uid !== studentId) {
    onChange({ ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } });
    return () => {};
  }

  const watch = watchPaymentReports(user, async (signal) => {
    const transactions: PaymentHistoryTransaction[] = [];
    let after: string | undefined;
    while (transactions.length < visibleCount + 1) {
      const count = Math.min(visibleCount + 1 - transactions.length, 100);
      const params = new URLSearchParams({ count: String(count) });
      if (after) params.set('after', after);
      const result = await requestPaymentReports(`/api/v1/payments/history?${params}`, user, signal);
      if (!result.ok) return result;

      for (const { id, fineId, sessionTitle, amount, createdAt, status } of result.data) {
        const date = timestampToDate(createdAt);
        if (typeof id !== 'string' || typeof fineId !== 'string' || !date
          || typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0
          || !isPaymentAttemptStatus(status)) return invalidPaymentReport;
        transactions.push({
          orderId: id, fineId, amount, status,
          sessionTitle: typeof sessionTitle === 'string' ? sessionTitle.trim() || null : null,
          createdAt: date,
        });
      }
      if (result.data.length < count) break;
      const lastId = transactions.at(-1)?.orderId;
      if (!lastId || lastId === after) return invalidPaymentReport;
      after = lastId;
    }
    return {
      ok: true,
      data: {
        transactions: transactions.slice(0, visibleCount),
        fromCache: false,
        hasMore: transactions.length > visibleCount,
      },
    };
  }, onChange);

  watch.refresh();
  let unsubscribe: Unsubscribe;
  try {
    unsubscribe = onSnapshot(
      query(collection(getFirebaseFirestore(), 'fines'), where('studentId', '==', studentId)),
      () => watch.refresh(),
      () => { /* The API refresh remains available if the fine listener fails. */ },
    );
  } catch {
    return watch.stop;
  }
  return () => {
    watch.stop();
    unsubscribe();
  };
}

async function readLinkedFine(studentId: string, fineId: string): Promise<PaymentHistoryFine | null> {
  const auth = getFirebaseAuth();
  const user = auth.currentUser;
  if (!user || user.uid !== studentId) return null;

  const snapshot = await getConfirmedDocument(doc(getFirebaseFirestore(), 'fines', fineId));
  const fine = snapshot.data();
  if (auth.currentUser !== user || !fine || fine.studentId !== user.uid) return null;

  return {
    sessionTitle: typeof fine.sessionTitle === 'string' ? fine.sessionTitle.trim() || null : null,
    createdAt: fine.createdAt instanceof Timestamp ? fine.createdAt.toDate() : null,
  };
}

export function createHistoryFineReader(studentId: string) {
  const reads = new Map<string, Promise<PaymentHistoryFine | null>>();

  return (fineId: string): Promise<PaymentHistoryFine | null> => {
    const existing = reads.get(fineId);
    if (existing) return existing;

    const read = readLinkedFine(studentId, fineId).catch(() => {
      reads.delete(fineId);
      return null;
    });
    reads.set(fineId, read);
    return read;
  };
}
