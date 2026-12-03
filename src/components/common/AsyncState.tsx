import type { ReactNode } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { EmptyState } from '@/components/common/EmptyState';
import { ActionButton } from '@/components/common/ActionButton';
import type { AppErrorCode } from '@/types';
import { getErrorMessage } from '@/utils/errors';
import { dimensions, radius, spacing, typography } from '@/theme';
import { createThemedStyles, panelStyle, usePalette } from '@/theme/styles';

type AsyncStatus = 'loading' | 'empty' | 'error' | 'ready';

type Props = {
  status: AsyncStatus;
  children?: ReactNode;
  error?: {
    code: AppErrorCode;
    retryable: boolean;
  } | null;
  fromCache?: boolean;
  hasPendingWrites?: boolean;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyMessage?: string;
};

export function AsyncState({
  status,
  children,
  error,
  fromCache = false,
  hasPendingWrites = false,
  onRetry,
  emptyTitle = 'Belum ada data',
  emptyMessage = 'Data akan muncul di sini jika tersedia.',
}: Props) {
  const styles = useStyles();
  const colors = usePalette();
  const notices = (
    <>
      {fromCache ? (
        <View style={styles.noticeCard}>
          <Text style={styles.notice}>
            Menampilkan data tersimpan (luring). Data ini belum diverifikasi dari server.
          </Text>
        </View>
      ) : null}
      {hasPendingWrites ? (
        <View style={[styles.noticeCard, styles.pendingCard]}>
          <Text style={[styles.notice, styles.pendingNotice]}>
            Perubahan lokal sedang disinkronkan ke server…
          </Text>
        </View>
      ) : null}
    </>
  );

  if (status === 'loading') {
    return (
      <View style={styles.container}>
        {notices}
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text accessibilityLiveRegion="polite" style={styles.body}>Memuat data…</Text>
        </View>
      </View>
    );
  }

  if (status === 'error') {
    const errorCode = error?.code ?? 'SERVICE_UNAVAILABLE';
    const canRetry = Boolean(error?.retryable && onRetry);

    return (
      <View style={styles.container}>
        {notices}
        <View style={styles.errorCard}>
          <View aria-hidden style={styles.errorIconCircle}>
            <Text style={styles.errorIcon}>!</Text>
          </View>
          <Text accessibilityRole="header" style={styles.errorTitle}>Terjadi Kendala</Text>
          <Text accessibilityRole="alert" style={styles.error}>
            {getErrorMessage(errorCode)}
          </Text>

          {canRetry ? <ActionButton label="Coba lagi" onPress={onRetry} /> : null}
        </View>
      </View>
    );
  }

  if (status === 'empty') {
    return (
      <View style={styles.container}>
        {notices}
        <EmptyState title={emptyTitle} message={emptyMessage} />

        {onRetry ? (
          <ActionButton label="Muat ulang" variant="secondary" onPress={onRetry} style={styles.reload} />
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.ready}>
      {notices}
      {children}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
  ready: {
    flex: 1,
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
  },
  body: {
    ...typography.body,
    color: colors.textMuted,
    fontWeight: '500',
    textAlign: 'center',
  },
  noticeCard: {
    width: '100%',
    maxWidth: dimensions.contentWidth,
    alignSelf: 'center',
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.neutralBg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pendingCard: {
    backgroundColor: colors.warningBg,
    borderColor: colors.warningBorder,
  },
  notice: {
    color: colors.neutralText,
    fontSize: 13,
    lineHeight: 18,
  },
  pendingNotice: {
    color: colors.warningText,
  },
  errorCard: {
    ...panelStyle(colors),
    width: '100%',
    maxWidth: dimensions.panelWidth,
    alignItems: 'center',
    padding: spacing.lg,
  },
  errorIconCircle: {
    width: 40,
    minHeight: 40,
    borderRadius: radius.md,
    backgroundColor: colors.dangerBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  errorIcon: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.dangerText,
  },
  errorTitle: {
    ...typography.sectionTitle,
    color: colors.text,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  error: {
    ...typography.body,
    color: colors.dangerText,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  reload: {
    marginTop: spacing.md,
  },
}));
