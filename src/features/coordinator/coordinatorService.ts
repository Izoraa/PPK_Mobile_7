import { requestLabCheckInApi } from '@/lib/labCheckInApi';
import {
  addDoc,
  collection,
  deleteField,
  doc,
  GeoPoint,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type FirestoreError,
  type Unsubscribe,
} from 'firebase/firestore';

import { getFirebaseAuth, getFirebaseFirestore } from '@/lib/firebase/client';
import { APP_TIME_ZONE } from '@/utils/timeZone';
import type { Result as PracticumResult, StudentUserItem } from '@/features/practicum';
import {
  isFineAmount,
  isGracePeriodMinutes,
  readAttendancePolicy,
} from '@/features/practicum/attendancePolicy';
import type {
  ActiveAssistantOption,
  AssistantUser,
  CoordinatorClassDoc,
  CoordinatorUserItem,
  CreateClassByCoordinatorInput,
  CreateLaboratoryInput,
  LaboratoryDoc,
  ServiceResult,
  ServiceResultError,
  UpdateClassByCoordinatorInput,
  UpdateLaboratoryInput,
} from './types';

function mapFirestoreFailure(error: unknown, fallbackMessage: string): ServiceResultError {
  const code = (error as FirestoreError | undefined)?.code;
  if (code === 'permission-denied') {
    return {
      code: 'FORBIDDEN',
      retryable: false,
      message: 'Akses ditolak oleh aturan keamanan Firestore. Pastikan akun Anda berstatus Aslab.',
    };
  }
  if (code === 'unauthenticated') {
    return {
      code: 'UNAUTHENTICATED',
      retryable: false,
      message: 'Sesi login tidak valid. Silakan masuk kembali.',
    };
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return {
      code: 'NETWORK_ERROR',
      retryable: true,
      message: 'Koneksi terganggu. Periksa internet lalu coba lagi.',
    };
  }
  return {
    code: 'SERVICE_UNAVAILABLE',
    retryable: true,
    message: fallbackMessage,
  };
}

function readCoordinates(rawGeoPoint: unknown): { latitude: number | null; longitude: number | null } {
  if (rawGeoPoint instanceof GeoPoint) {
    return { latitude: rawGeoPoint.latitude, longitude: rawGeoPoint.longitude };
  }
  if (
    rawGeoPoint &&
    typeof rawGeoPoint === 'object' &&
    'latitude' in rawGeoPoint &&
    'longitude' in rawGeoPoint &&
    typeof (rawGeoPoint as { latitude: unknown }).latitude === 'number' &&
    typeof (rawGeoPoint as { longitude: unknown }).longitude === 'number'
  ) {
    const point = rawGeoPoint as { latitude: number; longitude: number };
    return { latitude: point.latitude, longitude: point.longitude };
  }
  return { latitude: null, longitude: null };
}

function mapLaboratoryDoc(id: string, data: Record<string, unknown>): LaboratoryDoc {
  const { latitude, longitude } = readCoordinates(data.geoPoint);
  const radiusMeters =
    typeof data.radiusMeters === 'number' && Number.isFinite(data.radiusMeters)
      ? data.radiusMeters
      : null;

  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    capacity: typeof data.capacity === 'number' && Number.isFinite(data.capacity) ? data.capacity : undefined,
    description: typeof data.description === 'string' ? data.description : undefined,
    geotagId: typeof data.geotagId === 'string' ? data.geotagId : '',
    latitude,
    longitude,
    radiusMeters,
    isActive: typeof data.isActive === 'boolean' ? data.isActive : true,
    createdAt: (data.createdAt as LaboratoryDoc['createdAt']) ?? null,
    updatedAt: (data.updatedAt as LaboratoryDoc['updatedAt']) ?? null,
  };
}

function validateCoordinatesAndRadius(
  latitude: number,
  longitude: number,
  radiusMeters: number,
): string | null {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    return 'Latitude harus berupa angka antara -90 dan 90.';
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return 'Longitude harus berupa angka antara -180 dan 180.';
  }
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0) {
    return 'Radius presensi harus lebih dari 0 meter.';
  }
  return null;
}

// ============================================================================
// 1. MANAJEMEN RUANG / LABORATORIUM FISIK (S4-SRS-11, S4-SRS-20)
// ============================================================================

