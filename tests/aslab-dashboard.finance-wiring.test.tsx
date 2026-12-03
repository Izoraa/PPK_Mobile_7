import React from 'react';
import DashboardOverview from '@/features/aslab-dashboard/DashboardOverview';
import { useAslabDashboard, useAslabFinance } from '@/features/aslab-dashboard/hooks';
import type { DashboardFinanceSnapshot, DashboardSnapshot } from '@/features/aslab-dashboard/types';

const { renderToStaticMarkup } = jest.requireActual<{
  renderToStaticMarkup: (element: React.ReactElement) => string;
}>('react-dom/server');

jest.mock('react-native', () => {
  const ReactRuntime = jest.requireActual<typeof React>('react');
  const host = (tag: string) => (props: Record<string, unknown>) => {
    const { children, style: _style, ...rest } = props;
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
  useAslabFinance: jest.fn(),
}));

jest.mock('@/features/attendance/subscriptions', () => ({
  useSessionParticipationSummaries: jest.fn(() => ({
    status: 'ready',
    summaries: {},
    errors: {},
    fromCache: false,
    hasPendingWrites: false,
    retry: jest.fn(),
  })),
}));

const mockedUseAslabDashboard = useAslabDashboard as jest.MockedFunction<typeof useAslabDashboard>;
const mockedUseAslabFinance = useAslabFinance as jest.MockedFunction<typeof useAslabFinance>;

const dashboardSnapshot: DashboardSnapshot = {
  laboratories: [],
  classes: [],
  sessions: [],
  memberships: [],
  sourceStatus: {
    laboratories: 'ready',
    classes: 'ready',
    sessions: 'ready',
    memberships: 'ready',
  },
  sourceErrors: {},
};

function financeSnapshot(overrides: Partial<DashboardFinanceSnapshot> = {}): DashboardFinanceSnapshot {
  return {
    fines: [],
    paymentTransactions: [],
    sourceStatus: { fines: 'ready', paymentTransactions: 'ready' },
    sourceErrors: {},
    ...overrides,
  };
}

function renderDashboard() {
  return renderToStaticMarkup(React.createElement(DashboardOverview));
}

describe('S4-SRS-25 DashboardOverview finance wiring', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseAslabDashboard.mockReturnValue({ snapshot: dashboardSnapshot, retry: jest.fn() });
    mockedUseAslabFinance.mockReturnValue({ snapshot: financeSnapshot(), retry: jest.fn() });
  });

  test('passes fines and payment transactions from the production finance hook to the dashboard card', () => {
    mockedUseAslabFinance.mockReturnValue({
      snapshot: financeSnapshot({
        fines: [{
          id: 'fine-1', studentName: 'Student Satu', sessionTitle: 'Sesi Pagi', labName: 'Lab A',
          sessionId: 'session-1', labId: 'lab-1', amount: 15000, lateMinutes: 7,
          status: 'paid', latestOrderId: 'order-1', createdAt: new Date(), paidAt: new Date(),
        }],
        paymentTransactions: [{
          id: 'tx-1', orderId: 'order-1', fineId: 'fine-1', sessionId: 'session-1',
          sessionTitle: 'Sesi Pagi', labId: 'lab-1', amount: 15000, status: 'success',
          createdAt: new Date(), paidAt: new Date(),
        }],
      }),
      retry: jest.fn(),
    });

    const markup = renderDashboard();

    expect(markup).toContain('Denda lunas');
    expect(markup).toContain('Total lunas');
    expect(markup).toContain('Sesi Pagi');
    expect(markup).toContain('Berhasil · Rp 15.000');
  });

  test('keeps finance loading and permission errors visible instead of rendering zero values', () => {
    mockedUseAslabFinance.mockReturnValue({
      snapshot: financeSnapshot({
        sourceStatus: { fines: 'permission-denied', paymentTransactions: 'ready' },
        sourceErrors: { fines: 'Akses fines ditolak.' },
      }),
      retry: jest.fn(),
    });
    const errorMarkup = renderDashboard();
    expect(errorMarkup).toContain('Akses fines ditolak.');
    expect(errorMarkup).not.toContain('Denda lunas');
    expect(errorMarkup).not.toContain('Total lunas');

    mockedUseAslabFinance.mockReturnValue({
      snapshot: financeSnapshot({
        sourceStatus: { fines: 'loading', paymentTransactions: 'loading' },
      }),
      retry: jest.fn(),
    });
    const loadingMarkup = renderDashboard();
    expect(loadingMarkup).toContain('Memuat rekap keuangan...');
    expect(loadingMarkup).not.toContain('Denda lunas');
  });

  test('renders the production empty state when both finance sources have no records', () => {
    const markup = renderDashboard();

    expect(markup).toContain('Belum ada denda atau transaksi pada periode ini.');
    expect(markup).not.toContain('Total lunas');
  });
});
