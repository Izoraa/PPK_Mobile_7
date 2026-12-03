import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  GeoPoint,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  clearFirestoreEmulatorData,
  createFirebaseTestEnvironment,
} from './helpers/firebase-emulator';

const classOne = {
  name: 'Kelas Satu',
  code: 'LAB-1',
  course: 'Praktikum',
  timeZone: 'Asia/Jakarta',
  assistantId: 'assistant-1',
  isArchived: false,
};

const classTwo = {
  ...classOne,
  name: 'Kelas Dua',
  code: 'LAB-2',
  assistantId: 'assistant-2',
};

const sessionOne = {
  classId: 'class-1',
  assistantId: 'assistant-1',
  title: 'Sesi Satu',
  room: 'Lab A',
  startsAt: new Date('2026-01-01T08:00:00.000Z'),
  endsAt: new Date('2026-01-01T10:00:00.000Z'),
  timeZone: 'Asia/Jakarta',
  status: 'open',
  isArchived: false,
  openedAt: new Date('2026-01-01T07:55:00.000Z'),
  closedAt: null,
};

const sessionTwo = {
  ...sessionOne,
};

const sessionThree = {
  ...sessionOne,
  classId: 'class-2',
  assistantId: 'assistant-2',
};

const leaveOne = {
  sessionId: 'session-1',
  classId: 'class-1',
  assistantId: 'assistant-1',
  studentId: 'student-1',
  studentName: 'Student One',
  studentNumber: 'S001',
  kind: 'leave',
  reason: 'Tidak enak badan dan perlu beristirahat.',
  status: 'pending',
  reviewedBy: null,
  reviewedAt: null,
  reviewNote: null,
  ai: {
    status: 'pending',
    category: null,
    confidence: null,
    modelVersion: null,
    classifiedAt: null,
    errorCode: null,
    requestId: null,
    startedAt: null,
    attemptCount: 0,
  },
};

let testEnvironment!: RulesTestEnvironment;

function studentDb(uid: string) {
  return testEnvironment.authenticatedContext(uid, {
    email: `${uid}@example.test`,
  }).firestore();
}

function assistantDb(uid: string) {
  return testEnvironment.authenticatedContext(uid, {
    email: `${uid}@example.test`,
  }).firestore();
}

function coordinatorDb(uid: string) {
  return testEnvironment.authenticatedContext(uid, {
    email: `${uid}@example.test`,
  }).firestore();
}

async function seedBaseData() {
  if (!testEnvironment) throw new Error('Firebase test environment was not initialized.');
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();

  await setDoc(doc(adminDb, 'users', 'student-1'), {
    uid: 'student-1',
    email: 'student-1@example.test',
    name: 'Student One',
    studentNumber: 'S001',
    role: 'student',
    requestedRole: 'student',
  });
  await setDoc(doc(adminDb, 'users', 'student-2'), {
    uid: 'student-2',
    email: 'student-2@example.test',
    name: 'Student Two',
    studentNumber: 'S002',
    role: 'student',
    requestedRole: 'student',
  });
  await setDoc(doc(adminDb, 'users', 'assistant-1'), {
    uid: 'assistant-1',
    email: 'assistant-1@example.test',
    role: 'assistant',
    requestedRole: 'assistant',
  });
  await setDoc(doc(adminDb, 'users', 'assistant-2'), {
    uid: 'assistant-2',
    email: 'assistant-2@example.test',
    role: 'assistant',
    requestedRole: 'assistant',
  });
  await setDoc(doc(adminDb, 'users', 'coordinator-1'), {
    uid: 'coordinator-1',
    email: 'coordinator-1@example.test',
    role: 'coordinator',
  });

  await setDoc(doc(adminDb, 'classes', 'class-1'), classOne);
  await setDoc(doc(adminDb, 'classes', 'class-2'), classTwo);
  await setDoc(doc(adminDb, 'sessions', 'session-1'), sessionOne);
  await setDoc(doc(adminDb, 'sessions', 'session-2'), sessionTwo);
  await setDoc(doc(adminDb, 'sessions', 'session-3'), sessionThree);
  await setDoc(doc(adminDb, 'fines', 'fine-1'), {
    classId: 'class-1',
    sessionId: 'session-1',
    studentId: 'student-1',
    amount: 10000,
    status: 'unpaid',
  });
  await setDoc(doc(adminDb, 'fines', 'fine-2'), {
    classId: 'class-2',
    sessionId: 'session-3',
    studentId: 'student-2',
    amount: 10000,
    status: 'unpaid',
  });
  await setDoc(doc(adminDb, 'memberships', 'class-1_student-1'), {
    classId: 'class-1',
    studentId: 'student-1',
    assistantId: 'assistant-1',
    studentName: 'Student One',
    studentNumber: 'S001',
    isActive: true,
  });
  await setDoc(doc(adminDb, 'memberships', 'class-1_student-2'), {
    classId: 'class-1',
    studentId: 'student-2',
    assistantId: 'assistant-1',
    studentName: 'Student Two',
    studentNumber: 'S002',
    isActive: true,
  });
  await setDoc(doc(adminDb, 'sessions', 'session-1', 'participations', 'student-1'), {
    ...leaveOne,
  });
    await setDoc(doc(adminDb, 'sessions', 'session-1', 'participations', 'student-2'), {
      ...leaveOne,
      studentId: 'student-2',
      studentName: 'Student Two',
      studentNumber: 'S002',
    });
  });
}

