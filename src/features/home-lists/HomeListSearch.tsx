import { Pressable, Text, TextInput, View } from 'react-native';

import { dimensions, spacing, typography } from '@/theme';
import { contentColumn, createThemedStyles, fieldStyle, usePalette } from '@/theme/styles';

export const noSearchResults = 'Tidak ada hasil pencarian';
export const searchEmptyMessage = 'Coba kata kunci lain.';

export function HomeListSearch({ value, onChangeText, label }: {
  value: string;
  onChangeText: (value: string) => void;
  label: string;
}) {
  const styles = useStyles();
  const colors = usePalette();

  return (
    <View style={styles.row}>
      <TextInput
        accessibilityLabel={label}
        style={styles.input}
        placeholder={label}
        placeholderTextColor={colors.textMuted}
        value={value}
        onChangeText={onChangeText}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {value.length > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Hapus kata kunci" style={styles.clear} onPress={() => onChangeText('')}>
          <Text style={styles.clearText}>Hapus</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  row: { ...contentColumn, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  input: { ...fieldStyle(colors), flex: 1, minWidth: 0 },
  clear: { minHeight: dimensions.touchTarget, justifyContent: 'center', paddingHorizontal: spacing.xs },
  clearText: { ...typography.control, color: colors.primary },
}));
