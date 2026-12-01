import AsyncStorage from '@react-native-async-storage/async-storage';
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';
import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type Unsubscribe
} from 'firebase/firestore';

import { getFirebaseAuth, getFirebaseFirestore } from '@/lib/firebase/client';
import { requestLabCheckInApi } from '@/lib/labCheckInApi';
import { getErrorMessage, mapFirestoreReadError } from '@/utils/errors';
import { timestampToDate } from '@/utils/format';
import type {
  ClassDoc,
  CreateClassInput,
  CreateSessionInput,
  MembershipDoc,
  Result,
  SessionDoc,
  StudentUserItem,
  UpdateClassInput,
  UpdateSessionInput,
  UpsertMembershipInput,
} from './types';

// Helper to map Firestore class doc
function toClassDoc(id: string, data: Record<string, any>): ClassDoc {
  return {
    id,
    name: data.name ?? '',
    code: data.code ?? '',
    course: data.course ?? '',
    timeZone: data.timeZone ?? 'Asia/Jakarta',
    assistantId: data.assistantId ?? '',
    isArchived: Boolean(data.isArchived),
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

// Helper to map Firestore membership doc
function toMembershipDoc(id: string, data: Record<string, any>): MembershipDoc {
  return {
    id,
    classId: data.classId ?? '',
    studentId: data.studentId ?? '',
    assistantId: data.assistantId ?? '',
    studentName: data.studentName ?? '',
    studentNumber: data.studentNumber ?? '',
    isActive: data.isActive ?? true,
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

function toSessionTimestamp(value: unknown): Timestamp | null {
  if (value instanceof Timestamp) return value;
  const date = timestampToDate(value);
  if (!date) return null;
  try {
    return Timestamp.fromDate(date);
  } catch {
    return null;
  }
}

export function toSessionDoc(id: string, data: DocumentData): SessionDoc {
  return {
    id,
    classId: data.classId ?? '',
    assistantId: data.assistantId ?? '',
    title: data.title ?? '',
    room: data.room ?? '',
    ...(typeof data.labId === 'string' && data.labId.trim() === data.labId && data.labId
      ? { labId: data.labId }
      : {}),
    startsAt: toSessionTimestamp(data.startsAt),
    endsAt: toSessionTimestamp(data.endsAt),
    timeZone: data.timeZone ?? 'Asia/Jakarta',
    status: data.status ?? 'not_open',
    isArchived: Boolean(data.isArchived),
    openedAt: toSessionTimestamp(data.openedAt),
    closedAt: toSessionTimestamp(data.closedAt),
    createdAt: toSessionTimestamp(data.createdAt),
    updatedAt: toSessionTimestamp(data.updatedAt),
  };
}

// -------------------------------------------------------------
// S2-SRS-11, S2-SRS-12, S2-SRS-13, S2-SRS-14: CLASS OPERATIONS
// -------------------------------------------------------------

export async function createClass(input: CreateClassInput): Promise<Result<{ classId: string }>> {
  const auth = getFirebaseAuth();
  const db = getFirebaseFirestore();
  const user = auth.currentUser;

  if (!user) {
    return { ok: false, error: { code: 'UNAUTHENTICATED', message: 'User belum terautentikasi.', retryable: false } };
  }

  const name = input.name.trim();
  const code = input.code.trim();
  const course = input.course.trim();
  const timeZone = (input.timeZone ?? 'Asia/Jakarta').trim();

  if (!name || !code || !course) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Semua field kelas wajib diisi.', retryable: false } };
  }

  try {
    const docRef = await addDoc(collection(db, 'classes'), {
      name,
      code,
      course,
      timeZone,
      assistantId: user.uid,
      isArchived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { ok: true, data: { classId: docRef.id } };
  } catch (err: any) {
    return { ok: false, error: { code: 'NETWORK_ERROR', message: err.message, retryable: true } };
  }
}

export async function updateClass(classId: string, input: UpdateClassInput): Promise<Result<void>> {
  const auth = getFirebaseAuth();
  const db = getFirebaseFirestore();
  const user = auth.currentUser;

  if (!user) {
    return { ok: false, error: { code: 'UNAUTHENTICATED', message: 'User belum terautentikasi.', retryable: false } };
  }

  try {
    const classRef = doc(db, 'classes', classId);
    const snap = await getDoc(classRef);

    if (!snap.exists()) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Kelas tidak ditemukan.', retryable: false } };
    }

    const current = snap.data();
    if (current.assistantId !== user.uid) {
      return { ok: false, error: { code: 'FORBIDDEN', message: 'Anda bukan pemilik kelas ini.', retryable: false } };
    }

    if (current.isArchived) {
      return { ok: false, error: { code: 'CLASS_ARCHIVED', message: 'Kelas sudah diarsipkan.', retryable: false } };
    }

    const updates: Record<string, any> = { updatedAt: serverTimestamp() };
    if (input.name !== undefined) updates.name = input.name.trim();
    if (input.code !== undefined) updates.code = input.code.trim();
    if (input.course !== undefined) updates.course = input.course.trim();
    if (input.timeZone !== undefined) updates.timeZone = input.timeZone.trim();

    await updateDoc(classRef, updates);
    return { ok: true, data: undefined };
  } catch (err: any) {
    return { ok: false, error: { code: 'NETWORK_ERROR', message: err.message, retryable: true } };
  }
}

export async function archiveClass(classId: string): Promise<Result<void>> {
  const auth = getFirebaseAuth();
  const db = getFirebaseFirestore();
  const user = auth.currentUser;

  if (!user) {
    return { ok: false, error: { code: 'UNAUTHENTICATED', message: 'User belum terautentikasi.', retryable: false } };
  }

  try {
    const classRef = doc(db, 'classes', classId);
    const snap = await getDoc(classRef);

    if (!snap.exists()) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Kelas tidak ditemukan.', retryable: false } };
    }

    const current = snap.data();
    if (current.assistantId !== user.uid) {
      return { ok: false, error: { code: 'FORBIDDEN', message: 'Anda bukan pemilik kelas ini.', retryable: false } };
    }

    if (current.isArchived) {
      return { ok: true, data: undefined };
    }

    await updateDoc(classRef, {
      isArchived: true,
      updatedAt: serverTimestamp(),
    });

    return { ok: true, data: undefined };
  } catch (err: any) {
    return { ok: false, error: { code: 'NETWORK_ERROR', message: err.message, retryable: true } };
  }
}

export function subscribeClasses(
  scope: { assistantId?: string; studentId?: string; includeArchived?: boolean },
  onChange: (classes: ClassDoc[]) => void,
  onError?: (err: Error) => void,
  onMetadata?: (metadata: { fromCache: boolean; hasPendingWrites: boolean }) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const classesRef = collection(db, 'classes');

  if (scope.assistantId) {
    const constraints: any[] = [where('assistantId', '==', scope.assistantId)];
    if (!scope.includeArchived) {
      constraints.push(where('isArchived', '==', false));
    }
    const q = query(classesRef, ...constraints);

    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const list = snapshot.docs.map((docSnap) => toClassDoc(docSnap.id, docSnap.data()));
        onChange(list);
        onMetadata?.({
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites
            || snapshot.docs.some((document) => document.metadata.hasPendingWrites),
        });
      },
      (err) => {
        if (onError) onError(err);
      }
    );
  }

  if (scope.studentId) {
    // For students: first observe memberships where studentId == scope.studentId
    const memQuery = query(
      collection(db, 'memberships'),
      where('studentId', '==', scope.studentId),
      where('isActive', '==', true)
    );

    return onSnapshot(
      memQuery,
      { includeMetadataChanges: true },
      async (memSnap) => {
        const rawClassIds = memSnap.docs.map((d) => d.data().classId).filter(Boolean);
        const classIds = Array.from(new Set(rawClassIds));
        if (classIds.length === 0) {
          onChange([]);
          onMetadata?.({
            fromCache: memSnap.metadata.fromCache,
            hasPendingWrites: memSnap.metadata.hasPendingWrites
              || memSnap.docs.some((document) => document.metadata.hasPendingWrites),
          });
          return;
        }

        // Fetch the corresponding classes
        try {
          const classDocs: ClassDoc[] = [];
          let classDocsFromCache = false;
          let classDocsHavePendingWrites = false;
          for (const cid of classIds) {
            const cSnap = await getDoc(doc(db, 'classes', cid));
            classDocsFromCache ||= cSnap.metadata.fromCache;
            classDocsHavePendingWrites ||= cSnap.metadata.hasPendingWrites;
            if (cSnap.exists()) {
              const cData = cSnap.data();
              if (scope.includeArchived || !cData.isArchived) {
                classDocs.push(toClassDoc(cSnap.id, cData));
              }
            }
          }
          const uniqueClassDocs = Array.from(new Map(classDocs.map((c) => [c.id, c])).values());
          onChange(uniqueClassDocs);
          onMetadata?.({
            fromCache: memSnap.metadata.fromCache || classDocsFromCache,
            hasPendingWrites: memSnap.metadata.hasPendingWrites
              || memSnap.docs.some((document) => document.metadata.hasPendingWrites)
              || classDocsHavePendingWrites,
          });
        } catch (e: any) {
          if (onError) onError(e);
        }
      },
      (err) => {
        if (onError) onError(err);
      }
    );
  }

  // Fallback: empty listener
  onChange([]);
  return () => { };
}

// -------------------------------------------------------------
// S2-SRS-15: MEMBERSHIP OPERATIONS
// -------------------------------------------------------------

export async function upsertMembership(input: UpsertMembershipInput): Promise<Result<{ membershipId: string }>> {
  const auth = getFirebaseAuth();
  const db = getFirebaseFirestore();
  const user = auth.currentUser;

  if (!user) {
    return { ok: false, error: { code: 'UNAUTHENTICATED', message: 'User belum terautentikasi.', retryable: false } };
  }

  const classId = input.classId.trim();
  const studentId = input.studentId.trim();
  const isActive = input.isActive ?? true;

  if (!classId || !studentId) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Class ID dan Student UID wajib diisi.', retryable: false } };
  }

  try {
    // 1. Verify class existence and assistant ownership
    const classSnap = await getDoc(doc(db, 'classes', classId));
    if (!classSnap.exists()) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Kelas tidak ditemukan.', retryable: false } };
    }
    const classData = classSnap.data();
    if (classData.assistantId !== user.uid) {
      return { ok: false, error: { code: 'FORBIDDEN', message: 'Hanya pemilik kelas yang dapat mengelola peserta.', retryable: false } };
    }
    if (classData.isArchived) {
      return { ok: false, error: { code: 'CLASS_ARCHIVED', message: 'Kelas sudah diarsipkan.', retryable: false } };
    }

    // 2. Verify target student exists and has 'student' role
    const studentUserSnap = await getDoc(doc(db, 'users', studentId));
    if (!studentUserSnap.exists()) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Pengguna dengan UID ini tidak ditemukan.', retryable: false } };
    }
    const studentUserData = studentUserSnap.data();
    if (studentUserData.role !== 'student') {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'UID yang ditambahkan bukan praktikan.', retryable: false } };
    }

    // 3. Document ID pattern: `${classId}_${studentId}`
    const membershipId = `${classId}_${studentId}`;
    const memRef = doc(db, 'memberships', membershipId);
    const existingSnap = await getDoc(memRef);

    if (existingSnap.exists()) {
      await updateDoc(memRef, {
        isActive,
        studentName: studentUserData.name ?? '',
        studentNumber: studentUserData.studentNumber ?? '',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(memRef, {
        classId,
        studentId,
        assistantId: classData.assistantId,
        studentName: studentUserData.name ?? '',
        studentNumber: studentUserData.studentNumber ?? '',
        isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return { ok: true, data: { membershipId } };
  } catch (err: any) {
    return { ok: false, error: { code: 'NETWORK_ERROR', message: err.message, retryable: true } };
  }
}

export function subscribeMembers(
  classId: string,
  onChange: (members: MembershipDoc[]) => void,
  onError?: (err: Error) => void,
  onMetadata?: (metadata: { fromCache: boolean; hasPendingWrites: boolean }) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const q = query(collection(db, 'memberships'), where('classId', '==', classId));

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list = snapshot.docs.map((docSnap) => toMembershipDoc(docSnap.id, docSnap.data()));
      onChange(list);
      onMetadata?.({
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites
          || snapshot.docs.some((document) => document.metadata.hasPendingWrites),
      });
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

// -------------------------------------------------------------
// S2-SRS-16, 17, 18, 19, 20: SESSION OPERATIONS
// -------------------------------------------------------------

type RoomOnlySessionInput = Omit<CreateSessionInput, 'labId'> & { room: string };
type CreateSessionResult = Result<{ sessionId: string }>;

const inFlightSessionCreates = new Map<string, Promise<CreateSessionResult>>();
const createSessionUnauthenticated: CreateSessionResult = {
  ok: false,
  error: { code: 'UNAUTHENTICATED', message: 'User belum terautentikasi.', retryable: false },
};

// Older room-label callers still receive the ownership error before being asked to select a lab.
async function rejectRoomOnlySession(classId: string, user: User): Promise<CreateSessionResult> {
  try {
    const course = await getDoc(doc(getFirebaseFirestore(), 'classes', classId));
    if (!course.exists()) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Kelas tidak ditemukan.', retryable: false } };
    }
    if (course.data().assistantId !== user.uid) {
      return { ok: false, error: { code: 'FORBIDDEN', message: 'Hanya pemilik kelas yang dapat membuat sesi.', retryable: false } };
    }
  } catch (error) {
    const mapped = mapFirestoreReadError(error instanceof Error ? error : new Error());
    return { ok: false, error: { ...mapped, message: getErrorMessage(mapped.code) } };
  }
  return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Pilih laboratorium yang aktif.', retryable: false } };
}

async function submitSessionCreation(
  user: User,
  requestKey: string,
  body: Record<string, string>,
  startTime: number,
): Promise<CreateSessionResult> {
  const pendingRequestId = await AsyncStorage.getItem(requestKey);
  if (!pendingRequestId && startTime < Date.now()) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Waktu mulai tidak boleh kurang dari waktu saat ini.', retryable: false },
    };
  }

  const requestId = pendingRequestId || randomUUID();
  if (!pendingRequestId) await AsyncStorage.setItem(requestKey, requestId);

  const result = await requestLabCheckInApi('/api/v1/sessions', {
    method: 'POST',
    body: { ...body, requestId },
    successStatus: 200,
    user,
  });
  const retryMessage = 'Pembuatan sesi belum dapat dikonfirmasi. Coba lagi dengan data yang sama.';
  if (!result.ok) {
    const { code, message, outcomeUnknown, retryable } = result.error;
    if (!pendingRequestId && !outcomeUnknown && !retryable && code !== 'UNAUTHENTICATED') {
      await AsyncStorage.removeItem(requestKey).catch(() => undefined);
    }
    return {
      ok: false,
      error: {
        code: outcomeUnknown ? 'SESSION_STATE_UNCONFIRMED' : code,
        message: outcomeUnknown ? retryMessage
          : code === 'LAB_UNAVAILABLE' ? getErrorMessage(code)
          : code === 'CONFLICT' ? 'Waktu laboratorium sudah terisi atau permintaan bertentangan. Periksa jadwal.'
          : message ?? getErrorMessage(code),
        retryable,
      },
    };
  }

  const response = result.data;
  if (
    response && typeof response === 'object' && 'ok' in response && response.ok === true &&
    'data' in response && response.data && typeof response.data === 'object' &&
    'sessionId' in response.data && typeof response.data.sessionId === 'string' && response.data.sessionId.trim()
  ) {
    await AsyncStorage.removeItem(requestKey).catch(() => undefined);
    return { ok: true, data: { sessionId: response.data.sessionId } };
  }

  return { ok: false, error: { code: 'SESSION_STATE_UNCONFIRMED', message: retryMessage, retryable: true } };
}

export async function createSession(input: CreateSessionInput | RoomOnlySessionInput): Promise<CreateSessionResult> {
  const auth = getFirebaseAuth();
  const user = auth.currentUser;

  if (!user) return createSessionUnauthenticated;

  const classId = input.classId.trim();
  const title = input.title.trim();
  const timeZone = (input.timeZone ?? 'Asia/Jakarta').trim();

  if (!classId || !title || !timeZone) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Judul, kelas, dan zona waktu wajib diisi.', retryable: false } };
  }
  if (!('labId' in input)) return rejectRoomOnlySession(classId, user);
  const labId = input.labId.trim();
  if (!labId) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Pilih laboratorium yang aktif.', retryable: false } };
  }

  const startTime = input.startsAt.getTime();
  const endTime = input.endsAt.getTime();
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Format tanggal atau jam tidak valid.', retryable: false } };
  }
  if (endTime <= startTime) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Waktu selesai harus sesudah waktu mulai.', retryable: false } };
  }

  try {
    const body = {
      classId,
      labId,
      title,
      timeZone,
      startsAt: new Date(startTime).toISOString(),
      endsAt: new Date(endTime).toISOString(),
    };
    // Persist the request ID before dispatch. The key contains no raw form values.
    const fingerprint = await digestStringAsync(CryptoDigestAlgorithm.SHA256, JSON.stringify([user.uid, body]));
    if (auth.currentUser !== user) return createSessionUnauthenticated;
    const requestKey = `@labcheckin/session-create/v1/${fingerprint}`;
    let request = inFlightSessionCreates.get(requestKey);
    if (!request) {
      request = submitSessionCreation(user, requestKey, body, startTime)
        .finally(() => { inFlightSessionCreates.delete(requestKey); });
      inFlightSessionCreates.set(requestKey, request);
    }
    const result = await request;
    return auth.currentUser === user ? result : createSessionUnauthenticated;
  } catch {
    return {
      ok: false,
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Permintaan pembuatan sesi belum dapat disiapkan. Coba lagi.', retryable: true },
    };
  }
}