beforeAll(async () => {
  testEnvironment = await createFirebaseTestEnvironment();
});

beforeEach(async () => {
  if (!testEnvironment) throw new Error('Firebase test environment was not initialized.');
  await clearFirestoreEmulatorData();
  await seedBaseData();
});

afterEach(async () => {
  await clearFirestoreEmulatorData();
});

afterAll(async () => {
  if (testEnvironment) await testEnvironment.cleanup();
});

describe('Firestore Security Rules: attendance policy', () => {
  test('blocks client session creation even when it uses the coordinator policy', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'coordinator-1'), { role: 'coordinator' });
    });
    const coordinatorDb = testEnvironment.authenticatedContext('coordinator-1').firestore();
    const db = assistantDb('assistant-1');
    const classRef = doc(coordinatorDb, 'classes', 'class-1');
    const policy = { gracePeriodMinutes: 0, fineAmount: 10000 };
    const newClass = { ...classOne, ...policy, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(db, 'classes', 'new-class'), newClass));
    await assertFails(setDoc(doc(coordinatorDb, 'classes', 'new-class'), newClass));
    await assertSucceeds(updateDoc(classRef, { ...policy, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'classes', 'class-1'), {
      fineAmount: 1,
      updatedAt: serverTimestamp(),
    }));

    const session = {
      ...sessionOne,
      status: 'not_open',
      openedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const sessionRef = doc(db, 'sessions', 'new-session');
    await assertFails(setDoc(sessionRef, session));
    await assertFails(setDoc(sessionRef, { ...session, ...policy, gracePeriodMinutes: 5 }));
    await assertFails(setDoc(sessionRef, { ...session, ...policy, fineAmount: 1 }));
    await assertFails(setDoc(sessionRef, { ...session, ...policy }));
    await assertFails(setDoc(doc(coordinatorDb, 'sessions', 'new-session'), { ...session, ...policy }));
    await assertFails(updateDoc(doc(db, 'sessions', 'session-1'), {
      fineAmount: 15000,
      updatedAt: serverTimestamp(),
    }));
  });
});

