import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useIsFocused } from 'expo-router';
import { AccessibilityInfo, Keyboard, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { dimensions, radius, spacing, typography } from '@/theme';
import { contentColumn, createThemedStyles } from '@/theme/styles';

type Tone = 'success' | 'error' | 'info';
type Message = { tone: Tone; text: string };
type ShowSnackbar = (tone: Tone, text: string) => void;
type HostLayer = 'root' | 'tab' | 'modal';
type RegisteredHost = { id: symbol; layer: Exclude<HostLayer, 'root'> };

const ShowContext = createContext<ShowSnackbar>(() => {});
const ViewContext = createContext<{
  message?: Message;
  dismiss: () => void;
  activeHost?: symbol;
  register: (host: RegisteredHost) => () => void;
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
  const [hosts, setHosts] = useState<RegisteredHost[]>([]);
  const message = queue[0];
  const activeHost = (hosts.findLast((host) => host.layer === 'modal') ?? hosts.at(-1))?.id;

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
  const register = useCallback((host: RegisteredHost) => {
    setHosts((current) => [...current, host]);
    return () => setHosts((current) => current.filter((item) => item.id !== host.id));
  }, []);
  const presentation = useMemo(() => ({ message, dismiss, activeHost, register }), [message, dismiss, activeHost, register]);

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
          {children}
          <SnackbarHost />
        </View>
      </ViewContext.Provider>
    </ShowContext.Provider>
  );
}

export function SnackbarHost({ layer = 'root' }: { layer?: HostLayer }) {
  const { message, dismiss, activeHost, register } = useContext(ViewContext);
  const [id] = useState(() => Symbol());

  useLayoutEffect(() => {
    if (layer !== 'root') return register({ id, layer });
  }, [id, layer, register]);

  if (!message || (layer === 'root' ? activeHost !== undefined : activeHost !== id)) return null;

  return <FloatingSnackbar layer={layer} message={message} dismiss={dismiss} />;
}

export function TabSnackbarLayout({ children }: { children: ReactNode }) {
  const focused = useIsFocused();
  const styles = useStyles();

  return (
    <View collapsable={false} style={styles.screen}>
      {children}
      {focused ? <SnackbarHost layer="tab" /> : null}
    </View>
  );
}

function FloatingSnackbar({ layer, message, dismiss }: { layer: HostLayer; message: Message; dismiss: () => void }) {
  const styles = useStyles();
  const insets = useContext(SafeAreaInsetsContext);
  const surface = useRef<View>(null);
  const keyboardTop = useRef<number | undefined>(undefined);
  const [keyboardOverlap, setKeyboardOverlap] = useState(0);

  const updateKeyboardOverlap = useCallback(() => {
    const view = surface.current;
    view?.measureInWindow((_x, y, _width, height) => {
      if (surface.current !== view) return;
      setKeyboardOverlap(keyboardTop.current === undefined ? 0 : Math.max(0, y + height - keyboardTop.current));
    });
  }, []);

  useLayoutEffect(() => {
    const update = (top: number | undefined) => {
      keyboardTop.current = top;
      updateKeyboardOverlap();
    };

    if (Platform.OS === 'web') {
      if (typeof window === 'undefined') return;
      const viewport = window.visualViewport;
      if (!viewport) return;
      const onViewportChange = () => update(viewport.offsetTop + viewport.height);
      onViewportChange();
      viewport.addEventListener('resize', onViewportChange);
      viewport.addEventListener('scroll', onViewportChange);
      return () => {
        viewport.removeEventListener('resize', onViewportChange);
        viewport.removeEventListener('scroll', onViewportChange);
      };
    }

    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow', ({ endCoordinates }) => {
      update(endCoordinates.screenY > 0 ? endCoordinates.screenY : undefined);
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => update(undefined));
    const currentTop = Keyboard.metrics()?.screenY;
    update(currentTop !== undefined && currentTop > 0 ? currentTop : undefined);
    return () => {
      show.remove();
      hide.remove();
    };
  }, [updateKeyboardOverlap]);

  // Android tabs already inset their content, and the web slot ends at the tab bar.
  // iOS supplies the native bar inset through the tab screen's safe area.
  const bottomInset = layer === 'root' || (layer === 'tab' && Platform.OS === 'ios') ? (insets?.bottom ?? 0) : 0;
  const leftInset = layer === 'modal' ? 0 : (insets?.left ?? 0);
  const rightInset = layer === 'modal' ? 0 : (insets?.right ?? 0);

  return (
    <View ref={surface} collapsable={false} pointerEvents="box-none" onLayout={updateKeyboardOverlap} style={styles.overlay}>
      <View pointerEvents="box-none" style={[styles.host, {
        bottom: Math.max(bottomInset, keyboardOverlap) + spacing.sm,
        left: leftInset + spacing.sm,
        right: rightInset + spacing.sm,
      }]}>
        <View style={[styles.card, styles[message.tone]]}>
          <Text aria-hidden style={styles.indicator}>{indicators[message.tone]}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.message}>{message.text}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Tutup pesan" onPress={dismiss} style={styles.close}>
            <Text style={styles.closeText}>Tutup</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, minHeight: 0 },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10 },
  host: { position: 'absolute' },
  card: {
    ...contentColumn, flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    borderWidth: 1, borderRadius: radius.md, paddingLeft: spacing.md, elevation: 4,
  },
  success: { backgroundColor: colors.successBg, borderColor: colors.successBorder },
  info: { backgroundColor: colors.infoBg, borderColor: colors.infoBorder },
  error: { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
  indicator: { ...typography.control, color: colors.text },
  message: { ...typography.body, color: colors.text, flex: 1, paddingVertical: spacing.xs },
  close: { minHeight: dimensions.touchTarget, justifyContent: 'center', paddingHorizontal: spacing.sm },
  closeText: { ...typography.control, color: colors.text },
}));