const SESSION_RECONCILE_TIMEOUT_MS = 5_000;

function waitForSessionMutation(
  sessionId: string,
  user: User,
  matches: (session: DocumentData) => boolean,
): Promise<boolean> {
  const auth = getFirebaseAuth();
  return new Promise((resolve) => {
    const timer = setTimeout(() => finish(false), SESSION_RECONCILE_TIMEOUT_MS);
    let unsubscribe: Unsubscribe | undefined;

    function finish(applied: boolean) {
      clearTimeout(timer);
      unsubscribe?.();
      resolve(applied);
    }

    try {
      unsubscribe = onSnapshot(
        doc(getFirebaseFirestore(), 'sessions', sessionId),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (auth.currentUser !== user) {
            finish(false);
            return;
          }
          if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
          const session = snapshot.data();
          if (session?.assistantId === user.uid && matches(session)) finish(true);
        },
        () => finish(false),
      );
    } catch {
      finish(false);
    }
  });
}

async function requestSessionMutation(
  sessionId: string,
  user: User,
  action: 'open' | 'schedule',
  body: Record<string, string>,
  matches: (session: DocumentData) => boolean,
): Promise<Result<void>> {
  const result = await requestLabCheckInApi(`/api/v1/sessions/${encodeURIComponent(sessionId)}/${action}`, {
    method: action === 'open' ? 'POST' : 'PATCH',
    body,
    successStatus: 200,
    user,
  });
  if (!result.ok && !result.error.outcomeUnknown) {
    if (result.error.code === 'LAB_UNAVAILABLE') {
      return { ok: false, error: { ...result.error, message: getErrorMessage('LAB_UNAVAILABLE') } };
    }
    return result;
  }

  const response = result.ok ? result.data : null;
  if (
    response && typeof response === 'object' && 'ok' in response && response.ok === true &&
    'data' in response && response.data && typeof response.data === 'object' &&
    'sessionId' in response.data && response.data.sessionId === sessionId &&
    'status' in response.data && response.data.status === (action === 'open' ? 'open' : 'not_open')
  ) {
    return { ok: true, data: undefined };
  }

  // A timed-out request can still commit. Replaying a schedule could overwrite a later edit.
  const applied = await waitForSessionMutation(sessionId, user, matches);
  if (getFirebaseAuth().currentUser !== user) {
    return { ok: false, error: { code: 'UNAUTHENTICATED', message: 'User belum terautentikasi.', retryable: false } };
  }
  if (applied) return { ok: true, data: undefined };

  return {
    ok: false,
    error: {
      code: 'SESSION_STATE_UNCONFIRMED',
      message: action === 'open'
        ? 'Status pembukaan sesi belum dapat dipastikan. Periksa status sesi sebelum mencoba lagi.'
        : 'Perubahan jadwal belum dapat dipastikan. Kembali lalu buka lagi halaman ini untuk memeriksa jadwal terbaru.',
      retryable: false,
    },
  };
}

