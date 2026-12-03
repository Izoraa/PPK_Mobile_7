import { Inter_400Regular, Inter_500Medium } from '@expo-google-fonts/inter';
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins';
import { useFonts } from 'expo-font';
import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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

import { register, signOutAfterRegistration } from '@/features/auth/authService';
import { getActiveProfileAccount, saveRegistrationProfile, type ProfileStatus } from '@/features/auth/profileService';
import { validateProfile, validateRegistration } from '@/features/auth/validation';
import { dimensions, radius, spacing, typography } from '@/theme';
import { createThemedStyles, fieldStyle, panelStyle, usePalette } from '@/theme/styles';
import { AuthBrand } from './AuthBrand';
import type { AppErrorCode, Role } from '@/types';

const roleOptions: { value: Role; label: string }[] = [
  { value: 'student', label: 'Praktikan' },
  { value: 'assistant', label: 'Asisten praktikum' },
];

const profileStatusMessages: Record<ProfileStatus, string> = {
  student: 'Masuk dengan akun praktikan untuk membuka LabCheckIn.',
  assistantPending: 'Permintaan akun asisten menunggu aktivasi oleh pengelola.',
  assistant: 'Masuk dengan akun Asprak untuk membuka LabCheckIn.',
  coordinator: 'Masuk dengan akun Koordinator Lab untuk membuka LabCheckIn.',
};

const registrationErrorMessages: Partial<Record<AppErrorCode, string>> = {
  CONFLICT: 'Email ini sudah terdaftar. Masuk dengan akun tersebut atau gunakan email lain.',
  VALIDATION_ERROR: 'Periksa alamat email dan data pendaftaran, lalu coba lagi.',
  PASSWORD_POLICY: 'Kata sandi belum memenuhi kebijakan proyek. Perbaiki kata sandi, lalu coba lagi.',
  NETWORK_ERROR: 'Koneksi bermasalah. Periksa jaringan, lalu coba lagi.',
  SERVICE_UNAVAILABLE: 'Pendaftaran belum tersedia. Coba lagi nanti.',
};

const profileErrorMessages: Partial<Record<AppErrorCode, string>> = {
  VALIDATION_ERROR: 'Isi nama lengkap dan NIM, lalu pilih jenis akun yang valid.',
  PROFILE_INCOMPLETE: 'Data profil akun belum lengkap. Hubungi pengelola aplikasi.',
  NETWORK_ERROR: 'Profil belum terkonfirmasi. Periksa jaringan, lalu coba lagi.',
  SERVICE_UNAVAILABLE: 'Penyimpanan profil belum tersedia. Coba lagi nanti.',
  UNAUTHENTICATED: 'Sesi akun sudah berakhir. Masuk kembali untuk melanjutkan profil.',
  FORBIDDEN: 'Firestore menolak akses ke profil. Hubungi pengelola aplikasi.',
};

type RegistrationStep =
  | { kind: 'checking' | 'credentials' | 'unavailable' }
  | { kind: 'profile'; uid: string; email: string }
  | { kind: 'complete'; status: ProfileStatus };

