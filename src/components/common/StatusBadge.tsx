import { radius, spacing, typography } from '@/theme';
import { usePalette } from '@/theme/styles';
import { StyleSheet, Text, View } from 'react-native';

export type SessionStatus = 'not_open' | 'open' | 'closed';

export interface StatusBadgeProps {
  status: SessionStatus | string;
  size?: 'sm' | 'md';
}

type Tone = 'neutral' | 'success' | 'danger' | 'warning' | 'info';

const STATUS_CONFIG: Partial<Record<string, { label: string; tone: Tone }>> = {
  not_open: { label: 'Belum dibuka', tone: 'neutral' },
  open: { label: 'Dibuka', tone: 'success' },
  closed: { label: 'Ditutup', tone: 'danger' },
  pending: { label: 'Menunggu', tone: 'warning' },
  approved: { label: 'Disetujui', tone: 'success' },
  rejected: { label: 'Ditolak', tone: 'danger' },
  present: { label: 'Hadir', tone: 'success' },
  late: { label: 'Terlambat', tone: 'warning' },
  leave: { label: 'Izin', tone: 'info' },
  alpha: { label: 'Alpha', tone: 'danger' },
  on_time: { label: 'Tepat Waktu', tone: 'success' },
  excused_absence: { label: 'Izin (Bebas Denda)', tone: 'info' },
  unpaid: { label: 'Belum dibayar', tone: 'warning' },
  'Belum dibayar': { label: 'Belum dibayar', tone: 'warning' },
  'Menunggu pembayaran': { label: 'Menunggu pembayaran', tone: 'info' },
  paid: { label: 'Lunas', tone: 'success' },
  Lunas: { label: 'Lunas', tone: 'success' },
  success: { label: 'Berhasil', tone: 'success' },
  Berhasil: { label: 'Berhasil', tone: 'success' },
  failed: { label: 'Gagal', tone: 'danger' },
  'Pembayaran gagal': { label: 'Pembayaran gagal', tone: 'danger' },
  'Gagal atau kedaluwarsa': { label: 'Gagal atau kedaluwarsa', tone: 'danger' },
  positive: { label: 'Positif', tone: 'success' },
  neutral: { label: 'Netral', tone: 'info' },
  negative: { label: 'Negatif', tone: 'warning' },
};

export function StatusBadge({ status, size = 'md' }: StatusBadgeProps) {
  const colors = usePalette();
  const config = Object.prototype.hasOwnProperty.call(STATUS_CONFIG, status) ? STATUS_CONFIG[status] : undefined;
  const tone = config?.tone ?? 'neutral';
  const textColor = colors[`${tone}Text`];

  const isSmall = size === 'sm';

  return (
    <View
      style={[
        styles.badge,
        isSmall && styles.badgeSm,
        { backgroundColor: colors[`${tone}Bg`], borderColor: colors[`${tone}Border`] },
      ]}
    >
      <View style={[styles.dot, isSmall && styles.dotSm, { backgroundColor: textColor }]} />
      <Text style={[styles.text, isSmall && styles.textSm, { color: textColor }]}>
        {config?.label ?? status}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 1,
    borderRadius: radius.sm,
    maxWidth: '100%',
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  badgeSm: {
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs - 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotSm: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  text: {
    ...typography.caption,
    flexShrink: 1,
    fontWeight: '600',
  },
  textSm: {
    fontSize: 11,
    lineHeight: 16,
  },
});

export default StatusBadge;
