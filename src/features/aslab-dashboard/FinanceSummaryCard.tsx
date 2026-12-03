import { ActivityIndicator, Text, View } from 'react-native';
import { useState } from 'react';

import { StatusBadge } from '@/components/common/StatusBadge';
import { HomeListHeading } from '@/features/home-lists/HomeListHeading';
import { noSearchResults } from '@/features/home-lists/HomeListSearch';
import { HOME_LIST_LIMIT } from '@/features/home-lists/priority';
import { matchesSearch } from '@/utils/search';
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
  transactionPreviewLimit?: number;
  showAllTransactions?: boolean;
  transactionFineId?: string;
  searchTerms?: readonly string[];
}

const NO_SEARCH_TERMS: readonly string[] = [];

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

function reconciliationLabel(transaction: DashboardPaymentTransaction) {
  const labels: string[] = [];
  if (transaction.duplicateSettlementOf) labels.push(`Pembayaran ganda dari ${transaction.duplicateSettlementOf}`);
  if (transaction.reconciliationStatus === 'manual_review') labels.push('Perlu tinjauan manual');
  if (transaction.reconciliationStatus === 'retry_scheduled') labels.push('Menunggu percobaan rekonsiliasi');
  if (transaction.reconciliationStatus === 'verified') labels.push('Rekonsiliasi terverifikasi');
  return labels.join(' · ');
}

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

