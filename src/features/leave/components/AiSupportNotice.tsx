import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '@/theme';

export function AiSupportNotice() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Informasi Analisis AI</Text>
      <Text style={styles.text}>
        Kategori dan analisis sentimen AI hanya bersifat pendukung untuk membantu pemeriksaan Asprak, bukan penentu otomatis persetujuan izin.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: '#C7D7FE',
    gap: 4,
  },
  title: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  text: {
    color: colors.text,
    fontSize: 12,
    lineHeight: 18,
  },
});