describe('Firestore Security Rules: participation access', () => {
  test('rejects unauthenticated access', async () => {
    const unauthenticatedDb = testEnvironment.unauthenticatedContext().firestore();

    await assertFails(
      getDoc(doc(unauthenticatedDb, 'sessions', 'session-1', 'participations', 'student-1')),
    );
  });

  test('allows a student to read their own participation', async () => {
    await assertSucceeds(
      getDoc(doc(studentDb('student-1'), 'sessions', 'session-1', 'participations', 'student-1')),
    );
  });

  test('rejects a student reading another student participation', async () => {
    await assertFails(
      getDoc(doc(studentDb('student-1'), 'sessions', 'session-1', 'participations', 'student-2')),
    );
  });

  test('allows an assistant to query their own leave queue', async () => {
    const leaveQueue = query(
      collectionGroup(assistantDb('assistant-1'), 'participations'),
      where('classId', '==', 'class-1'),
      where('kind', '==', 'leave'),
      where('status', '==', 'pending'),
    );

    await assertSucceeds(getDocs(leaveQueue));
  });

  test('allows a coordinator to read participation summaries', async () => {
    await assertSucceeds(
      getDoc(doc(coordinatorDb('coordinator-1'), 'sessions', 'session-1', 'participations', 'student-1')),
    );
    await assertSucceeds(
      getDocs(collection(coordinatorDb('coordinator-1'), 'sessions', 'session-1', 'participations')),
    );
  });

  test('rejects an assistant querying another assistant leave queue', async () => {
    const otherQueue = query(
      collectionGroup(assistantDb('assistant-2'), 'participations'),
      where('classId', '==', 'class-1'),
      where('kind', '==', 'leave'),
      where('status', '==', 'pending'),
    );

    await assertFails(getDocs(otherQueue));
  });
});

describe('Firestore Security Rules: fine access', () => {
  test('allows an assistant to query only fines carrying their ownership', async () => {
    const ownFines = query(
      collection(assistantDb('assistant-1'), 'fines'),
      where('sessionId', '==', 'session-1'),
    );

    await assertSucceeds(getDocs(ownFines));
  });

  test('rejects an assistant query constrained to another assistant ownership', async () => {
    const foreignFines = query(
      collection(assistantDb('assistant-1'), 'fines'),
      where('sessionId', '==', 'session-3'),
    );

    await assertFails(getDocs(foreignFines));
  });
});

describe('SRS26 assistant ownership boundaries', () => {
  test('allows an assistant to read only their own class', async () => {
    await assertSucceeds(getDoc(doc(assistantDb('assistant-1'), 'classes', 'class-1')));
    await assertFails(getDoc(doc(assistantDb('assistant-1'), 'classes', 'class-2')));
  });

  test('rejects an assistant reading a session owned by another assistant', async () => {
    await assertFails(getDoc(doc(assistantDb('assistant-1'), 'sessions', 'session-3')));
  });
});

