import { ActivityIndicator, Text, View } from 'react-native';

import type { SessionParticipationSummary } from '@/features/attendance/types';
import { radius, spacing, typography } from '@/theme';
import { createThemedStyles, usePalette } from '@/theme/styles';

export type SessionParticipationSummaryStatus = 'loading' | 'ready' | 'unavailable' | 'error';

export interface SessionParticipationSummaryCardProps {
  summary?: SessionParticipationSummary | null;
  status?: SessionParticipationSummaryStatus;
  errorMessage?: string;
  onRetry?: () => void;
}

function SummaryTile({ label, value, tone }: { label: string; value: number; tone: 'success' | 'warning' | 'primary' | 'danger' }) {
  const styles = useStyles();
  return (
    <View style={[styles.tile, styles[`tile${tone[0].toUpperCase()}${tone.slice(1)}` as 'tileSuccess' | 'tileWarning' | 'tilePrimary' | 'tileDanger']]}>
      <Text style={[styles.value, styles[`text${tone[0].toUpperCase()}${tone.slice(1)}` as 'textSuccess' | 'textWarning' | 'textPrimary' | 'textDanger']]}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

export function SessionParticipationSummaryCard({
  summary = null,
  status = 'unavailable',
  errorMessage,
  onRetry,
}: SessionParticipationSummaryCardProps) {
  const styles = useStyles();
  const colors = usePalette();
  const canShowSummary = status === 'ready' && summary !== null;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Ringkasan kehadiran dan izin</Text>

      {status === 'loading' ? (
        <View style={styles.messageRow}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.message}>Memuat ringkasan...</Text>
        </View>
      ) : status === 'error' ? (
        <View style={styles.errorContent}>
          <Text style={styles.message}>{errorMessage || 'Ringkasan belum dapat dimuat.'}</Text>
          {onRetry ? <Text style={styles.retryText} accessibilityRole="button" onPress={onRetry}>Coba lagi</Text> : null}
        </View>
      ) : status === 'unavailable' || !canShowSummary ? (
        <Text style={styles.message}>Ringkasan belum dapat dimuat karena akses data participation belum tersedia.</Text>
      ) : (
        <View style={styles.grid}>
          <SummaryTile label="Hadir" value={summary.attendanceCount} tone="success" />
          {summary.lateCount !== null ? (
            <SummaryTile label="Terlambat" value={summary.lateCount} tone="warning" />
          ) : null}
          <SummaryTile label="Izin menunggu" value={summary.pendingLeaveCount} tone="warning" />
          <SummaryTile label="Izin disetujui" value={summary.approvedLeaveCount} tone="primary" />
          <SummaryTile label="Izin ditolak" value={summary.rejectedLeaveCount} tone="danger" />
        </View>
      )}

      {status === 'ready' && canShowSummary && summary.lateCount === null ? (
        <Text style={styles.lateNotice}>Terlambat: data keterlambatan belum tersedia.</Text>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: {
    marginTop: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.neutralBg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
  },
  title: { ...typography.control, color: colors.text },
  messageRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  message: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  errorContent: { gap: spacing.xs },
  retryText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  tile: { flex: 1, minWidth: '45%', padding: spacing.xs, borderRadius: radius.sm, borderWidth: 1 },
  tileSuccess: { backgroundColor: colors.successBg, borderColor: colors.successBorder },
  tileWarning: { backgroundColor: colors.warningBg, borderColor: colors.warningBorder },
  tilePrimary: { backgroundColor: colors.primaryLight, borderColor: colors.infoBorder },
  tileDanger: { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
  value: { fontSize: 18, fontWeight: '800' },
  textSuccess: { color: colors.successText },
  textWarning: { color: colors.warningText },
  textPrimary: { color: colors.primary },
  textDanger: { color: colors.dangerText },
  label: { color: colors.textMuted, fontSize: 10, fontWeight: '700', marginTop: 1 },
  lateNotice: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
}));
