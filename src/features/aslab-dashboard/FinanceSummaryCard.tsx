import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/theme';
import type { DashboardFine, DashboardPaymentTransaction } from './types';

export type FinanceSummaryStatus = 'loading' | 'ready' | 'empty' | 'error';

export interface FinanceSummaryCardProps {
  fines: DashboardFine[];
  paymentTransactions: DashboardPaymentTransaction[];
  status: FinanceSummaryStatus;
  errorMessage?: string;
  onRetry?: () => void;
}

const FINANCE_PAGE_SIZE = 5;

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
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number' || typeof value === 'string') {
    const millis = new Date(value).getTime();
    return Number.isNaN(millis) ? -Infinity : millis;
  }
  if (value && typeof value === 'object' && 'toDate' in value
    && typeof (value as { toDate?: unknown }).toDate === 'function') {
    const date = (value as { toDate: () => Date }).toDate();
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date.getTime() : -Infinity;
  }
  return -Infinity;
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

function StatusTile({ label, value, tone }: { label: string; value: string | number; tone: 'success' | 'warning' | 'danger' | 'primary' }) {
  return (
    <View style={[styles.tile, styles[`tile${tone[0].toUpperCase()}${tone.slice(1)}` as 'tileSuccess' | 'tileWarning' | 'tileDanger' | 'tilePrimary']]}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

function FineDetail({ fine, transactions }: { fine: DashboardFine; transactions: DashboardPaymentTransaction[] }) {
  const linkedTransactions = getLinkedPaymentTransactions(fine, transactions);
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailText}>
        <Text style={styles.sessionTitle}>{fine.sessionTitle || fine.sessionId || 'Sesi praktikum'}</Text>
        <Text style={styles.message}>{fine.labName || 'Laboratorium belum tersedia'} · {fine.studentName || 'Praktikan'}</Text>
        <Text style={styles.message}>Denda: {fineStatusLabels[fine.status] || fine.status} · {formatAmount(fine.amount)}</Text>
        {linkedTransactions.length === 0 ? (
          <Text style={styles.transactionText}>Transaksi belum tersedia atau tidak dapat dihubungkan.</Text>
        ) : linkedTransactions.map((transaction) => (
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
}: FinanceSummaryCardProps) {
  const [visibleFineCount, setVisibleFineCount] = useState(FINANCE_PAGE_SIZE);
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
      ) : (
        <>
          <View style={styles.grid}>
            <StatusTile label="Denda lunas" value={paidFines.length} tone="success" />
            <StatusTile label="Total lunas" value={formatAmount(paidTotal)} tone="primary" />
            <StatusTile label="Denda belum bayar" value={unpaidFines.length} tone="warning" />
            <StatusTile label="Denda pending" value={pendingFines.length} tone="warning" />
            <StatusTile label="Denda gagal" value={failedFines.length} tone="danger" />
          </View>
          {getVisibleFinanceFines(fines, visibleFineCount).map((fine) => (
            <FineDetail key={fine.id} fine={fine} transactions={paymentTransactions} />
          ))}
          {visibleFineCount < fines.length ? (
            <Pressable
              onPress={() => setVisibleFineCount((current) => Math.min(current + FINANCE_PAGE_SIZE, fines.length))}
              accessibilityRole="button"
              style={styles.loadMoreButton}
            >
              <Text style={styles.loadMoreText}>Muat lebih banyak</Text>
            </Pressable>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: spacing.sm, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.neutralBg, borderWidth: 1, borderColor: colors.border, gap: spacing.xs },
  title: { color: colors.text, fontSize: 12, fontWeight: '700' },
  messageRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  message: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  errorContent: { gap: spacing.xs },
  retryText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  tile: { flex: 1, minWidth: '45%', padding: spacing.xs, borderRadius: radius.sm, borderWidth: 1 },
  tileSuccess: { backgroundColor: colors.successBg, borderColor: colors.successBorder },
  tileWarning: { backgroundColor: colors.warningBg, borderColor: colors.warningBorder },
  tileDanger: { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
  tilePrimary: { backgroundColor: colors.primaryLight, borderColor: '#C7D7FE' },
  value: { color: colors.text, fontSize: 16, fontWeight: '800' },
  label: { color: colors.textMuted, fontSize: 10, fontWeight: '700', marginTop: 1 },
  detailRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingVertical: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border },
  detailText: { flex: 1 },
  sessionTitle: { color: colors.text, fontSize: 12, fontWeight: '700' },
  transactionText: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  loadMoreButton: { alignItems: 'center', paddingVertical: spacing.xs },
  loadMoreText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
});