export default function RegisterScreen() {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const colors = usePalette();
  const [fontsLoaded] = useFonts({ Poppins_600SemiBold, Inter_400Regular, Inter_500Medium });
  const [step, setStep] = useState<RegistrationStep>({ kind: 'checking' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [name, setName] = useState('');
  const [studentNumber, setStudentNumber] = useState('');
  const [requestedRole, setRequestedRole] = useState<Role>('student');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [canRetryProfile, setCanRetryProfile] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [profileCheckAttempt, setProfileCheckAttempt] = useState(0);
  const submissionLocked = useRef(false);

  useEffect(() => {
    let active = true;
    void getActiveProfileAccount().then((result) => {
      if (!active) return;

      if (result.ok) {
        const { uid, email, profileExists, profileStatus, applicationUser } = result.data;
        if (profileStatus === 'assistantPending' || (profileStatus && applicationUser)) {
          setStep({ kind: 'complete', status: profileStatus });
        } else if (profileExists) {
          setErrorMessage(profileErrorMessages.PROFILE_INCOMPLETE ?? 'Hubungi pengelola aplikasi.');
          setStep({ kind: 'unavailable' });
        } else {
          setStep({ kind: 'profile', uid, email });
        }
      } else if (result.error.code === 'UNAUTHENTICATED') {
        setStep({ kind: 'credentials' });
      } else {
        setErrorMessage(profileErrorMessages[result.error.code] ?? 'Pendaftaran belum tersedia. Coba lagi nanti.');
        setStep({ kind: 'unavailable' });
      }
    });
    return () => {
      active = false;
    };
  }, [profileCheckAttempt]);

  useEffect(() => {
    submissionLocked.current = false;
  }, [step.kind]);

  async function submitRegistration(): Promise<void> {
    if (submissionLocked.current || (step.kind !== 'credentials' && step.kind !== 'profile')) return;

    const credentials = { email, password, passwordConfirmation };
    const profile = { name, studentNumber, requestedRole };
    const profileValidationError = validateProfile(profile);
    const validationError = profileValidationError ?? (step.kind === 'credentials' ? validateRegistration(credentials) : null);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    submissionLocked.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);

    if (step.kind === 'credentials') {
      const result = await register(credentials);
      if (!result.ok) {
        setIsSubmitting(false);
        const message = registrationErrorMessages[result.error.code] ?? 'Pendaftaran gagal. Coba lagi nanti.';
        if (result.error.code === 'VALIDATION_ERROR' || result.error.code === 'PASSWORD_POLICY') {
          setErrorMessage(message);
        } else {
          showSnackbar('error', message);
        }
        submissionLocked.current = false;
        return;
      }

      setPassword('');
      setPasswordConfirmation('');
      const profileResult = await saveRegistrationProfile(result.data.uid, profile);
      setIsSubmitting(false);
      if (profileResult.ok) {
        await signOutAfterRegistration();
        setStep({ kind: 'complete', status: profileResult.data });
        showSnackbar('success', 'Pendaftaran berhasil disimpan.');
        return;
      }

      setStep({ kind: 'profile', uid: result.data.uid, email: email.trim() });
      const message = profileErrorMessages[profileResult.error.code] ?? 'Profil belum dapat disimpan. Coba lagi.';
      if (profileResult.error.code === 'VALIDATION_ERROR') setErrorMessage(message);
      else showSnackbar('error', message);
      setCanRetryProfile(profileResult.error.retryable);
      submissionLocked.current = false;
      return;
    }

    if (step.kind !== 'profile') {
      setIsSubmitting(false);
      submissionLocked.current = false;
      return;
    }
    const result = await saveRegistrationProfile(step.uid, profile);
    setIsSubmitting(false);
    if (result.ok) {
      await signOutAfterRegistration();
      setStep({ kind: 'complete', status: result.data });
      showSnackbar('success', 'Profil berhasil disimpan.');
      return;
    }

    const message = profileErrorMessages[result.error.code] ?? 'Profil belum dapat disimpan. Coba lagi.';
    if (result.error.code === 'VALIDATION_ERROR') setErrorMessage(message);
    else showSnackbar('error', message);
    setCanRetryProfile(result.error.retryable);
    submissionLocked.current = false;
  }

  function checkProfileAgain() {
    setErrorMessage(null);
    setStep({ kind: 'checking' });
    setProfileCheckAttempt((previous) => previous + 1);
  }

  const profileSubmitLabel = canRetryProfile ? 'Coba simpan lagi' : 'Simpan profil';
  const isRegistrationForm = step.kind === 'credentials' || step.kind === 'profile';

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.body}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          bounces={true}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={true}
          showsVerticalScrollIndicator={false}
        >
          <AuthBrand />
          <View style={styles.card}>
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={[styles.title, fontsLoaded && styles.poppins]}>
                {step.kind === 'profile' ? 'Lengkapi profil' : 'Buat akun'}
              </Text>
              <Text style={[styles.description, fontsLoaded && styles.inter]}>
                {step.kind === 'profile'
                  ? 'Lengkapi data profil akun Anda.'
                  : 'Pilih peran dan isi data untuk mulai menggunakan LabCheckIn.'}
              </Text>
            </View>

            {step.kind === 'checking' && (
              <ActivityIndicator accessibilityLabel="Memeriksa profil" color={colors.primary} style={styles.loader} />
            )}

            {step.kind === 'complete' && (
              <Text accessibilityRole="alert" style={[styles.statusMessage, fontsLoaded && styles.inter]}>
                {profileStatusMessages[step.status]}
              </Text>
            )}

            {isRegistrationForm && (
              <View style={styles.formFields}>
                <View accessibilityRole="radiogroup" accessibilityLabel="Pilih peran" style={styles.field}>
                  <Text style={[styles.label, fontsLoaded && styles.interMedium]}>Saya mendaftar sebagai</Text>
                  <View style={styles.roleRow}>
                    {roleOptions.map(({ value, label }) => {
                      const selected = requestedRole === value;
                      return (
                        <Pressable
                          key={value}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: selected, disabled: isSubmitting }}
                          disabled={isSubmitting}
                          onPress={() => setRequestedRole(value)}
                          style={[styles.roleOption, selected && styles.selectedRoleOption]}
                        >
                          <Text
                            style={[
                              styles.roleLabel,
                              selected && styles.selectedRoleLabel,
                              fontsLoaded && styles.interMedium,
                            ]}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {requestedRole === 'assistant' && (
                  <Text style={[styles.helperText, fontsLoaded && styles.inter]}>
                    Akun asisten memerlukan persetujuan pengelola.
                  </Text>
                )}

                <View style={styles.divider} />

                <View style={styles.field}>
                  <Text style={[styles.label, fontsLoaded && styles.interMedium]}>Nama lengkap</Text>
                  <TextInput
                    accessibilityLabel="Nama lengkap"
                    autoComplete="name"
                    editable={!isSubmitting}
                    onChangeText={setName}
                    placeholder="Masukkan nama lengkap"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, fontsLoaded && styles.inter]}
                    value={name}
                  />
                </View>

                <View style={styles.field}>
                  <Text style={[styles.label, fontsLoaded && styles.interMedium]}>NIM</Text>
                  <TextInput
                    accessibilityLabel="NIM"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isSubmitting}
                    keyboardType="number-pad"
                    onChangeText={setStudentNumber}
                    placeholder="Masukkan NIM"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, fontsLoaded && styles.inter]}
                    value={studentNumber}
                  />
                </View>

                <View style={styles.field}>
                  <Text style={[styles.label, fontsLoaded && styles.interMedium]}>Email</Text>
                  <TextInput
                    accessibilityLabel="Email"
                    autoCapitalize="none"
                    autoComplete="email"
                    autoCorrect={false}
                    editable={!isSubmitting && step.kind === 'credentials'}
                    keyboardType="email-address"
                    onChangeText={setEmail}
                    placeholder="nama@email.com"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, fontsLoaded && styles.inter, step.kind === 'profile' && styles.readOnlyInput]}
                    value={step.kind === 'profile' ? step.email : email}
                  />
                </View>

                {step.kind === 'credentials' && (
                  <>
                    <View style={styles.field}>
                      <Text style={[styles.label, fontsLoaded && styles.interMedium]}>Kata sandi</Text>
                      <TextInput
                        accessibilityLabel="Kata sandi"
                        autoCapitalize="none"
                        autoComplete="new-password"
                        autoCorrect={false}
                        editable={!isSubmitting}
                        onChangeText={setPassword}
                        placeholder="Buat kata sandi"
                        placeholderTextColor={colors.textMuted}
                        secureTextEntry
                        style={[styles.input, fontsLoaded && styles.inter]}
                        value={password}
                      />
                    </View>

                    <View style={styles.field}>
                      <Text style={[styles.label, fontsLoaded && styles.interMedium]}>Konfirmasi kata sandi</Text>
                      <TextInput
                        accessibilityLabel="Konfirmasi kata sandi"
                        autoCapitalize="none"
                        autoComplete="new-password"
                        autoCorrect={false}
                        editable={!isSubmitting}
                        onChangeText={setPasswordConfirmation}
                        onSubmitEditing={submitRegistration}
                        placeholder="Ulangi kata sandi"
                        placeholderTextColor={colors.textMuted}
                        returnKeyType="go"
                        secureTextEntry
                        style={[styles.input, fontsLoaded && styles.inter]}
                        value={passwordConfirmation}
                      />
                    </View>
                  </>
                )}
              </View>
            )}

            {errorMessage && (
              <Text accessibilityRole="alert" style={[styles.error, fontsLoaded && styles.inter]}>
                {errorMessage}
              </Text>
            )}

            {(step.kind === 'unavailable' || (step.kind === 'complete' && step.status === 'assistantPending')) && (
              <Pressable accessibilityRole="button" onPress={checkProfileAgain} style={styles.submitButton}>
                <Text style={[styles.submitLabel, fontsLoaded && styles.interMedium]}>Periksa status profil</Text>
              </Pressable>
            )}

            {isRegistrationForm && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ busy: isSubmitting, disabled: isSubmitting }}
                disabled={isSubmitting}
                onPress={submitRegistration}
                style={({ pressed }) => [styles.submitButton, (pressed || isSubmitting) && styles.inactiveButton]}
              >
                {({ pressed }) => (
                  <>
                    {isSubmitting && <ActivityIndicator color={colors.disabledText} />}
                    <Text style={[styles.submitLabel, fontsLoaded && styles.interMedium, (pressed || isSubmitting) && styles.inactiveLabel]}>
                      {isSubmitting ? 'Memproses…' : step.kind === 'credentials' ? 'Daftar' : profileSubmitLabel}
                    </Text>
                  </>
                )}
              </Pressable>
            )}

            {!isSubmitting && (
              <Link href="./login" dismissTo style={[styles.backLink, fontsLoaded && styles.interMedium]}>
                Sudah punya akun? <Text style={styles.backLinkHighlight}>Masuk</Text>
              </Link>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1 },
  content: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: dimensions.formWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.lg,
    gap: spacing.md,
  },
  card: { ...panelStyle(colors), padding: spacing.lg, gap: spacing.md },
  heading: { gap: spacing.xs },
  title: { ...typography.screenTitle, color: colors.text },
  description: { ...typography.body, color: colors.textMuted },
  poppins: { fontFamily: 'Poppins_600SemiBold' },
  inter: { fontFamily: 'Inter_400Regular' },
  interMedium: { fontFamily: 'Inter_500Medium' },
  formFields: { gap: spacing.md },
  field: { gap: spacing.xs },
  label: { ...typography.control, color: colors.text },
  helperText: { ...typography.body, color: colors.textMuted },
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  roleOption: {
    flexGrow: 1,
    flexBasis: 112,
    minHeight: dimensions.touchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  selectedRoleOption: { borderColor: colors.accentText, backgroundColor: colors.accentLight },
  roleLabel: { ...typography.body, color: colors.textMuted, textAlign: 'center' },
  selectedRoleLabel: { color: colors.accentText, fontWeight: '700' },
  divider: { height: 1, backgroundColor: colors.border },
  input: fieldStyle(colors),
  readOnlyInput: { backgroundColor: colors.disabledBg, color: colors.disabledText },
  error: {
    ...typography.body,
    color: colors.dangerText,
    backgroundColor: colors.dangerBg,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  statusMessage: {
    ...typography.body,
    color: colors.infoText,
    backgroundColor: colors.infoBg,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  loader: { marginVertical: spacing.md },
  submitButton: {
    minHeight: dimensions.touchTarget,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  submitLabel: { ...typography.control, color: colors.onPrimary, textAlign: 'center', flexShrink: 1 },
  inactiveButton: { backgroundColor: colors.disabledBg },
  inactiveLabel: { color: colors.disabledText },
  backLink: {
    ...typography.body,
    minHeight: dimensions.touchTarget,
    color: colors.textMuted,
    paddingVertical: spacing.sm,
    textAlign: 'center',
  },
  backLinkHighlight: { color: colors.primary, fontWeight: '700' },
}));
