import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { SnackbarProvider } from '@/components/common/Snackbar';
import SessionRestoration from '@/features/auth/components/SessionRestoration';
import { useNotifications } from '@/features/notifications';
import { AppThemeProvider, useAppTheme } from '@/providers/AppThemeProvider';
import { AuthProvider, useAuthRestoration } from '@/providers/AuthProvider';
import { AppProvider, useApp } from '@/state/AppContext';
import { colors, darkColors, type Palette } from '@/theme';

SplashScreen.preventAutoHideAsync();

function navigationTheme(base: typeof DefaultTheme, palette: Palette) {
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: palette.primary,
      background: palette.background,
      card: palette.surface,
      text: palette.text,
      border: palette.border,
      notification: palette.danger,
    },
  };
}

const lightTheme = navigationTheme(DefaultTheme, colors);
const darkTheme = navigationTheme(DarkTheme, darkColors);

export default function RootLayout() {
  return (
    <AppProvider>
      <AuthProvider>
        <AppThemeProvider>
          <SnackbarProvider>
            <RootNavigator />
          </SnackbarProvider>
        </AppThemeProvider>
      </AuthProvider>
    </AppProvider>
  );
}

function RootNavigator() {
  const { colorScheme, isReady } = useAppTheme();
  const { currentUser } = useApp();
  const { state } = useAuthRestoration();
  useNotifications();
  // The screen layout holds initial deep links until restoration resolves.
  const restoring = state.status === 'initializing' || state.status === 'error';
  const hasIdentity = currentUser !== null;
  const loginRoute = '/login' as Href;
  const roleFallback = hasIdentity ? '/' : loginRoute;

  return (
    <ThemeProvider value={colorScheme === 'dark' ? darkTheme : lightTheme}>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      {isReady ? <AnimatedSplashOverlay /> : null}
      <Stack
        screenOptions={{ headerShown: false }}
        screenLayout={({ children }) => <SessionRestoration>{children}</SessionRestoration>}
      >
        <Stack.Protected guard={!hasIdentity} redirectTo="/">
          <Stack.Screen name="(auth)/login" />
          <Stack.Screen name="(auth)/register" />
        </Stack.Protected>
        <Stack.Protected guard={restoring || hasIdentity} redirectTo={loginRoute}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="account" />
          <Stack.Screen name="home-list/[section]" />
        </Stack.Protected>
        <Stack.Protected guard={restoring || currentUser?.role === 'student'} redirectTo={roleFallback}>
          <Stack.Screen name="(student)" />
        </Stack.Protected>
        <Stack.Protected guard={restoring || currentUser?.role === 'assistant'} redirectTo={roleFallback}>
          <Stack.Screen name="(assistant)" />
        </Stack.Protected>
        <Stack.Protected guard={restoring || currentUser?.role === 'coordinator'} redirectTo={roleFallback}>
          <Stack.Screen name="(coordinator)" />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
