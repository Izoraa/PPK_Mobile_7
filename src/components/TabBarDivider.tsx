import { StyleSheet, View } from 'react-native';
import { usePalette } from '@/theme/styles';

/** Separator immediately above the tab bar. */
export function TabBarDivider() {
  const colors = usePalette();
  return <View pointerEvents="none" style={[styles.divider, { backgroundColor: colors.border }]} />;
}

const styles = StyleSheet.create({
  divider: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    left: 0,
    height: 1,
    zIndex: 10,
  },
});
