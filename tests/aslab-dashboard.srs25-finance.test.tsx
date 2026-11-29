import React from 'react';

const { renderToStaticMarkup } = require('react-dom/server') as {
  renderToStaticMarkup: (element: React.ReactElement) => string;
};

jest.mock('react-native', () => {
  const ReactRuntime = require('react') as typeof React;
  const host = (tag: string) => (props: Record<string, unknown>) => {
    const { children, style: _style, accessibilityRole: _accessibilityRole, ...rest } = props;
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

import { FinanceSummaryCard, getLinkedPaymentTransactions, getVisibleFinanceFines } from '@/features/aslab-dashboard/FinanceSummaryCard';
import { filterFinanceRecordsByPeriod } from '@/features/aslab-dashboard/service';
import { mapFine } from '@/features/aslab-dashboard/service';
import type { DashboardFine, DashboardPaymentTransaction } from '@/features/aslab-dashboard/types';

const fines: DashboardFine[] = [
  {
    id: 'fine-paid',
    studentName: 'Student Paid',
    sessionTitle: 'Sesi Pagi',
    labName: 'Lab Jaringan',
    sessionId: 'session-1',
    labId: 'lab-1',
    amount: 15000,
    lateMinutes: 5,
    status: 'paid',
    latestOrderId: 'order-1',
    createdAt: new Date('2025-01-06T02:00:00.000Z'),
    paidAt: new Date('2025-01-06T03:00:00.000Z'),
  },
  {
    id: 'fine-pending',
    studentName: 'Student Pending',
    sessionTitle: 'Sesi Siang',
    labName: 'Lab Jaringan',
    sessionId: 'session-2',
    labId: 'lab-1',
    amount: 20000,
    lateMinutes: 12,
    status: 'pending',
    latestOrderId: 'order-2',
    createdAt: new Date('2025-01-07T02:00:00.000Z'),
    paidAt: null,
  },
  {
    id: 'fine-outside',
    studentName: 'Student Outside',
    sessionTitle: 'Sesi Lama',
    labName: 'Lab Jaringan',
    sessionId: 'session-3',
    labId: 'lab-1',
    amount: 30000,
    lateMinutes: 20,
    status: 'failed',
    latestOrderId: null,
    createdAt: new Date('2025-01-12T02:00:00.000Z'),
    paidAt: null,
  },
];

const transactions: DashboardPaymentTransaction[] = [
  {
    id: 'tx-success',
    orderId: 'order-1',
    fineId: 'fine-paid',
    sessionId: 'session-1',
    sessionTitle: 'Sesi Pagi',
    labId: 'lab-1',
    amount: 15000,
    status: 'success',
    createdAt: new Date('2025-01-06T04:00:00.000Z'),
    paidAt: new Date('2025-01-06T04:00:00.000Z'),
  },
  {
    id: 'tx-pending',
    orderId: 'order-2',
    fineId: 'fine-pending',
    sessionId: 'session-2',
    sessionTitle: 'Sesi Siang',
    labId: 'lab-1',
    amount: 20000,
    status: 'pending',
    createdAt: new Date('2025-01-07T04:00:00.000Z'),
    paidAt: null,
  },
];

describe('SRS25 Aslab finance dashboard', () => {
  test('maps latestOrderId from the production fine document', () => {
    expect(mapFine('fine-1', { latestOrderId: 'order-latest', status: 'paid' }).latestOrderId).toBe('order-latest');
    expect(mapFine('fine-2', { latestOrderId: null, status: 'unpaid' }).latestOrderId).toBeNull();
  });

  test('uses the production period helper with an exclusive end boundary', () => {
    const records = [
      { createdAt: new Date('2025-01-06T00:00:00.000Z'), id: 'start' },
      { createdAt: new Date('2025-01-07T00:00:00.000Z'), id: 'end' },
    ];

    expect(filterFinanceRecordsByPeriod(records, {
      start: new Date('2025-01-06T00:00:00.000Z'),
      end: new Date('2025-01-07T00:00:00.000Z'),
    }).map((record) => record.id)).toEqual(['start']);
  });

  test('renders fine statuses, paid total, payment statuses, and per-session detail', () => {
    const markup = renderToStaticMarkup(React.createElement(FinanceSummaryCard, {
      fines: fines.slice(0, 2),
      paymentTransactions: transactions,
      status: 'ready',
    }));

    expect(markup).toContain('Denda lunas');
    expect(markup).toContain('Total lunas');
    expect(markup).toContain('15.000');
    expect(markup).toContain('Denda belum bayar');
    expect(markup).toContain('Denda pending');
    expect(markup).toContain('Berhasil · Rp 15.000');
    expect(markup).toContain('Sesi Pagi');
    expect(markup).toContain('Sesi Siang');
  });

  test('keeps all aggregates independent from paginated detail rendering', () => {
    const manyFines = Array.from({ length: 7 }, (_, index) => ({
      ...fines[1],
      id: `fine-${index}`,
      status: index % 2 === 0 ? 'pending' : 'unpaid',
    }));

    expect(getVisibleFinanceFines(manyFines, 5)).toHaveLength(5);
    expect(getVisibleFinanceFines(manyFines, 10)).toHaveLength(7);
    const markup = renderToStaticMarkup(React.createElement(FinanceSummaryCard, {
      fines: manyFines,
      paymentTransactions: [],
      status: 'ready',
    }));
    expect(markup).toContain('Denda belum bayar');
    expect(markup).toContain('Denda pending');
    expect(markup).toContain('Muat lebih banyak');
  });

  test('links transactions by fine and identifies latestOrderId independently of array order', () => {
    const fine = { ...fines[0], latestOrderId: 'order-new' };
    const linked = getLinkedPaymentTransactions(fine, [
      { ...transactions[0], orderId: 'order-old', id: 'tx-old', createdAt: new Date('2025-01-06T05:00:00.000Z') },
      { ...transactions[0], orderId: 'order-new', id: 'tx-new', createdAt: new Date('2025-01-06T04:00:00.000Z') },
      { ...transactions[0], orderId: 'unrelated', id: 'tx-other', fineId: 'other-fine' },
    ]);
    expect(linked.map((transaction) => transaction.orderId)).toEqual(['order-old', 'order-new']);
    expect(linked.find((transaction) => transaction.orderId === fine.latestOrderId)?.orderId).toBe('order-new');
    expect(linked).not.toContainEqual(expect.objectContaining({ orderId: 'unrelated' }));
  });

  test('renders an empty state without inventing financial numbers', () => {
    const markup = renderToStaticMarkup(React.createElement(FinanceSummaryCard, {
      fines: [],
      paymentTransactions: [],
      status: 'empty',
    }));

    expect(markup).toContain('Belum ada denda atau transaksi pada periode ini.');
    expect(markup).not.toContain('Denda lunas');
  });

  test('renders loading and permission errors instead of zero values', () => {
    const loading = renderToStaticMarkup(React.createElement(FinanceSummaryCard, {
      fines: [],
      paymentTransactions: [],
      status: 'loading',
    }));
    expect(loading).toContain('Memuat rekap keuangan...');
    expect(loading).not.toContain('Denda lunas');

    const error = renderToStaticMarkup(React.createElement(FinanceSummaryCard, {
      fines: [],
      paymentTransactions: [],
      status: 'error',
      errorMessage: 'Akses rekap keuangan belum diizinkan oleh Firestore Rules.',
    }));
    expect(error).toContain('Akses rekap keuangan belum diizinkan');
    expect(error).not.toContain('Total lunas');
  });
});
