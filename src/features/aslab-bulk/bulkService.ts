import {
  collection,
  doc,
  getDocs,
  getDocsFromServer,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type FirestoreError,
} from 'firebase/firestore';

import { getFirebaseAuth, getFirebaseFirestore } from '@/lib/firebase/client';
import { APP_TIME_ZONE } from '@/utils/timeZone';
import type {
  CoordinatorClassDoc,
  CoordinatorUserItem,
  LaboratoryDoc,
} from '@/features/coordinator/types';
import type { MembershipDoc, StudentUserItem } from '@/features/practicum';
import { isFineAmount, isGracePeriodMinutes } from '@/features/practicum/attendancePolicy';
import { parseCsvText, pickCell } from './csv';
import type {
  BulkAssistantRowData,
  BulkClassRowData,
  BulkCommitItemResult,
  BulkCommitSummary,
  BulkStagedRow,
  BulkStudentRowData,
  TransferStaffResult,
  TransferStudentSummary,
} from './types';

export interface AssistantOption {
  id: string;
  name: string;
  email: string;
}

export interface BulkClassReferenceData {
  labs: LaboratoryDoc[];
  assistants: AssistantOption[];
  existingClasses: CoordinatorClassDoc[];
  defaultCourse?: string;
  defaultLabId?: string;
  defaultGracePeriodMinutes?: string;
  defaultFineAmount?: string;
  enforceSingleCourse?: boolean;
}

export interface BulkStudentReferenceData {
  classes: CoordinatorClassDoc[];
  students: StudentUserItem[];
  defaultClassId?: string;
  existingActiveStudentIdsByClass?: Map<string, Set<string>>;
}

export interface BulkAssistantReferenceData {
  classes: CoordinatorClassDoc[];
  assistants: AssistantOption[];
  coordinators: CoordinatorUserItem[];
  defaultClassId?: string;
}

