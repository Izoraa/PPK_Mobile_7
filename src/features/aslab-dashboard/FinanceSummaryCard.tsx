import { ActivityIndicator, Text, View } from 'react-native';

import { StatusBadge } from '@/components/common/StatusBadge';
import { HomeListHeading } from '@/features/home-lists/HomeListHeading';
import { HOME_LIST_LIMIT } from '@/features/home-lists/priority';
import { spacing, typography } from '@/theme';
import { createThemedStyles, panelStyle, usePalette } from '@/theme/styles';
import { timestampToDate } from '@/utils/format';
import type { DashboardFine, DashboardPaymentTransaction } from './types';

export type FinanceSummaryStatus = 'loading' | 'ready' | 'empty' | 'error';

export interface FinanceSummaryCardProps {
  fines: DashboardFine[];
  paymentTransactions: DashboardPaymentTransaction[];
  status: FinanceSummaryStatus;
  errorMessage?: string;
  onRetry?: () => void;
  period?: string;
  fullList?: boolean;
  transactionFineId?: string;
}

const fineStatusLabels: Record<string, string> = {
  unpaid: 'Belum dibayar',
  pending: 'Menunggu pembayaran',
  paid: 'Lunas',
  failed: 'Gagal',
};

const paymentStatusLabels: Record<string, string> = {
  pending: 'Menunggu pembayaran',
  success: 'Berhasil',
  failed: 'Gagal atau kedaluwarsa',
};

function formatAmount(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

function timestampMillis(value: unknown): number {
  return timestampToDate(value)?.getTime() ?? -Infinity;
}

export function getLinkedPaymentTransactions(
  fine: DashboardFine,
  transactions: DashboardPaymentTransaction[],
): DashboardPaymentTransaction[] {
  return transactions
    .filter((transaction) => transaction.fineId === fine.id && transaction.orderId.trim())
    .sort((first, second) => (
      timestampMillis(second.createdAt) - timestampMillis(first.createdAt)
      || second.orderId.localeCompare(first.orderId)
    ));
}

export function getVisibleFinanceFines(fines: DashboardFine[], visibleCount: number) {
  return fines.slice(0, Math.max(0, visibleCount));
}

function FineDetail({ fine, transactions, fullTransactions, period }: {
  fine: DashboardFine;
  transactions: DashboardPaymentTransaction[];
  fullTransactions?: boolean;
  period?: string;
}) {
  const styles = useStyles();
  const linkedTransactions = getLinkedPaymentTransactions(fine, transactions);
  const visibleTransactions = fullTransactions ? linkedTransactions : linkedTransactions.slice(0, HOME_LIST_LIMIT);
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailText}>
        <Text style={styles.sessionTitle}>{fine.sessionTitle || fine.sessionId || 'Sesi praktikum'}</Text>
        <Text style={styles.message}>{fine.labName || 'Laboratorium belum tersedia'} · {fine.studentName || 'Praktikan'}</Text>
        <Text style={styles.message}>Denda: {fineStatusLabels[fine.status] || fine.status} · {formatAmount(fine.amount)}</Text>
        {!fullTransactions && linkedTransactions.length > HOME_LIST_LIMIT ? (
          <HomeListHeading title="Transaksi Pembayaran" section="transactions" count={linkedTransactions.length} period={period} id={fine.id} compact />
        ) : null}
        {linkedTransactions.length === 0 ? (
          <Text style={styles.transactionText}>Transaksi belum tersedia atau tidak dapat dihubungkan.</Text>
        ) : visibleTransactions.map((transaction) => (
          <Text key={transaction.orderId} style={styles.transactionText}>
            {paymentStatusLabels[transaction.status] || transaction.status} · {formatAmount(transaction.amount)}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function FinanceSummaryCard({
  fines,
  paymentTransactions,
  status,
  errorMessage,
  onRetry,
  period,
  fullList,
  transactionFineId,
}: FinanceSummaryCardProps) {
  const styles = useStyles();
  const colors = usePalette();
  const transactionFine = fines.find((fine) => fine.id === transactionFineId);
  const paidFines = fines.filter((fine) => fine.status === 'paid');
  const unpaidFines = fines.filter((fine) => fine.status === 'unpaid');
  const pendingFines = fines.filter((fine) => fine.status === 'pending');
  const failedFines = fines.filter((fine) => fine.status === 'failed');
  const paidTotal = paidFines.reduce((total, fine) => total + fine.amount, 0);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Rekap denda dan pembayaran</Text>
      {status === 'loading' ? (
        <View style={styles.messageRow}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.message}>Memuat rekap keuangan...</Text>
        </View>
      ) : status === 'error' ? (
        <View style={styles.errorContent}>
          <Text style={styles.message}>{errorMessage || 'Rekap keuangan belum dapat dimuat.'}</Text>
          {onRetry ? <Text style={styles.retryText} accessibilityRole="button" onPress={onRetry}>Coba lagi</Text> : null}
        </View>
      ) : status === 'empty' ? (
        <Text style={styles.message}>Belum ada denda atau transaksi pada periode ini.</Text>
      ) : transactionFineId ? (
        transactionFine
          ? <FineDetail fine={transactionFine} transactions={paymentTransactions} fullTransactions />
          : <Text style={styles.message}>Data transaksi tidak tersedia pada periode ini.</Text>
      ) : (
        <>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Total lunas</Text>
            <Text style={styles.value}>{formatAmount(paidTotal)}</Text>
          </View>
          <View style={styles.statusList}>
            {([
              ['paid', paidFines.length],
              ['unpaid', unpaidFines.length],
              ['pending', pendingFines.length],
              ['failed', failedFines.length],
            ] as const).map(([key, count]) => (
              <View key={key} style={styles.summaryRow}>
                <View style={styles.statusLabel}>
                  <StatusBadge size="sm" status={key === 'pending' ? fineStatusLabels.pending : key} />
                </View>
                <Text style={styles.value}>{count}</Text>
              </View>
            ))}
          </View>
          {(fullList ? fines : getVisibleFinanceFines(fines, HOME_LIST_LIMIT)).map((fine) => (
            <FineDetail key={fine.id} fine={fine} transactions={paymentTransactions} period={period} />
          ))}
        </>
      )}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: { ...panelStyle(colors), gap: spacing.sm },
  title: { ...typography.control, color: colors.text },
  messageRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  message: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  errorContent: { gap: spacing.xs },
  retryText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  summaryLabel: { ...typography.control, color: colors.textMuted, flexShrink: 1 },
  statusList: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm, gap: spacing.xs },
  statusLabel: { flex: 1 },
  value: { ...typography.control, color: colors.text, fontVariant: ['tabular-nums'] },
  detailRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingVertical: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border },
  detailText: { flex: 1 },
  sessionTitle: { color: colors.text, fontSize: 12, fontWeight: '700' },
  transactionText: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
}));
