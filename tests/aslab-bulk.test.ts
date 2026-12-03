import {
  collection,
  doc,
  getDocsFromServer,
  query,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseFirestore } from '@/lib/firebase/client';
import { requestLabCheckInApi } from '@/lib/labCheckInApi';
import type { CoordinatorClassDoc, CoordinatorUserItem, LaboratoryDoc } from '@/features/coordinator/types';
import type { MembershipDoc, StudentUserItem } from '@/features/practicum';
import {
  buildAssistantRowsFromCsv,
  buildClassRowsFromCsv,
  buildStudentRowsFromCsv,
  commitBulkAssistants,
  commitBulkClasses,
  commitBulkStudents,
  revalidateAssistantRows,
  revalidateClassRows,
  revalidateStudentRows,
  transferStaffAssignment,
  transferStudentsBetweenClasses,
  type AssistantOption,
} from '@/features/aslab-bulk/bulkService';
import { BULK_CSV_TEMPLATES, parseCsvText, pickCell } from '@/features/aslab-bulk/csv';

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({
    uri: 'file://cache/template.csv',
    create: jest.fn(),
    write: jest.fn(),
    text: jest.fn().mockResolvedValue(''),
  })),
  Paths: { cache: 'file://cache' },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(false),
  shareAsync: jest.fn(),
}));

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Share: { share: jest.fn().mockResolvedValue({ action: 'sharedAction' }) },
}));

jest.mock('@/lib/firebase/client', () => ({
  getFirebaseFirestore: jest.fn(),
  getFirebaseAuth: jest.fn(),
}));

jest.mock('@/lib/labCheckInApi', () => ({ requestLabCheckInApi: jest.fn() }));

jest.mock('firebase/firestore', () => {
  const actual = jest.requireActual('firebase/firestore');
  return {
    ...actual,
    collection: jest.fn(),
    doc: jest.fn(),
    getDocs: jest.fn(),
    getDocsFromServer: jest.fn(),
    query: jest.fn(),
    runTransaction: jest.fn(),
    serverTimestamp: jest.fn(),
    where: jest.fn(),
  };
});

const labs: LaboratoryDoc[] = [
  {
    id: 'lab-a',
    name: 'Lab Komputer A',
    description: 'Ruang A',
    capacity: 40,
    geotagId: 'A',
    latitude: -7.049,
    longitude: 110.441,
    radiusMeters: 50,
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: 'lab-b',
    name: 'Lab Komputer B',
    description: 'Ruang B',
    capacity: 35,
    geotagId: 'B',
    latitude: -7.0492,
    longitude: 110.4412,
    radiusMeters: 50,
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
];

const assistants: AssistantOption[] = [
  { id: 'ast-1', name: 'Raka Asprak', email: 'raka@lab.ac.id' },
  { id: 'ast-2', name: 'Nadia Asprak', email: 'nadia@lab.ac.id' },
];

const coordinators: CoordinatorUserItem[] = [
  { id: 'aslab-1', name: 'Hasta Aslab', email: 'hasta@lab.ac.id', role: 'coordinator' },
  { id: 'aslab-2', name: 'Bima Aslab', email: 'bima@lab.ac.id', role: 'coordinator' },
];

const existingClasses: CoordinatorClassDoc[] = [
  {
    id: 'class-1',
    name: 'Kelas PPK A',
    code: 'PPK-A',
    course: 'Pemrograman Mobile',
    timeZone: 'Asia/Jakarta',
    assistantId: 'ast-1',
    labId: 'lab-a',
    aslabId: 'aslab-1',
    gracePeriodMinutes: 15,
    fineAmount: 10000,
    isArchived: false,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: 'class-2',
    name: 'Kelas PPK B',
    code: 'PPK-B',
    course: 'Pemrograman Mobile',
    timeZone: 'Asia/Jakarta',
    assistantId: 'ast-2',
    labId: 'lab-b',
    aslabId: 'aslab-2',
    gracePeriodMinutes: 15,
    fineAmount: 10000,
    isArchived: false,
    createdAt: null,
    updatedAt: null,
  },
];

const students: StudentUserItem[] = [
  {
    uid: 'stu-1',
    name: 'Dina Praktikan',
    email: 'dina@students.ac.id',
    studentNumber: '240601001',
  },
  {
    uid: 'stu-2',
    name: 'Eko Praktikan',
    email: 'eko@students.ac.id',
    studentNumber: '240601002',
  },
];

const mockDb = {} as ReturnType<typeof getFirebaseFirestore>;

describe('aslab-bulk CSV parser and templates (S4-SRS-13)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getFirebaseFirestore as jest.Mock).mockReturnValue(mockDb);
    (getFirebaseAuth as jest.Mock).mockReturnValue({ currentUser: { uid: 'aslab-1' } });
    (serverTimestamp as jest.Mock).mockReturnValue('SRV_TS');
    (collection as jest.Mock).mockImplementation((_db, name) => ({ path: name }));
    (doc as jest.Mock).mockImplementation((arg1, colName, docId) => {
      if (colName && docId) return { id: docId, path: `${colName}/${docId}` };
      return { id: 'auto-id', path: `${arg1?.path ?? 'classes'}/auto-id` };
    });
    (query as jest.Mock).mockImplementation((ref) => ref);
  });

  test('provides 3 distinct CSV templates covering classes, students, and assistants', () => {
    expect(Object.keys(BULK_CSV_TEMPLATES).sort()).toEqual(['assistants', 'classes', 'students']);
    expect(BULK_CSV_TEMPLATES.classes.headers).toContain('grace_period_minutes');
    expect(BULK_CSV_TEMPLATES.classes.headers).toContain('fine_amount');
    expect(BULK_CSV_TEMPLATES.students.headers).toContain('student_nim');
    expect(BULK_CSV_TEMPLATES.assistants.headers).toContain('assistant_email');
  });

  test('parses semicolon-delimited CSV with BOM and quoted values', () => {
    const csv =
      '\uFEFFcourse;name;code;lab_code_or_id;assistant_email_or_uid\n' +
      '"Basis Data";Kelas C;BD-C;A;raka@lab.ac.id\n';

    const parsed = parseCsvText(csv);
    expect(parsed.delimiter).toBe(';');
    expect(parsed.rows).toHaveLength(1);
    expect(pickCell(parsed.rows[0], ['course'])).toBe('Basis Data');
    expect(pickCell(parsed.rows[0], ['code'])).toBe('BD-C');
  });
});