export async function updateSession(sessionId: string, input: UpdateSessionInput): Promise<Result<void>> {
  const user = getFirebaseAuth().currentUser;
  if (!user) {
    return { ok: false, error: { code: 'UNAUTHENTICATED', message: 'User belum terautentikasi.', retryable: false } };
  }

  if ([input.startsAt, input.endsAt].some((date) => date !== undefined && !Number.isFinite(date.getTime()))) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Format tanggal atau jam tidak valid.', retryable: false } };
  }

  const patch: Partial<Record<keyof UpdateSessionInput, string>> = {};
  if (input.title !== undefined) patch.title = input.title.trim();
  if (input.labId !== undefined) patch.labId = input.labId.trim();
  if (input.timeZone !== undefined) patch.timeZone = input.timeZone.trim();
  if (input.startsAt !== undefined) patch.startsAt = input.startsAt.toISOString();
  if (input.endsAt !== undefined) patch.endsAt = input.endsAt.toISOString();

  const fields = Object.entries(patch);
  if (fields.length === 0) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Isi setidaknya satu field jadwal.', retryable: false } };
  }

  return requestSessionMutation(sessionId, user, 'schedule', patch, (session) =>
    session.isArchived === false && fields.every(([field, expected]) => {
      const actual: unknown = session[field];
      if (field === 'startsAt' || field === 'endsAt') {
        return actual instanceof Timestamp && actual.toMillis() === Date.parse(expected);
      }
      return actual === expected;
    }),
  );
}

