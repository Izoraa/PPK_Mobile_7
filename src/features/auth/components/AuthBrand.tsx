import { Image, Text, View } from 'react-native';

import { colors as lightColors, radius, spacing, typography } from '@/theme';
import { brandHeaderStyle, createThemedStyles } from '@/theme/styles';

export function AuthBrand() {
  const styles = useStyles();

  return (
    <View style={styles.brand}>
      <View aria-hidden style={styles.logoTile}>
        <Image source={require('@/assets/logos/LCI_standalone.png')} style={styles.logo} resizeMode="contain" />
      </View>
      <Text style={styles.name}>LabCheckIn</Text>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  brand: {
    ...brandHeaderStyle(colors),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
  },
  logoTile: { padding: spacing.sm, backgroundColor: lightColors.accentLight, borderRadius: radius.md },
  logo: { width: 30, height: 30 },
  name: { ...typography.sectionTitle, color: colors.text, flexShrink: 1 },
}));
