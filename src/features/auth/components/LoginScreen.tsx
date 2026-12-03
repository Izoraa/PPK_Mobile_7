import { Inter_400Regular, Inter_500Medium } from '@expo-google-fonts/inter';
import { Poppins_600SemiBold, Poppins_700Bold } from '@expo-google-fonts/poppins';
import { useFonts } from 'expo-font';
import { Link, Redirect } from 'expo-router';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSnackbar } from '@/components/common/Snackbar';

import { login, restoreIdentity } from '@/features/auth/authService';
import { validateCredentials } from '@/features/auth/validation';
import { useAuthRestoration } from '@/providers/AuthProvider';
import { useApp } from '@/state/AppContext';
import { colors as lightColors, dimensions, radius, spacing, typography } from '@/theme';
import { createThemedStyles, fieldStyle, panelStyle, usePalette } from '@/theme/styles';
import type { AppErrorCode } from '@/types';

const loginErrorMessages: Partial<Record<AppErrorCode, string>> = {
  VALIDATION_ERROR: 'Masukkan email yang valid dan isi kata sandi.',
  UNAUTHENTICATED: 'Email atau kata sandi salah, atau akun tidak dapat digunakan.',
  NETWORK_ERROR: 'Koneksi bermasalah. Periksa jaringan, lalu coba lagi.',
  FORBIDDEN: 'Profil akun tidak dapat diakses. Hubungi pengelola aplikasi.',
};

const profileNotices = {
  profileMissing: 'Profil akun belum dibuat. Lengkapi profil untuk melanjutkan.',
  profileIncomplete: 'Data profil akun belum lengkap. Hubungi pengelola aplikasi.',
  assistantPending: 'Permintaan akun asisten menunggu persetujuan pengelola. Periksa kembali status setelah disetujui.',
};

