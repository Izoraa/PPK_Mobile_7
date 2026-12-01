import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { colors, darkColors, dimensions, radius, spacing, type Palette } from '@/theme';

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? darkColors : colors;
}

export function createThemedStyles<const T extends Record<string, ViewStyle | TextStyle | ImageStyle>>(
  create: (palette: Palette) => T,
) {
  const light = StyleSheet.create(create(colors));
  const dark = StyleSheet.create(create(darkColors));

  return function useThemedStyles() {
    return useColorScheme() === 'dark' ? dark : light;
  };
}

export function panelStyle(palette: Palette) {
  return {
    backgroundColor: palette.surface,
    borderColor: palette.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
  };
}

export const contentColumn = {
  alignSelf: 'center',
  width: '100%',
  maxWidth: dimensions.contentWidth,
} as const;

export function topBarStyle(palette: Palette) {
  return {
    minHeight: 56,
    justifyContent: 'center',
    padding: spacing.sm,
    backgroundColor: palette.surface,
    borderBottomWidth: 2,
    borderBottomColor: palette.accent,
  } as const;
}

export function brandHeaderStyle(palette: Palette) {
  return {
    backgroundColor: palette.surface,
    borderBottomWidth: 3,
    borderBottomColor: palette.accent,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  };
}

export function fieldStyle(palette: Palette) {
  return {
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: palette.borderStrong,
    borderRadius: radius.md,
    backgroundColor: palette.surfaceSubtle,
    color: palette.text,
    fontSize: 16,
  };
}
