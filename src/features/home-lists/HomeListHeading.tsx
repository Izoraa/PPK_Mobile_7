import { Link, type Href } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { dimensions, spacing, typography } from '@/theme';
import { createThemedStyles } from '@/theme/styles';
import { HOME_LIST_LIMIT } from './priority';

export const homeListTitles = {
  classes: 'Daftar Kelas',
  sessions: 'Jadwal Praktikum',
  applicants: 'Permohonan Akun Asisten',
  laboratories: 'Status setiap laboratorium',
  'lab-sessions': 'Sesi Laboratorium',
  schedule: 'Jadwal berjalan dan mendatang',
  history: 'Riwayat kegiatan laboratorium',
  finance: 'Riwayat keuangan',
  transactions: 'Transaksi Pembayaran',
} as const;

export type HomeListSection = keyof typeof homeListTitles;

export function HomeListHeading({ title, section, count, period, id, compact = false }: {
  title: string;
  section: HomeListSection;
  count: number;
  period?: string;
  id?: string;
  compact?: boolean;
}) {
  const styles = useStyles();
  const query = [
    period && `period=${encodeURIComponent(period)}`,
    id && `id=${encodeURIComponent(id)}`,
  ].filter(Boolean).join('&');
  const href = `/home-list/${section}${query ? `?${query}` : ''}` as Href;
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" style={[styles.title, compact && styles.compactTitle]}>{title}</Text>
      {count > HOME_LIST_LIMIT ? (
        <Link href={href} asChild>
          <Pressable accessibilityRole="link" accessibilityLabel={`Lihat semua: ${title}`} style={styles.link}>
            <Text style={styles.linkText}>Lihat Semua</Text>
          </Pressable>
        </Link>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.sectionTitle, color: colors.text, flex: 1 },
  compactTitle: { ...typography.control, color: colors.text },
  link: { minHeight: dimensions.touchTarget, justifyContent: 'center' },
  linkText: { ...typography.control, color: colors.primary },
}));
