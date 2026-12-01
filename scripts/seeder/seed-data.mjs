/**
 * Deterministic dummy dataset for LabCheckIn (Sprint 4 schema).
 * Used by scripts/seeder/seed.mjs to populate Firebase Auth and Cloud Firestore
 * for local development, UAT, and assessor reproduction.
 */

export const DEMO_PASSWORD = 'Password123!';

export const DEMO_USERS = [
  {
    uid: 'seed-coordinator-1',
    email: 'koordinator@labcheckin.test',
    password: DEMO_PASSWORD,
    name: 'Dr. Ardiansyah Pratama',
    studentNumber: '24060122140001',
    role: 'coordinator',
    requestedRole: 'coordinator',
  },
  {
    uid: 'seed-assistant-1',
    email: 'asprak1@labcheckin.test',
    password: DEMO_PASSWORD,
    name: 'Budi Santoso',
    studentNumber: '24060122140011',
    role: 'assistant',
    requestedRole: 'assistant',
  },
  {
    uid: 'seed-assistant-2',
    email: 'asprak2@labcheckin.test',
    password: DEMO_PASSWORD,
    name: 'Citra Dewi Lestari',
    studentNumber: '24060122140012',
    role: 'assistant',
    requestedRole: 'assistant',
  },
  {
    uid: 'seed-assistant-pending',
    email: 'asprak.pending@labcheckin.test',
    password: DEMO_PASSWORD,
    name: 'Dimas Arya Nugraha',
    studentNumber: '24060122140013',
    // Pending assistant accounts stay role='student' until approved by Coordinator
    role: 'student',
    requestedRole: 'assistant',
  },
  {
    uid: 'seed-student-1',
    email: 'praktikan1@labcheckin.test',
    password: DEMO_PASSWORD,
    name: 'Aulia Rahmawati',
    studentNumber: '24060123140101',
    role: 'student',
    requestedRole: 'student',
  },
  {
    uid: 'seed-student-2',
    email: 'praktikan2@labcheckin.test',
    password: DEMO_PASSWORD,
    name: 'Fajar Hidayatullah',
    studentNumber: '24060123140102',
    role: 'student',
    requestedRole: 'student',
  },
  {
    uid: 'seed-student-3',
    email: 'praktikan3@labcheckin.test',
    password: DEMO_PASSWORD,
    name: 'Nadia Kusuma Putri',
    studentNumber: '24060123140103',
    role: 'student',
    requestedRole: 'student',
  },
];

function addMinutes(base, minutes) {
  return new Date(base.getTime() + minutes * 60_000);
}

function addHours(base, hours) {
  return new Date(base.getTime() + hours * 3_600_000);
}

function addDays(base, days) {
  return new Date(base.getTime() + days * 86_400_000);
}

/**
 * Builds all Firestore documents relative to `now` so open/upcoming/closed
 * sessions are always fresh whenever an assessor runs the seeder.
 */
