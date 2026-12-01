import { FirebaseError } from 'firebase/app';
import type { User as FirebaseUser } from 'firebase/auth';
import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';

import { getFirebaseAuth, getFirebaseFirestore } from '@/lib/firebase/client';
import { getConfirmedDocument } from '@/lib/firebase/serverRead';
import type { Result, User } from '@/types';

import { validateProfile, type RegistrationProfileInput } from './validation';

export type ProfileStatus = 'student' | 'assistantPending' | 'assistant' | 'coordinator';
export type ProfileNotice = 'profileMissing' | 'profileIncomplete' | 'assistantPending';

interface ProfileAccount {
  uid: string;
  email: string;
  profileExists: boolean;
  profileStatus: ProfileStatus | null;
  applicationUser: User | null;
}

function readProfileStatus(data: Record<string, unknown>, uid: string, email: string): ProfileStatus | null {
  const { uid: profileUid, email: profileEmail, name, studentNumber, role, requestedRole } = data;
  if (profileUid !== uid || typeof profileEmail !== 'string'
    || profileEmail.trim().toLowerCase() !== email.toLowerCase()
    || typeof name !== 'string' || !name.trim()) return null;

  if (role === 'coordinator') {
    return 'coordinator';
  }
  if (role === 'student' && requestedRole === 'student' && typeof studentNumber === 'string' && studentNumber.trim()) {
    return 'student';
  }
  if (role === 'student' && requestedRole === 'assistant') return 'assistantPending';
  if (role === 'assistant' && requestedRole === 'assistant') return 'assistant';
  return null;
}

function toProfileAccount(uid: string, email: string, data: Record<string, unknown> | undefined): ProfileAccount {
  const profileStatus = data ? readProfileStatus(data, uid, email) : null;
  const name = data?.name;
  const studentNumber = data?.studentNumber;
  const applicationUser: User | null =
    profileStatus && profileStatus !== 'assistantPending' && typeof name === 'string'
      ? {
          id: uid,
          name,
          role: profileStatus,
          ...(typeof studentNumber === 'string' && studentNumber.trim() ? { studentNumber } : {}),
        }
      : null;

  return { uid, email, profileExists: data !== undefined, profileStatus, applicationUser };
}

export function getProfileNotice(account: ProfileAccount): ProfileNotice {
  if (account.profileStatus === 'assistantPending') return 'assistantPending';
  return account.profileExists ? 'profileIncomplete' : 'profileMissing';
}

export async function getActiveProfileAccount(expectedUid?: string): Promise<Result<ProfileAccount>> {
  try {
    const auth = getFirebaseAuth();
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user?.email || (expectedUid !== undefined && user.uid !== expectedUid)) {
      return { ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } };
    }

    const profile = await getConfirmedDocument(doc(getFirebaseFirestore(), 'users', user.uid));
    if (auth.currentUser !== user) {
      return { ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } };
    }

    return { ok: true, data: toProfileAccount(user.uid, user.email, profile.data()) };
  } catch (error) {
    return profileFailure(error);
  }
}

export function subscribeActiveProfileAccount(
  user: FirebaseUser,
  onResult: (result: Result<ProfileAccount>) => void,
): () => void {
  const auth = getFirebaseAuth();
  const { uid, email } = user;
  if (!email) {
    onResult({ ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } });
    return () => {};
  }

  return onSnapshot(
    doc(getFirebaseFirestore(), 'users', uid),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (auth.currentUser !== user || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      onResult({ ok: true, data: toProfileAccount(uid, email, snapshot.data()) });
    },
    (error) => {
      if (auth.currentUser === user) onResult(profileFailure(error));
    },
  );
}

export async function saveRegistrationProfile(
  expectedUid: string,
  input: RegistrationProfileInput,
): Promise<Result<ProfileStatus>> {
  if (validateProfile(input)) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', retryable: false } };
  }
  const { requestedRole } = input;
  const name = input.name.trim();
  const studentNumber = input.studentNumber.trim();

  try {
    const auth = getFirebaseAuth();
    const user = auth.currentUser;
    if (!user?.email || user.uid !== expectedUid) {
      return { ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } };
    }

    const { uid, email } = user;
    const db = getFirebaseFirestore();
    const profile = doc(db, 'users', uid);
    return await runTransaction<Result<ProfileStatus>>(db, async (transaction) => {
      const snapshot = await transaction.get(profile);
      if (auth.currentUser?.uid !== uid) {
        return { ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } };
      }
      const existing = snapshot.data();
      if (existing) {
        const status = readProfileStatus(existing, uid, email);
        return status
          ? { ok: true, data: status }
          : { ok: false, error: { code: 'PROFILE_INCOMPLETE', retryable: false } };
      }

      transaction.set(profile, {
        uid,
        email,
        name,
        studentNumber,
        role: 'student',
        requestedRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ok: true, data: requestedRole === 'assistant' ? 'assistantPending' : 'student' };
    });
  } catch (error) {
    return profileFailure(error);
  }
}

function profileFailure(error: unknown): Extract<Result<never>, { ok: false }> {
  const code = error instanceof FirebaseError ? error.code : undefined;
  switch (code) {
    case 'unauthenticated':
      return { ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } };
    case 'permission-denied':
      return { ok: false, error: { code: 'FORBIDDEN', retryable: false } };
    case 'unavailable':
    case 'deadline-exceeded':
      return { ok: false, error: { code: 'NETWORK_ERROR', retryable: true } };
    default:
      return { ok: false, error: { code: 'SERVICE_UNAVAILABLE', retryable: true } };
  }
}