function mapBatchFirestoreError(error: unknown, fallback: string): string {
  const code = (error as FirestoreError | undefined)?.code;
  if (code === 'permission-denied') {
    return 'Ditolak aturan keamanan Firestore (FORBIDDEN). Pastikan akun berstatus Aslab dan data sesuai kontrak.';
  }
  if (code === 'unauthenticated') {
    return 'Sesi login berakhir. Silakan masuk ulang.';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'Koneksi terganggu saat menyimpan baris ini. Coba ulang.';
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

function savedRowResult<TData>(row: BulkStagedRow<TData>, label: string): BulkCommitItemResult {
  return {
    rowKey: row.rowKey,
    rowNumber: row.rowNumber,
    label,
    status: 'saved',
    message: row.commitMessage ?? 'Tersimpan',
  };
}

function resolveLabMatch(input: string, labs: LaboratoryDoc[]): LaboratoryDoc | null {
  const needle = input.trim().toLowerCase();
  if (!needle) return null;
  return (
    labs.find((lab) => lab.id.toLowerCase() === needle) ??
    labs.find((lab) => lab.geotagId.trim().toLowerCase() === needle) ??
    labs.find((lab) => lab.name.trim().toLowerCase() === needle) ??
    null
  );
}

function resolveAssistantMatch(input: string, assistants: AssistantOption[]): AssistantOption | null {
  const needle = input.trim().toLowerCase();
  if (!needle) return null;
  return (
    assistants.find((ast) => ast.id.toLowerCase() === needle) ??
    assistants.find((ast) => ast.email.trim().toLowerCase() === needle) ??
    assistants.find((ast) => ast.name.trim().toLowerCase() === needle) ??
    null
  );
}

function resolveCoordinatorMatch(
  input: string,
  coordinators: CoordinatorUserItem[],
): CoordinatorUserItem | null {
  const needle = input.trim().toLowerCase();
  if (!needle) return null;
  return (
    coordinators.find((coord) => coord.id.toLowerCase() === needle) ??
    coordinators.find((coord) => coord.email.trim().toLowerCase() === needle) ??
    coordinators.find((coord) => coord.name.trim().toLowerCase() === needle) ??
    null
  );
}

function resolveClassMatch(
  input: string,
  classes: CoordinatorClassDoc[],
): CoordinatorClassDoc | null {
  const needle = input.trim().toLowerCase();
  if (!needle) return null;
  return (
    classes.find((cls) => cls.id.toLowerCase() === needle) ??
    classes.find((cls) => cls.code.trim().toLowerCase() === needle) ??
    classes.find((cls) => cls.name.trim().toLowerCase() === needle) ??
    null
  );
}

function resolveStudentMatch(
  uidInput: string,
  nimInput: string,
  emailInput: string,
  students: StudentUserItem[],
): { student: StudentUserItem | null; ambiguous: boolean } {
  const uid = uidInput.trim();
  const nim = nimInput.trim();
  const email = emailInput.trim().toLowerCase();
  const byNim = nim ? students.filter((student) => student.studentNumber.trim() === nim) : [];
  const matches = students.filter((student) =>
    (!uid || student.uid === uid)
    && (!nim || student.studentNumber.trim() === nim)
    && (!email || (student.email ?? '').trim().toLowerCase() === email),
  );
  const ambiguous = byNim.length > 1 || matches.length > 1;
  return { student: !ambiguous && matches.length === 1 ? matches[0] : null, ambiguous };
}
// ============================================================================
// 1. BULK / SINGLE INSERT KELAS PER MATA KULIAH (S4-SRS-14, S4-SRS-15, S4-SRS-20)
// ============================================================================

export function buildClassRowsFromCsv(
  csvText: string,
  refs: BulkClassReferenceData,
): BulkStagedRow<BulkClassRowData>[] {
  const { rows } = parseCsvText(csvText);
  const initialRows: BulkStagedRow<BulkClassRowData>[] = rows.map((raw, idx) => {
    const course =
      pickCell(raw, ['course', 'mata_kuliah', 'matakuliah', 'mk']) ||
      (refs.defaultCourse?.trim() ?? '');
    const name = pickCell(raw, ['name', 'nama_kelas', 'class_name']);
    const code = pickCell(raw, ['code', 'kode', 'kode_kelas', 'class_code']);
    const labInput =
      pickCell(raw, ['lab_code_or_id', 'lab_id', 'labid', 'lab', 'geotag_id', 'ruang_lab']) ||
      (refs.defaultLabId ?? '');
    const assistantInput = pickCell(raw, [
      'assistant_email_or_uid',
      'assistant_id',
      'assistantid',
      'assistant_email',
      'asprak',
      'assistant',
    ]);
    const gracePeriodMinutes =
      pickCell(raw, ['grace_period_minutes', 'graceperiodminutes', 'grace_period', 'toleransi']) ||
      (refs.defaultGracePeriodMinutes ?? '15');
    const fineAmount =
      pickCell(raw, ['fine_amount', 'fineamount', 'fine', 'denda']) ||
      (refs.defaultFineAmount ?? '10000');

    return {
      rowKey: `cls-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      rowNumber: idx + 1,
      source: 'csv',
      decision: 'accepted',
      data: {
        course,
        name,
        code,
        labInput,
        resolvedLabId: null,
        resolvedLabName: null,
        assistantInput,
        resolvedAssistantId: null,
        resolvedAssistantName: null,
        gracePeriodMinutes,
        fineAmount,
      },
      errors: [],
      warnings: [],
      isDuplicate: false,
      commitStatus: 'idle',
    };
  });

  return revalidateClassRows(initialRows, refs);
}

export function createEmptyClassStageRow(
  rowNumber: number,
  refs: BulkClassReferenceData,
): BulkStagedRow<BulkClassRowData> {
  const row: BulkStagedRow<BulkClassRowData> = {
    rowKey: `cls-manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    source: 'manual',
    rowNumber,
    decision: 'accepted',
    data: {
      course: refs.defaultCourse?.trim() ?? '',
      name: '',
      code: '',
      labInput: refs.defaultLabId ?? '',
      resolvedLabId: null,
      resolvedLabName: null,
      assistantInput: '',
      resolvedAssistantId: null,
      resolvedAssistantName: null,
      gracePeriodMinutes: refs.defaultGracePeriodMinutes ?? '15',
      fineAmount: refs.defaultFineAmount ?? '10000',
    },
    errors: [],
    warnings: [],
    isDuplicate: false,
    commitStatus: 'idle',
  };
  return revalidateClassRows([row], refs)[0];
}

export function revalidateClassRows(
  rows: BulkStagedRow<BulkClassRowData>[],
  refs: BulkClassReferenceData,
): BulkStagedRow<BulkClassRowData>[] {
  const existingCodes = new Set(
    refs.existingClasses.filter((c) => !c.isArchived).map((c) => c.code.trim().toLowerCase()),
  );
  const seenAcceptedCodes = new Set<string>();
  const defaultCourseLower = refs.defaultCourse?.trim().toLowerCase() ?? '';

  return rows.map((row) => {
    // A duplicate stays locked until the preview is cleared or replaced.
    if (row.isDuplicate) return row;
    if (row.commitStatus === 'saved') {
      seenAcceptedCodes.add(row.data.code.trim().toLowerCase());
      return row;
    }

    const errors: string[] = [];
    const warnings: string[] = [];
    let isDuplicate = false;
    let duplicateReason: string | undefined;

    const course = row.data.course.trim();
    const name = row.data.name.trim();
    const code = row.data.code.trim();
    const lab = resolveLabMatch(row.data.labInput, refs.labs);
    const assistant = resolveAssistantMatch(row.data.assistantInput, refs.assistants);

    if (!course) errors.push('Mata kuliah wajib diisi.');
    else if (refs.enforceSingleCourse && defaultCourseLower && course.toLowerCase() !== defaultCourseLower) {
      errors.push(`Mata kuliah harus "${refs.defaultCourse?.trim()}" untuk batch ini.`);
    }

    if (!name) errors.push('Nama kelas wajib diisi.');
    if (!code) errors.push('Kode kelas wajib diisi.');

    if (!row.data.labInput.trim()) {
      errors.push('Ruang laboratorium belum dipilih/diisi.');
    } else if (!lab) {
      errors.push(`Ruang lab "${row.data.labInput}" tidak ditemukan.`);
    } else if (!lab.isActive) {
      warnings.push(`Ruang "${lab.name}" saat ini nonaktif.`);
    }

    if (!row.data.assistantInput.trim()) {
      errors.push('Asprak pengampu wajib dipilih/diisi.');
    } else if (!assistant) {
      errors.push(`Asprak "${row.data.assistantInput}" belum terdaftar/belum di-ACC.`);
    }

    const graceNum = row.data.gracePeriodMinutes.trim() === '' ? NaN : Number(row.data.gracePeriodMinutes.trim());
    if (!isGracePeriodMinutes(graceNum)) {
      errors.push('Grace period harus bilangan bulat >= 0 menit.');
    }

    const fineNum = row.data.fineAmount.trim() === '' ? NaN : Number(row.data.fineAmount.trim());
    if (!isFineAmount(fineNum)) {
      errors.push('Nominal denda harus bilangan bulat > Rp0.');
    }

    const codeKey = code.toLowerCase();
    if (codeKey) {
      if (existingCodes.has(codeKey)) {
        isDuplicate = true;
        duplicateReason = `Kode kelas "${code}" sudah ada di Firestore.`;
      } else if (row.decision === 'accepted' && seenAcceptedCodes.has(codeKey)) {
        isDuplicate = true;
        duplicateReason = `Kode kelas "${code}" duplikat dengan baris lain di file ini.`;
      } else if (row.decision === 'accepted') {
        seenAcceptedCodes.add(codeKey);
      }
    }

    return {
      ...row,
      data: {
        ...row.data,
        resolvedLabId: lab?.id ?? null,
        resolvedLabName: lab?.name ?? null,
        resolvedAssistantId: assistant?.id ?? null,
        resolvedAssistantName: assistant?.name ?? null,
      },
      errors,
      warnings,
      isDuplicate,
      duplicateReason,
    };
  });
}

export async function commitBulkClasses(
  rows: BulkStagedRow<BulkClassRowData>[],
): Promise<{ rows: BulkStagedRow<BulkClassRowData>[]; summary: BulkCommitSummary }> {
  const db = getFirebaseFirestore();
  const auth = getFirebaseAuth();
  const currentUid = auth.currentUser?.uid ?? null;

  const existingSnap = await getDocs(
    query(collection(db, 'classes'), where('isArchived', '==', false)),
  );
  const liveCodes = new Set(
    existingSnap.docs.map((d) => String(d.data().code ?? '').trim().toLowerCase()).filter(Boolean),
  );

  const details: BulkCommitItemResult[] = [];
  let savedCount = 0;
  let deniedCount = 0;
  let duplicateCount = 0;
  let failedCount = 0;

  const updatedRows: BulkStagedRow<BulkClassRowData>[] = [];

  for (const row of rows) {
    const label = row.data.code.trim() || row.data.name.trim() || `Baris #${row.rowNumber}`;

    if (row.commitStatus === 'saved') {
      savedCount += 1;
      details.push(savedRowResult(row, label));
      updatedRows.push(row);
      continue;
    }

    if (!row.isDuplicate && row.decision === 'denied') {
      deniedCount += 1;
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'denied',
        message: 'Ditolak oleh Aslab sebelum disimpan.',
      });
      updatedRows.push({ ...row, commitStatus: 'skipped_denied', commitMessage: 'Ditolak' });
      continue;
    }

    const codeKey = row.data.code.trim().toLowerCase();
    if (row.isDuplicate || (codeKey && liveCodes.has(codeKey))) {
      duplicateCount += 1;
      const reason = row.duplicateReason ?? `Kode kelas "${row.data.code.trim()}" sudah terdaftar.`;
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'duplicate',
        message: reason,
      });
      updatedRows.push({ ...row, isDuplicate: true, duplicateReason: reason, commitStatus: 'skipped_duplicate', commitMessage: reason });
      continue;
    }

    if (row.errors.length > 0 || !row.data.resolvedLabId || !row.data.resolvedAssistantId) {
      failedCount += 1;
      const reason = row.errors[0] ?? 'Data belum lengkap atau tidak valid.';
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'failed',
        message: reason,
      });
      updatedRows.push({ ...row, commitStatus: 'failed', commitMessage: reason });
      continue;
    }

    try {
      const targetRef = doc(collection(db, 'classes'));
      await runTransaction(db, async (txn) => {
        const payload: Record<string, unknown> = {
          name: row.data.name.trim(),
          code: row.data.code.trim(),
          course: row.data.course.trim(),
          labId: row.data.resolvedLabId,
          gracePeriodMinutes: Number(row.data.gracePeriodMinutes.trim()),
          fineAmount: Number(row.data.fineAmount.trim()),
          timeZone: APP_TIME_ZONE,
          assistantId: row.data.resolvedAssistantId,
          isArchived: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (currentUid) {
          payload.aslabId = currentUid;
        }
        txn.set(targetRef, payload);
      });

      liveCodes.add(codeKey);
      savedCount += 1;
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'saved',
        message: `Kelas berhasil dibuat di ${row.data.resolvedLabName ?? 'Lab'}.`,
      });
      updatedRows.push({ ...row, commitStatus: 'saved', commitMessage: 'Tersimpan' });
    } catch (error) {
      failedCount += 1;
      const msg = mapBatchFirestoreError(error, 'Gagal menyimpan kelas.');
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'failed',
        message: msg,
      });
      updatedRows.push({ ...row, commitStatus: 'failed', commitMessage: msg });
    }
  }

  return {
    rows: updatedRows,
    summary: {
      totalRows: rows.length,
      savedCount,
      deniedCount,
      duplicateCount,
      failedCount,
      details,
    },
  };
}

