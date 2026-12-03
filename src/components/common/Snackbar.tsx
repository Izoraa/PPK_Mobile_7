import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { dimensions, radius, spacing, typography } from '@/theme';
import { contentColumn, createThemedStyles } from '@/theme/styles';

type Tone = 'success' | 'error' | 'info';
type Message = { tone: Tone; text: string };
type ShowSnackbar = (tone: Tone, text: string) => void;

const ShowContext = createContext<ShowSnackbar>(() => {});
const ViewContext = createContext<{
  message?: Message;
  dismiss: () => void;
  modal?: symbol;
  register: (id: symbol) => () => void;
}>({ dismiss: () => {}, register: () => () => {} });

const duration: Record<Tone, number> = { success: 4000, info: 4000, error: 6000 };
const indicators: Record<Tone, string> = { success: '✓', info: 'i', error: '!' };
const announcements: Record<Tone, string> = { success: 'Berhasil', info: 'Informasi', error: 'Terjadi kendala' };

export function useSnackbar() {
  return useContext(ShowContext);
}

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const [queue, setQueue] = useState<Message[]>([]);
  const [modalHosts, setModalHosts] = useState<symbol[]>([]);
  const message = queue[0];
  const modal = modalHosts.at(-1);

  const show = useCallback<ShowSnackbar>((tone, text) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setQueue((current) => current.some((item) => item.tone === tone && item.text === trimmed)
      ? current
      : [...current, { tone, text: trimmed }]);
  }, []);
  const dismiss = useCallback(() => {
    setQueue((current) => current[0] === message ? current.slice(1) : current);
  }, [message]);
  const register = useCallback((id: symbol) => {
    setModalHosts((current) => [...current, id]);
    return () => setModalHosts((current) => current.filter((item) => item !== id));
  }, []);
  const presentation = useMemo(() => ({ message, dismiss, modal, register }), [message, dismiss, modal, register]);

  useEffect(() => {
    if (!message) return;
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(`${announcements[message.tone]}. ${message.text}`);
    }
    const timeout = setTimeout(dismiss, duration[message.tone]);
    return () => clearTimeout(timeout);
  }, [dismiss, message]);

  return (
    <ShowContext.Provider value={show}>
      <ViewContext.Provider value={presentation}>
        <View style={styles.screen}>
          <SnackbarHost />
          {children}
        </View>
      </ViewContext.Provider>
    </ShowContext.Provider>
  );
}

export function SnackbarHost({ inModal = false }: { inModal?: boolean }) {
  const styles = useStyles();
  const { message, dismiss, modal, register } = useContext(ViewContext);
  const insets = useContext(SafeAreaInsetsContext);
  const [id] = useState(() => Symbol());

  useLayoutEffect(() => {
    if (inModal) return register(id);
  }, [id, inModal, register]);

  if (!message || (inModal ? modal !== id : modal !== undefined)) return null;

  return (
    <View style={[styles.host, !inModal && { paddingTop: (insets?.top ?? 0) + spacing.xs }]}>
      <View style={[styles.card, styles[message.tone]]}>
        <Text aria-hidden style={styles.indicator}>{indicators[message.tone]}</Text>
        <Text accessibilityLiveRegion="polite" style={styles.message}>{message.text}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Tutup pesan" onPress={dismiss} style={styles.close}>
          <Text style={styles.closeText}>Tutup</Text>
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1 },
  host: { backgroundColor: colors.background, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  card: {
    ...contentColumn, flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    borderWidth: 1, borderRadius: radius.md, paddingLeft: spacing.md,
  },
  success: { backgroundColor: colors.successBg, borderColor: colors.successBorder },
  info: { backgroundColor: colors.infoBg, borderColor: colors.infoBorder },
  error: { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
  indicator: { ...typography.control, color: colors.text },
  message: { ...typography.body, color: colors.text, flex: 1, paddingVertical: spacing.xs },
  close: { minHeight: dimensions.touchTarget, justifyContent: 'center', paddingHorizontal: spacing.sm },
  closeText: { ...typography.control, color: colors.text },
}));
