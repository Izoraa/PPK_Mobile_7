import { useSnackbar } from '@/components/common/Snackbar';
import { useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';

import { ConfirmModal } from '@/components/common/ConfirmModal';
import { CONFIRM_OPEN_SESSION, CONFIRM_CLOSE_SESSION } from '@/utils/messages';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, panelStyle } from '@/theme/styles';
import {
  openSession as openSessionService,
  closeSession as closeSessionService,
  type SessionDoc,
} from '@/features/practicum';
import {
  getSessionControlState,
  type SessionListenerStatus,
} from './sessionControlState';
import { APP_TIME_ZONE } from '@/utils/timeZone';

export interface SessionControlProps {
  sessionId: string;
  session: SessionDoc | null;
  listenerStatus: SessionListenerStatus;
  listenerError?: string | null;
  onRetry?: () => void;
}

type ModalAction = 'open' | 'close' | null;

export function SessionControl({
  session,
  sessionId,
  listenerStatus,
  listenerError,
  onRetry,
}: SessionControlProps) {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const colors = usePalette();
  const [pendingAction, setPendingAction] = useState<ModalAction>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!session) {
    if (listenerStatus === 'error') {
      return (
        <View style={styles.container}>
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{listenerError}</Text>
            <TouchableOpacity
            accessibilityRole="button"
              style={styles.retryButton}
              onPress={onRetry}
              activeOpacity={0.8}
            >
              <Text style={styles.retryButtonText}>Coba lagi</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    return (
      <View style={styles.container}>
        <View style={styles.loadingBox}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>Memuat status sesi...</Text>
        </View>
      </View>
    );
  }

  const controlState = getSessionControlState(session, listenerStatus);
  const { listenerReady, canOpen } = controlState;
  const hasSchedule = Boolean(session.startsAt && session.endsAt);
  const scheduledStart = session.startsAt?.toDate().toLocaleString('id-ID', {
    timeZone: APP_TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  const openError = hasSchedule
    ? `Sesi hanya bisa dibuka setelah melewati atau sama dengan jam mulai (${scheduledStart}).`
    : 'Jadwal belum tersedia. Periksa jadwal sesi sebelum membuka sesi.';
  const openedTime = session.openedAt?.toDate().toLocaleTimeString('id-ID', {
    timeZone: APP_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });

  const handleConfirm = async () => {
    const action = pendingAction;
    setPendingAction(null);
    setErrorMsg(null);

    if (listenerStatus !== 'ready') {
      setErrorMsg('Status sesi belum terbaru. Tunggu sampai data sesi berhasil dimuat lalu coba lagi.');
      return;
    }

    setSubmitting(true);

    if (action === 'open') {
      if (!canOpen) {
        setErrorMsg(openError);
        setSubmitting(false);
        return;
      }
      const res = await openSessionService(sessionId);
      if (res.ok) {
        showSnackbar('success', 'Sesi berhasil dibuka.');
      } else {
        showSnackbar('error', res.error.message || 'Gagal membuka sesi.');
      }
    } else if (action === 'close') {
      const res = await closeSessionService(sessionId);
      if (res.ok) {
        showSnackbar('success', 'Sesi berhasil ditutup.');
      } else {
        showSnackbar('error', res.error.message || 'Gagal menutup sesi.');
      }
    }
    setSubmitting(false);
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={styles.header}>Pengelolaan Sesi</Text>
        <View style={styles.roleTag}>
          <Text style={styles.roleTagText}>Akses Asisten</Text>
        </View>
      </View>

      {errorMsg ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>⚠️ {errorMsg}</Text>
        </View>
      ) : null}

      {listenerStatus === 'error' ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{listenerError}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.retryButton}
            onPress={onRetry}
            activeOpacity={0.8}
          >
            <Text style={styles.retryButtonText}>Coba lagi</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* S2-SRS-20: Sesi not_open -> Buka Sesi */}
      {session.status === 'not_open' && (
        <View style={styles.content}>
          <Text style={styles.description}>
            Sesi praktikum belum dibuka. Buka sesi agar praktikan dapat mulai memindai kode QR atau mengajukan izin.
          </Text>
          {listenerReady && !canOpen && (
            <View style={styles.notStartedNotice}>
              <Text style={styles.notStartedText}>
                ⚠️ {openError}
              </Text>
            </View>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            style={[
              styles.button,
              styles.openButton,
              (!canOpen || submitting || !listenerReady) && styles.disabledButton,
            ]}
            onPress={() => setPendingAction('open')}
            accessibilityState={{ busy: submitting, disabled: submitting || !canOpen || !listenerReady }}
            disabled={submitting || !canOpen || !listenerReady}
            activeOpacity={0.8}
          >
            {submitting ? (
              <ActivityIndicator color={colors.disabledText} size="small" />
            ) : (
              <Text style={[styles.buttonText, styles.openText, (!canOpen || !listenerReady) && styles.disabledText]}>
                {canOpen ? 'Buka Sesi' : hasSchedule ? 'Belum Memasuki Jam Mulai' : 'Jadwal Belum Tersedia'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* S2-SRS-20: Sesi open -> Tutup Sesi */}
      {session.status === 'open' && (
        <View style={styles.content}>
          <View style={styles.liveBanner}>
            <View style={styles.liveDot} />
            <Text style={styles.liveBannerText}>
              Sesi sedang berlangsung
              {openedTime ? ` (sejak ${openedTime})` : ''}
            </Text>
          </View>
          <Text style={styles.description}>
            Tutup sesi setelah seluruh rangkaian praktikum dan presensi selesai dilakukan.
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.button, styles.closeButton, (submitting || !listenerReady) && styles.disabledButton]}
            onPress={() => setPendingAction('close')}
            accessibilityState={{ busy: submitting, disabled: submitting || !listenerReady }}
            disabled={submitting || !listenerReady}
            activeOpacity={0.8}
          >
            {submitting ? (
              <ActivityIndicator color={colors.disabledText} size="small" />
            ) : (
              <Text style={[styles.buttonText, styles.closeText, !listenerReady && styles.disabledText]}>Tutup Sesi Praktikum</Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* Sesi closed */}
      {session.status === 'closed' && (
        <View style={styles.closedInfoBox}>
          <Text style={styles.closedInfoTitle}>Sesi Telah Ditutup</Text>
          <Text style={styles.closedInfoText}>
            Presensi telah dikunci. Anda masih dapat meninjau rekap kehadiran dan verifikasi izin praktikan.
          </Text>
        </View>
      )}

      <ConfirmModal
        visible={pendingAction !== null}
        title={pendingAction === 'open' ? CONFIRM_OPEN_SESSION.title : CONFIRM_CLOSE_SESSION.title}
        message={pendingAction === 'open' ? CONFIRM_OPEN_SESSION.message : CONFIRM_CLOSE_SESSION.message}
        confirmLabel={pendingAction === 'open' ? 'Buka Sekarang' : 'Tutup Sekarang'}
        cancelLabel="Batal"
        isDestructive={pendingAction === 'close'}
        onConfirm={handleConfirm}
        onCancel={() => setPendingAction(null)}
      />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: {
    ...panelStyle(colors),
    padding: spacing.lg,
    gap: spacing.md,
    marginVertical: spacing.md,
  },
  headerRow: {
    flexWrap: 'wrap',
    gap: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  header: { ...typography.sectionTitle, color: colors.text },
  roleTag: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  roleTagText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  content: {
    gap: spacing.md,
  },
  description: {
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
  },
  liveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.successBg,
    borderWidth: 1,
    borderColor: colors.successBorder,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.success,
  },
  liveBannerText: {
    flexShrink: 1,
    color: colors.successText,
    fontSize: 13,
    fontWeight: '600',
  },
  button: {
    minHeight: dimensions.touchTarget,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  openButton: {
    backgroundColor: colors.primary,
  },
  closeButton: {
    backgroundColor: colors.dangerAction,
  },
  disabledButton: {
    backgroundColor: colors.disabledBg,
  },
  notStartedNotice: {
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: radius.sm,
    padding: spacing.sm,
  },
  notStartedText: {
    color: colors.warningText,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  buttonText: { ...typography.control, textAlign: 'center' },
  openText: { color: colors.onPrimary },
  closeText: { color: colors.onDanger },
  disabledText: { color: colors.disabledText },
  errorBox: {
    backgroundColor: colors.dangerBg,
    borderColor: colors.dangerBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorText: {
    color: colors.dangerText,
    fontSize: 13,
    fontWeight: '500',
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  loadingText: {
    color: colors.textMuted,
    fontSize: 13,
  },
  retryButton: {
    minHeight: dimensions.touchTarget,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
  },
  retryButtonText: {
    color: colors.onPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  closedInfoBox: {
    backgroundColor: colors.neutralBg,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  closedInfoTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 4,
  },
  closedInfoText: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
}));

export default SessionControl;
