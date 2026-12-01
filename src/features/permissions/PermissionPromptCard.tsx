import { Linking, Pressable, Text, View } from 'react-native';

import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles } from '@/theme/styles';
import { PERMISSION_METADATA, type PermissionType } from './types';

interface PermissionPromptCardProps {
  type: PermissionType;
  canAskAgain?: boolean;
  onRequestPermission: () => void;
  onCancel?: () => void;
}

export function PermissionPromptCard({
  type,
  canAskAgain = true,
  onRequestPermission,
  onCancel,
}: PermissionPromptCardProps) {
  const styles = useStyles();
  const meta = PERMISSION_METADATA[type];

  const handleOpenSettings = async () => {
    try {
      await Linking.openSettings();
    } catch {
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.icon}>{type === 'camera' ? '📷' : type === 'location' ? '📍' : '🔔'}</Text>
        <Text accessibilityRole="header" style={styles.title}>{meta.title}</Text>
      </View>

      <Text style={styles.description}>{meta.description}</Text>

      <View style={styles.impactBox}>
        <Text style={styles.impactTitle}>Fitur yang terdampak:</Text>
        <Text style={styles.impactText}>{meta.impactMessage}</Text>
      </View>

      <Text style={styles.actionGuide}>{meta.actionGuide}</Text>

      <View style={styles.buttonContainer}>
        {canAskAgain ? (
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            onPress={onRequestPermission}
          >
            <Text style={styles.primaryButtonText}>Izinkan Akses</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.settingsButton, pressed && styles.pressed]}
            onPress={handleOpenSettings}
          >
            <Text style={styles.settingsButtonText}>Buka Pengaturan Perangkat</Text>
          </Pressable>
        )}

        {onCancel && (
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}
            onPress={onCancel}
          >
            <Text style={styles.cancelButtonText}>Batal</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  icon: {
    fontSize: 24,
  },
  title: {
    ...typography.sectionTitle,
    color: colors.text,
  },
  description: {
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
  },
  impactBox: {
    backgroundColor: colors.warningBg,
    borderRadius: radius.md,
    padding: spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.warningBorder,
    marginVertical: spacing.xs,
  },
  impactTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.warningText,
    marginBottom: 2,
  },
  impactText: {
    fontSize: 13,
    color: colors.warningText,
    lineHeight: 18,
  },
  actionGuide: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 17,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  primaryButton: {
    flex: 1,
    minHeight: dimensions.touchTarget,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  primaryButtonText: {
    color: colors.onPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  settingsButton: {
    flex: 1,
    minHeight: dimensions.touchTarget,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  settingsButtonText: {
    color: colors.onPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  cancelButton: {
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancelButtonText: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.85,
  },
}));
