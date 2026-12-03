import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, spacing, dimensions } from '@/theme';
import { createThemedStyles, usePalette, panelStyle } from '@/theme/styles';
import { APP_TIME_ZONE, formatWibDateInput, formatWibTimeInput, parseWibDateTime } from '@/utils/timeZone';

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
};

function toClockTime(date: Date): string {
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${hour}:${minute}`;
}

export function SessionTimeField({ label, value, onChange, disabled }: Props) {
  const styles = useStyles();
  const colors = usePalette();
  const colorScheme = useColorScheme();
  const [draft, setDraft] = useState<Date | null>(null);
  const isAndroid = Platform.OS === 'android';

  function open() {
    const now = new Date();
    const date = formatWibDateInput(now);
    const time = parseWibDateTime(date, value) ?? now;
    if (isAndroid) {
      // Android carries clock fields in local time. Use a fixed date independent of the session day.
      const [hour, minute] = formatWibTimeInput(time).split(':').map(Number);
      setDraft(new Date(2024, 0, 15, hour, minute));
      return;
    }
    setDraft(time);
  }

  function confirm(date: Date) {
    onChange(isAndroid ? toClockTime(date) : formatWibTimeInput(date));
    setDraft(null);
  }

  if (Platform.OS === 'web') {
    return <input type="time" aria-label={label} value={value} disabled={disabled}
      onChange={(event) => onChange(event.currentTarget.value)}
      style={{ width: '100%', minHeight: 48, boxSizing: 'border-box', padding: '0 12px',
        border: `1px solid ${colors.border}`, borderRadius: radius.md, backgroundColor: colors.surface,
        color: colors.text, fontSize: 16, opacity: disabled ? 0.65 : 1 }} />;
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? `${label}, ${value}` : label}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={open}
        style={[styles.field, disabled && styles.disabled]}
      >
        <Text style={value ? styles.value : styles.placeholder}>{value || 'Pilih jam'}</Text>
      </Pressable>
      {draft && !disabled && (isAndroid ? (
        <DateTimePicker value={draft} mode="time" presentation="dialog" is24Hour
          onValueChange={(_event, date) => confirm(date)} onDismiss={() => setDraft(null)} />
      ) : (
        <Modal visible transparent animationType="fade" onRequestClose={() => setDraft(null)}>
          <SafeAreaView style={styles.backdrop}>
            <View style={styles.dialog}>
              <Text accessibilityRole="header" style={styles.value}>{label}</Text>
              <DateTimePicker value={draft} mode="time" display="spinner" timeZoneName={APP_TIME_ZONE}
                themeVariant={colorScheme} onValueChange={(_event, date) => setDraft(date)} />
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={() => setDraft(null)} style={styles.action}>
                  <Text style={styles.actionLabel}>Batal</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => confirm(draft)} style={styles.action}>
                  <Text style={styles.actionLabel}>Pilih</Text>
                </Pressable>
              </View>
            </View>
          </SafeAreaView>
        </Modal>
      ))}
    </>
  );
}

const useStyles = createThemedStyles((colors) => ({
  field: {
    minHeight: dimensions.touchTarget, justifyContent: 'center', paddingHorizontal: spacing.md,
    borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, backgroundColor: colors.surface,
  },
  disabled: { opacity: 0.65 },
  value: { color: colors.text, fontSize: 16 },
  placeholder: { color: colors.textMuted, fontSize: 16 },
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.scrim },
  dialog: { ...panelStyle(colors), width: '100%', maxWidth: dimensions.panelWidth, alignSelf: 'center', gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.sm },
  action: { minHeight: dimensions.touchTarget, justifyContent: 'center', paddingHorizontal: spacing.md },
  actionLabel: { color: colors.primary, fontWeight: '600' },
}));