export function subscribeLaboratories(
  onChange: (labs: LaboratoryDoc[]) => void,
  onError?: (err: ServiceResultError) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const labRef = collection(db, 'laboratories');
  const q = query(labRef, orderBy('name', 'asc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapLaboratoryDoc(d.id, d.data()));
      onChange(list);
    },
    (err) => {
      console.error('Error subscribeLaboratories:', err);
      onError?.(mapFirestoreFailure(err, 'Gagal memuat daftar ruang laboratorium.'));
    },
  );
}

export async function createLaboratory(
  input: CreateLaboratoryInput,
): Promise<ServiceResult<{ labId: string }>> {
  const name = input.name.trim();
  const geotagId = input.geotagId.trim().toUpperCase();

  if (!name || name.length > 200) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', retryable: false, message: 'Nama ruang laboratorium wajib diisi dan maksimal 200 karakter.' },
    };
  }
  if (!geotagId || geotagId.length > 10) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        retryable: false,
        message: 'Kode geotag (1–10 karakter, mis. A/B/C/D) wajib diisi.',
      },
    };
  }

  const geoError = validateCoordinatesAndRadius(input.latitude, input.longitude, input.radiusMeters);
  if (geoError) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', retryable: false, message: geoError },
    };
  }

  if (input.capacity !== undefined && (!Number.isSafeInteger(Math.round(input.capacity)) || Math.round(input.capacity) <= 0)) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', retryable: false, message: 'Kapasitas mahasiswa harus lebih dari 0.' },
    };
  }

  try {
    const db = getFirebaseFirestore();
    const activeLabsSnap = await getDocs(
      query(collection(db, 'laboratories'), where('isActive', '==', true)),
    );
    const duplicateGeotag = activeLabsSnap.docs.some(
      (existing) => String(existing.data().geotagId ?? '').trim().toUpperCase() === geotagId,
    );
    if (duplicateGeotag) {
      return {
        ok: false,
        error: {
          code: 'CONFLICT',
          retryable: false,
          message: `Kode geotag "${geotagId}" sudah dipakai oleh laboratorium aktif lain.`,
        },
      };
    }

    const docRef = await addDoc(collection(db, 'laboratories'), {
      name,
      geotagId,
      geoPoint: new GeoPoint(input.latitude, input.longitude),
      radiusMeters: input.radiusMeters,
      ...(input.capacity !== undefined ? { capacity: Math.round(Number(input.capacity)) } : {}),
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { ok: true, data: { labId: docRef.id } };
  } catch (err) {
    console.error('Error createLaboratory:', err);
    return { ok: false, error: mapFirestoreFailure(err, 'Gagal menambahkan ruang laboratorium.') };
  }
}

export async function updateLaboratory(
  labId: string,
  input: UpdateLaboratoryInput,
): Promise<ServiceResult<void>> {
  const cleanId = labId.trim();
  if (!cleanId) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', retryable: false, message: 'ID laboratorium tidak valid.' },
    };
  }

  if (input.name !== undefined && (!input.name.trim() || input.name.trim().length > 200)) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', retryable: false, message: 'Nama laboratorium wajib diisi dan maksimal 200 karakter.' },
    };
  }

  if (input.geotagId !== undefined && (!input.geotagId.trim() || input.geotagId.trim().length > 10)) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', retryable: false, message: 'Kode geotag harus 1–10 karakter.' },
    };
  }

  const hasLat = input.latitude !== undefined;
  const hasLng = input.longitude !== undefined;
  if (hasLat !== hasLng) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', retryable: false, message: 'Latitude dan longitude harus diisi bersamaan.' },
    };
  }
  if (hasLat && hasLng) {
    const radiusToCheck = input.radiusMeters ?? 1;
    const geoError = validateCoordinatesAndRadius(input.latitude!, input.longitude!, radiusToCheck);
    if (geoError) {
      return {
        ok: false,
        error: { code: 'VALIDATION_ERROR', retryable: false, message: geoError },
      };
    }
  } else if (input.radiusMeters !== undefined && (!Number.isFinite(input.radiusMeters) || input.radiusMeters <= 0)) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', retryable: false, message: 'Radius presensi harus lebih dari 0 meter.' },
    };
  }

  if (input.capacity !== undefined && input.capacity !== null && (!Number.isSafeInteger(Math.round(input.capacity)) || Math.round(input.capacity) <= 0)) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', retryable: false, message: 'Kapasitas mahasiswa harus lebih dari 0.' },
    };
  }

  try {
    const db = getFirebaseFirestore();
    if (input.geotagId !== undefined) {
      const normalizedGeotag = input.geotagId.trim().toUpperCase();
      const activeLabsSnap = await getDocs(
        query(collection(db, 'laboratories'), where('isActive', '==', true)),
      );
      const duplicateGeotag = activeLabsSnap.docs.some(
        (existing) =>
          existing.id !== cleanId &&
          String(existing.data().geotagId ?? '').trim().toUpperCase() === normalizedGeotag,
      );
      if (duplicateGeotag && input.isActive !== false) {
        return {
          ok: false,
          error: {
            code: 'CONFLICT',
            retryable: false,
            message: `Kode geotag "${normalizedGeotag}" sudah dipakai oleh laboratorium aktif lain.`,
          },
        };
      }
    }

    const labRef = doc(db, 'laboratories', cleanId);
    const updateData: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (input.name !== undefined) updateData.name = input.name.trim();
    if (input.geotagId !== undefined) updateData.geotagId = input.geotagId.trim().toUpperCase();
    if (input.capacity === null) {
      updateData.capacity = deleteField();
    } else if (input.capacity !== undefined) {
      updateData.capacity = Math.round(Number(input.capacity));
    }
    if (input.description !== undefined) {
      const trimmedDesc = input.description.trim();
      updateData.description = trimmedDesc ? trimmedDesc : deleteField();
    }
    if (hasLat && hasLng) {
      updateData.geoPoint = new GeoPoint(input.latitude!, input.longitude!);
    }
    if (input.radiusMeters !== undefined) {
      updateData.radiusMeters = input.radiusMeters;
    }
    if (input.isActive !== undefined) updateData.isActive = input.isActive;

    await updateDoc(labRef, updateData);
    return { ok: true, data: undefined };
  } catch (err) {
    console.error('Error updateLaboratory:', err);
    return { ok: false, error: mapFirestoreFailure(err, 'Gagal menyimpan perubahan laboratorium.') };
  }
}

