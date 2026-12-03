import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { spacing } from '@/theme';

const icons = {
  approve: { ios: 'checkmark', android: 'check', web: 'check' },
  assistant: { ios: 'person', android: 'person', web: 'person' },
  class: { ios: 'books.vertical', android: 'menu_book', web: 'menu_book' },
  clipboard: { ios: 'list.clipboard', android: 'content_paste', web: 'content_paste' },
  deny: { ios: 'xmark', android: 'close', web: 'close' },
  download: { ios: 'arrow.down.to.line', android: 'download', web: 'download' },
  fine: { ios: 'banknote', android: 'payments', web: 'payments' },
  info: { ios: 'info.circle', android: 'info', web: 'info' },
  lab: { ios: 'building.2', android: 'apartment', web: 'apartment' },
  location: { ios: 'location', android: 'location_on', web: 'location_on' },
  staff: { ios: 'person.badge.shield.checkmark', android: 'admin_panel_settings', web: 'admin_panel_settings' },
  students: { ios: 'person.2', android: 'group', web: 'group' },
  time: { ios: 'clock', android: 'schedule', web: 'schedule' },
  transfer: { ios: 'arrow.left.arrow.right', android: 'swap_horiz', web: 'swap_horiz' },
  upload: { ios: 'arrow.up.doc', android: 'upload_file', web: 'upload_file' },
  warning: { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' },
} satisfies Record<string, SymbolViewProps['name']>;

export function CoordinatorIconLabel({ icon, children, style }: {
  icon: keyof typeof icons;
  children: ReactNode;
  style: StyleProp<TextStyle>;
}) {
  return (
    <View style={styles.row}>
      <View aria-hidden>
        <SymbolView name={icons[icon]} tintColor={StyleSheet.flatten(style)?.color} size={16} />
      </View>
      <Text style={[styles.label, style]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  label: { flexShrink: 1 },
});
