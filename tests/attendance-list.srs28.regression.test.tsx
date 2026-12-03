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

jest.mock('@/features/attendance/subscriptions', () => {
  const actual = jest.requireActual('@/features/attendance/subscriptions');
  return {
    ...actual,
    useSessionAttendance: jest.fn(),
    useSessionFines: jest.fn(),
    useSessionParticipationSummary: jest.fn(() => ({
    status: 'ready',
    records: [],
    error: null,
    fromCache: false,
    hasPendingWrites: false,
    retry: jest.fn(),
    })),
  };
});

jest.mock('@/state/AppContext', () => ({
  useApp: jest.fn(() => ({
    currentUser: null,
    getAttendancesBySession: jest.fn(() => []),
    getSession: jest.fn(),
    getUserById: jest.fn(),
  })),
}));

const mockedUseSessionAttendance = useSessionAttendance as jest.MockedFunction<typeof useSessionAttendance>;
const mockedUseSessionFines = useSessionFines as jest.MockedFunction<typeof useSessionFines>;

const baseRecord: FirestoreAttendanceRecord = {
  id: 'session-1_student-1',
  sessionId: 'session-1',
  classId: 'class-1',
  studentId: 'student-1',
  studentName: 'Student Satu',
  studentNumber: 'S001',
  kind: 'attendance',
  leaveStatus: null,
  absenceType: null,
  fineExempt: null,
  checkedInAt: '2025-01-06T02:00:00.000Z',
  createdAt: '2025-01-06T02:00:00.000Z',
  attendanceStatus: 'on_time',
  lateMinutes: 0,
  fineId: null,
};

function renderList() {
  return renderToStaticMarkup(React.createElement(AttendanceList, { sessionId: 'session-1' }));
}

describe('SRS28 AttendanceList regression', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseSessionAttendance.mockReturnValue({
      status: 'ready',
      records: [baseRecord],
      error: null,
      fromCache: false,
      hasPendingWrites: false,
      retry: jest.fn(),
    });
    mockedUseSessionFines.mockReturnValue({
      status: 'ready',
      records: [],
      error: null,
      retry: jest.fn(),
    });
  });

  test('shows the official on-time label without inventing a fine', () => {
    const markup = renderList();

    expect(markup).toContain('Tepat Waktu');
    expect(markup).not.toContain('Terlambat');
    expect(markup).not.toContain('Denda:');
  });

  test('shows late minutes and the fine status linked by fineId', () => {
    mockedUseSessionAttendance.mockReturnValue({
      status: 'ready',
      records: [{ ...baseRecord, attendanceStatus: 'late', lateMinutes: 7, fineId: 'fine-1' }],
      error: null,
      fromCache: false,
      hasPendingWrites: false,
      retry: jest.fn(),
    });
    mockedUseSessionFines.mockReturnValue({
      status: 'ready',
      records: [{ id: 'fine-1', fineId: 'fine-1', sessionId: 'session-1', amount: 15000, status: 'paid' }],
      error: null,
      retry: jest.fn(),
    });

    const markup = renderList();

    expect(markup).toContain('Terlambat (+7 menit)');
    expect(markup).toContain('Denda: Lunas');
  });

  test('does not render a false zero when lateness or fine data is unavailable', () => {
    mockedUseSessionAttendance.mockReturnValue({
      status: 'ready',
      records: [{ ...baseRecord, attendanceStatus: 'late', lateMinutes: null, fineId: null }],
      error: null,
      fromCache: false,
      hasPendingWrites: false,
      retry: jest.fn(),
    });

    const markup = renderList();

    expect(markup).toContain('Terlambat');
    expect(markup).not.toContain('(+0 menit)');
    expect(markup).not.toContain('Denda:');
  });

  test('preserves fine loading and permission error states', () => {
    mockedUseSessionAttendance.mockReturnValue({
      status: 'ready',
      records: [{ ...baseRecord, attendanceStatus: 'late', lateMinutes: 4, fineId: 'fine-1' }],
      error: null,
      fromCache: false,
      hasPendingWrites: false,
      retry: jest.fn(),
    });
    mockedUseSessionFines.mockReturnValueOnce({
      status: 'loading',
      records: [],
      error: null,
      retry: jest.fn(),
    });
    expect(renderList()).toContain('Memuat status denda...');

    mockedUseSessionFines.mockReturnValueOnce({
      status: 'error',
      records: [],
      error: { code: 'FORBIDDEN', retryable: false },
      retry: jest.fn(),
    });
    const errorMarkup = renderList();
    expect(errorMarkup).toContain('Status denda tidak dapat diakses');
    expect(errorMarkup).not.toContain('Denda: paid');
  });

  test('shows approved leave as excused absence and fine exempt without counting it as attendance', () => {
    mockedUseSessionAttendance.mockReturnValue({
      status: 'ready',
      records: [{
        ...baseRecord,
        id: 'session-1_student-2',
        studentId: 'student-2',
        studentName: 'Student Izin',
        kind: 'leave',
        leaveStatus: 'approved',
        absenceType: 'excused_absence',
        fineExempt: true,
        checkedInAt: null,
        fineId: null,
      }],
      error: null,
      fromCache: false,
      hasPendingWrites: false,
      retry: jest.fn(),
    });

    const markup = renderList();

    expect(markup).toContain('Tidak Hadir dengan Izin (Excused Absence)');
    expect(markup).toContain('Bebas Denda');
    expect(markup).not.toContain('Tepat Waktu');
    expect(markup).not.toContain('Denda:');
  });

  test('keeps pending and rejected leave visibly distinct from approved leave', () => {
    mockedUseSessionAttendance.mockReturnValue({
      status: 'ready',
      records: [
        { ...baseRecord, id: 'leave-pending', studentId: 'student-2', studentName: 'Student Pending', kind: 'leave', leaveStatus: 'pending', checkedInAt: null, fineId: null },
        { ...baseRecord, id: 'leave-rejected', studentId: 'student-3', studentName: 'Student Rejected', kind: 'leave', leaveStatus: 'rejected', checkedInAt: null, fineId: null },
      ],
      error: null,
      fromCache: false,
      hasPendingWrites: false,
      retry: jest.fn(),
    });

    const markup = renderList();

    expect(markup).toContain('Izin menunggu persetujuan');
    expect(markup).toContain('Izin ditolak');
    expect(markup).not.toContain('Tidak Hadir dengan Izin (Excused Absence)');
  });

  test('counts approved leave separately and does not turn it into attendance', () => {
    expect(summarizeParticipationData([
      { kind: 'attendance', attendanceStatus: 'on_time' },
      { kind: 'attendance', attendanceStatus: 'late', lateMinutes: 7 },
      { kind: 'leave', status: 'approved', absenceType: 'excused_absence', fineExempt: true },
      { kind: 'leave', status: 'pending' },
      { kind: 'leave', status: 'rejected' },
      { kind: 'leave', status: 'rejected', attendanceCheckedInAt: new Date(), attendanceStatus: 'on_time' },
    ])).toEqual({
      attendanceCount: 3,
      lateCount: 1,
      pendingLeaveCount: 1,
      approvedLeaveCount: 1,
      rejectedLeaveCount: 1,
    });
  });

  test('does not count leave as late and preserves unavailable when attendanceStatus is missing', () => {
    expect(summarizeParticipationData([
      { kind: 'leave', status: 'approved', lateMinutes: 12 },
      { kind: 'attendance', lateMinutes: 12 },
    ])).toMatchObject({
      attendanceCount: 1,
      lateCount: null,
      approvedLeaveCount: 1,
    });
  });
});