export function buildSeedDataset(now = new Date()) {
  const userById = new Map(DEMO_USERS.map((user) => [user.uid, user]));
  const createdBase = addDays(now, -14);

  const users = DEMO_USERS.map((user) => ({
    id: user.uid,
    data: {
      uid: user.uid,
      email: user.email,
      name: user.name,
      studentNumber: user.studentNumber,
      role: user.role,
      requestedRole: user.requestedRole,
      createdAt: createdBase,
      updatedAt: now,
    },
  }));

  const laboratories = [
    {
      id: 'seed-lab-a',
      data: {
        name: 'Lab A - Rekayasa Perangkat Lunak',
        geotagId: 'A',
        geoPoint: { __geoPoint: true, latitude: -7.04935, longitude: 110.44145 },
        radiusMeters: 50,
        capacity: 40,
        description: 'Laboratorium pengembangan aplikasi mobile dan rekayasa perangkat lunak.',
        isActive: true,
        createdAt: createdBase,
        updatedAt: now,
      },
    },
    {
      id: 'seed-lab-b',
      data: {
        name: 'Lab B - Jaringan Komputer',
        geotagId: 'B',
        geoPoint: { __geoPoint: true, latitude: -7.04965, longitude: 110.44195 },
        radiusMeters: 50,
        capacity: 36,
        description: 'Laboratorium praktikum jaringan komputer dan keamanan sistem.',
        isActive: true,
        createdAt: createdBase,
        updatedAt: now,
      },
    },
    {
      id: 'seed-lab-c',
      data: {
        name: 'Lab C - Komputasi & AI',
        geotagId: 'C',
        geoPoint: { __geoPoint: true, latitude: -7.0491, longitude: 110.4421 },
        radiusMeters: 45,
        capacity: 32,
        description: 'Laboratorium kecerdasan buatan dan pemrosesan data.',
        isActive: true,
        createdAt: createdBase,
        updatedAt: now,
      },
    },
  ];

  const classes = [
    {
      id: 'seed-class-ppk-a',
      data: {
        name: 'PPK Kelas A',
        code: 'PPK-A',
        course: 'Pengembangan Perangkat Lunak Mobile',
        timeZone: 'Asia/Jakarta',
        assistantId: 'seed-assistant-1',
        aslabId: 'seed-coordinator-1',
        labId: 'seed-lab-a',
        gracePeriodMinutes: 15,
        fineAmount: 10000,
        isArchived: false,
        createdAt: createdBase,
        updatedAt: now,
      },
    },
    {
      id: 'seed-class-jarkom-b',
      data: {
        name: 'Jarkom Kelas B',
        code: 'JARKOM-B',
        course: 'Praktikum Jaringan Komputer',
        timeZone: 'Asia/Jakarta',
        assistantId: 'seed-assistant-2',
        aslabId: 'seed-coordinator-1',
        labId: 'seed-lab-b',
        gracePeriodMinutes: 10,
        fineAmount: 15000,
        isArchived: false,
        createdAt: createdBase,
        updatedAt: now,
      },
    },
  ];

  const classById = new Map(classes.map((item) => [item.id, item.data]));

  const enrollmentPairs = [
    ['seed-class-ppk-a', 'seed-student-1'],
    ['seed-class-ppk-a', 'seed-student-2'],
    ['seed-class-ppk-a', 'seed-student-3'],
    ['seed-class-jarkom-b', 'seed-student-1'],
    ['seed-class-jarkom-b', 'seed-student-2'],
  ];

  const memberships = enrollmentPairs.map(([classId, studentId]) => {
    const course = classById.get(classId);
    const student = userById.get(studentId);
    return {
      id: `${classId}_${studentId}`,
      data: {
        classId,
        studentId,
        assistantId: course.assistantId,
        studentName: student.name,
        studentNumber: student.studentNumber,
        isActive: true,
        createdAt: createdBase,
        updatedAt: now,
      },
    };
  });

  const ppkClosedStart = addDays(now, -3);
  const ppkClosedEnd = addHours(ppkClosedStart, 2);

  const jarkomClosedStart = addDays(now, -2);
  const jarkomClosedEnd = addHours(jarkomClosedStart, 2);

  const ppkOpenStart = addMinutes(now, -20);
  const ppkOpenEnd = addMinutes(now, 100);

  const ppkUpcomingStart = addDays(now, 2);
  const ppkUpcomingEnd = addHours(ppkUpcomingStart, 2);

  const jarkomUpcomingStart = addDays(now, 1);
  const jarkomUpcomingEnd = addHours(jarkomUpcomingStart, 2);

  const sessions = [
    {
      id: 'seed-session-ppk-closed',
      data: {
        classId: 'seed-class-ppk-a',
        labId: 'seed-lab-a',
        assistantId: 'seed-assistant-1',
        title: 'Pertemuan 3 - Navigasi & State Management',
        room: 'Lab A - Rekayasa Perangkat Lunak',
        startsAt: ppkClosedStart,
        endsAt: ppkClosedEnd,
        timeZone: 'Asia/Jakarta',
        gracePeriodMinutes: 15,
        fineAmount: 10000,
        status: 'closed',
        isArchived: false,
        openedAt: ppkClosedStart,
        closedAt: ppkClosedEnd,
        createdAt: addDays(ppkClosedStart, -2),
        updatedAt: ppkClosedEnd,
      },
    },
    {
      id: 'seed-session-ppk-open',
      data: {
        classId: 'seed-class-ppk-a',
        labId: 'seed-lab-a',
        assistantId: 'seed-assistant-1',
        title: 'Pertemuan 4 - Integrasi Firebase & QR Check-In',
        room: 'Lab A - Rekayasa Perangkat Lunak',
        startsAt: ppkOpenStart,
        endsAt: ppkOpenEnd,
        timeZone: 'Asia/Jakarta',
        gracePeriodMinutes: 15,
        fineAmount: 10000,
        status: 'open',
        isArchived: false,
        openedAt: ppkOpenStart,
        closedAt: null,
        createdAt: addDays(now, -1),
        updatedAt: ppkOpenStart,
      },
    },
    {
      id: 'seed-session-ppk-upcoming',
      data: {
        classId: 'seed-class-ppk-a',
        labId: 'seed-lab-a',
        assistantId: 'seed-assistant-1',
        title: 'Pertemuan 5 - Pengujian & Deployment',
        room: 'Lab A - Rekayasa Perangkat Lunak',
        startsAt: ppkUpcomingStart,
        endsAt: ppkUpcomingEnd,
        timeZone: 'Asia/Jakarta',
        gracePeriodMinutes: 15,
        fineAmount: 10000,
        status: 'not_open',
        isArchived: false,
        openedAt: null,
        closedAt: null,
        createdAt: addDays(now, -1),
        updatedAt: now,
      },
    },
    {
      id: 'seed-session-jarkom-closed',
      data: {
        classId: 'seed-class-jarkom-b',
        labId: 'seed-lab-b',
        assistantId: 'seed-assistant-2',
        title: 'Pertemuan 2 - Routing Statis & VLAN',
        room: 'Lab B - Jaringan Komputer',
        startsAt: jarkomClosedStart,
        endsAt: jarkomClosedEnd,
        timeZone: 'Asia/Jakarta',
        gracePeriodMinutes: 10,
        fineAmount: 15000,
        status: 'closed',
        isArchived: false,
        openedAt: jarkomClosedStart,
        closedAt: jarkomClosedEnd,
        createdAt: addDays(jarkomClosedStart, -2),
        updatedAt: jarkomClosedEnd,
      },
    },
    {
      id: 'seed-session-jarkom-upcoming',
      data: {
        classId: 'seed-class-jarkom-b',
        labId: 'seed-lab-b',
        assistantId: 'seed-assistant-2',
        title: 'Pertemuan 3 - Konfigurasi Firewall & NAT',
        room: 'Lab B - Jaringan Komputer',
        startsAt: jarkomUpcomingStart,
        endsAt: jarkomUpcomingEnd,
        timeZone: 'Asia/Jakarta',
        gracePeriodMinutes: 10,
        fineAmount: 15000,
        status: 'not_open',
        isArchived: false,
        openedAt: null,
        closedAt: null,
        createdAt: addDays(now, -1),
        updatedAt: now,
      },
    },
  ];

  const s1 = userById.get('seed-student-1');
  const s2 = userById.get('seed-student-2');
  const s3 = userById.get('seed-student-3');

  const participations = [
    // Student 1: on-time attendance on closed PPK session
    {
      sessionId: 'seed-session-ppk-closed',
      studentId: s1.uid,
      data: {
        sessionId: 'seed-session-ppk-closed',
        classId: 'seed-class-ppk-a',
        assistantId: 'seed-assistant-1',
        studentId: s1.uid,
        studentName: s1.name,
        studentNumber: s1.studentNumber,
        kind: 'attendance',
        attendanceStatus: 'on_time',
        lateMinutes: 0,
        checkedInAt: addMinutes(ppkClosedStart, 4),
        createdAt: addMinutes(ppkClosedStart, 4),
        updatedAt: addMinutes(ppkClosedStart, 4),
      },
    },
    // Student 2: late attendance on closed PPK session (paired with unpaid fine)
    {
      sessionId: 'seed-session-ppk-closed',
      studentId: s2.uid,
      data: {
        sessionId: 'seed-session-ppk-closed',
        classId: 'seed-class-ppk-a',
        assistantId: 'seed-assistant-1',
        studentId: s2.uid,
        studentName: s2.name,
        studentNumber: s2.studentNumber,
        kind: 'attendance',
        attendanceStatus: 'late',
        lateMinutes: 22,
        checkedInAt: addMinutes(ppkClosedStart, 22),
        createdAt: addMinutes(ppkClosedStart, 22),
        updatedAt: addMinutes(ppkClosedStart, 22),
      },
    },
    // Student 3: approved leave (excused absence, fine exempt) on closed PPK session
    {
      sessionId: 'seed-session-ppk-closed',
      studentId: s3.uid,
      data: {
        sessionId: 'seed-session-ppk-closed',
        classId: 'seed-class-ppk-a',
        assistantId: 'seed-assistant-1',
        studentId: s3.uid,
        studentName: s3.name,
        studentNumber: s3.studentNumber,
        kind: 'leave',
        reason: 'Saya sedang sakit demam tinggi dan disarankan dokter untuk istirahat di rumah hari ini.',
        status: 'approved',
        absenceType: 'excused_absence',
        fineExempt: true,
        reviewedBy: 'seed-assistant-1',
        reviewedAt: addMinutes(ppkClosedStart, -30),
        reviewNote: 'Izin disetujui, semoga lekas sembuh. Silakan pelajari modul pertemuan 3.',
        ai: {
          status: 'succeeded',
          category: 'Kesehatan',
          confidence: 0.94,
          modelVersion: 'seed-v1',
          classifiedAt: addMinutes(ppkClosedStart, -60),
          errorCode: null,
          requestId: 'seed-ai-req-1',
          startedAt: addMinutes(ppkClosedStart, -61),
          attemptCount: 1,
          sentiment: 'negative',
          sentimentScore: 0.86,
          sentimentSummary: 'Alasan menunjukkan kondisi kesehatan darurat yang perlu perhatian.',
          localSentiment: 'negative',
          localSentimentScore: 0.82,
        },
        createdAt: addMinutes(ppkClosedStart, -65),
        updatedAt: addMinutes(ppkClosedStart, -30),
      },
    },
    // Student 3: pending leave on live PPK session (for Assistant review demo)
    {
      sessionId: 'seed-session-ppk-open',
      studentId: s3.uid,
      data: {
        sessionId: 'seed-session-ppk-open',
        classId: 'seed-class-ppk-a',
        assistantId: 'seed-assistant-1',
        studentId: s3.uid,
        studentName: s3.name,
        studentNumber: s3.studentNumber,
        kind: 'leave',
        reason: 'Saya mewakili fakultas dalam lomba karya tulis ilmiah tingkat nasional pada jam praktikum ini.',
        status: 'pending',
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: null,
        ai: {
          status: 'succeeded',
          category: 'Akademik',
          confidence: 0.91,
          modelVersion: 'seed-v1',
          classifiedAt: addMinutes(now, -25),
          errorCode: null,
          requestId: 'seed-ai-req-2',
          startedAt: addMinutes(now, -26),
          attemptCount: 1,
          sentiment: 'positive',
          sentimentScore: 0.88,
          sentimentSummary: 'Alasan berkaitan dengan kegiatan prestasi akademik resmi.',
          localSentiment: 'positive',
          localSentimentScore: 0.79,
        },
        createdAt: addMinutes(now, -30),
        updatedAt: addMinutes(now, -25),
      },
    },
    // Student 1: late attendance on closed Jarkom session (paired with PAID fine)
    {
      sessionId: 'seed-session-jarkom-closed',
      studentId: s1.uid,
      data: {
        sessionId: 'seed-session-jarkom-closed',
        classId: 'seed-class-jarkom-b',
        assistantId: 'seed-assistant-2',
        studentId: s1.uid,
        studentName: s1.name,
        studentNumber: s1.studentNumber,
        kind: 'attendance',
        attendanceStatus: 'late',
        lateMinutes: 18,
        checkedInAt: addMinutes(jarkomClosedStart, 18),
        createdAt: addMinutes(jarkomClosedStart, 18),
        updatedAt: addMinutes(jarkomClosedStart, 18),
      },
    },
  ];

  const paidAt = addDays(now, -1);

  const fines = [
    // Unpaid fine for Student 2 (ready to demo Midtrans payment flow)
    {
      id: `seed-session-ppk-closed_${s2.uid}`,
      data: {
        studentId: s2.uid,
        studentName: s2.name,
        sessionId: 'seed-session-ppk-closed',
        sessionTitle: 'Pertemuan 3 - Navigasi & State Management',
        classId: 'seed-class-ppk-a',
        assistantId: 'seed-assistant-1',
        labId: 'seed-lab-a',
        labName: 'Lab A - Rekayasa Perangkat Lunak',
        lateMinutes: 22,
        amount: 10000,
        currency: 'IDR',
        status: 'unpaid',
        latestOrderId: null,
        paidAt: null,
        createdAt: addMinutes(ppkClosedStart, 22),
        updatedAt: addMinutes(ppkClosedStart, 22),
      },
    },
    // Paid fine for Student 1 (ready to demo payment history & finance summary)
    {
      id: `seed-session-jarkom-closed_${s1.uid}`,
      data: {
        studentId: s1.uid,
        studentName: s1.name,
        sessionId: 'seed-session-jarkom-closed',
        sessionTitle: 'Pertemuan 2 - Routing Statis & VLAN',
        classId: 'seed-class-jarkom-b',
        assistantId: 'seed-assistant-2',
        labId: 'seed-lab-b',
        labName: 'Lab B - Jaringan Komputer',
        lateMinutes: 18,
        amount: 15000,
        currency: 'IDR',
        status: 'paid',
        latestOrderId: 'SEED-ORD-JARKOM-01',
        paidAt,
        createdAt: addMinutes(jarkomClosedStart, 18),
        updatedAt: paidAt,
      },
    },
  ];

  const paymentTransactions = [
    {
      id: 'SEED-ORD-JARKOM-01',
      data: {
        orderId: 'SEED-ORD-JARKOM-01',
        fineId: `seed-session-jarkom-closed_${s1.uid}`,
        studentId: s1.uid,
        sessionId: 'seed-session-jarkom-closed',
        sessionTitle: 'Pertemuan 2 - Routing Statis & VLAN',
        labId: 'seed-lab-b',
        amount: 15000,
        currency: 'IDR',
        status: 'success',
        paidAt,
        createdAt: addMinutes(paidAt, -2),
        updatedAt: paidAt,
      },
    },
  ];

  return {
    users,
    laboratories,
    classes,
    memberships,
    sessions,
    participations,
    fines,
    paymentTransactions,
  };
}