export async function toggleLaboratoryActive(
  labId: string,
  currentStatus: boolean,
): Promise<ServiceResult<void>> {
  return updateLaboratory(labId, { isActive: !currentStatus });
}

export async function deleteLaboratory(labId: string): Promise<ServiceResult<void>> {
  try {
    const user = getFirebaseAuth().currentUser;
    if (!user) return { ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } };
    const result = await requestLabCheckInApi(`/api/v1/laboratories/${encodeURIComponent(labId)}`, {
      method: 'DELETE',
      body: {},
      successStatus: 204,
      user,
    });
    return result.ok ? { ok: true, data: undefined } : result;
  } catch (err) {
    console.error('Error deleteLaboratory:', err);
    return { ok: false, error: mapFirestoreFailure(err, 'Gagal menghapus laboratorium.') };
  }
}

// ============================================================================
// 2. MANAJEMEN ASISTEN PRAKTIKUM (ACC / PERSETUJUAN) & PENGGUNA
// ============================================================================

export function subscribeAssistants(
  onChange: (assistants: AssistantUser[]) => void,
  onError?: (err: ServiceResultError) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const usersRef = collection(db, 'users');
  const q = query(usersRef, where('requestedRole', '==', 'assistant'));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: AssistantUser[] = snapshot.docs.map((d) => {
        const data = d.data();
        const role = data.role ?? 'student';
        const requestedRole = data.requestedRole ?? 'assistant';
        const isPending = role === 'student' && requestedRole === 'assistant';

        return {
          id: d.id,
          name: data.name ?? '',
          email: data.email ?? '',
          studentNumber: data.studentNumber,
          role,
          requestedRole,
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
          isPending,
        };
      });

      list.sort((a, b) => {
        if (a.isPending !== b.isPending) return a.isPending ? -1 : 1;
        return a.name.localeCompare(b.name, 'id');
      });

      onChange(list);
    },
    (err) => {
      console.error('Error subscribeAssistants:', err);
      onError?.(mapFirestoreFailure(err, 'Gagal memuat daftar asisten.'));
    },
  );
}

export async function approveAssistant(userId: string): Promise<ServiceResult<void>> {
  try {
    const db = getFirebaseFirestore();
    const userRef = doc(db, 'users', userId);
    await updateDoc(userRef, {
      role: 'assistant',
      updatedAt: serverTimestamp(),
    });
    return { ok: true, data: undefined };
  } catch (err) {
    console.error('Error approveAssistant:', err);
    return { ok: false, error: mapFirestoreFailure(err, 'Gagal menyetujui asisten.') };
  }
}

