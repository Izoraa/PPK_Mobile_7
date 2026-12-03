import React from 'react';
import { AttendanceList } from '@/components/session/AttendanceList';
import { summarizeParticipationData, useSessionAttendance, useSessionFines } from '@/features/attendance/subscriptions';
import type { FirestoreAttendanceRecord } from '@/features/attendance/types';

const { renderToStaticMarkup } = jest.requireActual<{
  renderToStaticMarkup: (element: React.ReactElement) => string;
}>('react-dom/server');

jest.mock('react-native', () => {
  const ReactRuntime = jest.requireActual<typeof React>('react');
  const host = (tag: string) => (props: Record<string, unknown>) => {
    const { children, style: _style, accessibilityRole: _accessibilityRole, ...rest } = props;
    return ReactRuntime.createElement(tag, rest, children as React.ReactNode);
  };
  return {
    FlatList: ({ data, renderItem, ListEmptyComponent, ListFooterComponent, ...props }: Record<string, any>) => (
      ReactRuntime.createElement('div', props,
        data.length > 0
          ? data.map((item: unknown, index: number) => renderItem({ item, index }))
          : ListEmptyComponent,
        ListFooterComponent,
      )
    ),
    StyleSheet: { create: (styles: unknown) => styles },
    Text: host('span'),
    View: host('div'),
  };
});

jest.mock('@/lib/firebase/client', () => ({
  getFirebaseAuth: jest.fn(() => ({ currentUser: null })),
  getFirebaseFirestore: jest.fn(() => ({})),
}));

jest.mock('@/state/AppContext', () => ({
  useApp: jest.fn(() => ({
    currentUser: null,
    getAttendancesBySession: jest.fn(() => []),
    getSession: jest.fn(),
    getUserById: jest.fn(),
  })),
}));

jest.mock('@/features/attendance/subscriptions', () => {
  const actual = jest.requireActual('@/features/attendance/subscriptions');
  return {
    ...actual,
    useSessionAttendance: jest.fn(),
    useSessionFines: jest.fn(),
  };
});

const mockedUseSessionAttendance = useSessionAttendance as jest.MockedFunction<typeof useSessionAttendance>;
const mockedUseSessionFines = useSessionFines as jest.MockedFunction<typeof useSessionFines>;

const baseRecord: FirestoreAttendanceRecord = {
  id: 'session-29_student-1',
  sessionId: 'session-29',
  classId: 'class-29',
  studentId: 'student-1',
  studentName: 'Student Satu',
  studentNumber: 'S001',
  kind: 'attendance',
  leaveStatus: null,
  absenceType: null,
  fineExempt: null,
  checkedInAt: '2026-01-01T02:00:00.000Z',
  createdAt: '2026-01-01T02:00:00.000Z',
  attendanceStatus: 'on_time',
  lateMinutes: 0,
  fineId: null,
};

function renderList() {
  return renderToStaticMarkup(React.createElement(AttendanceList, { sessionId: 'session-29' }));
}

function readyAttendance(records: FirestoreAttendanceRecord[]) {
  mockedUseSessionAttendance.mockReturnValue({
    status: 'ready', records, error: null, fromCache: false, hasPendingWrites: false, retry: jest.fn(),
  });
}

describe('S4-SRS-29 approved, rejected, and pending leave', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseSessionFines.mockReturnValue({ status: 'ready', records: [], error: null, retry: jest.fn() });
  });

  test('approved leave is excused and fine-exempt without attendance or fine', () => {
    const approvedLeave: FirestoreAttendanceRecord = {
      ...baseRecord,
      id: 'session-29_student-approved',
      studentId: 'student-approved',
      studentName: 'Student Izin',
      kind: 'leave',
      leaveStatus: 'approved',
      absenceType: 'excused_absence',
      fineExempt: true,
      checkedInAt: null,
      attendanceStatus: null,
      lateMinutes: null,
      fineId: null,
    };
    readyAttendance([approvedLeave]);

    const markup = renderList();

    expect(markup).toContain('Tidak Hadir dengan Izin (Excused Absence)');
    expect(markup).toContain('Bebas Denda');
    expect(markup).not.toContain('Tepat Waktu');
    expect(markup).not.toContain('Terlambat');
    expect(markup).not.toContain('Denda:');
    expect(summarizeParticipationData([{
      kind: 'leave',
      status: 'approved',
      absenceType: 'excused_absence',
      fineExempt: true,
    }])).toEqual({
      attendanceCount: 0,
      lateCount: 0,
      pendingLeaveCount: 0,
      approvedLeaveCount: 1,
      rejectedLeaveCount: 0,
    });
  });

  test('rejected leave is not rendered as excused absence', () => {
    const rejectedLeave: FirestoreAttendanceRecord = {
      ...baseRecord,
      id: 'session-29_student-rejected',
      studentId: 'student-rejected',
      studentName: 'Student Ditolak',
      kind: 'leave',
      leaveStatus: 'rejected',
      absenceType: null,
      fineExempt: null,
      checkedInAt: null,
      attendanceStatus: null,
      lateMinutes: null,
      fineId: null,
    };
    readyAttendance([rejectedLeave]);

    const markup = renderList();

    expect(markup).toContain('Izin ditolak');
    expect(markup).not.toContain('Excused Absence');
    expect(markup).not.toContain('Bebas Denda');
    expect(summarizeParticipationData([{
      kind: 'leave',
      status: 'rejected',
    }])).toMatchObject({
      attendanceCount: 0,
      lateCount: 0,
      rejectedLeaveCount: 1,
    });
  });

  test('pending leave is not counted as attendance or late', () => {
    const pendingLeave: FirestoreAttendanceRecord = {
      ...baseRecord,
      id: 'session-29_student-pending',
      studentId: 'student-pending',
      studentName: 'Student Pending',
      kind: 'leave',
      leaveStatus: 'pending',
      absenceType: null,
      fineExempt: null,
      checkedInAt: null,
      attendanceStatus: null,
      lateMinutes: 30,
      fineId: null,
    };
    readyAttendance([pendingLeave]);

    const markup = renderList();

    expect(markup).toContain('Izin menunggu persetujuan');
    expect(markup).not.toContain('Tepat Waktu');
    expect(markup).not.toContain('Terlambat');
    expect(summarizeParticipationData([{
      kind: 'leave',
      status: 'pending',
    }])).toEqual({
      attendanceCount: 0,
      lateCount: 0,
      pendingLeaveCount: 1,
      approvedLeaveCount: 0,
      rejectedLeaveCount: 0,
    });
  });
});