function FineDetail({ fine, transactions, fullTransactions, period, searchTerms = NO_SEARCH_TERMS }: {
  fine: DashboardFine;
  transactions: DashboardPaymentTransaction[];
  fullTransactions?: boolean;
  period?: string;
  searchTerms?: readonly string[];
}) {
  const styles = useStyles();
  const linkedTransactions = getLinkedPaymentTransactions(fine, transactions);
  const visibleTransactions = fullTransactions
    ? linkedTransactions.filter((transaction) => matchesSearch(
      searchTerms,
      transaction.orderId,
      paymentStatusLabels[transaction.status] || transaction.status,
      transaction.sessionTitle,
      formatAmount(transaction.amount),
    ))
    : linkedTransactions.slice(0, HOME_LIST_LIMIT);
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailText}>
        <Text style={styles.sessionTitle}>{fine.sessionTitle || fine.sessionId || 'Sesi praktikum'}</Text>
        <Text style={styles.message}>{fine.labName || 'Laboratorium belum tersedia'} · {fine.studentName || 'Praktikan'}</Text>
        <Text style={styles.message}>Denda: {fineStatusLabels[fine.status] || fine.status} · {formatAmount(fine.amount)}</Text>
        {fine.paymentReconciliationRequired ? <Text style={styles.transactionText}>Denda ditandai untuk rekonsiliasi.</Text> : null}
        {!fullTransactions && linkedTransactions.length > HOME_LIST_LIMIT ? (
          <HomeListHeading title="Transaksi Pembayaran" section="transactions" count={linkedTransactions.length} period={period} id={fine.id} compact />
        ) : null}
        {visibleTransactions.length === 0 ? (
          <Text style={styles.transactionText}>
            {searchTerms.length ? noSearchResults : 'Transaksi belum tersedia atau tidak dapat dihubungkan.'}
          </Text>
        ) : visibleTransactions.map((transaction) => (
          <Text key={transaction.orderId} style={styles.transactionText}>
            {fullTransactions ? `${transaction.orderId} · ` : ''}
            {paymentStatusLabels[transaction.status] || transaction.status} · {formatAmount(transaction.amount)}
            {reconciliationLabel(transaction) ? ` · ${reconciliationLabel(transaction)}` : ''}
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
  transactionPreviewLimit,
  showAllTransactions,
  transactionFineId,
  searchTerms = NO_SEARCH_TERMS,
}: FinanceSummaryCardProps) {
  const styles = useStyles();
  const colors = usePalette();
  const [showReconciliation, setShowReconciliation] = useState(false);
  const hasReconciliationFilter = !transactionFineId;
  const transactionFine = fines.find((fine) => fine.id === transactionFineId);
  const paidFines = fines.filter((fine) => fine.status === 'paid');
  const unpaidFines = fines.filter((fine) => fine.status === 'unpaid');
  const pendingFines = fines.filter((fine) => fine.status === 'pending');
  const failedFines = fines.filter((fine) => fine.status === 'failed');
  const paidTotal = paidFines.reduce((total, fine) => total + fine.amount, 0);
  const visibleFines = fullList
    ? fines.filter((fine) => matchesSearch(
      searchTerms, fine.studentName, fine.sessionTitle, fine.labName, fineStatusLabels[fine.status] || fine.status,
    ))
    : getVisibleFinanceFines(fines, HOME_LIST_LIMIT);

  const showTransactionRows = showAllTransactions || transactionPreviewLimit !== undefined;
  const transactionRows = showTransactionRows
    ? paymentTransactions.filter((transaction) => matchesSearch(
      searchTerms, transaction.orderId, paymentStatusLabels[transaction.status] || transaction.status,
      transaction.sessionTitle, formatAmount(transaction.amount),
    )).slice(0, transactionPreviewLimit ?? paymentTransactions.length)
    : [];
  const renderTransactions = () => transactionRows.length ? transactionRows.map((transaction) => (
    <View key={transaction.id} style={styles.detailRow}>
      <View style={styles.detailText}>
        <Text style={styles.sessionTitle}>{transaction.sessionTitle || 'Sesi praktikum'}</Text>
        <Text style={styles.message}>{transaction.orderId} · {paymentStatusLabels[transaction.status] || transaction.status}</Text>
        {reconciliationLabel(transaction) ? <Text style={styles.transactionText}>{reconciliationLabel(transaction)}</Text> : null}
        <Text style={styles.value}>{formatAmount(transaction.amount)}</Text>
      </View>
    </View>
  )) : <Text style={styles.message}>{searchTerms.length ? noSearchResults : 'Belum ada transaksi pada periode ini.'}</Text>;

  function renderReconciliation() {
    const groups = new Map<string, { fine?: DashboardFine; orders: DashboardPaymentTransaction[] }>();
    const finesById = new Map(fines.map((fine) => [fine.id, fine]));
    for (const fine of fines) {
      if (fine.paymentReconciliationRequired) groups.set(fine.id, { fine, orders: [] });
    }
    for (const order of paymentTransactions) {
      const key = order.fineId || order.id;
      if (!groups.has(key) && (order.duplicateSettlementOf || order.reconciliationStatus === 'manual_review'
        || order.reconciliationStatus === 'retry_scheduled')) groups.set(key, { fine: finesById.get(order.fineId), orders: [] });
    }
    for (const order of paymentTransactions) {
      groups.get(order.fineId || order.id)?.orders.push(order);
    }
    const matches = [...groups.entries()].filter(([key, { fine, orders }]) => matchesSearch(searchTerms,
      key, fine?.studentName, fine?.sessionTitle, ...orders.flatMap((order) => [
        order.orderId, order.sessionTitle, reconciliationLabel(order),
      ])));
    return matches.length ? matches.map(([key, { fine, orders }]) => (
      <View key={key} style={styles.detailRow}>
        <View style={styles.detailText}>
          <Text style={styles.sessionTitle}>{fine?.sessionTitle || orders[0]?.sessionTitle || 'Denda praktikum'}</Text>
          <Text selectable style={styles.message}>{fine || orders[0]?.fineId ? `ID denda ${key}` : 'Referensi denda tidak tersedia'}</Text>
          {fine?.paymentReconciliationRequired ? <Text style={styles.transactionText}>Denda ditandai untuk rekonsiliasi.</Text> : null}
          {orders.map((order) => (
            <Text selectable key={order.id} style={styles.transactionText}>
              {order.orderId} · {reconciliationLabel(order) || paymentStatusLabels[order.status] || order.status}
            </Text>
          ))}
        </View>
      </View>
    )) : <Text style={styles.message}>{searchTerms.length ? noSearchResults : 'Tidak ada penanda rekonsiliasi pada periode ini.'}</Text>;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Rekap denda dan pembayaran</Text>
      {hasReconciliationFilter ? (
        <Text accessibilityRole="button" accessibilityState={{ selected: showReconciliation }}
          style={styles.retryText} onPress={() => setShowReconciliation((current) => !current)}>
          {showReconciliation ? 'Kembali ke rekap' : 'Tinjau rekonsiliasi periode ini'}
        </Text>
      ) : null}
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
      ) : hasReconciliationFilter && showReconciliation ? renderReconciliation() : status === 'empty' ? (
        <Text style={styles.message}>Belum ada denda atau transaksi pada periode ini.</Text>
      ) : showAllTransactions ? renderTransactions() : transactionFineId ? (
        transactionFine
          ? <FineDetail fine={transactionFine} transactions={paymentTransactions} fullTransactions searchTerms={searchTerms} />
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
          {fullList && searchTerms.length > 0 && visibleFines.length === 0
            ? <Text style={styles.message}>{noSearchResults}</Text>
            : null}
          {showTransactionRows ? renderTransactions() : visibleFines.map((fine) => (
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