describe('aslab-bulk classes staging & commit (S4-SRS-14, S4-SRS-15, S4-SRS-20)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getFirebaseFirestore as jest.Mock).mockReturnValue(mockDb);
    (getFirebaseAuth as jest.Mock).mockReturnValue({ currentUser: { uid: 'aslab-1' } });
    (serverTimestamp as jest.Mock).mockReturnValue('SRV_TS');
    (collection as jest.Mock).mockImplementation((_db, name) => ({ path: name }));
    (doc as jest.Mock).mockImplementation((arg1, colName, docId) =>
      colName && docId ? { id: docId, path: `${colName}/${docId}` } : { id: 'generated-cls', path: `${arg1?.path}/generated-cls` },
    );
    (query as jest.Mock).mockImplementation((ref) => ref);
  });

  test('validates, allows editing and accept/deny toggling, detects duplicates, and commits without duplicate writes', async () => {
    const csv = [
      'course,name,code,lab_code_or_id,assistant_email_or_uid,grace_period_minutes,fine_amount,time_zone',
      'Basis Data,Kelas BD A,BD-A,A,raka@lab.ac.id,10,15000,Asia/Jakarta',
      'Basis Data,Kelas Duplikat Kode,PPK-A,A,raka@lab.ac.id,10,15000,Asia/Jakarta',
      'Basis Data,Kelas Ditolak,BD-D,B,nadia@lab.ac.id,15,0,Asia/Jakarta',
    ].join('\n');

    const refs = { labs, assistants, existingClasses };
    let staged = buildClassRowsFromCsv(csv, refs);

    expect(staged[0].errors).toEqual([]);
    expect(staged[0].isDuplicate).toBe(false);
    expect(staged[1].isDuplicate).toBe(true);
    expect(staged[2].errors[0]).toMatch(/Denda/i);

    // Aslab fills fineAmount for row 3, then marks it denied before commit
    staged[2] = {
      ...staged[2],
      decision: 'denied',
      data: { ...staged[2].data, fineAmount: '10000' },
    };
    staged = revalidateClassRows(staged, refs);
    expect(staged[2].errors).toEqual([]);

    jest.mocked(requestLabCheckInApi).mockResolvedValueOnce({ ok: true, data: { ok: true, data: { classId: 'class-new' } } });

    const { summary } = await commitBulkClasses(staged);
    expect(summary).toMatchObject({
      totalRows: 3,
      savedCount: 1,
      duplicateCount: 1,
      deniedCount: 1,
      failedCount: 0,
    });
    expect(requestLabCheckInApi).toHaveBeenCalledTimes(1);
    expect(requestLabCheckInApi).toHaveBeenCalledWith('/api/v1/classes', expect.objectContaining({
      body: expect.objectContaining({
        code: 'BD-A',
        labId: 'lab-a',
        aslabId: 'aslab-1',
        assistantId: 'ast-1',
        gracePeriodMinutes: 10,
        fineAmount: 15000,
      }),
    }));
  });
});

