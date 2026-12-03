import { getFirebaseAuth } from '@/lib/firebase/client';
import { requestLabCheckInApi } from '@/lib/labCheckInApi';
import type { AppErrorCode } from '@/types';

type RequestResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: AppErrorCode; message: string; retryable: boolean } };

export type ScheduleRequestSchedule = {
  title: string;
  room: string;
  labId: string | null;
  timeZone: string;
  startsAt: string;
  endsAt: string;
};

export type ScheduleChangeRequest = {
  id: string;
  sessionId: string;
  classId: string;
  assistantId: string;
  sessionTitle: string;
  className: string;
  classCode: string;
  assistantName: string;
  baseSchedule: ScheduleRequestSchedule | null;
  proposedSchedule: ScheduleRequestSchedule | null;
  createdAt: string | null;
};

export type SessionScheduleRequestStatus = {
  requestId: string;
  status: 'pending' | 'approved' | 'rejected';
  stale: boolean;
};

function readApiEnvelope(value: unknown): unknown {
  if (!value || typeof value !== 'object' || !('ok' in value) || value.ok !== true || !('data' in value)) return undefined;
  return value.data;
}

function failure(code: AppErrorCode, message: string): RequestResult<never> {
  return { ok: false, error: { code, message, retryable: code === 'NETWORK_ERROR' || code === 'SERVICE_UNAVAILABLE' } };
}

export async function getSessionScheduleRequestStatus(sessionId: string): Promise<RequestResult<SessionScheduleRequestStatus | null>> {
  const user = getFirebaseAuth().currentUser;
  if (!user) return failure('UNAUTHENTICATED', 'Sesi login tidak tersedia.');
  const result = await requestLabCheckInApi(`/api/v1/sessions/${encodeURIComponent(sessionId)}/schedule`, {
    method: 'GET', successStatus: 200, user,
  });
  if (!result.ok) return failure(result.error.code, 'Status permintaan jadwal belum dapat dimuat.');
  const data = readApiEnvelope(result.data);
  if (data === null) return { ok: true, data: null };
  if (!data || typeof data !== 'object' || !('requestId' in data) || typeof data.requestId !== 'string'
    || !('status' in data) || (data.status !== 'pending' && data.status !== 'approved' && data.status !== 'rejected')
    || !('stale' in data) || typeof data.stale !== 'boolean') {
    return failure('SERVICE_UNAVAILABLE', 'Status permintaan jadwal belum dapat dipastikan.');
  }
  return { ok: true, data: { requestId: data.requestId, status: data.status, stale: data.stale } };
}

export async function listPendingScheduleChangeRequests(): Promise<RequestResult<ScheduleChangeRequest[]>> {
  const user = getFirebaseAuth().currentUser;
  if (!user) return failure('UNAUTHENTICATED', 'Sesi login tidak tersedia.');
  const result = await requestLabCheckInApi('/api/v1/sessions/schedule-requests', {
    method: 'GET', successStatus: 200, user,
  });
  if (!result.ok) return { ok: false, error: { code: result.error.code, message: result.error.message ?? 'Permintaan gagal.', retryable: result.error.retryable } };
  const data = readApiEnvelope(result.data);
  if (!Array.isArray(data)) return failure('SERVICE_UNAVAILABLE', 'Respons daftar permintaan jadwal tidak valid.');
  const requests = data.filter((item): item is ScheduleChangeRequest => {
    if (!item || typeof item !== 'object') return false;
    const row = item as Partial<ScheduleChangeRequest>;
    return typeof row.id === 'string' && typeof row.sessionId === 'string' &&
      typeof row.classId === 'string' && typeof row.proposedSchedule?.startsAt === 'string' &&
      typeof row.proposedSchedule.endsAt === 'string';
  });
  return { ok: true, data: requests };
}

export async function decideScheduleChangeRequest(
  requestId: string,
  decision: 'approved' | 'rejected',
): Promise<RequestResult<void>> {
  const user = getFirebaseAuth().currentUser;
  if (!user) return failure('UNAUTHENTICATED', 'Sesi login tidak tersedia.');
  const result = await requestLabCheckInApi(
    `/api/v1/sessions/schedule-requests/${encodeURIComponent(requestId)}/decision`,
    { method: 'POST', body: { decision }, successStatus: 200, user },
  );
  if (!result.ok) return { ok: false, error: { code: result.error.code, message: result.error.message ?? 'Permintaan gagal.', retryable: result.error.retryable } };
  const data = readApiEnvelope(result.data);
  if (!data || typeof data !== 'object' || !('requestId' in data) || data.requestId !== requestId ||
    !('status' in data) || data.status !== decision) {
    return failure('SERVICE_UNAVAILABLE', 'Hasil persetujuan jadwal belum dapat dipastikan. Muat ulang daftar permintaan.');
  }
  return { ok: true, data: undefined };
}