describe('Firestore Security Rules: attendance creation', () => {
  test('rejects a member creating attendance directly from the client', async () => {
    const attendance = {
      sessionId: 'session-2',
      classId: 'class-1',
      assistantId: 'assistant-1',
      studentId: 'student-1',
      studentName: 'Student One',
      studentNumber: 'S001',
      kind: 'attendance',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      checkedInAt: serverTimestamp(),
    };

    await assertFails(
      setDoc(
        doc(studentDb('student-1'), 'sessions', 'session-2', 'participations', 'student-1'),
        attendance,
      ),
    );
  });

  test('rejects attendance with missing checkedInAt', async () => {
    const invalidAttendance = {
      sessionId: 'session-2',
      classId: 'class-1',
      assistantId: 'assistant-1',
      studentId: 'student-1',
      studentName: 'Student One',
      studentNumber: 'S001',
      kind: 'attendance',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await assertFails(
      setDoc(
        doc(studentDb('student-1'), 'sessions', 'session-2', 'participations', 'student-1'),
        invalidAttendance,
      ),
    );
  });
});

describe('Firestore Security Rules: leave review', () => {
  test('rejects direct client-side leave review updates even by the owning assistant', async () => {
    await assertFails(
      updateDoc(
        doc(assistantDb('assistant-1'), 'sessions', 'session-1', 'participations', 'student-1'),
        {
          status: 'approved',
          reviewedBy: 'assistant-1',
          reviewedAt: serverTimestamp(),
          reviewNote: null,
          updatedAt: serverTimestamp(),
        },
      ),
    );
  });

  test('rejects a leave review by another assistant', async () => {
    await assertFails(
      updateDoc(
        doc(assistantDb('assistant-2'), 'sessions', 'session-1', 'participations', 'student-1'),
        {
          status: 'approved',
          reviewedBy: 'assistant-2',
          reviewedAt: serverTimestamp(),
          reviewNote: null,
          updatedAt: serverTimestamp(),
        },
      ),
    );
  });
});

describe('Firestore Security Rules: laboratories CRUD (S4-SRS-11)', () => {
  test('validates coordinator lab writes and limits ordinary reads to active laboratories', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'coordinator-1'), { role: 'coordinator' });
    });

    const coordinatorDb = testEnvironment.authenticatedContext('coordinator-1').firestore();
    const labRefCoordinator = doc(coordinatorDb, 'laboratories', 'lab-e');
    const labPayload = {
      name: 'Lab Riset E',
      description: 'Lab lintas mata kuliah',
      capacity: 36,
      geotagId: 'E',
      geoPoint: new GeoPoint(-7.0491, 110.4415),
      radiusMeters: 60,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await assertFails(
      setDoc(doc(assistantDb('assistant-1'), 'laboratories', 'lab-e'), labPayload),
    );
    await assertFails(
      setDoc(doc(studentDb('student-1'), 'laboratories', 'lab-e'), labPayload),
    );
    await assertFails(setDoc(labRefCoordinator, labPayload));
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'laboratories', 'lab-e'), labPayload);
    });
    await assertSucceeds(getDoc(doc(studentDb('student-1'), 'laboratories', 'lab-e')));
    await assertSucceeds(
      updateDoc(labRefCoordinator, {
        radiusMeters: 75,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(updateDoc(labRefCoordinator, { geotagId: 'F', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(labRefCoordinator, { isActive: false, updatedAt: serverTimestamp() }));
    await assertFails(
      updateDoc(doc(assistantDb('assistant-1'), 'laboratories', 'lab-e'), {
        radiusMeters: 90,
      }),
    );
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'laboratories', 'lab-e'), { isActive: false });
    });
    await assertFails(getDoc(doc(studentDb('student-1'), 'laboratories', 'lab-e')));
    await assertFails(getDocs(collection(studentDb('student-1'), 'laboratories')));
    await assertSucceeds(getDocs(query(collection(studentDb('student-1'), 'laboratories'), where('isActive', '==', true))));
    await assertFails(updateDoc(labRefCoordinator, { radiusMeters: 0, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(labRefCoordinator));
  });
});

