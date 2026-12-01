import React from 'react';
import { Text, View } from 'react-native';
import { dimensions, radius, spacing, typography } from '@/theme';
import { createThemedStyles, panelStyle } from '@/theme/styles';

export interface EmptyStateProps {
  title: string;
  message?: string;
  icon?: string;
}

export function EmptyState({ title, message, icon }: EmptyStateProps) {
  const styles = useStyles();

  return (
    <View style={styles.container}>
      {icon ? (
        <View aria-hidden style={styles.iconTile}>
          <Text style={styles.icon}>{icon}</Text>
        </View>
      ) : null}
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: {
    ...panelStyle(colors),
    width: '100%',
    maxWidth: dimensions.panelWidth,
    alignSelf: 'center',
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTile: {
    width: dimensions.touchTarget,
    minHeight: dimensions.touchTarget,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  icon: {
    fontSize: 24,
  },
  title: {
    ...typography.sectionTitle,
    color: colors.text,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  message: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: 'center',
    maxWidth: 280,
  },
}));

export default EmptyState;