export default function LoginScreen() {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const colors = usePalette();
  const { currentUser, setAuthenticatedUser } = useApp();
  const { state: restoration } = useAuthRestoration();
  const [fontsLoaded] = useFonts({
    Poppins_600SemiBold,
    Poppins_700Bold,
    Inter_400Regular,
    Inter_500Medium,
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<keyof typeof profileNotices | null>(
    restoration.status === 'profileIncomplete' ? restoration.notice : null,
  );

  const submissionLocked = useRef(false);
  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);

  async function submitLogin(): Promise<void> {
    if (submissionLocked.current) return;

    const validationError = validateCredentials({ email, password });
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    submissionLocked.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);
    setProfileNotice(null);

    const result = await login({ email, password });
    if (result.ok) {
      setPassword('');
      if (result.data.status === 'ready') {
        showSnackbar('success', 'Berhasil masuk ke LabCheckIn.');
        setAuthenticatedUser(result.data.user);
        return;
      }
      setProfileNotice(result.data.status);
    } else {
      showSnackbar('error', loginErrorMessages[result.error.code] ?? 'Login gagal. Coba lagi nanti.');
    }

    setIsSubmitting(false);
    submissionLocked.current = false;
  }

  async function checkActivation(): Promise<void> {
    if (submissionLocked.current) return;

    submissionLocked.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await restoreIdentity();
    if (result.ok) {
      if (result.data.status === 'ready') {
        setPassword('');
        showSnackbar('success', 'Akun aktif. Anda sudah masuk.');
        setAuthenticatedUser(result.data.user);
        return;
      }
      if (result.data.status === 'signedOut') {
        setProfileNotice(null);
        showSnackbar('error', 'Sesi sudah berakhir. Masuk kembali untuk memeriksa aktivasi.');
      } else {
        setProfileNotice(result.data.status);
      }
    } else {
      showSnackbar('error', loginErrorMessages[result.error.code] ?? 'Status aktivasi belum dapat diperiksa. Coba lagi.');
    }

    setIsSubmitting(false);
    submissionLocked.current = false;
  }

  if (currentUser) return <Redirect href="/" />;

  return (
    <SafeAreaView style={styles.screen}>
      <View aria-hidden pointerEvents="none" style={styles.yellowShape} />
      <View aria-hidden pointerEvents="none" style={styles.blueShape} />
      <KeyboardAvoidingView
        style={styles.body}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.logoFrame}>
            <Image
              accessibilityLabel="Logo LabCheckIn"
              source={require('@/assets/logos/logo_LCI.png')}
              resizeMode="contain"
              style={styles.logo}
            />
          </View>

          <View style={styles.card}>
            <View style={styles.intro}>
              <Text accessibilityRole="header" style={[styles.title, fontsLoaded && styles.poppins]}>
                Selamat datang
              </Text>
              <Text style={[styles.subtitle, fontsLoaded && styles.inter]}>
                Masuk untuk melanjutkan ke akun Anda.
              </Text>
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, fontsLoaded && styles.interMedium]}>Email</Text>
              <TextInput
                accessibilityLabel="Email"
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                editable={!isSubmitting}
                keyboardType="email-address"
                onChangeText={setEmail}
                onFocus={() => scrollViewRef.current?.scrollTo({ y: 50, animated: true })}
                placeholder="nama@email.com"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, fontsLoaded && styles.inter]}
                value={email}
              />
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, fontsLoaded && styles.interMedium]}>Kata sandi</Text>
              <TextInput
                accessibilityLabel="Kata sandi"
                autoCapitalize="none"
                autoComplete="current-password"
                autoCorrect={false}
                editable={!isSubmitting}
                onChangeText={setPassword}
                onFocus={() => scrollViewRef.current?.scrollTo({ y: 130, animated: true })}
                onSubmitEditing={submitLogin}
                placeholder="Masukkan kata sandi"
                placeholderTextColor={colors.textMuted}
                returnKeyType="go"
                secureTextEntry
                style={[styles.input, fontsLoaded && styles.inter]}
                value={password}
              />
            </View>

            {errorMessage && (
              <Text accessibilityRole="alert" style={[styles.error, fontsLoaded && styles.inter]}>
                {errorMessage}
              </Text>
            )}

            {profileNotice && (
              <Text accessibilityRole="alert" style={[styles.notice, fontsLoaded && styles.inter]}>
                {profileNotices[profileNotice]}
              </Text>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: isSubmitting, disabled: isSubmitting }}
              disabled={isSubmitting}
              onPress={submitLogin}
              style={({ pressed }) => [styles.submitButton, (pressed || isSubmitting) && styles.inactiveButton]}
            >
              {({ pressed }) => (
                <>
                  {isSubmitting && <ActivityIndicator color={colors.disabledText} />}
                  <Text style={[styles.submitLabel, fontsLoaded && styles.interMedium, (pressed || isSubmitting) && styles.inactiveLabel]}>
                    {isSubmitting ? 'Memeriksa akun' : 'Masuk'}
                  </Text>
                </>
              )}
            </Pressable>

            {profileNotice === 'assistantPending' && (
              <Pressable accessibilityRole="button" disabled={isSubmitting} onPress={checkActivation} style={styles.link}>
                <Text style={[styles.linkLabel, fontsLoaded && styles.interMedium]}>Periksa status aktivasi</Text>
              </Pressable>
            )}

            {!isSubmitting && (profileNotice === null || profileNotice === 'profileMissing') && (
              <Link href="/register" style={[styles.link, fontsLoaded && styles.interMedium]}>
                {profileNotice === 'profileMissing' ? 'Lengkapi profil' : 'Daftar akun'}
              </Link>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background, overflow: 'hidden' },
  yellowShape: {
    position: 'absolute',
    top: -160,
    right: -160,
    width: 280,
    height: 280,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
  },
  blueShape: {
    position: 'absolute',
    bottom: -120,
    left: -120,
    width: 240,
    height: 240,
    borderRadius: radius.full,
    backgroundColor: colors.primaryLight,
  },
  body: { flex: 1 },
  content: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: dimensions.formWidth,
    padding: spacing.lg,
    gap: spacing.md,
    flexGrow: 1,
    justifyContent: 'center',
  },
  logoFrame: {
    alignSelf: 'center',
    borderRadius: radius.lg,
    backgroundColor: lightColors.background,
  },
  logo: { width: 176, height: 152 },
  card: { ...panelStyle(colors), gap: spacing.md, padding: spacing.lg },
  intro: { gap: spacing.xs, marginBottom: spacing.xs },
  title: { ...typography.screenTitle, color: colors.text, textAlign: 'center' },
  subtitle: { ...typography.body, color: colors.textMuted, textAlign: 'center' },
  poppins: { fontFamily: 'Poppins_600SemiBold' },
  inter: { fontFamily: 'Inter_400Regular' },
  interMedium: { fontFamily: 'Inter_500Medium' },
  field: { gap: spacing.xs },
  label: { ...typography.control, color: colors.text },
  input: fieldStyle(colors),
  error: {
    ...typography.body,
    color: colors.dangerText,
    backgroundColor: colors.dangerBg,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  submitButton: {
    minHeight: dimensions.touchTarget,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.brandSurface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  submitLabel: { ...typography.control, color: colors.onBrand, textAlign: 'center', flexShrink: 1 },
  notice: {
    ...typography.body,
    color: colors.infoText,
    backgroundColor: colors.infoBg,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  inactiveButton: { backgroundColor: colors.disabledBg },
  inactiveLabel: { color: colors.disabledText },
  link: {
    ...typography.control,
    minHeight: dimensions.touchTarget,
    color: colors.primary,
    paddingVertical: spacing.sm,
    textAlign: 'center',
    justifyContent: 'center',
  },
  linkLabel: { ...typography.control, color: colors.primary, textAlign: 'center' },
}));
