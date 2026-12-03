import type { User } from 'firebase/auth';
import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';

import { getFirebaseAuth, getFirebaseFirestore } from '@/lib/firebase/client';
import { requestLabCheckInApi } from '@/lib/labCheckInApi';
import type { Result } from '@/types';

import { watchPaymentReports } from './paymentReportService';

export type PaymentAttemptStatus = 'pending' | 'success' | 'failed';
export type PaymentOrder = { orderId: string; fineId: string };

function isOrderId(value: string): boolean {
  return /^[a-zA-Z0-9_~.-]{1,50}$/.test(value) && value !== '.' && value !== '..';
}

export function isPaymentAttemptStatus(value: unknown): value is PaymentAttemptStatus {
  return value === 'pending' || value === 'success' || value === 'failed';
}

export function mergePaymentAttemptStatus(
  current: PaymentAttemptStatus | undefined,
  incoming: PaymentAttemptStatus | undefined,
): PaymentAttemptStatus | undefined {
  // The same order can advance from failed to success if an older settlement is confirmed.
  if (current === 'success' || (current === 'failed' && incoming === 'pending')) return current;
  return incoming ?? current;
}

export function subscribePaymentStatus(
  { fineId, orderId }: PaymentOrder,
  studentId: string,
  onStatus: (status: PaymentAttemptStatus | undefined) => void,
): Unsubscribe {
  const user = getFirebaseAuth().currentUser;
  if (!user || user.uid !== studentId || !isOrderId(orderId)) {
    onStatus(undefined);
    return () => {};
  }

  const watch = watchPaymentReports(user, (signal) =>
    readPaymentStatus({ orderId, fineId }, user, 'snapshot', signal), (result) => {
    onStatus(result.ok ? result.data : undefined);
    if (result.ok && result.data === 'success') watch.stop();
  }, 60_000);
  let unsubscribe: Unsubscribe;
  try {
    unsubscribe = onSnapshot(doc(getFirebaseFirestore(), 'fines', fineId),
      () => watch.refresh(), () => watch.refresh());
  } catch {
    watch.refresh();
    return watch.stop;
  }
  return () => {
    unsubscribe();
    watch.stop();
  };
}

export async function getPaymentStatus(
  order: PaymentOrder,
  user: User,
): Promise<Result<PaymentAttemptStatus>> {
  return readPaymentStatus(order, user, 'status');
}

async function readPaymentStatus(
  { orderId, fineId }: PaymentOrder,
  user: User,
  endpoint: 'status' | 'snapshot',
  signal?: AbortSignal,
): Promise<Result<PaymentAttemptStatus>> {
  if (!isOrderId(orderId)) return { ok: false, error: { code: 'VALIDATION_ERROR', retryable: false } };

  const response = await requestLabCheckInApi(`/api/v1/payments/${encodeURIComponent(orderId)}/${endpoint}`, {
    method: 'GET',
    successStatus: 200,
    user,
    signal,
  });
  if (!response.ok) return response;

  const payload = response.data;
  if (payload && typeof payload === 'object' && 'ok' in payload && payload.ok === true
    && 'data' in payload && payload.data && typeof payload.data === 'object') {
    const attempt = payload.data as Record<string, unknown>;
    if (attempt.orderId === orderId && attempt.fineId === fineId && isPaymentAttemptStatus(attempt.status)) {
      return { ok: true, data: attempt.status };
    }
  }

  return { ok: false, error: { code: 'SERVICE_UNAVAILABLE', retryable: true } };
}