describe('aslab-bulk students & assistants commit (S4-SRS-16, S4-SRS-17, S4-SRS-20)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getFirebaseFirestore as jest.Mock).mockReturnValue(mockDb);
    (serverTimestamp as jest.Mock).mockReturnValue('SRV_TS');
    (doc as jest.Mock).mockImplementation((_db, colName, docId) => ({ id: docId, path: `${colName}/${docId}` }));
  });

  test('enrolls valid students transactionally and skips already-enrolled duplicates', async () => {
    const csv = [
      'class_code_or_id,student_nim,student_email,student_uid',
      'PPK-A,240601001,,',
      'PPK-A,,eko@students.ac.id,',
      'PPK-A,240601001,,',
    ].join('\n');

    const activeMap = new Map<string, Set<string>>([['class-1', new Set(['stu-2'])]]);
    const staged = revalidateStudentRows(
      buildStudentRowsFromCsv(csv, {
        classes: existingClasses,
        students,
        existingActiveStudentIdsByClass: activeMap,
      }),
      {
        classes: existingClasses,
        students,
        existingActiveStudentIdsByClass: activeMap,
      },
    );

    expect(staged[0].isDuplicate).toBe(false);
    expect(staged[1].isDuplicate).toBe(true);
    expect(staged[2].isDuplicate).toBe(true);

    const setPayloads: Record<string, unknown>[] = [];
    (runTransaction as jest.Mock).mockImplementation(async (_db, callback) => {
      const txn = {
        get: jest.fn(async (ref: { path: string }) => {
          if (ref.path.startsWith('memberships/')) return { exists: () => false };
          if (ref.path === 'classes/class-1') return { exists: () => true, data: () => ({ assistantId: 'ast-1', isArchived: false }) };
          if (ref.path === 'users/stu-1') {
            return {
              exists: () => true,
              data: () => ({ uid: 'stu-1', role: 'student', requestedRole: 'student', name: 'Dina Praktikan', studentNumber: '240601001' }),
            };
          }
          return { exists: () => false };
        }),
        set: jest.fn((_ref, payload) => setPayloads.push(payload)),
        update: jest.fn(),
      };
      return callback(txn);
    });

    jest.mocked(getDocsFromServer).mockImplementationOnce(jest.fn().mockResolvedValue({
      docs: students.map((student) => ({ id: student.uid, data: () => student })),
    }));
    const { summary } = await commitBulkStudents(staged, existingClasses);
    expect(summary).toMatchObject({
      totalRows: 3,
      savedCount: 1,
      duplicateCount: 2,
      failedCount: 0,
    });
    expect(setPayloads[0]).toMatchObject({
      classId: 'class-1',
      studentId: 'stu-1',
      assistantId: 'ast-1',
      studentName: 'Dina Praktikan',
      studentNumber: '240601001',
      isActive: true,
      transferredFromClassId: null,
    });
  });

  test('assigns assistants via transaction and flags duplicate class rows', async () => {
    const csv = [
      'class_code_or_id,assistant_email,assistant_uid,aslab_email_or_uid',
      'PPK-A,nadia@lab.ac.id,,bima@lab.ac.id',
      'PPK-A,raka@lab.ac.id,,',
    ].join('\n');

    const refs = { classes: existingClasses, assistants, coordinators };
    const staged = revalidateAssistantRows(buildAssistantRowsFromCsv(csv, refs), refs);
    expect(staged[0].errors).toEqual([]);
    expect(staged[1].isDuplicate).toBe(true);

    const updatedPayloads: unknown[] = [];
    (runTransaction as jest.Mock).mockImplementation(async (_db, callback) => {
      const txn = {
        get: jest.fn(async () => ({ exists: () => true, data: () => existingClasses[0] })),
        update: jest.fn((_ref, payload) => updatedPayloads.push(payload)),
      };
      return callback(txn);
    });

    const { summary } = await commitBulkAssistants(staged);
    expect(summary).toMatchObject({ savedCount: 1, duplicateCount: 1, failedCount: 0 });
    expect(updatedPayloads[0]).toMatchObject({
      assistantId: 'ast-2',
      aslabId: 'aslab-2',
    });
  });
});

