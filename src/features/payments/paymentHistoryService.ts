import { doc, Timestamp } from 'firebase/firestore';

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

export type PaymentHistorySnapshot = {
  transactions: PaymentHistoryTransaction[];
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreError: boolean;
  refreshError: boolean;
};
export type PaymentHistoryFine = { sessionTitle: string | null; createdAt: Date | null };

export function subscribePaymentHistory(
  studentId: string,
  pageSize: number,
  onChange: (result: Result<PaymentHistorySnapshot>) => void,
) {
  const user = getFirebaseAuth().currentUser;
  if (!user || user.uid !== studentId) {
    onChange({ ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } });
    return { loadMore: () => {}, stop: () => {} };
  }

  const readPage = async (signal: AbortSignal, after?: string) => {
    const params = new URLSearchParams({ count: String(pageSize + 1) });
    if (after) params.set('after', after);
    const result = await requestPaymentReports(`/api/v1/payments/history?${params}`, user, signal);
    if (!result.ok) return result;
    const transactions: PaymentHistoryTransaction[] = [];
    for (const { id, fineId, sessionTitle, amount, createdAt, status } of result.data.slice(0, pageSize)) {
      const date = timestampToDate(createdAt);
      if (typeof id !== 'string' || !id || id === after || typeof fineId !== 'string' || !date
        || typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0
        || !isPaymentAttemptStatus(status)) return invalidPaymentReport;
      transactions.push({
        orderId: id, fineId, amount, status,
        sessionTitle: typeof sessionTitle === 'string' ? sessionTitle.trim() || null : null,
        createdAt: date,
      });
    }
    return {
      ok: true as const,
      data: { transactions, cursor: result.data.length > pageSize ? transactions.at(-1)?.orderId ?? null : null },
    };
  };

  let head: PaymentHistoryTransaction[] | undefined;
  let headCursor: string | null | undefined;
  let older: PaymentHistoryTransaction[] = [];
  let nextCursor: string | null = null;
  let more: AbortController | undefined;
  let loadMoreError = false;
  let refreshError = false;

  function publish() {
    if (!head || getFirebaseAuth().currentUser !== user) return;
    const byId = new Map(head.map((record) => [record.orderId, record]));
    for (const record of older) {
      if (!byId.has(record.orderId)) byId.set(record.orderId, record);
    }
    onChange({ ok: true, data: {
      transactions: [...byId.values()], hasMore: nextCursor !== null, loadingMore: Boolean(more), loadMoreError, refreshError,
    } });
  }

  const watch = watchPaymentReports(user, (signal) => readPage(signal), (result) => {
    if (!result.ok) {
      if (!head || !result.error.retryable) {
        more?.abort();
        more = undefined;
        onChange(result);
        return;
      }
      refreshError = true;
      publish();
      return;
    }
    if (headCursor !== result.data.cursor) {
      more?.abort();
      more = undefined;
      // Keep the known older suffix only if the new first page reaches the existing list.
      const previous = [...(head ?? []), ...older];
      const boundary = result.data.cursor === null ? -1 : previous.findIndex((record) => record.orderId === result.data.cursor);
      if (boundary >= 0) {
        older = previous.slice(boundary + 1);
        if (!older.length && nextCursor !== null) nextCursor = result.data.cursor;
      } else {
        nextCursor = result.data.cursor;
        older = [];
      }
      headCursor = result.data.cursor;
      loadMoreError = false;
    }
    head = result.data.transactions;
    refreshError = false;
    publish();
  });
  watch.refresh();

  return {
    loadMore() {
      if (!nextCursor || more || getFirebaseAuth().currentUser !== user) return;
      const controller = new AbortController();
      more = controller;
      loadMoreError = false;
      publish();
      void readPage(controller.signal, nextCursor).then((result) => {
        if (more !== controller) return;
        if (result.ok) {
          older = [...older, ...result.data.transactions];
          nextCursor = result.data.cursor;
        } else {
          loadMoreError = true;
        }
      }).catch(() => {
        if (more === controller) loadMoreError = true;
      }).finally(() => {
        if (more !== controller) return;
        more = undefined;
        publish();
      });
    },
    stop() {
      watch.stop();
      more?.abort();
      more = undefined;
    },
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
