import { Text, View } from 'react-native';
import { radius, spacing, typography } from '@/theme';
import { createThemedStyles } from '@/theme/styles';

export function AiSupportNotice() {
  const styles = useStyles();
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Informasi Analisis AI</Text>
      <Text style={styles.text}>
        Kategori dan analisis sentimen AI hanya bersifat pendukung untuk membantu pemeriksaan Asprak, bukan penentu otomatis persetujuan izin.
      </Text>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    gap: 4,
  },
  title: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  text: {
    color: colors.text,
    ...typography.body,
  },
}));
