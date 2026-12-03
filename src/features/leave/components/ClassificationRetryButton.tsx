import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useSnackbar } from '@/components/common/Snackbar';

import type { LeaveAiClassification } from '../types';
import { requestClassification } from '../aiService';
import { getErrorMessage } from '@/utils/errors';
import { timestampToDate } from '@/utils/format';
import { radius, spacing, dimensions } from '@/theme';
import { createThemedStyles, usePalette } from '@/theme/styles';

type Props = {
  sessionId: string;
  studentId: string;
  ai: Pick<LeaveAiClassification, 'status' | 'attemptCount'>
    & { startedAt: LeaveAiClassification['startedAt'] | string };
};

const MAX_ATTEMPTS = 3;
const PROCESSING_LEASE_MS = 60_000;
const RETRY_COOLDOWN_MS = 30_000;

export function ClassificationRetryButton({ sessionId, studentId, ai }: Props) {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const colors = usePalette();
  const [busy, setBusy] = useState(false);
  const [checkedAt, setCheckedAt] = useState(Date.now);
  const startedAt = timestampToDate(ai.startedAt);
  const canTry = ai.attemptCount < MAX_ATTEMPTS;
  const waitMs = ai.status === 'processing' ? PROCESSING_LEASE_MS : RETRY_COOLDOWN_MS;
  const waiting = ai.status === 'processing' || (ai.status === 'failed' && canTry);
  const retryAt = waiting && startedAt ? startedAt.getTime() + waitMs : null;
  const coolingDown = retryAt !== null && retryAt > checkedAt;

  useEffect(() => {
    if (retryAt === null || retryAt <= checkedAt) return;
    const timer = setTimeout(() => setCheckedAt(Date.now()), Math.max(0, retryAt - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [checkedAt, retryAt]);

  async function retry() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await requestClassification({ sessionId, studentId });
      if (result.ok) {
        if (result.data.aiStatus === 'succeeded') {
          showSnackbar('success', 'Hasil klasifikasi sudah tersedia.');
        } else if (result.data.aiStatus !== 'processing') {
          showSnackbar('error', 'Klasifikasi AI belum tersedia. Asisten tetap dapat memeriksa pengajuan.');
        }
      } else {
        showSnackbar('error', getErrorMessage(result.error.code));
      }
    } catch {
      showSnackbar('error', 'Layanan klasifikasi belum tersedia. Coba lagi nanti.');
    } finally {
      setBusy(false);
    }
  }

  if (ai.status === 'succeeded') return null;
  const retryLabel = ai.status === 'pending' ? 'Mulai klasifikasi AI' : 'Coba klasifikasi AI lagi';

  return (
    <View style={styles.container}>
      {busy || (ai.status === 'processing' && coolingDown) ? (
        <View accessibilityRole="progressbar" style={styles.progress}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.message}>Klasifikasi AI sedang diproses…</Text>
        </View>
      ) : coolingDown ? (
        <Text style={styles.message}>Tunggu sebentar sebelum mencoba klasifikasi lagi.</Text>
      ) : canTry || ai.status === 'processing' ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void retry()}
          style={styles.button}
        >
          <Text style={styles.label}>{canTry ? retryLabel : 'Periksa status klasifikasi'}</Text>
        </Pressable>
      ) : (
        <Text style={styles.message}>Batas percobaan klasifikasi tercapai. Asisten tetap dapat memeriksa.</Text>
      )}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: { gap: spacing.xs, marginTop: spacing.xs },
  progress: { minHeight: dimensions.touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  button: {
    minHeight: dimensions.touchTarget,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.sm,
  },
  label: { color: colors.primary, fontWeight: '600' },
  message: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
}));