// ============================================================================
// 2. BULK / SINGLE INSERT PRAKTIKAN KE KELAS (S4-SRS-14, S4-SRS-16, S4-SRS-20)
// ============================================================================

export function buildStudentRowsFromCsv(
  csvText: string,
  refs: BulkStudentReferenceData,
): BulkStagedRow<BulkStudentRowData>[] {
  const { rows } = parseCsvText(csvText);
  const initialRows: BulkStagedRow<BulkStudentRowData>[] = rows.map((raw, idx) => {
    const classInput =
      pickCell(raw, ['class_code_or_id', 'class_id', 'classid', 'class_code', 'kode_kelas', 'kelas']) ||
      (refs.defaultClassId ?? '');
    const studentUid = pickCell(raw, ['student_uid', 'uid', 'student_id', 'studentid']);
    const studentNumber = pickCell(raw, ['student_nim', 'nim', 'student_number', 'studentnumber']);
    const studentEmail = pickCell(raw, ['student_email', 'email', 'email_praktikan']);

    return {
      rowKey: `stu-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      rowNumber: idx + 1,
      source: 'csv',
      decision: 'accepted',
      data: {
        classInput,
        resolvedClassId: null,
        resolvedClassLabel: null,
        studentUid,
        studentNumber,
        studentEmail,
        resolvedStudentId: null,
        resolvedStudentName: null,
        resolvedStudentNumber: null,
      },
      errors: [],
      warnings: [],
      isDuplicate: false,
      commitStatus: 'idle',
    };
  });

  return revalidateStudentRows(initialRows, refs);
}

export function createEmptyStudentStageRow(
  rowNumber: number,
  refs: BulkStudentReferenceData,
): BulkStagedRow<BulkStudentRowData> {
  const row: BulkStagedRow<BulkStudentRowData> = {
    rowKey: `stu-manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    source: 'manual',
    rowNumber,
    decision: 'accepted',
    data: {
      classInput: refs.defaultClassId ?? '',
      resolvedClassId: null,
      resolvedClassLabel: null,
      studentUid: '',
      studentNumber: '',
      studentEmail: '',
      resolvedStudentId: null,
      resolvedStudentName: null,
      resolvedStudentNumber: null,
    },
    errors: [],
    warnings: [],
    isDuplicate: false,
    commitStatus: 'idle',
  };
  return revalidateStudentRows([row], refs)[0];
}

export function revalidateStudentRows(
  rows: BulkStagedRow<BulkStudentRowData>[],
  refs: BulkStudentReferenceData,
): BulkStagedRow<BulkStudentRowData>[] {
  const seenAcceptedPairs = new Set<string>();

  return rows.map((row) => {
    if (row.isDuplicate) return row;
    if (row.commitStatus === 'saved') {
      seenAcceptedPairs.add(`${row.data.resolvedClassId}_${row.data.resolvedStudentId}`);
      return row;
    }

    const errors: string[] = [];
    const warnings: string[] = [];
    let isDuplicate = false;
    let duplicateReason: string | undefined;

    const targetClass = resolveClassMatch(row.data.classInput, refs.classes);
    const { student, ambiguous } = resolveStudentMatch(
      row.data.studentUid,
      row.data.studentNumber,
      row.data.studentEmail,
      refs.students,
    );

    if (!row.data.classInput.trim()) {
      errors.push('Kelas tujuan wajib dipilih/diisi.');
    } else if (!targetClass) {
      errors.push(`Kelas "${row.data.classInput}" tidak ditemukan.`);
    } else if (targetClass.isArchived) {
      errors.push(`Kelas "${targetClass.name}" sudah diarsipkan.`);
    }

    if (!row.data.studentUid.trim() && !row.data.studentNumber.trim() && !row.data.studentEmail.trim()) {
      errors.push('Isi NIM, email, atau UID praktikan yang terdaftar.');
    } else if (ambiguous) {
      errors.push('Identitas praktikan cocok dengan lebih dari satu akun. Gunakan UID yang tepat tanpa NIM ganda.');
    } else if (!student) {
      errors.push('Data identitas praktikan tidak cocok dengan akun aktif yang sama.');
    }

    if (targetClass && student) {
      const pairKey = `${targetClass.id}_${student.uid}`;
      const existingSet = refs.existingActiveStudentIdsByClass?.get(targetClass.id);
      if (existingSet?.has(student.uid)) {
        isDuplicate = true;
        duplicateReason = `${student.name} sudah terdaftar aktif di ${targetClass.name}.`;
      } else if (row.decision === 'accepted' && seenAcceptedPairs.has(pairKey)) {
        isDuplicate = true;
        duplicateReason = `${student.name} duplikat pada kelas ${targetClass.code} di batch ini.`;
      } else if (row.decision === 'accepted') {
        seenAcceptedPairs.add(pairKey);
      }
    }

    return {
      ...row,
      data: {
        ...row.data,
        resolvedClassId: targetClass?.id ?? null,
        resolvedClassLabel: targetClass ? `${targetClass.code} · ${targetClass.name}` : null,
        resolvedStudentId: student?.uid ?? null,
        resolvedStudentName: student?.name ?? null,
        resolvedStudentNumber: student?.studentNumber ?? null,
      },
      errors,
      warnings,
      isDuplicate,
      duplicateReason,
    };
  });
}

export async function commitBulkStudents(
  rows: BulkStagedRow<BulkStudentRowData>[],
  classes: CoordinatorClassDoc[],
): Promise<{ rows: BulkStagedRow<BulkStudentRowData>[]; summary: BulkCommitSummary }> {
  const db = getFirebaseFirestore();
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const seenInRun = new Set<string>();
  let liveStudents: Promise<StudentUserItem[]> | undefined;

  const details: BulkCommitItemResult[] = [];
  let savedCount = 0;
  let deniedCount = 0;
  let duplicateCount = 0;
  let failedCount = 0;
  const updatedRows: BulkStagedRow<BulkStudentRowData>[] = [];

  for (const row of rows) {
    const label =
      row.data.resolvedStudentName
        ? `${row.data.resolvedStudentName} (${row.data.resolvedStudentNumber || '-'})`
        : row.data.studentNumber || row.data.studentEmail || row.data.studentUid || `Baris #${row.rowNumber}`;

    if (row.commitStatus === 'saved') {
      savedCount += 1;
      details.push(savedRowResult(row, label));
      updatedRows.push(row);
      continue;
    }

    if (!row.isDuplicate && row.decision === 'denied') {
      deniedCount += 1;
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'denied',
        message: 'Ditolak oleh Aslab sebelum disimpan.',
      });
      updatedRows.push({ ...row, commitStatus: 'skipped_denied', commitMessage: 'Ditolak' });
      continue;
    }

    const classId = row.data.resolvedClassId;
    const studentId = row.data.resolvedStudentId;
    const pairKey = classId && studentId ? `${classId}_${studentId}` : '';

    if (row.isDuplicate || (pairKey && seenInRun.has(pairKey))) {
      duplicateCount += 1;
      const reason = row.duplicateReason ?? 'Praktikan duplikat di kelas tujuan.';
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'duplicate',
        message: reason,
      });
      updatedRows.push({ ...row, isDuplicate: true, duplicateReason: reason, commitStatus: 'skipped_duplicate', commitMessage: reason });
      continue;
    }

    if (row.errors.length > 0 || !classId || !studentId) {
      failedCount += 1;
      const reason = row.errors[0] ?? 'Data praktikan atau kelas belum lengkap.';
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'failed',
        message: reason,
      });
      updatedRows.push({ ...row, commitStatus: 'failed', commitMessage: reason });
      continue;
    }

    const targetClass = classMap.get(classId);
    if (!targetClass) {
      failedCount += 1;
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'failed',
        message: 'Kelas tujuan tidak ditemukan.',
      });
      updatedRows.push({ ...row, commitStatus: 'failed', commitMessage: 'Kelas tidak ditemukan.' });
      continue;
    }

    try {
      if (row.data.studentNumber.trim()) {
        liveStudents ??= getDocsFromServer(query(
          collection(db, 'users'), where('role', '==', 'student'), where('requestedRole', '==', 'student'),
        )).then((snapshot) => snapshot.docs.flatMap((document) => {
          const { name, studentNumber, email } = document.data();
          return typeof name === 'string' && typeof studentNumber === 'string'
            ? [{ uid: document.id, name, studentNumber, ...(typeof email === 'string' ? { email } : {}) }]
            : [];
        }));
        const live = resolveStudentMatch(row.data.studentUid, row.data.studentNumber, row.data.studentEmail, await liveStudents);
        if (live.ambiguous || live.student?.uid !== studentId) {
          throw new Error('Identitas praktikan berubah atau NIM tidak unik. Periksa ulang sebelum menyimpan.');
        }
      }

      const memRef = doc(db, 'memberships', pairKey);
      const classRef = doc(db, 'classes', classId);
      const userRef = doc(db, 'users', studentId);
      const outcome = await runTransaction(db, async (txn) => {
        const [snap, classSnap, userSnap] = await Promise.all([
          txn.get(memRef),
          txn.get(classRef),
          txn.get(userRef),
        ]);
        if (!classSnap.exists() || classSnap.data().isArchived === true) {
          throw new Error('Kelas tujuan tidak ditemukan atau sudah diarsipkan.');
        }
        if (!userSnap.exists() || userSnap.data().role !== 'student' || userSnap.data().requestedRole !== 'student') {
          throw new Error('Akun praktikan tidak ditemukan.');
        }
        if (snap.exists() && (snap.data().classId !== classId || snap.data().studentId !== studentId)) {
          throw new Error('ID keanggotaan sudah digunakan oleh kelas atau praktikan lain.');
        }
        if (snap.exists() && snap.data().isActive === true) {
          return 'duplicate' as const;
        }
        const liveStudent = userSnap.data();
        if ((row.data.studentNumber.trim() && row.data.studentNumber.trim() !== String(liveStudent.studentNumber ?? '').trim())
          || (row.data.studentEmail.trim() && row.data.studentEmail.trim().toLowerCase() !== String(liveStudent.email ?? '').trim().toLowerCase())) {
          throw new Error('Identitas akun praktikan berubah. Periksa ulang sebelum menyimpan.');
        }
        const liveAssistantId = classSnap.data().assistantId ?? targetClass.assistantId;
        const liveStudentName = userSnap.data().name ?? row.data.resolvedStudentName ?? '';
        const liveStudentNumber = userSnap.data().studentNumber ?? row.data.resolvedStudentNumber ?? '';
        if (snap.exists()) {
          txn.update(memRef, {
            isActive: true,
            assistantId: liveAssistantId,
            studentName: liveStudentName,
            studentNumber: liveStudentNumber,
            updatedAt: serverTimestamp(),
          });
        } else {
          txn.set(memRef, {
            classId,
            studentId,
            assistantId: liveAssistantId,
            studentName: liveStudentName,
            studentNumber: liveStudentNumber,
            isActive: true,
            transferredFromClassId: null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return 'saved' as const;
      });

      seenInRun.add(pairKey);
      if (outcome === 'duplicate') {
        duplicateCount += 1;
        const msg = 'Sudah terdaftar aktif di kelas tujuan.';
        details.push({ rowKey: row.rowKey, rowNumber: row.rowNumber, label, status: 'duplicate', message: msg });
        updatedRows.push({ ...row, isDuplicate: true, duplicateReason: msg, commitStatus: 'skipped_duplicate', commitMessage: msg });
      } else {
        savedCount += 1;
        const msg = `Berhasil dimasukkan ke ${targetClass.code}.`;
        details.push({ rowKey: row.rowKey, rowNumber: row.rowNumber, label, status: 'saved', message: msg });
        updatedRows.push({ ...row, commitStatus: 'saved', commitMessage: msg });
      }
    } catch (error) {
      failedCount += 1;
      const msg = mapBatchFirestoreError(error, 'Gagal menyimpan keanggotaan praktikan.');
      details.push({ rowKey: row.rowKey, rowNumber: row.rowNumber, label, status: 'failed', message: msg });
      updatedRows.push({ ...row, commitStatus: 'failed', commitMessage: msg });
    }
  }

  return {
    rows: updatedRows,
    summary: {
      totalRows: rows.length,
      savedCount,
      deniedCount,
      duplicateCount,
      failedCount,
      details,
    },
  };
}

// ============================================================================
// 3. BULK / SINGLE INSERT ASPRAK KE KELAS (S4-SRS-14, S4-SRS-17, S4-SRS-20)
// ============================================================================

export function buildAssistantRowsFromCsv(
  csvText: string,
  refs: BulkAssistantReferenceData,
): BulkStagedRow<BulkAssistantRowData>[] {
  const { rows } = parseCsvText(csvText);
  const initialRows: BulkStagedRow<BulkAssistantRowData>[] = rows.map((raw, idx) => {
    const classInput =
      pickCell(raw, ['class_code_or_id', 'class_id', 'classid', 'class_code', 'kode_kelas', 'kelas']) ||
      (refs.defaultClassId ?? '');
    const assistantEmail = pickCell(raw, ['assistant_email', 'email', 'asprak_email']);
    const assistantUid = pickCell(raw, ['assistant_uid', 'uid', 'assistant_id', 'assistantid', 'asprak']);
    const aslabInput = pickCell(raw, ['aslab_email_or_uid', 'aslab_id', 'aslabid', 'aslab']);

    return {
      rowKey: `ast-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      rowNumber: idx + 1,
      source: 'csv',
      decision: 'accepted',
      data: {
        classInput,
        resolvedClassId: null,
        resolvedClassLabel: null,
        assistantUid,
        assistantEmail,
        resolvedAssistantId: null,
        resolvedAssistantName: null,
        aslabInput,
        resolvedAslabId: null,
        resolvedAslabName: null,
      },
      errors: [],
      warnings: [],
      isDuplicate: false,
      commitStatus: 'idle',
    };
  });

  return revalidateAssistantRows(initialRows, refs);
}

export function createEmptyAssistantStageRow(
  rowNumber: number,
  refs: BulkAssistantReferenceData,
): BulkStagedRow<BulkAssistantRowData> {
  const row: BulkStagedRow<BulkAssistantRowData> = {
    rowKey: `ast-manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    source: 'manual',
    rowNumber,
    decision: 'accepted',
    data: {
      classInput: refs.defaultClassId ?? '',
      resolvedClassId: null,
      resolvedClassLabel: null,
      assistantUid: '',
      assistantEmail: '',
      resolvedAssistantId: null,
      resolvedAssistantName: null,
      aslabInput: '',
      resolvedAslabId: null,
      resolvedAslabName: null,
    },
    errors: [],
    warnings: [],
    isDuplicate: false,
    commitStatus: 'idle',
  };
  return revalidateAssistantRows([row], refs)[0];
}

export function revalidateAssistantRows(
  rows: BulkStagedRow<BulkAssistantRowData>[],
  refs: BulkAssistantReferenceData,
): BulkStagedRow<BulkAssistantRowData>[] {
  const seenAcceptedClasses = new Set<string>();

  return rows.map((row) => {
    if (row.isDuplicate) return row;
    if (row.commitStatus === 'saved') {
      if (row.data.resolvedClassId) seenAcceptedClasses.add(row.data.resolvedClassId);
      return row;
    }

    const errors: string[] = [];
    const warnings: string[] = [];
    let isDuplicate = false;
    let duplicateReason: string | undefined;

    const targetClass = resolveClassMatch(row.data.classInput, refs.classes);
    const assistant =
      resolveAssistantMatch(row.data.assistantUid, refs.assistants) ??
      resolveAssistantMatch(row.data.assistantEmail, refs.assistants);
    const aslab = row.data.aslabInput.trim()
      ? resolveCoordinatorMatch(row.data.aslabInput, refs.coordinators)
      : null;

    if (!row.data.classInput.trim()) {
      errors.push('Kelas tujuan wajib dipilih/diisi.');
    } else if (!targetClass) {
      errors.push(`Kelas "${row.data.classInput}" tidak ditemukan.`);
    } else if (targetClass.isArchived) {
      errors.push(`Kelas "${targetClass.name}" sudah diarsipkan.`);
    }

    if (!row.data.assistantUid.trim() && !row.data.assistantEmail.trim()) {
      errors.push('Email atau UID Asprak wajib diisi.');
    } else if (!assistant) {
      errors.push('Akun Asprak aktif tidak ditemukan (pastikan sudah di-ACC menjadi Asprak).');
    }

    if (row.data.aslabInput.trim() && !aslab) {
      errors.push(`Akun Aslab "${row.data.aslabInput}" tidak ditemukan.`);
    }

    if (targetClass && assistant) {
      const sameAssistant = targetClass.assistantId === assistant.id;
      const sameAslab = !row.data.aslabInput.trim() || targetClass.aslabId === aslab?.id;
      if (sameAssistant && sameAslab) {
        isDuplicate = true;
        duplicateReason = `${assistant.name} sudah menjadi pengampu di ${targetClass.code}.`;
      } else if (row.decision === 'accepted' && seenAcceptedClasses.has(targetClass.id)) {
        isDuplicate = true;
        duplicateReason = `Kelas ${targetClass.code} muncul lebih dari satu kali pada batch ini.`;
      } else if (row.decision === 'accepted') {
        seenAcceptedClasses.add(targetClass.id);
      }
    }

    return {
      ...row,
      data: {
        ...row.data,
        resolvedClassId: targetClass?.id ?? null,
        resolvedClassLabel: targetClass ? `${targetClass.code} · ${targetClass.name}` : null,
        resolvedAssistantId: assistant?.id ?? null,
        resolvedAssistantName: assistant?.name ?? null,
        resolvedAslabId: aslab?.id ?? null,
        resolvedAslabName: aslab?.name ?? null,
      },
      errors,
      warnings,
      isDuplicate,
      duplicateReason,
    };
  });
}

export async function commitBulkAssistants(
  rows: BulkStagedRow<BulkAssistantRowData>[],
): Promise<{ rows: BulkStagedRow<BulkAssistantRowData>[]; summary: BulkCommitSummary }> {
  const db = getFirebaseFirestore();
  const seenClasses = new Set<string>();

  const details: BulkCommitItemResult[] = [];
  let savedCount = 0;
  let deniedCount = 0;
  let duplicateCount = 0;
  let failedCount = 0;
  const updatedRows: BulkStagedRow<BulkAssistantRowData>[] = [];

  for (const row of rows) {
    const label = row.data.resolvedClassLabel || row.data.classInput || `Baris #${row.rowNumber}`;

    if (row.commitStatus === 'saved') {
      if (row.data.resolvedClassId) seenClasses.add(row.data.resolvedClassId);
      savedCount += 1;
      details.push(savedRowResult(row, label));
      updatedRows.push(row);
      continue;
    }

    if (!row.isDuplicate && row.decision === 'denied') {
      deniedCount += 1;
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'denied',
        message: 'Ditolak oleh Aslab sebelum disimpan.',
      });
      updatedRows.push({ ...row, commitStatus: 'skipped_denied', commitMessage: 'Ditolak' });
      continue;
    }

    const classId = row.data.resolvedClassId;
    const assistantId = row.data.resolvedAssistantId;

    if (row.isDuplicate || (classId && seenClasses.has(classId))) {
      duplicateCount += 1;
      const reason = row.duplicateReason ?? 'Penugasan duplikat atau sudah aktif.';
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'duplicate',
        message: reason,
      });
      updatedRows.push({ ...row, isDuplicate: true, duplicateReason: reason, commitStatus: 'skipped_duplicate', commitMessage: reason });
      continue;
    }

    if (row.errors.length > 0 || !classId || !assistantId) {
      failedCount += 1;
      const reason = row.errors[0] ?? 'Data kelas atau Asprak belum valid.';
      details.push({
        rowKey: row.rowKey,
        rowNumber: row.rowNumber,
        label,
        status: 'failed',
        message: reason,
      });
      updatedRows.push({ ...row, commitStatus: 'failed', commitMessage: reason });
      continue;
    }

    try {
      const classRef = doc(db, 'classes', classId);
      await runTransaction(db, async (txn) => {
        const snap = await txn.get(classRef);
        if (!snap.exists()) {
          throw new Error('Kelas tidak ditemukan.');
        }
        const updatePayload: Record<string, unknown> = {
          assistantId,
          updatedAt: serverTimestamp(),
        };
        if (row.data.resolvedAslabId) {
          updatePayload.aslabId = row.data.resolvedAslabId;
        }
        txn.update(classRef, updatePayload);
      });

      seenClasses.add(classId);
      savedCount += 1;
      const msg = `Asprak ditugaskan ke ${row.data.resolvedAssistantName ?? assistantId}.`;
      details.push({ rowKey: row.rowKey, rowNumber: row.rowNumber, label, status: 'saved', message: msg });
      updatedRows.push({ ...row, commitStatus: 'saved', commitMessage: msg });
    } catch (error) {
      failedCount += 1;
      const msg = mapBatchFirestoreError(error, 'Gagal memperbarui penugasan Asprak.');
      details.push({ rowKey: row.rowKey, rowNumber: row.rowNumber, label, status: 'failed', message: msg });
      updatedRows.push({ ...row, commitStatus: 'failed', commitMessage: msg });
    }
  }

  return {
    rows: updatedRows,
    summary: {
      totalRows: rows.length,
      savedCount,
      deniedCount,
      duplicateCount,
      failedCount,
      details,
    },
  };
}

