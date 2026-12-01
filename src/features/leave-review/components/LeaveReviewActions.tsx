import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmModal } from '@/components/common/ConfirmModal';
import { approveLeave, rejectLeave } from '../service';
import type { LeaveReviewRecord } from '../types';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, panelStyle, fieldStyle } from '@/theme/styles';

export interface LeaveReviewActionsProps {
  record: LeaveReviewRecord;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

function errorMessage(code: string) {
  switch (code) {
    case 'FORBIDDEN': return 'Anda tidak berwenang meninjau pengajuan ini.';
    case 'CONFLICT': return 'Pengajuan sudah ditinjau oleh pengguna lain.';
    case 'NETWORK_ERROR': return 'Koneksi bermasalah. Silakan coba lagi.';
    case 'UNAUTHENTICATED': return 'Sesi akun berakhir. Silakan login kembali.';
    case 'NOT_FOUND': return 'Pengajuan izin tidak ditemukan.';
    case 'VALIDATION_ERROR': return 'Data review tidak valid.';
    default: return 'Review izin gagal diproses. Silakan coba lagi.';
  }
}

export function LeaveReviewActions({ record, onSuccess, onError }: LeaveReviewActionsProps) {
  const styles = useStyles();
  const colors = usePalette();
  const [processing, setProcessing] = useState<'approve' | 'reject' | null>(null);
  const [approveVisible, setApproveVisible] = useState(false);
  const [rejectVisible, setRejectVisible] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const decisionLocked = useRef(false);

  async function confirmApprove() {
    if (decisionLocked.current) return;
    decisionLocked.current = true;
    setApproveVisible(false);
    setProcessing('approve');
    const result = await approveLeave(record.sessionId, record.studentId);
    if (result.ok) {
      onSuccess('Pengajuan izin disetujui.');
    } else {
      decisionLocked.current = false;
      setProcessing(null);
      onError(errorMessage(result.error.code));
    }
  }

  async function confirmReject() {
    if (decisionLocked.current) return;
    const note = reviewNote.trim();
    if (note.length < 5 || note.length > 500) {
      setNoteError('Catatan penolakan harus berisi 5–500 karakter.');
      return;
    }
    decisionLocked.current = true;
    setNoteError(null);
    setRejectVisible(false);
    setProcessing('reject');
    const result = await rejectLeave(record.sessionId, record.studentId, note);
    if (result.ok) {
      setReviewNote('');
      onSuccess('Pengajuan izin ditolak.');
    } else {
      decisionLocked.current = false;
      setProcessing(null);
      onError(errorMessage(result.error.code));
    }
  }

  return (
    <>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          disabled={processing !== null}
          onPress={() => setApproveVisible(true)}
          style={({ pressed }) => [
            styles.button,
            styles.approve,
            processing !== null && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          {processing === 'approve' ? (
            <ActivityIndicator color={colors.onPrimary} size="small" />
          ) : (
            <Text style={[styles.buttonText, styles.approveText]}>✓ Setujui Izin</Text>
          )}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={processing !== null}
          onPress={() => setRejectVisible(true)}
          style={({ pressed }) => [
            styles.button,
            styles.reject,
            processing !== null && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          {processing === 'reject' ? (
            <ActivityIndicator color={colors.onDanger} size="small" />
          ) : (
            <Text style={styles.buttonText}>✕ Tolak Izin</Text>
          )}
        </Pressable>
      </View>

      <ConfirmModal
        visible={approveVisible}
        title="Setujui Pengajuan Izin?"
        message="Keputusan ini akan disimpan sebagai keputusan manual asisten. Praktikan akan ditandai hadir dengan status izin."
        confirmLabel="Setujui Sekarang"
        cancelLabel="Batal"
        onCancel={() => setApproveVisible(false)}
        onConfirm={confirmApprove}
      />

      <Modal visible={rejectVisible} transparent animationType="fade" onRequestClose={() => setRejectVisible(false)}>
        <SafeAreaView style={styles.backdrop}>
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text accessibilityRole="header" style={styles.title}>Tolak Pengajuan Izin?</Text>
            <Text style={styles.message}>Masukkan alasan penolakan untuk praktikan (5–500 karakter).</Text>
            <TextInput
              accessibilityLabel="Catatan penolakan"
              multiline
              maxLength={500}
              onChangeText={(value) => { setReviewNote(value); setNoteError(null); }}
              placeholder="Contoh: Surat keterangan dokter belum dilampirkan atau tidak valid"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              value={reviewNote}
            />
            <Text style={styles.counter}>{reviewNote.length}/500</Text>
            {noteError ? <Text accessibilityRole="alert" style={styles.error}>{noteError}</Text> : null}
            <View style={styles.dialogActions}>
              <Pressable accessibilityRole="button" onPress={() => setRejectVisible(false)} style={styles.cancelButton}>
                <Text style={styles.cancelText}>Batal</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={confirmReject} style={styles.rejectButton}>
                <Text style={styles.buttonText}>Tolak Izin</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const useStyles = createThemedStyles((colors) => ({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.md },
  button: {
    flexGrow: 1,
    flexBasis: 128,
    minHeight: dimensions.touchTarget,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  approve: { backgroundColor: colors.primary },
  reject: { backgroundColor: colors.dangerAction },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.85 },
  approveText: { color: colors.onPrimary },
  buttonText: { ...typography.control, color: colors.onDanger, textAlign: 'center' },
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  dialog: { ...panelStyle(colors), width: '100%', maxWidth: dimensions.panelWidth, padding: spacing.lg, gap: spacing.sm },
  title: { ...typography.sectionTitle, color: colors.text },
  message: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  input: { ...fieldStyle(colors), minHeight: 100, textAlignVertical: 'top' },
  counter: { color: colors.textMuted, fontSize: 12, textAlign: 'right' },
  error: { color: colors.dangerText, fontSize: 13, fontWeight: '600' },
  dialogActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.xs },
  cancelButton: {
    minHeight: dimensions.touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  cancelText: { color: colors.text, fontWeight: '600', fontSize: 14 },
  rejectButton: {
    minHeight: dimensions.touchTarget,
    minWidth: 100,
    borderRadius: radius.md,
    backgroundColor: colors.dangerAction,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
}));
