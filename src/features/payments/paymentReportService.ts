import type { User } from 'firebase/auth';
import { AppState } from 'react-native';
import { getFirebaseAuth } from '@/lib/firebase/client';
import { requestLabCheckInApi } from '@/lib/labCheckInApi';
import type { Result } from '@/types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const invalidPaymentReport = {
  ok: false,
  error: { code: 'SERVICE_UNAVAILABLE', retryable: false },
} as const;

export async function requestPaymentReports(
  path: `/api/v1/payments/${string}`, user: User, signal: AbortSignal,
): Promise<Result<Record<string, unknown>[]>> {
  const response = await requestLabCheckInApi(path, { method: 'GET', successStatus: 200, user, signal });
  if (!response.ok) return response;
  const body = response.data;
  if (!isRecord(body) || !Array.isArray(body.data)) return invalidPaymentReport;
  const records: unknown[] = body.data;
  if (!records.every(isRecord)) return invalidPaymentReport;
  return { ok: true, data: records };
}

export function watchPaymentReports<T>(
  user: User,
  read: (signal: AbortSignal) => Promise<Result<T>>,
  onChange: (result: Result<T>) => void,
  pollIntervalMs = 10_000,
) {
  let disposed = false;
  let queued = false;
  let controller: AbortController | undefined;

  const refresh = () => {
    if (disposed || (AppState.currentState !== 'active' && AppState.currentState !== null)) return;
    if (getFirebaseAuth().currentUser !== user) {
      onChange({ ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } });
      return;
    }
    if (controller) {
      queued = true;
      return;
    }

    controller = new AbortController();
    void read(controller.signal).then((result) => {
      if (!disposed && getFirebaseAuth().currentUser === user) onChange(result);
    }).catch(() => {
      if (!disposed && getFirebaseAuth().currentUser === user) {
        onChange({ ok: false, error: { code: 'NETWORK_ERROR', retryable: true } });
      }
    }).finally(() => {
      controller = undefined;
      if (queued) {
        queued = false;
        refresh();
      }
    });
  };

  const timer = setInterval(refresh, pollIntervalMs);
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') refresh();
  });

  return {
    refresh,
    stop() {
      disposed = true;
      controller?.abort();
      clearInterval(timer);
      appState.remove();
    },
  };
}