export async function rejectAssistant(userId: string): Promise<ServiceResult<void>> {
  try {
    const db = getFirebaseFirestore();
    const userRef = doc(db, 'users', userId);
    await updateDoc(userRef, {
      requestedRole: 'student',
      updatedAt: serverTimestamp(),
    });
    return { ok: true, data: undefined };
  } catch (err) {
    console.error('Error rejectAssistant:', err);
    return { ok: false, error: mapFirestoreFailure(err, 'Gagal menolak pendaftaran asisten.') };
  }
}

export function subscribeActiveAssistants(
  onChange: (assistants: ActiveAssistantOption[]) => void,
  onError?: (err: ServiceResultError) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const usersRef = collection(db, 'users');
  const q = query(usersRef, where('role', '==', 'assistant'), where('requestedRole', '==', 'assistant'));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d): ActiveAssistantOption => {
        const data = d.data();
        return {
          id: d.id,
          name: data.name ?? '',
          email: data.email ?? '',
          studentNumber: typeof data.studentNumber === 'string' ? data.studentNumber : undefined,
        };
      });
      list.sort((a, b) => a.name.localeCompare(b.name, 'id'));
      onChange(list);
    },
    (err) => {
      console.error('Error subscribeActiveAssistants:', err);
      onError?.(mapFirestoreFailure(err, 'Gagal memuat daftar Asprak aktif.'));
    },
  );
}

export function subscribeCoordinators(
  onChange: (coordinators: CoordinatorUserItem[]) => void,
  onError?: (err: ServiceResultError) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const q = query(collection(db, 'users'), where('role', '==', 'coordinator'));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CoordinatorUserItem[] = snapshot.docs.map((d) => ({
        id: d.id,
        name: d.data().name ?? '',
        email: d.data().email ?? '',
        role: 'coordinator',
      }));
      list.sort((a, b) => a.name.localeCompare(b.name, 'id'));
      onChange(list);
    },
    (err) => {
      console.error('Error subscribeCoordinators:', err);
      onError?.(mapFirestoreFailure(err, 'Gagal memuat daftar Aslab.'));
    },
  );
}

export function subscribeActiveStudents(
  onChange: (students: StudentUserItem[]) => void,
  onError?: (err: ServiceResultError) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const q = query(
    collection(db, 'users'),
    where('role', '==', 'student'),
    where('requestedRole', '==', 'student'),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      // Preserve exact profile name & studentNumber to satisfy Firestore Rules matchesStudentProfile.
      const list: StudentUserItem[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            uid: d.id,
            name: typeof data.name === 'string' ? data.name : '',
            studentNumber: typeof data.studentNumber === 'string' ? data.studentNumber : '',
            email: typeof data.email === 'string' ? data.email.trim() : '',
          };
        })
        .filter((s) => s.name.trim().length > 0 && s.studentNumber.trim().length > 0);
      list.sort((a, b) => a.studentNumber.localeCompare(b.studentNumber) || a.name.localeCompare(b.name, 'id'));
      onChange(list);
    },
    (err) => {
      console.error('Error subscribeActiveStudents:', err);
      onError?.(mapFirestoreFailure(err, 'Gagal memuat daftar praktikan.'));
    },
  );
}

// ============================================================================
// 3. MANAJEMEN KELAS PRAKTIKUM & KEBIJAKAN DENDA/GRACE PERIOD (S4-SRS-12)
// ============================================================================

const invalidAttendancePolicy = {
  code: 'VALIDATION_ERROR',
  message:
    'Toleransi keterlambatan harus bilangan bulat minimal 0 menit dan denda harus bilangan bulat lebih dari Rp0.',
  retryable: false,
} as const;

