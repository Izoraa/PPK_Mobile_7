import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { StatusBadge } from '@/components/common/StatusBadge';
import type { PaymentCheckout } from '@/features/payments/paymentCheckoutService';
import { formatRupiah, paymentAttemptStatusLabels } from '@/features/payments/paymentPresentation';
import { mergePaymentAttemptStatus, watchPaymentStatus, type PaymentAttemptStatus } from '@/features/payments/paymentStatusService';
import type { PaymentStatusCheck } from '@/features/payments/usePaymentStatusChecks';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, panelStyle } from '@/theme/styles';

import type { createFineSessionReader, FineSession, StudentFine } from '../studentFinesService';
import { APP_TIME_ZONE } from '@/utils/timeZone';

type Props = {
  fine: StudentFine;
  studentId: string;
  orderId: string | null;
  checkoutLink: PaymentCheckout | null;
  creating: boolean;
  checkoutBusy: boolean;
  fromCache: boolean;
  readSession: ReturnType<typeof createFineSessionReader>;
  check: PaymentStatusCheck | undefined;
  onPay: () => void;
  onOpenCheckout: (payment: PaymentCheckout) => void;
  onCheckStatus: () => void;
};

const fineStatusLabels: Record<StudentFine['status'], string> = {
  unpaid: 'Belum dibayar',
  pending: 'pending', // The shared badge displays “Menunggu”.
  paid: 'Lunas',
  failed: 'Pembayaran gagal',
};

function formatFineDate(fine: StudentFine, session: FineSession | null): string {
  const sessionDate = session?.startsAt;
  if (sessionDate) return sessionDate.toLocaleDateString('id-ID', { timeZone: APP_TIME_ZONE, dateStyle: 'long' });
  if (fine.createdAt) {
    return `Tagihan dibuat ${fine.createdAt.toLocaleDateString('id-ID', { timeZone: APP_TIME_ZONE, dateStyle: 'long' })}`;
  }
  return 'Tanggal tidak tersedia';
}

export function StudentFineCard({
  fine, studentId, orderId, checkoutLink, creating, checkoutBusy, fromCache,
  check, readSession, onPay, onOpenCheckout, onCheckStatus,
}: Props) {
  const styles = useStyles();
  const [paymentSnapshot, setPaymentSnapshot] = useState<{ orderId: string; status?: PaymentAttemptStatus }>();
  const paymentWatch = useRef<ReturnType<typeof watchPaymentStatus> | null>(null);
  const [session, setSession] = useState<FineSession | null>(null);
  const fineId = fine.id;
  const { sessionId } = fine;

  useEffect(() => {
    if (fromCache) return;
    let active = true;
    void readSession(sessionId).then((details) => { if (active) setSession(details); });
    return () => { active = false; };
  }, [fromCache, readSession, sessionId]);

  useEffect(() => {
    if (!orderId) return;
    const watch = watchPaymentStatus({ fineId, orderId }, studentId, (status) => {
      setPaymentSnapshot((previous) => ({
        orderId,
        status: mergePaymentAttemptStatus(previous?.orderId === orderId ? previous.status : undefined, status),
      }));
    });
    paymentWatch.current = watch;
    return () => {
      watch.stop();
      paymentWatch.current = null;
    };
  }, [fineId, orderId, studentId]);

  useEffect(() => {
    // The parent fine query already reports changes to this row.
    paymentWatch.current?.refresh();
  }, [fineId, fine.orderId, fine.status, fine.updatedAt, fromCache, orderId, studentId]);

  const snapshotStatus = paymentSnapshot && paymentSnapshot.orderId === orderId ? paymentSnapshot.status : undefined;
  const status = mergePaymentAttemptStatus(snapshotStatus, check?.status);
  const canPay = !fromCache && fine.status !== 'paid' && status !== 'success';
  const retry = fine.status === 'failed' || status === 'failed';
  const paymentLabel = retry ? 'Coba Bayar Lagi'
    : fine.status === 'pending' || orderId ? 'Lanjutkan Pembayaran' : 'Bayar Denda';
  const disabled = checkoutBusy || check?.checking === true;
  const openLink = canPay && !retry ? checkoutLink : null;

  return (
    <View style={styles.card}>
      <Text style={styles.sessionTitle}>{fine.sessionTitle ?? session?.title ?? 'Judul sesi tidak tersedia'}</Text>
      <Text style={styles.body}>{formatFineDate(fine, session)}</Text>
      <Text style={styles.body}>Terlambat {fine.lateMinutes} menit</Text>
      <Text style={styles.amount}>{formatRupiah(fine.amount)}</Text>
      <Text style={styles.label}>Status tagihan</Text>
      <StatusBadge status={fineStatusLabels[fine.status]} size="sm" />

      {orderId && (
        <View style={styles.attempt}>
          <Text style={styles.label}>Status transaksi</Text>
          <Text accessibilityLiveRegion="polite" style={styles.body}>
            {status ? paymentAttemptStatusLabels[status] : 'Belum terverifikasi'}
          </Text>
          <Text style={styles.body}>Nomor pesanan {orderId}</Text>
          {status !== 'success' && (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: check?.checking, disabled }}
              disabled={disabled}
              onPress={onCheckStatus}
              style={({ pressed }) => [styles.statusButton, (disabled || pressed) && styles.pressed]}
            >
              <Text style={styles.statusButtonText}>
                {check?.checking ? 'Memeriksa status…' : 'Periksa Status'}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      {openLink && !disabled && (
        <Link
          href={openLink.redirectUrl}
          target="_blank"
          rel="noopener noreferrer"
          onPress={() => onOpenCheckout(openLink)}
          style={[styles.payButton, styles.payButtonText, styles.payLink]}
        >
          Buka Halaman Pembayaran
        </Link>
      )}
      {canPay && !openLink && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled, busy: creating }}
          disabled={disabled}
          onPress={onPay}
          style={({ pressed }) => [styles.payButton, (disabled || pressed) && styles.pressed]}
        >
          <Text style={styles.payButtonText}>
            {creating ? 'Menyiapkan pembayaran…' : paymentLabel}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  card: { ...panelStyle(colors), gap: spacing.sm },
  body: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  label: { color: colors.text, fontSize: 14, fontWeight: '600' },
  sessionTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  amount: { ...typography.sectionTitle, color: colors.primary, fontVariant: ['tabular-nums'] },
  attempt: {
    gap: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  payButton: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  payButtonText: { color: colors.onPrimary, fontSize: 14, fontWeight: '700' },
  payLink: { lineHeight: 28 },
  statusButton: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: dimensions.touchTarget },
  statusButtonText: { color: colors.primary, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.7 },
}));