// ============================================================================
// 4. PEMINDAHAN PRAKTIKAN & ASLAB/ASPRAK ANTAR KELAS/LAB (S4-SRS-18, S4-SRS-19)
// ============================================================================

export async function fetchActiveMembersForClass(
  classId: string,
): Promise<{ ok: true; members: MembershipDoc[] } | { ok: false; message: string }> {
  try {
    const db = getFirebaseFirestore();
    const snap = await getDocs(
      query(
        collection(db, 'memberships'),
        where('classId', '==', classId),
        where('isActive', '==', true),
      ),
    );
    const members: MembershipDoc[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        classId: data.classId ?? '',
        studentId: data.studentId ?? '',
        assistantId: data.assistantId ?? '',
        studentName: data.studentName ?? '',
        studentNumber: data.studentNumber ?? '',
        isActive: Boolean(data.isActive),
        createdAt: data.createdAt ?? null,
        updatedAt: data.updatedAt ?? null,
      };
    });
    members.sort((a, b) => a.studentName.localeCompare(b.studentName, 'id'));
    return { ok: true, members };
  } catch (error) {
    return { ok: false, message: mapBatchFirestoreError(error, 'Gagal memuat daftar praktikan kelas.') };
  }
}

export async function transferStudentsBetweenClasses(params: {
  fromClass: CoordinatorClassDoc;
  toClass: CoordinatorClassDoc;
  members: MembershipDoc[];
}): Promise<TransferStudentSummary> {
  const { fromClass, toClass, members } = params;
  if (fromClass.id === toClass.id) {
    return {
      fromClassId: fromClass.id,
      toClassId: toClass.id,
      movedCount: 0,
      skippedCount: 0,
      failedCount: members.length,
      details: [],
      error: {
        code: 'VALIDATION_ERROR',
        retryable: false,
        message: 'Kelas asal dan kelas tujuan tidak boleh sama.',
      },
    };
  }
  if (toClass.isArchived) {
    return {
      fromClassId: fromClass.id,
      toClassId: toClass.id,
      movedCount: 0,
      skippedCount: 0,
      failedCount: members.length,
      details: [],
      error: {
        code: 'CLASS_ARCHIVED',
        retryable: false,
        message: 'Kelas tujuan sudah diarsipkan.',
      },
    };
  }

  const db = getFirebaseFirestore();
  let movedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const details: TransferStudentSummary['details'] = [];

  for (const member of members) {
    const sourceRef = doc(db, 'memberships', `${fromClass.id}_${member.studentId}`);
    const targetRef = doc(db, 'memberships', `${toClass.id}_${member.studentId}`);
    const fromClassRef = doc(db, 'classes', fromClass.id);
    const toClassRef = doc(db, 'classes', toClass.id);
    const studentUserRef = doc(db, 'users', member.studentId);

    try {
      const outcome = await runTransaction(db, async (txn) => {
        const [sourceSnap, targetSnap, fromClassSnap, toClassSnap, studentSnap] = await Promise.all([
          txn.get(sourceRef),
          txn.get(targetRef),
          txn.get(fromClassRef),
          txn.get(toClassRef),
          txn.get(studentUserRef),
        ]);
        if ((sourceSnap.exists() && (sourceSnap.data().classId !== fromClass.id || sourceSnap.data().studentId !== member.studentId))
          || (targetSnap.exists() && (targetSnap.data().classId !== toClass.id || targetSnap.data().studentId !== member.studentId))) {
          throw new Error('ID keanggotaan tidak cocok dengan kelas atau praktikan.');
        }
        if (!sourceSnap.exists() || sourceSnap.data().isActive !== true) {
          return 'missing_source' as const;
        }
        if (targetSnap.exists() && targetSnap.data().isActive === true) {
          return 'already_active_target' as const;
        }
        if (!fromClassSnap.exists() || !toClassSnap.exists() || toClassSnap.data().isArchived === true) {
          throw new Error('Kelas asal atau tujuan tidak aktif.');
        }

        const liveToAssistantId = toClassSnap.data().assistantId ?? toClass.assistantId;
        const liveStudentName = studentSnap.exists() ? (studentSnap.data().name ?? member.studentName) : member.studentName;
        const liveStudentNumber = studentSnap.exists()
          ? (studentSnap.data().studentNumber ?? member.studentNumber)
          : member.studentNumber;

        // Keep source membership record intact for historical audit, only set isActive: false.
        txn.update(sourceRef, {
          isActive: false,
          updatedAt: serverTimestamp(),
        });

        if (targetSnap.exists()) {
          txn.update(targetRef, {
            isActive: true,
            assistantId: liveToAssistantId,
            studentName: liveStudentName,
            studentNumber: liveStudentNumber,
            transferredFromClassId: fromClass.id,
            updatedAt: serverTimestamp(),
          });
        } else {
          txn.set(targetRef, {
            classId: toClass.id,
            studentId: member.studentId,
            assistantId: liveToAssistantId,
            studentName: liveStudentName,
            studentNumber: liveStudentNumber,
            isActive: true,
            transferredFromClassId: fromClass.id,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return 'moved' as const;
      });

      if (outcome === 'moved') {
        movedCount += 1;
        details.push({
          studentId: member.studentId,
          studentName: member.studentName,
          status: 'moved',
          message: `Dipindahkan ke ${toClass.code}. Riwayat lama tetap tersimpan.`,
        });
      } else {
        skippedCount += 1;
        details.push({
          studentId: member.studentId,
          studentName: member.studentName,
          status: 'skipped',
          message:
            outcome === 'already_active_target'
              ? `Sudah aktif di kelas tujuan (${toClass.code}).`
              : 'Keanggotaan asal sudah nonaktif.',
        });
      }
    } catch (error) {
      failedCount += 1;
      details.push({
        studentId: member.studentId,
        studentName: member.studentName,
        status: 'failed',
        message: mapBatchFirestoreError(error, 'Gagal memindahkan praktikan.'),
      });
    }
  }

  return {
    fromClassId: fromClass.id,
    toClassId: toClass.id,
    movedCount,
    skippedCount,
    failedCount,
    details,
  };
}

export async function transferStaffAssignment(params: {
  roleScope: 'assistant' | 'aslab';
  mode: 'reassign' | 'swap';
  targetClass: CoordinatorClassDoc;
  sourceClass?: CoordinatorClassDoc | null;
  staffId?: string;
  staffName?: string;
}): Promise<{ ok: true; data: TransferStaffResult } | { ok: false; message: string }> {
  const { roleScope, mode, targetClass, sourceClass, staffId, staffName } = params;

  if (targetClass.isArchived) {
    return { ok: false, message: 'Kelas tujuan sudah diarsipkan.' };
  }

  const db = getFirebaseFirestore();

  try {
    if (mode === 'swap') {
      if (!sourceClass || sourceClass.id === targetClass.id) {
        return { ok: false, message: 'Pilih dua kelas berbeda untuk menukar pengampu.' };
      }
      if (sourceClass.isArchived) {
        return { ok: false, message: 'Kelas asal sudah diarsipkan.' };
      }

      const sourceRef = doc(db, 'classes', sourceClass.id);
      const targetRef = doc(db, 'classes', targetClass.id);

      await runTransaction(db, async (txn) => {
        const [sourceSnap, targetSnap] = await Promise.all([txn.get(sourceRef), txn.get(targetRef)]);
        if (!sourceSnap.exists() || !targetSnap.exists()) {
          throw new Error('Salah satu kelas tidak ditemukan.');
        }

        if (roleScope === 'assistant') {
          const sourceAst = sourceSnap.data().assistantId ?? '';
          const targetAst = targetSnap.data().assistantId ?? '';
          if (!sourceAst || !targetAst) {
            throw new Error('Kedua kelas harus memiliki Asprak untuk ditukar.');
          }
          if (sourceAst === targetAst) {
            throw new Error('Kedua kelas sudah diampu oleh Asprak yang sama.');
          }
          txn.update(sourceRef, { assistantId: targetAst, updatedAt: serverTimestamp() });
          txn.update(targetRef, { assistantId: sourceAst, updatedAt: serverTimestamp() });
        } else {
          const sourceAslab = sourceSnap.data().aslabId ?? null;
          const targetAslab = targetSnap.data().aslabId ?? null;
          txn.update(sourceRef, { aslabId: targetAslab, updatedAt: serverTimestamp() });
          txn.update(targetRef, { aslabId: sourceAslab, updatedAt: serverTimestamp() });
        }
      });

      return {
        ok: true,
        data: {
          roleScope,
          mode,
          message: `Penugasan ${roleScope === 'assistant' ? 'Asprak' : 'Aslab'} berhasil ditukar antara ${sourceClass.code} dan ${targetClass.code} tanpa memindahkan jadwal sesi.`,
        },
      };
    }

    if (!staffId?.trim()) {
      return {
        ok: false,
        message: `Pilih ${roleScope === 'assistant' ? 'Asprak' : 'Aslab'} pengganti terlebih dahulu.`,
      };
    }

    const targetRef = doc(db, 'classes', targetClass.id);
    await runTransaction(db, async (txn) => {
      const targetSnap = await txn.get(targetRef);
      if (!targetSnap.exists()) {
        throw new Error('Kelas tujuan tidak ditemukan.');
      }

      if (roleScope === 'assistant') {
        txn.update(targetRef, {
          assistantId: staffId.trim(),
          updatedAt: serverTimestamp(),
        });
      } else {
        if (sourceClass && sourceClass.id !== targetClass.id) {
          const sourceRef = doc(db, 'classes', sourceClass.id);
          const sourceSnap = await txn.get(sourceRef);
          if (sourceSnap.exists() && sourceSnap.data().aslabId === staffId.trim()) {
            txn.update(sourceRef, { aslabId: null, updatedAt: serverTimestamp() });
          }
        }
        txn.update(targetRef, {
          aslabId: staffId.trim(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    return {
      ok: true,
      data: {
        roleScope,
        mode,
        message: `${staffName ?? (roleScope === 'assistant' ? 'Asprak' : 'Aslab')} berhasil ditugaskan ke ${targetClass.code} tanpa memindahkan jadwal sesi.`,
      },
    };
  } catch (error) {
    return {
      ok: false,
      message: mapBatchFirestoreError(error, 'Gagal memindahkan penugasan pengampu.'),
    };
  }
}