export function subscribeAllClasses(
  onChange: (classes: CoordinatorClassDoc[]) => void,
  onError?: (err: ServiceResultError) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const classesRef = collection(db, 'classes');
  const q = query(classesRef, orderBy('createdAt', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CoordinatorClassDoc[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: data.name ?? '',
          code: data.code ?? '',
          course: data.course ?? '',
          timeZone: data.timeZone ?? APP_TIME_ZONE,
          assistantId: data.assistantId ?? '',
          labId: typeof data.labId === 'string' ? data.labId : '',
          gracePeriodMinutes:
            typeof data.gracePeriodMinutes === 'number' && Number.isFinite(data.gracePeriodMinutes)
              ? data.gracePeriodMinutes
              : 15,
          fineAmount:
            typeof data.fineAmount === 'number' && Number.isFinite(data.fineAmount)
              ? data.fineAmount
              : 0,
          aslabId: typeof data.aslabId === 'string' ? data.aslabId : null,
          isArchived: Boolean(data.isArchived),
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      onChange(list);
    },
    (err) => {
      console.error('Error subscribeAllClasses:', err);
      onError?.(mapFirestoreFailure(err, 'Gagal memuat daftar kelas praktikum.'));
    },
  );
}

export async function createClassByCoordinator(
  input: CreateClassByCoordinatorInput,
): Promise<PracticumResult<{ classId: string }>> {
  const name = input.name.trim();
  const code = input.code.trim();
  const course = input.course.trim();
  const assistantId = input.assistantId.trim();
  const labId = input.labId.trim();

  if (!name || !code || !course || !assistantId || !labId) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Nama kelas, kode kelas, mata kuliah, ruang lab, dan Asprak wajib diisi.',
        retryable: false,
      },
    };
  }
  const policy = readAttendancePolicy(input.gracePeriodMinutes, input.fineAmount);
  if (!policy) return { ok: false, error: invalidAttendancePolicy };

  try {
    const db = getFirebaseFirestore();
    const payload: Record<string, unknown> = {
      name,
      code,
      course,
      labId,
      ...policy,
      timeZone: APP_TIME_ZONE,
      assistantId,
      isArchived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.aslabId?.trim()) {
      payload.aslabId = input.aslabId.trim();
    }

    const docRef = await addDoc(collection(db, 'classes'), payload);
    return { ok: true, data: { classId: docRef.id } };
  } catch (err) {
    console.error('Error createClassByCoordinator:', err);
    const mapped = mapFirestoreFailure(err, 'Gagal membuka kelas praktikum baru.');
    return {
      ok: false,
      error: {
        code: mapped.code === 'FORBIDDEN' ? 'FORBIDDEN' : 'NETWORK_ERROR',
        message: mapped.message,
        retryable: mapped.retryable,
      },
    };
  }
}

export async function updateClassByCoordinator(
  classId: string,
  input: UpdateClassByCoordinatorInput,
): Promise<PracticumResult<void>> {
  const { gracePeriodMinutes, fineAmount } = input;
  if (
    (gracePeriodMinutes !== undefined && !isGracePeriodMinutes(gracePeriodMinutes)) ||
    (fineAmount !== undefined && !isFineAmount(fineAmount))
  ) {
    return { ok: false, error: invalidAttendancePolicy };
  }

  try {
    const db = getFirebaseFirestore();
    const classRef = doc(db, 'classes', classId);

    const updateData: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (input.name !== undefined) updateData.name = input.name.trim();
    if (input.code !== undefined) updateData.code = input.code.trim();
    if (input.course !== undefined) updateData.course = input.course.trim();
    if (input.assistantId !== undefined) updateData.assistantId = input.assistantId.trim();
    if (input.labId !== undefined) updateData.labId = input.labId.trim();
    if (gracePeriodMinutes !== undefined) updateData.gracePeriodMinutes = gracePeriodMinutes;
    if (fineAmount !== undefined) updateData.fineAmount = fineAmount;
    if (input.aslabId !== undefined) {
      updateData.aslabId = input.aslabId ? input.aslabId.trim() : null;
    }
    if (input.isArchived !== undefined) updateData.isArchived = input.isArchived;

    await updateDoc(classRef, updateData);
    return { ok: true, data: undefined };
  } catch (err) {
    console.error('Error updateClassByCoordinator:', err);
    const mapped = mapFirestoreFailure(err, 'Gagal menyimpan perubahan kelas.');
    return {
      ok: false,
      error: {
        code: mapped.code === 'FORBIDDEN' ? 'FORBIDDEN' : 'NETWORK_ERROR',
        message: mapped.message,
        retryable: mapped.retryable,
      },
    };
  }
}

export async function archiveClassByCoordinator(classId: string): Promise<PracticumResult<void>> {
  return updateClassByCoordinator(classId, { isArchived: true });
}