export async function archiveSession(sessionId: string): Promise<Result<void>> {
  const auth = getFirebaseAuth();
  const db = getFirebaseFirestore();
  const user = auth.currentUser;

  if (!user) {
    return { ok: false, error: { code: 'UNAUTHENTICATED', message: 'User belum terautentikasi.', retryable: false } };
  }

  try {
    const sessionRef = doc(db, 'sessions', sessionId);
    const snap = await getDoc(sessionRef);

    if (!snap.exists()) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Sesi tidak ditemukan.', retryable: false } };
    }

    const current = snap.data();
    const course = typeof current.classId === 'string' && current.classId
      ? await getDoc(doc(db, 'classes', current.classId))
      : null;
    if (!course?.exists() || course.data().assistantId !== user.uid) {
      return { ok: false, error: { code: 'FORBIDDEN', message: 'Hanya Asprak yang ditugaskan pada kelas ini yang dapat mengarsipkan sesi.', retryable: false } };
    }

    if (current.isArchived || current.status !== 'not_open') {
      return { ok: false, error: { code: 'CONFLICT', message: 'Hanya sesi aktif yang belum dibuka yang dapat diarsipkan.', retryable: false } };
    }
    if (course.data().isArchived !== false) {
      return { ok: false, error: { code: 'CLASS_ARCHIVED', message: 'Kelas sudah diarsipkan.', retryable: false } };
    }
    if (auth.currentUser !== user) {
      return { ok: false, error: { code: 'UNAUTHENTICATED', message: getErrorMessage('UNAUTHENTICATED'), retryable: false } };
    }

    await updateDoc(sessionRef, {
      isArchived: true,
      updatedAt: serverTimestamp(),
    });

    return { ok: true, data: undefined };
  } catch (error) {
    const mapped = mapFirestoreReadError(error instanceof Error ? error : new Error());
    return { ok: false, error: { ...mapped, message: getErrorMessage(mapped.code) } };
  }
}

