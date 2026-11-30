import { colors, radius, spacing } from '@/theme';
import { StyleSheet, Text, View } from 'react-native';

export type SessionStatus = 'not_open' | 'open' | 'closed';

export interface StatusBadgeProps {
  status: SessionStatus | string;
  size?: 'sm' | 'md';
}

interface StatusStyleConfig {
  label: string;
  bg: string;
  border: string;
  text: string;
  dot: string;
}

const STATUS_CONFIG: Record<string, StatusStyleConfig> = {
  not_open: {
    label: 'Belum dibuka',
    bg: colors.neutralBg,
    border: colors.neutralBorder,
    text: colors.neutralText,
    dot: colors.neutral,
  },
  open: {
    label: 'Dibuka',
    bg: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
    dot: colors.success,
  },
  closed: {
    label: 'Ditutup',
    bg: colors.dangerBg,
    border: colors.dangerBorder,
    text: colors.dangerText,
    dot: colors.danger,
  },
  pending: {
    label: 'Menunggu',
    bg: colors.warningBg,
    border: colors.warningBorder,
    text: colors.warningText,
    dot: colors.warning,
  },
  approved: {
    label: 'Disetujui',
    bg: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
    dot: colors.success,
  },
  rejected: {
    label: 'Ditolak',
    bg: colors.dangerBg,
    border: colors.dangerBorder,
    text: colors.dangerText,
    dot: colors.danger,
  },
  present: {
    label: 'Hadir',
    bg: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
    dot: colors.success,
  },
  late: {
    label: 'Terlambat',
    bg: colors.warningBg,
    border: colors.warningBorder,
    text: colors.warningText,
    dot: colors.warning,
  },
  leave: {
    label: 'Izin',
    bg: colors.primaryLight,
    border: '#C7D7FE',
    text: colors.primary,
    dot: colors.primary,
  },
  alpha: {
    label: 'Alpha',
    bg: colors.dangerBg,
    border: colors.dangerBorder,
    text: colors.dangerText,
    dot: colors.danger,
  },
  on_time: {
    label: 'Tepat Waktu',
    bg: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
    dot: colors.success,
  },
  excused_absence: {
    label: 'Izin (Bebas Denda)',
    bg: colors.primaryLight,
    border: '#C7D7FE',
    text: colors.primary,
    dot: colors.primary,
  },
  unpaid: {
    label: 'Belum dibayar',
    bg: colors.warningBg,
    border: colors.warningBorder,
    text: colors.warningText,
    dot: colors.warning,
  },
  'Belum dibayar': {
    label: 'Belum dibayar',
    bg: colors.warningBg,
    border: colors.warningBorder,
    text: colors.warningText,
    dot: colors.warning,
  },
  paid: {
    label: 'Lunas',
    bg: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
    dot: colors.success,
  },
  Lunas: {
    label: 'Lunas',
    bg: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
    dot: colors.success,
  },
  success: {
    label: 'Berhasil',
    bg: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
    dot: colors.success,
  },
  Berhasil: {
    label: 'Berhasil',
    bg: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
    dot: colors.success,
  },
  failed: {
    label: 'Gagal',
    bg: colors.dangerBg,
    border: colors.dangerBorder,
    text: colors.dangerText,
    dot: colors.danger,
  },
  'Pembayaran gagal': {
    label: 'Pembayaran gagal',
    bg: colors.dangerBg,
    border: colors.dangerBorder,
    text: colors.dangerText,
    dot: colors.danger,
  },
  'Gagal atau kedaluwarsa': {
    label: 'Gagal atau kedaluwarsa',
    bg: colors.dangerBg,
    border: colors.dangerBorder,
    text: colors.dangerText,
    dot: colors.danger,
  },
  positive: {
    label: 'Positif',
    bg: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
    dot: colors.success,
  },
  neutral: {
    label: 'Netral',
    bg: colors.primaryLight,
    border: '#C7D7FE',
    text: colors.primary,
    dot: colors.primary,
  },
  negative: {
    label: 'Negatif',
    bg: colors.warningBg,
    border: colors.warningBorder,
    text: colors.warningText,
    dot: colors.warning,
  },
};

export function StatusBadge({ status, size = 'md' }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status] ?? {
    label: status,
    bg: colors.neutralBg,
    border: colors.neutralBorder,
    text: colors.neutralText,
    dot: colors.neutral,
  };

  const isSmall = size === 'sm';

  return (
    <View
      style={[
        styles.badge,
        isSmall && styles.badgeSm,
        { backgroundColor: config.bg, borderColor: config.border },
      ]}
    >
      <View style={[styles.dot, isSmall && styles.dotSm, { backgroundColor: config.dot }]} />
      <Text style={[styles.text, isSmall && styles.textSm, { color: config.text }]}>
        {config.label}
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
    borderRadius: radius.full,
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
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  textSm: {
    fontSize: 11,
    letterSpacing: 0.1,
  },
});

export default StatusBadge;