describe('student & staff transfer transactions (S4-SRS-18, S4-SRS-19)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getFirebaseFirestore as jest.Mock).mockReturnValue(mockDb);
    (serverTimestamp as jest.Mock).mockReturnValue('SRV_TS');
    (doc as jest.Mock).mockImplementation((_db, colName, docId) => ({ id: docId, path: `${colName}/${docId}` }));
  });

  test('transfers student cleanly by deactivating source membership and writing target with transferredFromClassId', async () => {
    const operations: { type: string; path: string; payload: Record<string, unknown> }[] = [];
    (runTransaction as jest.Mock).mockImplementation(async (_db, callback) => {
      const txn = {
        get: jest.fn(async (ref: { path: string }) => {
          if (ref.path === 'memberships/class-1_stu-1') return { exists: () => true, data: () => ({ isActive: true }) };
          if (ref.path === 'memberships/class-2_stu-1') return { exists: () => false };
          if (ref.path === 'classes/class-1') return { exists: () => true, data: () => ({ assistantId: 'ast-1', isArchived: false }) };
          if (ref.path === 'classes/class-2') return { exists: () => true, data: () => ({ assistantId: 'ast-2', isArchived: false }) };
          if (ref.path === 'users/stu-1') {
            return { exists: () => true, data: () => ({ name: 'Dina Praktikan', studentNumber: '240601001' }) };
          }
          return { exists: () => false };
        }),
        update: jest.fn((ref, payload) => operations.push({ type: 'update', path: ref.path, payload })),
        set: jest.fn((ref, payload) => operations.push({ type: 'set', path: ref.path, payload })),
      };
      return callback(txn);
    });

    const member: MembershipDoc = {
      id: 'class-1_stu-1',
      classId: 'class-1',
      studentId: 'stu-1',
      assistantId: 'ast-1',
      studentName: 'Dina Praktikan',
      studentNumber: '240601001',
      isActive: true,
      createdAt: null,
      updatedAt: null,
    };

    const result = await transferStudentsBetweenClasses({
      fromClass: existingClasses[0],
      toClass: existingClasses[1],
      members: [member],
    });

    expect(result).toMatchObject({ movedCount: 1, skippedCount: 0, failedCount: 0 });
    expect(operations).toHaveLength(2);
    expect(operations[0]).toMatchObject({
      type: 'update',
      path: 'memberships/class-1_stu-1',
      payload: { isActive: false },
    });
    expect(operations[1]).toMatchObject({
      type: 'set',
      path: 'memberships/class-2_stu-1',
      payload: {
        classId: 'class-2',
        assistantId: 'ast-2',
        isActive: true,
        transferredFromClassId: 'class-1',
      },
    });
    // Ensure no session documents were modified
    expect(operations.some((op) => op.path.startsWith('sessions/'))).toBe(false);
  });

  test('swaps assistant between classes without touching session schedules', async () => {
    const classUpdates: { path: string; payload: Record<string, unknown> }[] = [];
    (runTransaction as jest.Mock).mockImplementation(async (_db, callback) => {
      const txn = {
        get: jest.fn(
          async (
            ref: { path: string },
          ): Promise<{ exists: () => boolean; data?: () => Record<string, unknown> }> => {
            if (ref.path === 'classes/class-1') {
              return { exists: () => true, data: () => ({ assistantId: 'ast-1', aslabId: 'aslab-1' }) };
            }
            if (ref.path === 'classes/class-2') {
              return { exists: () => true, data: () => ({ assistantId: 'ast-2', aslabId: 'aslab-2' }) };
            }
            return { exists: () => false };
          },
        ),
        update: jest.fn((ref: { path: string }, payload: Record<string, unknown>) =>
          classUpdates.push({ path: ref.path, payload }),
        ),
      };
      return callback(txn);
    });

    const res = await transferStaffAssignment({
      roleScope: 'assistant',
      mode: 'swap',
      sourceClass: existingClasses[0],
      targetClass: existingClasses[1],
    });

    expect(res.ok).toBe(true);
    expect(classUpdates).toEqual([
      { path: 'classes/class-1', payload: { assistantId: 'ast-2', updatedAt: 'SRV_TS' } },
      { path: 'classes/class-2', payload: { assistantId: 'ast-1', updatedAt: 'SRV_TS' } },
    ]);
  });
});
