import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableWithoutFeedback,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dimensions, spacing, typography } from '@/theme';
import { createThemedStyles, panelStyle } from '@/theme/styles';
import { ActionButton } from './ActionButton';

export interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDestructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'Ya',
  cancelLabel = 'Batal',
  isDestructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const styles = useStyles();
  const cancel = () => { if (!busy) onCancel(); };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={cancel}
    >
      <TouchableWithoutFeedback accessible={false} onPress={cancel}>
        <SafeAreaView style={styles.backdrop}>
          <TouchableWithoutFeedback accessible={false}>
            <View accessibilityViewIsModal style={styles.card}>
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              <Text style={styles.message}>{message}</Text>

              <View style={styles.buttonRow}>
                <ActionButton label={cancelLabel} variant="secondary" onPress={cancel} disabled={busy} />
                <ActionButton
                  label={confirmLabel}
                  variant={isDestructive ? 'danger' : 'primary'}
                  onPress={onConfirm}
                  disabled={busy}
                />
              </View>
            </View>
          </TouchableWithoutFeedback>
        </SafeAreaView>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const useStyles = createThemedStyles((colors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.lg,
  },
  card: {
    ...panelStyle(colors),
    width: '100%',
    maxWidth: dimensions.panelWidth,
    padding: spacing.lg,
  },
  title: {
    ...typography.sectionTitle,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  message: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.md,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.sm,
  },
}));

export default ConfirmModal;