export async function openSession(sessionId: string): Promise<Result<void>> {
  const user = getFirebaseAuth().currentUser;
  if (!user) {
    return { ok: false, error: { code: 'UNAUTHENTICATED', message: 'User belum terautentikasi.', retryable: false } };
  }

  return requestSessionMutation(sessionId, user, 'open', {}, (session) =>
    (session.status === 'open' || session.status === 'closed') && session.openedAt instanceof Timestamp,
  );
}

export async function closeSession(sessionId: string): Promise<Result<void>> {
  const auth = getFirebaseAuth();
  const db = getFirebaseFirestore();
  const user = auth.currentUser;

  if (!user) {
    return { ok: false, error: { code: 'UNAUTHENTICATED', message: 'User belum terautentikasi.', retryable: false } };
  }

  try {
    const sessionRef = doc(db, 'sessions', sessionId);

    return await runTransaction<Result<void>>(db, async (txn) => {
      const snap = await txn.get(sessionRef);
      if (!snap.exists()) {
        return { ok: false, error: { code: 'NOT_FOUND', message: 'Sesi tidak ditemukan.', retryable: false } };
      }

      const data = snap.data();
      const course = typeof data.classId === 'string' && data.classId
        ? await txn.get(doc(db, 'classes', data.classId))
        : null;
      if (!course?.exists() || course.data().assistantId !== user.uid) {
        return { ok: false, error: { code: 'FORBIDDEN', message: 'Hanya Asprak yang ditugaskan pada kelas ini yang dapat menutup sesi.', retryable: false } };
      }

      if (data.isArchived) {
        return { ok: false, error: { code: 'SESSION_ARCHIVED', message: 'Sesi sudah diarsipkan.', retryable: false } };
      }

      if (data.status !== 'open') {
        return { ok: false, error: { code: 'CONFLICT', message: 'Sesi harus berstatus terbuka untuk dapat ditutup.', retryable: false } };
      }
      if (auth.currentUser !== user) {
        return { ok: false, error: { code: 'UNAUTHENTICATED', message: getErrorMessage('UNAUTHENTICATED'), retryable: false } };
      }

      txn.update(sessionRef, {
        status: 'closed',
        closedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ok: true, data: undefined };
    });
  } catch (error) {
    const mapped = mapFirestoreReadError(error instanceof Error ? error : new Error());
    return { ok: false, error: { ...mapped, message: getErrorMessage(mapped.code) } };
  }
}

export function subscribeSessions(
  classId: string,
  onChange: (sessions: SessionDoc[]) => void,
  onError?: (err: Error) => void,
  onMetadata?: (metadata: { fromCache: boolean; hasPendingWrites: boolean }) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const q = query(
    collection(db, 'sessions'),
    where('classId', '==', classId),
    where('isArchived', '==', false)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list = snapshot.docs.map((docSnap) => toSessionDoc(docSnap.id, docSnap.data()));
      onChange(list);
      onMetadata?.({
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites
          || snapshot.docs.some((document) => document.metadata.hasPendingWrites),
      });
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeSession(
  sessionId: string,
  onChange: (session: SessionDoc | null) => void,
  onError?: (err: Error) => void,
  onMetadata?: (metadata: { fromCache: boolean; hasPendingWrites: boolean }) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const sessionRef = doc(db, 'sessions', sessionId);

  return onSnapshot(
    sessionRef,
    { includeMetadataChanges: true },
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
      } else {
        onChange(toSessionDoc(snap.id, snap.data()));
      }
      onMetadata?.({
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function getStudentUsers(): Promise<Result<StudentUserItem[]>> {
  const auth = getFirebaseAuth();
  const db = getFirebaseFirestore();

  if (!auth.currentUser) {
    return {
      ok: false,
      error: { code: 'UNAUTHENTICATED', message: 'Sesi berakhir.', retryable: false },
    };
  }

  try {
    // Query hanya user dengan role student
    const q = query(
      collection(db, 'users'),
      where('role', '==', 'student')
    );
    const snapshot = await getDocs(q);

    const students: StudentUserItem[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      students.push({
        uid: docSnap.id,
        name: data.name || 'Tanpa Nama',
        studentNumber: data.studentNumber || '-',
        email: data.email || '',
      });
    });

    // Urutkan berdasarkan NIM atau Nama secara alfabetis
    students.sort((a, b) =>
      (a.studentNumber || '').localeCompare(b.studentNumber || '') ||
      a.name.localeCompare(b.name)
    );

    return { ok: true, data: students };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: 'NETWORK_ERROR', message: err.message, retryable: true },
    };
  }
}
