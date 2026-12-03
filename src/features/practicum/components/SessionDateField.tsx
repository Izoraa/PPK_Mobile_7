import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Platform, Pressable, Text } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius } from '@/theme';
import { createThemedStyles, fieldStyle, usePalette } from '@/theme/styles';
import { APP_TIME_ZONE, formatWibDateInput, parseWibDateTime } from '@/utils/timeZone';

export function SessionDateField({ value, onChange, disabled }: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const styles = useStyles();
  const colors = usePalette();
  const colorScheme = useColorScheme();
  const [draft, setDraft] = useState<Date | null>(null);
  const isAndroid = Platform.OS === 'android';

  function open() {
    const date = value || formatWibDateInput(new Date());
    if (isAndroid) {
      // The Android picker exchanges local calendar fields. Use them only to carry the WIB date.
      const [year, month, day] = date.split('-').map(Number);
      setDraft(new Date(year, month - 1, day, 12));
      return;
    }
    setDraft(parseWibDateTime(date, '12:00'));
  }

  function select(date: Date) {
    if (!isAndroid) {
      onChange(formatWibDateInput(date));
      setDraft(null);
      return;
    }
    const year = String(date.getFullYear()).padStart(4, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    onChange(`${year}-${month}-${day}`);
    setDraft(null);
  }

  if (Platform.OS === 'web') {
    return (
      <input
        type="date"
        aria-label="Tanggal sesi (WIB)"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.value)}
        style={{
          width: '100%', minHeight: 48, boxSizing: 'border-box', padding: '0 12px',
          border: `1px solid ${colors.border}`, borderRadius: radius.md,
          backgroundColor: colors.surface, color: colors.text, fontSize: 16,
        }}
      />
    );
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? `Tanggal sesi (WIB), ${value}` : 'Pilih tanggal sesi (WIB)'}
        accessibilityState={{ disabled }}
        disabled={disabled}
        style={[styles.field, disabled && styles.disabled]}
        onPress={open}
      >
        <Text style={value ? styles.value : styles.placeholder}>{value || 'Pilih tanggal'}</Text>
      </Pressable>
      {draft && !disabled ? (
        <DateTimePicker
          value={draft}
          mode="date"
          presentation="dialog"
          timeZoneName={isAndroid ? undefined : APP_TIME_ZONE}
          themeVariant={isAndroid ? undefined : colorScheme}
          onValueChange={(_event, date) => select(date)}
          onDismiss={() => setDraft(null)}
        />
      ) : null}
    </>
  );
}

const useStyles = createThemedStyles((colors) => ({
  field: { ...fieldStyle(colors), justifyContent: 'center' },
  disabled: { backgroundColor: colors.disabledBg },
  value: { color: colors.text },
  placeholder: { color: colors.textMuted },
}));
