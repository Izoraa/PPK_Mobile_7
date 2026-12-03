import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { Appearance, Platform } from 'react-native';

import { useSystemColorScheme } from '@/hooks/use-system-color-scheme';
import { colors, darkColors } from '@/theme';

const STORAGE_KEY = '@labcheckin/theme-preference';

export type ThemePreference = 'light' | 'system' | 'dark';
type ColorScheme = Exclude<ThemePreference, 'system'>;

type AppTheme = {
  preference: ThemePreference;
  colorScheme: ColorScheme;
  isReady: boolean;
  setPreference: (preference: ThemePreference) => Promise<boolean>;
};

const AppThemeContext = createContext<AppTheme>({
  preference: 'system',
  colorScheme: 'light',
  isReady: false,
  setPreference: async () => false,
});

function applyNativePreference(preference: ThemePreference) {
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    Appearance.setColorScheme(preference === 'system' ? 'auto' : preference);
  }
}

export function AppThemeProvider({ children }: PropsWithChildren) {
  const [preference, setStoredPreference] = useState<ThemePreference>('system');
  const [isReady, setIsReady] = useState(false);
  const systemScheme = useSystemColorScheme();
  const colorScheme = preference === 'system' ? (systemScheme ?? 'light') : preference;
  const pendingWrite = useRef(Promise.resolve(true));
  const selection = useRef(0);

  useEffect(() => {
    let active = true;

    async function restorePreference() {
      const saved = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
      if (!active) return;

      const initial = saved === 'dark' || saved === 'light' ? saved : 'system';
      applyNativePreference(initial);
      setStoredPreference(initial);
      setIsReady(true);
    }

    void restorePreference();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const style = document.documentElement.style;
    const previousScheme = style.colorScheme;
    const previousBackground = style.backgroundColor;
    style.colorScheme = colorScheme;
    style.backgroundColor = (colorScheme === 'dark' ? darkColors : colors).background;

    return () => {
      style.colorScheme = previousScheme;
      style.backgroundColor = previousBackground;
    };
  }, [colorScheme]);

  const setPreference = useCallback(async (next: ThemePreference) => {
    if (!isReady) return false;

    applyNativePreference(next);
    setStoredPreference(next);

    // Finish writes in selection order even when users switch themes quickly.
    const currentSelection = ++selection.current;
    const write = pendingWrite.current
      .then(() => AsyncStorage.setItem(STORAGE_KEY, next))
      .then(() => true, () => false);
    pendingWrite.current = write;
    const saved = await write;
    return saved || currentSelection !== selection.current;
  }, [isReady]);

  const value = useMemo(
    () => ({ preference, colorScheme, isReady, setPreference }),
    [preference, colorScheme, isReady, setPreference],
  );

  return <AppThemeContext.Provider value={value}>{children}</AppThemeContext.Provider>;
}

export function useAppTheme() {
  return useContext(AppThemeContext);
}
