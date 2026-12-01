import { Children, isValidElement, useState, type ReactNode } from 'react';
import { FlatList, Keyboard, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { dimensions, radius, spacing, typography } from '@/theme';
import { createThemedStyles, fieldStyle, panelStyle, usePalette } from '@/theme/styles';

type Option = { label: string; value: string };

type DropdownProps = {
  label: string;
  selectedValue: string;
  onValueChange: (value: string) => void;
  enabled?: boolean;
  children: ReactNode;
};

function DropdownItem(_props: Option) {
  return null;
}

export function Dropdown({ label, selectedValue, onValueChange, enabled = true, children }: DropdownProps) {
  const items = Children.toArray(children).flatMap((child) =>
    isValidElement<Option>(child) && child.type === DropdownItem ? [child.props] : [],
  );
  const selected = items.find((item) => item.value === selectedValue);
  const disabled = !enabled || items.length === 0
    || (items.length === 1 && items[0].value === selectedValue);

  if (Platform.OS === 'web') {
    return (
      <WebDropdown
        label={label}
        items={items}
        selectedValue={selected?.value}
        disabled={disabled}
        onValueChange={onValueChange}
      />
    );
  }

  return (
    <NativeDropdown
      label={label}
      items={items}
      selectedValue={selected?.value}
      disabled={disabled}
      onValueChange={onValueChange}
    />
  );
}

Dropdown.Item = DropdownItem;

type ControlProps = Pick<DropdownProps, 'label' | 'onValueChange'> & {
  items: Option[];
  selectedValue: string | undefined;
  disabled: boolean;
};

function WebDropdown({ label, items, selectedValue, disabled, onValueChange }: ControlProps) {
  const colors = usePalette();
  const styles = useStyles();
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.webContainer}>
      <select
        aria-label={label}
        disabled={disabled}
        value={selectedValue ?? ''}
        onChange={(event) => onValueChange(event.currentTarget.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          appearance: 'none',
          width: '100%',
          minHeight: dimensions.touchTarget,
          boxSizing: 'border-box',
          padding: `${spacing.sm}px ${spacing.xxl}px ${spacing.sm}px ${spacing.md}px`,
          border: `1px solid ${focused ? colors.primary : colors.borderStrong}`,
          borderRadius: radius.md,
          backgroundColor: disabled ? colors.disabledBg : colors.surfaceSubtle,
          color: disabled ? colors.disabledText : selectedValue ? colors.text : colors.textMuted,
          font: 'inherit',
          fontSize: 16,
          outline: focused ? `2px solid ${colors.accent}` : undefined,
          outlineOffset: 1,
        }}
      >
        {!items.some((item) => item.value === '') && selectedValue === undefined
          ? <option value="" disabled>Belum ada pilihan</option>
          : null}
        {items.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
      <View aria-hidden pointerEvents="none" style={styles.webIcon}>
        <View style={styles.chevron} />
      </View>
    </View>
  );
}

function NativeDropdown({ label, items, selectedValue, disabled, onValueChange }: ControlProps) {
  const styles = useStyles();
  const [expanded, setExpanded] = useState(false);
  const visible = expanded && !disabled;
  const current = items.find((item) => item.value === (selectedValue ?? ''));
  const valueLabel = current?.label ?? 'Belum ada pilihan';

  const close = () => setExpanded(false);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${valueLabel}`}
        accessibilityState={{ disabled, expanded: visible }}
        disabled={disabled}
        onPress={() => { Keyboard.dismiss(); setExpanded(true); }}
        style={({ pressed }) => [styles.field, disabled && styles.disabledField, pressed && styles.pressed]}
      >
        <Text style={[styles.fieldText, !selectedValue && styles.placeholder, disabled && styles.disabledText]}>
          {valueLabel}
        </Text>
        <View aria-hidden style={styles.chevron} />
      </Pressable>

      {visible ? (
        <Modal visible transparent animationType="fade" onRequestClose={close}>
          <SafeAreaView style={styles.backdrop}>
            <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
            <View accessibilityViewIsModal style={styles.panel}>
              <View style={styles.panelHeader}>
                <Text accessibilityRole="header" style={styles.title}>{label}</Text>
                <Pressable accessibilityRole="button" onPress={close} style={styles.closeButton}>
                  <Text style={styles.closeText}>Tutup</Text>
                </Pressable>
              </View>
              <FlatList
                data={items}
                keyExtractor={(item) => item.value}
                style={styles.options}
                renderItem={({ item }) => {
                  const selected = item.value === selectedValue;
                  return (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      onPress={() => {
                        close();
                        if (!selected) onValueChange(item.value);
                      }}
                      style={({ pressed }) => [
                        styles.option,
                        selected && styles.selectedOption,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.optionText, selected && styles.selectedText]}>{item.label}</Text>
                      {selected ? <Text aria-hidden style={styles.selectedText}>✓</Text> : null}
                    </Pressable>
                  );
                }}
              />
            </View>
          </SafeAreaView>
        </Modal>
      ) : null}
    </>
  );
}

const useStyles = createThemedStyles((colors) => ({
  webContainer: { position: 'relative', width: '100%' },
  webIcon: { position: 'absolute', right: spacing.md, top: 18 },
  field: { ...fieldStyle(colors), flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  fieldText: { flex: 1, fontSize: 16, color: colors.text },
  placeholder: { color: colors.textMuted },
  disabledField: { backgroundColor: colors.disabledBg },
  disabledText: { color: colors.disabledText },
  chevron: {
    width: 9,
    height: 9,
    borderColor: colors.primary,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    transform: [{ rotate: '45deg' }, { translateY: -2 }],
  },
  backdrop: {
    flex: 1, justifyContent: 'center', padding: spacing.md, backgroundColor: colors.scrim,
  },
  panel: {
    ...panelStyle(colors), width: '100%', alignSelf: 'center', maxWidth: dimensions.formWidth,
    maxHeight: '90%', padding: 0, overflow: 'hidden',
  },
  panelHeader: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md,
    backgroundColor: colors.surface, borderBottomWidth: 2, borderBottomColor: colors.accent,
  },
  title: { flex: 1, ...typography.sectionTitle, color: colors.text, paddingVertical: spacing.sm },
  closeButton: { minHeight: dimensions.touchTarget, justifyContent: 'center', paddingHorizontal: spacing.sm },
  closeText: { ...typography.control, color: colors.primary },
  options: { flexGrow: 0, flexShrink: 1 },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: dimensions.touchTarget,
    padding: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  optionText: { flex: 1, ...typography.body, color: colors.text },
  selectedOption: { backgroundColor: colors.accentLight },
  selectedText: { color: colors.accentText, fontWeight: '700' },
  pressed: { opacity: 0.78 },
}));
