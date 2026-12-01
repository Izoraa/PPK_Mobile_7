import type { User } from 'firebase/auth';

import { getFirebaseAuth } from '@/lib/firebase/client';
import type { AppErrorCode, Result } from '@/types';

import type { LeaveSubmissionRef } from './leaveService';

const CLASSIFICATION_TIMEOUT_MS = 20_000;
const INITIAL_RETRY_DELAY_MS = 2_000;

export type ClassificationStatus =
  | 'pending'
  | 'processing'
  | 'succeeded'
  | 'failed';

type ClassificationOutput = {
  aiStatus: ClassificationStatus;
  category?: string;
};

function mapHttpError(status: number): {
  code: AppErrorCode;
  retryable: boolean;
} {
  switch (status) {
    case 400:
      return { code: 'VALIDATION_ERROR', retryable: false };
    case 401:
      return { code: 'UNAUTHENTICATED', retryable: false };
    case 403:
      return { code: 'FORBIDDEN', retryable: false };
    case 404:
      return { code: 'NOT_FOUND', retryable: false };
    case 409:
    case 429:
      return { code: 'CONFLICT', retryable: false };
    default:
      return { code: 'AI_UNAVAILABLE', retryable: true };
  }
}

export async function requestClassification(
  input: LeaveSubmissionRef,
  expectedUser?: User,
): Promise<Result<ClassificationOutput>> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unauthenticated = { ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } } as const;
  const timedOut = { ok: false, error: { code: 'AI_TIMEOUT', retryable: true } } as const;

  try {
    const auth = getFirebaseAuth();
    const user = auth.currentUser;

    if (!user || (expectedUser && user !== expectedUser)) return unauthenticated;

    const baseUrl = process.env.EXPO_PUBLIC_LEAVE_AI_API_URL?.trim();

    if (!baseUrl) {
      return {
        ok: false,
        error: { code: 'SERVICE_UNAVAILABLE', retryable: false },
      };
    }

    const timeout = new Promise<Result<ClassificationOutput>>((resolve) => {
      timer = setTimeout(() => {
        resolve(timedOut);
        controller.abort();
      }, CLASSIFICATION_TIMEOUT_MS);
    });

    async function send(user: User, endpoint: string): Promise<Result<ClassificationOutput>> {
      const idToken = await user.getIdToken();
      if (controller.signal.aborted) return timedOut;
      if (auth.currentUser !== user) return unauthenticated;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ sessionId: input.sessionId, studentId: input.studentId }),
        signal: controller.signal,
      });
      const body: unknown = await response.json().catch(() => null);
      if (auth.currentUser !== user) return unauthenticated;
      if (!response.ok) return { ok: false, error: mapHttpError(response.status) };

      const aiStatus = body && typeof body === 'object' && 'aiStatus' in body ? body.aiStatus : null;
      if (aiStatus !== 'pending' && aiStatus !== 'processing' && aiStatus !== 'succeeded' && aiStatus !== 'failed') {
        return { ok: false, error: { code: 'SERVICE_UNAVAILABLE', retryable: true } };
      }
      const category = body && typeof body === 'object' && 'category' in body && typeof body.category === 'string'
        ? body.category : undefined;
      return { ok: true, data: { aiStatus, category } };
    }

    return await Promise.race([send(user, `${baseUrl.replace(/\/+$/, '')}/classify-leave`), timeout]);
  } catch {
    if (controller.signal.aborted) return timedOut;
    return {
      ok: false,
      error: { code: 'NETWORK_ERROR', retryable: true },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function requestInitialClassification(input: LeaveSubmissionRef, user: User): Promise<void> {
  const result = await requestClassification(input, user);
  if (result.ok || !result.error.retryable) return;

  await new Promise<void>((resolve) => setTimeout(resolve, INITIAL_RETRY_DELAY_MS));
  await requestClassification(input, user);
}
