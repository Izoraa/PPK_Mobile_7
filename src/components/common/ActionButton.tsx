import { Pressable, Text, type PressableProps, type ViewStyle } from 'react-native';

import { dimensions, radius, spacing, typography } from '@/theme';
import { createThemedStyles } from '@/theme/styles';

type Props = Pick<PressableProps, 'onPress' | 'disabled'> & {
  label: string;
  variant?: 'primary' | 'secondary' | 'danger';
  style?: ViewStyle;
};

export function ActionButton({ label, variant = 'primary', style, disabled, onPress }: Props) {
  const styles = useStyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        style,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[
        styles.label,
        variant === 'secondary' && styles.secondaryLabel,
        variant === 'danger' && styles.dangerLabel,
        disabled && styles.disabledLabel,
      ]}>
        {label}
      </Text>
    </Pressable>
  );
}

const useStyles = createThemedStyles((colors) => ({
  button: {
    minHeight: dimensions.touchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  secondary: { backgroundColor: colors.surface, borderColor: colors.borderStrong },
  danger: { backgroundColor: colors.dangerAction, borderColor: colors.dangerAction },
  disabled: { backgroundColor: colors.disabledBg, borderColor: colors.disabledBg },
  pressed: { opacity: 0.82 },
  label: { ...typography.control, color: colors.onPrimary, textAlign: 'center' },
  secondaryLabel: { color: colors.text },
  dangerLabel: { color: colors.onDanger },
  disabledLabel: { color: colors.disabledText },
}));
