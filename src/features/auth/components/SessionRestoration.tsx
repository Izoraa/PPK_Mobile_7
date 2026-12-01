import { type Href, useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/common/ActionButton';
import { useAuthRestoration } from '@/providers/AuthProvider';
import { dimensions, spacing, typography } from '@/theme';
import { createThemedStyles, panelStyle, usePalette } from '@/theme/styles';

export default function SessionRestoration({ children }: { children: ReactNode }) {
  const { state, retry, continueToLogin } = useAuthRestoration();
  const router = useRouter();
  const colors = usePalette();
  const styles = useStyles();

  function openLogin() {
    // The local generated route types may predate the existing login screen.
    router.replace('/login' as Href);
    continueToLogin();
  }

  if (state.status !== 'initializing' && state.status !== 'error') return <>{children}</>;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.content}>
        {state.status === 'initializing' ? (
          <>
            <ActivityIndicator color={colors.primary} />
            <Text accessibilityRole="progressbar" style={styles.message}>Memeriksa sesi akun…</Text>
          </>
        ) : (
          <>
            <Text accessibilityRole="alert" style={styles.message}>
              {state.code === 'NETWORK_ERROR'
                ? 'Sesi belum dapat diperiksa. Periksa koneksi internet.'
                : 'Sesi akun belum dapat dipulihkan.'}
            </Text>
            <ActionButton label="Coba lagi" onPress={retry} />
            <ActionButton label="Gunakan form login" variant="secondary" onPress={openLogin} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.md, backgroundColor: colors.background },
  content: { ...panelStyle(colors), width: '100%', maxWidth: dimensions.panelWidth, gap: spacing.md, padding: spacing.lg },
  message: { ...typography.body, color: colors.text, textAlign: 'center' },
}));
