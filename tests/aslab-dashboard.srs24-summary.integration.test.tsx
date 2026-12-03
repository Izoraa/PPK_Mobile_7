import React from 'react';
import DashboardOverview from '@/features/aslab-dashboard/DashboardOverview';
import { useSessionParticipationSummaries } from '@/features/attendance/subscriptions';
import { useAslabDashboard } from '@/features/aslab-dashboard/hooks';
import type { DashboardSnapshot } from '@/features/aslab-dashboard/types';

const { renderToStaticMarkup } = jest.requireActual<{
  renderToStaticMarkup: (element: React.ReactElement) => string;
}>('react-dom/server');

jest.mock('react-native', () => {
  const ReactRuntime = jest.requireActual<typeof React>('react');
  const host = (tag: string) => (props: Record<string, unknown>) => {
    const {
      children,
      style: _style,
      accessibilityRole: _accessibilityRole,
      accessibilityState: _accessibilityState,
      ...rest
    } = props;
    return ReactRuntime.createElement(tag, rest, children as React.ReactNode);
  };

  return {
    ActivityIndicator: host('span'),
    Pressable: host('button'),
    StyleSheet: { create: (styles: unknown) => styles },
    Text: host('span'),
    View: host('div'),
  };
});

jest.mock('@/lib/firebase/client', () => ({
  getFirebaseFirestore: jest.fn(() => ({})),
}));

jest.mock('@/features/aslab-dashboard/hooks', () => ({
  useAslabDashboard: jest.fn(),
  useAslabFinance: jest.fn(() => ({
    snapshot: { fines: [], paymentTransactions: [], sourceStatus: { fines: 'ready', paymentTransactions: 'ready' }, sourceErrors: {} },
    retry: jest.fn(),
  })),
}));

jest.mock('@/features/attendance/subscriptions', () => ({
  useSessionParticipationSummaries: jest.fn(),
}));

const mockedUseAslabDashboard = useAslabDashboard as jest.MockedFunction<typeof useAslabDashboard>;
const mockedUseSessionParticipationSummaries = useSessionParticipationSummaries as jest.MockedFunction<typeof useSessionParticipationSummaries>;

function session(id: string, index: number) {
  const end = new Date(Date.now() - (index + 1) * 60 * 60 * 1000);
  const start = new Date(end.getTime() - 45 * 60 * 1000);
  return {
    id,
    classId: 'class-1',
    labId: 'lab-1',
    title: `Sesi ${id}`,
    room: 'Ruang A',
    status: 'closed' as const,
    isArchived: false,
    startsAt: start,
    endsAt: end,
  };
}

function snapshot(sessionCount = 1): DashboardSnapshot {
  return {
    laboratories: [{
      id: 'lab-1',
      name: 'Laboratorium Jaringan',
      description: 'Gedung A',
      course: 'Jaringan Komputer',
      latitude: null,
      longitude: null,
      isActive: true,
    }],
    classes: [{
      id: 'class-1',
      name: 'Kelas Jaringan',
      course: 'Jaringan Komputer',
      labId: 'lab-1',
      isArchived: false,
    }],
    sessions: Array.from({ length: sessionCount }, (_, index) => session(`session-${index + 1}`, index)),
    memberships: [],
    sourceStatus: {
      laboratories: 'ready',
      classes: 'ready',
      sessions: 'ready',
      memberships: 'ready',
    },
    sourceErrors: {},
  };
}

function renderDashboard() {
  return renderToStaticMarkup(React.createElement(DashboardOverview));
}

describe('SRS24 dashboard participation summary integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseAslabDashboard.mockReturnValue({
      snapshot: snapshot(),
      retry: jest.fn(),
    });
    mockedUseSessionParticipationSummaries.mockReturnValue({
      status: 'ready',
      summaries: {
        'session-1': {
          attendanceCount: 8,
          lateCount: 2,
          pendingLeaveCount: 2,
          approvedLeaveCount: 3,
          rejectedLeaveCount: 1,
        },
      },
      errors: {},
      fromCache: false,
      hasPendingWrites: false,
      retry: jest.fn(),
    });
  });

  test('renders the participation summary supplied by the production subscription', () => {
    const markup = renderDashboard();

    expect(markup).toContain('Hadir');
    expect(markup).toContain('8');
    expect(markup).toContain('Izin menunggu');
    expect(markup).toContain('2');
    expect(markup).toContain('Izin disetujui');
    expect(markup).toContain('3');
    expect(markup).toContain('Izin ditolak');
    expect(markup).toContain('1');
    expect(markup).toContain('Terlambat');
    expect(markup).toContain('2');
    expect(markup).not.toContain('akses data participation belum tersedia');
  });

  test('keeps loading and permission errors from becoming zero-valued summaries', () => {
    mockedUseSessionParticipationSummaries.mockReturnValueOnce({
      status: 'loading',
      summaries: {},
      errors: {},
      fromCache: false,
      hasPendingWrites: false,
      retry: jest.fn(),
    });
    const loadingMarkup = renderDashboard();
    expect(loadingMarkup).toContain('Memuat ringkasan...');
    expect(loadingMarkup).not.toContain('Izin menunggu');

    mockedUseSessionParticipationSummaries.mockReturnValueOnce({
      status: 'error',
      summaries: {},
      errors: { 'session-1': { code: 'FORBIDDEN', retryable: false } },
      fromCache: false,
      hasPendingWrites: false,
      retry: jest.fn(),
    });
    const markup = renderDashboard();
    expect(markup).toContain('Akses ringkasan participation ditolak');
    expect(markup).not.toContain('akses data participation belum tersedia');
    expect(markup).not.toContain('Izin menunggu');
  });

  test('limits participation listeners to the visible history page', () => {
    mockedUseAslabDashboard.mockReturnValue({ snapshot: snapshot(12), retry: jest.fn() });
    renderDashboard();

    expect(mockedUseSessionParticipationSummaries).toHaveBeenCalledWith(
      Array.from({ length: 10 }, (_, index) => `session-${index + 1}`),
      true,
    );
  });

  test('exposes the production retry action for a failed summary listener', () => {
    const retry = jest.fn();
    mockedUseSessionParticipationSummaries.mockReturnValue({
      status: 'error',
      summaries: {},
      errors: { 'session-1': { code: 'SERVICE_UNAVAILABLE', retryable: true } },
      fromCache: false,
      hasPendingWrites: false,
      retry,
    });

    expect(renderDashboard()).toContain('Coba lagi');
    expect(retry).not.toHaveBeenCalled();
  });
});