describe('Firestore Security Rules: classes labId & aslabId assignment (S4-SRS-12, S4-SRS-19)', () => {
  test('validates assignment references and limits reassignment to coordinators', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'coordinator-1'), { role: 'coordinator' });
      await setDoc(doc(context.firestore(), 'users', 'coordinator-2'), { role: 'coordinator' });
      await setDoc(doc(context.firestore(), 'laboratories', 'lab-a'), { isActive: true });
    });

    const coordinatorDb = testEnvironment.authenticatedContext('coordinator-1').firestore();
    const classPayload = {
      ...classOne,
      code: 'PPK-E',
      labId: 'lab-a',
      aslabId: 'coordinator-1',
      gracePeriodMinutes: 15,
      fineAmount: 10000,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await assertFails(setDoc(doc(coordinatorDb, 'classes', 'class-new'), classPayload));
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'classes', 'class-new'), classPayload);
    });
    await assertFails(updateDoc(doc(coordinatorDb, 'classes', 'class-new'), {
      assistantId: 'student-1',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(
      updateDoc(doc(coordinatorDb, 'classes', 'class-new'), {
        labId: '',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(updateDoc(doc(coordinatorDb, 'classes', 'class-new'), { code: 'PPK-F', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(coordinatorDb, 'classes', 'class-new'), { isArchived: true, updatedAt: serverTimestamp() }));
    await assertSucceeds(
      updateDoc(doc(coordinatorDb, 'classes', 'class-new'), {
        assistantId: 'assistant-2',
        aslabId: 'coordinator-2',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(assistantDb('assistant-2'), 'classes', 'class-new'), {
        assistantId: 'assistant-1',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(assistantDb('assistant-2'), 'classes', 'class-new'), {
        labId: 'lab-b',
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('Firestore Security Rules: coordinator memberships & student transfer (S4-SRS-16, S4-SRS-18)', () => {
  test('allows coordinator to enroll and transfer student membership with transferredFromClassId', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await setDoc(doc(adminDb, 'users', 'coordinator-1'), { role: 'coordinator' });
      await setDoc(doc(adminDb, 'users', 'student-3'), {
        uid: 'student-3',
        email: 'student-3@example.test',
        name: 'Student Three',
        studentNumber: 'S003',
        role: 'student',
        requestedRole: 'student',
      });
      await setDoc(doc(adminDb, 'classes', 'class-2'), {
        ...classOne,
        name: 'Kelas Dua',
        code: 'LAB-2',
        assistantId: 'assistant-2',
        gracePeriodMinutes: 15,
        fineAmount: 10000,
      });
    });

    const coordinatorDb = testEnvironment.authenticatedContext('coordinator-1').firestore();
    const sourceMembershipRef = doc(coordinatorDb, 'memberships', 'class-1_student-3');
    const targetMembershipRef = doc(coordinatorDb, 'memberships', 'class-2_student-3');

    await assertFails(
      setDoc(doc(assistantDb('assistant-1'), 'memberships', 'class-1_student-3'), {
        classId: 'class-1',
        studentId: 'student-3',
        assistantId: 'assistant-1',
        studentName: 'Student Three',
        studentNumber: 'S003',
        isActive: true,
        transferredFromClassId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(
      setDoc(sourceMembershipRef, {
        classId: 'class-1',
        studentId: 'student-3',
        assistantId: 'assistant-1',
        studentName: 'Student Three',
        studentNumber: 'S003',
        isActive: true,
        transferredFromClassId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(
      runTransaction(coordinatorDb, async (txn) => {
        const srcSnap = await txn.get(sourceMembershipRef);
        expect(srcSnap.exists()).toBe(true);
        txn.update(sourceMembershipRef, {
          isActive: false,
          updatedAt: serverTimestamp(),
        });
        txn.set(targetMembershipRef, {
          classId: 'class-2',
          studentId: 'student-3',
          assistantId: 'assistant-2',
          studentName: 'Student Three',
          studentNumber: 'S003',
          isActive: true,
          transferredFromClassId: 'class-1',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }),
    );

    const movedDoc = await assertSucceeds(getDoc(targetMembershipRef));
    expect(movedDoc.data()).toMatchObject({
      classId: 'class-2',
      studentId: 'student-3',
      assistantId: 'assistant-2',
      isActive: true,
      transferredFromClassId: 'class-1',
    });

    await assertFails(
      setDoc(doc(coordinatorDb, 'memberships', 'class-2_student-1'), {
        classId: 'class-2',
        studentId: 'student-1',
        assistantId: 'assistant-2',
        studentName: 'Wrong Name',
        studentNumber: 'S001',
        isActive: true,
        transferredFromClassId: null,
        createdAt: Timestamp.now(),
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('Protected profile transitions and private checkout storage', () => {
  test('allows a pending applicant to be approved or rejected once', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      for (const uid of ['pending-approval', 'pending-rejection']) {
        await setDoc(doc(db, 'users', uid), { role: 'student', requestedRole: 'assistant' });
      }
    });

    const db = coordinatorDb('coordinator-1');
    const approval = doc(db, 'users', 'pending-approval');
    const rejection = doc(db, 'users', 'pending-rejection');
    await assertFails(updateDoc(approval, {
      role: 'assistant', requestedRole: 'student', updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(approval, { role: 'assistant', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(rejection, { requestedRole: 'student', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(rejection, {
      role: 'assistant', requestedRole: 'assistant', updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(db, 'users', 'coordinator-1'), {
      role: 'student', requestedRole: 'student', updatedAt: serverTimestamp(),
    }));
  });

  test('denies direct checkout document reads to the student and coordinator', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'paymentTransactions', 'payment-1'), {
        studentId: 'student-1', status: 'pending',
      });
    });
    await assertFails(getDoc(doc(studentDb('student-1'), 'paymentTransactions', 'payment-1')));
    await assertFails(getDoc(doc(coordinatorDb('coordinator-1'), 'paymentTransactions', 'payment-1')));
  });
});
