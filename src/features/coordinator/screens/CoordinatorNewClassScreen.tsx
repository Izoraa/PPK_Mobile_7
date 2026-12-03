import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Dropdown } from '@/components/common/Dropdown';
import { CoordinatorIconLabel } from '@/features/coordinator/components/CoordinatorIconLabel';

import {
  createClassByCoordinator,
  subscribeActiveAssistants,
  subscribeCoordinators,
  subscribeLaboratories,
} from '@/features/coordinator/coordinatorService';
import type { CoordinatorUserItem, LaboratoryDoc } from '@/features/coordinator/types';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, contentColumn, fieldStyle } from '@/theme/styles';

export default function CoordinatorNewClassScreen() {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [course, setCourse] = useState('');
  const [labId, setLabId] = useState('');
  const [assistantId, setAssistantId] = useState('');
  const [aslabId, setAslabId] = useState('');
  const [timeZone] = useState('Asia/Jakarta');
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState('15');
  const [fineAmount, setFineAmount] = useState('10000');

  const [labs, setLabs] = useState<LaboratoryDoc[]>([]);
  const [assistants, setAssistants] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [coordinators, setCoordinators] = useState<CoordinatorUserItem[]>([]);
  const [loadingLabs, setLoadingLabs] = useState(true);
  const [loadingAssistants, setLoadingAssistants] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const unsubAssistants = subscribeActiveAssistants((list) => {
      if (!active) return;
      setAssistants(list);
      setLoadingAssistants(false);
    });
    const unsubLabs = subscribeLaboratories((list) => {
      if (!active) return;
      setLabs(list);
      setLoadingLabs(false);
    });
    const unsubCoordinators = subscribeCoordinators((list) => {
      if (!active) return;
      setCoordinators(list);
    });

    return () => {
      active = false;
      unsubAssistants();
      unsubLabs();
      unsubCoordinators();
    };
  }, []);

  const activeLabs = useMemo(() => labs.filter((l) => l.isActive), [labs]);

  const handleSubmit = async () => {
    setErrorMsg(null);
    const trimmedName = name.trim();
    const trimmedCode = code.trim();
    const trimmedCourse = course.trim();

    if (!trimmedName || !trimmedCode || !trimmedCourse) {
      setErrorMsg('Nama kelas, kode kelas, dan mata kuliah wajib diisi.');
      return;
    }

    if (!labId) {
      setErrorMsg('Silakan pilih ruang laboratorium fisik default untuk kelas ini.');
      return;
    }

    if (!assistantId) {
      setErrorMsg('Silakan pilih Asprak pengampu untuk kelas ini.');
      return;
    }

    setSubmitting(true);
    const res = await createClassByCoordinator({
      name: trimmedName,
      code: trimmedCode,
      course: trimmedCourse,
      labId,
      timeZone,
      assistantId,
      aslabId: aslabId || null,
      gracePeriodMinutes: Number(gracePeriodMinutes.trim() || NaN),
      fineAmount: Number(fineAmount.trim() || NaN),
    });
    setSubmitting(false);

    if (res.ok) {
      router.back();
    } else {
      setErrorMsg(res.error.message ?? 'Gagal membuka kelas baru. Periksa kembali koneksi Anda.');
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
              <Text style={styles.backText}>← Batal</Text>
            </TouchableOpacity>
            <Text accessibilityRole="header" style={styles.title}>Buka Kelas Praktikum Baru</Text>
            <Text style={styles.subtitle}>
              Tautkan ruang lab fisik, Asprak pengampu, toleransi keterlambatan, dan nominal denda tetap.
            </Text>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <View style={styles.formGroup}>
            <Text style={styles.label}>Nama Kelas</Text>
            <TextInput
              style={styles.input}
              placeholder="Contoh: Sistem Operasi B"
              placeholderTextColor={colors.textMuted}
              value={name}
              onChangeText={setName}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Mata Kuliah</Text>
            <TextInput
              style={styles.input}
              placeholder="Contoh: Sistem Operasi"
              placeholderTextColor={colors.textMuted}
              value={course}
              onChangeText={setCourse}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Kode Kelas</Text>
            <TextInput
              style={styles.input}
              placeholder="Contoh: SO-B-2026"
              placeholderTextColor={colors.textMuted}
              value={code}
              onChangeText={setCode}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Ruang Laboratorium Default</Text>
            {loadingLabs ? (
              <View style={[styles.input, styles.loadingRow]}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.loadingText}>Memuat ruang laboratorium...</Text>
              </View>
            ) : (
              <Dropdown
                label="Ruang laboratorium"
                selectedValue={labId}
                onValueChange={(val) => setLabId(String(val))}
              >
                <Dropdown.Item label="Pilih Ruang Lab Fisik..." value="" />
                {activeLabs.map((lab) => (
                  <Dropdown.Item
                    key={lab.id}
                    label={`${lab.geotagId ? `[${lab.geotagId}] ` : ''}${lab.name}${lab.radiusMeters ? ` (${lab.radiusMeters} m)` : ''}`}
                    value={lab.id}
                  />
                ))}
              </Dropdown>
            )}
            {activeLabs.length === 0 && !loadingLabs ? (
              <CoordinatorIconLabel icon="warning" style={styles.hintWarning}>
                Belum ada ruang lab aktif. Tambahkan ruang lab terlebih dahulu di tab Ruang Lab.
              </CoordinatorIconLabel>
            ) : null}
          </View>

          <View style={styles.rowTwo}>
            <View style={[styles.formGroup, styles.halfCol]}>
              <Text style={styles.label}>Toleransi (menit)</Text>
              <TextInput
                style={styles.input}
                accessibilityLabel="Toleransi keterlambatan dalam menit"
                inputMode="numeric"
                placeholder="15"
                placeholderTextColor={colors.textMuted}
                value={gracePeriodMinutes}
                onChangeText={setGracePeriodMinutes}
              />
            </View>

            <View style={[styles.formGroup, styles.halfCol]}>
              <Text style={styles.label}>Denda Tetap (Rp)</Text>
              <TextInput
                style={styles.input}
                accessibilityLabel="Denda keterlambatan dalam rupiah"
                inputMode="numeric"
                placeholder="10000"
                placeholderTextColor={colors.textMuted}
                value={fineAmount}
                onChangeText={setFineAmount}
              />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Asprak Pengampu</Text>
            {loadingAssistants ? (
              <View style={[styles.input, styles.loadingRow]}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.loadingText}>Memuat daftar Asprak...</Text>
              </View>
            ) : (
              <Dropdown
                label="Asisten pengampu"
                selectedValue={assistantId}
                onValueChange={(val) => setAssistantId(String(val))}
              >
                <Dropdown.Item label="Pilih Asprak Pengampu..." value="" />
                {assistants.map((ast) => (
                  <Dropdown.Item key={ast.id} label={`${ast.name} (${ast.email})`} value={ast.id} />
                ))}
              </Dropdown>
            )}
            {assistants.length === 0 && !loadingAssistants ? (
              <CoordinatorIconLabel icon="warning" style={styles.hintWarning}>
                Belum ada Asprak aktif. Pastikan Anda telah meng-ACC pendaftaran Asprak terlebih dahulu.
              </CoordinatorIconLabel>
            ) : null}
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Aslab Penanggung Jawab (Opsional)</Text>
            <Dropdown
              label="Aslab penanggung jawab"
              selectedValue={aslabId}
              onValueChange={(val) => setAslabId(String(val))}
            >
              <Dropdown.Item label="Tidak ditentukan" value="" />
              {coordinators.map((coord) => (
                <Dropdown.Item key={coord.id} label={`${coord.name} (${coord.email})`} value={coord.id} />
              ))}
            </Dropdown>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Zona Waktu</Text>
            <TextInput
              style={[styles.input, styles.disabledInput]}
              value={timeZone}
              editable={false}
            />
          </View>

          <TouchableOpacity
            style={[styles.submitButton, submitting && styles.disabledButton]}
            onPress={handleSubmit}
            disabled={submitting}
            activeOpacity={0.8}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>Buka Kelas Praktikum</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  keyboardView: { flex: 1 },
  scrollContent: { ...contentColumn, padding: spacing.md, paddingBottom: spacing.xl },
  header: { marginBottom: spacing.lg },
  backButton: { minHeight: dimensions.touchTarget, justifyContent: 'center', alignSelf: 'flex-start', paddingVertical: spacing.xs, marginBottom: spacing.xs },
  backText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  title: { ...typography.screenTitle, color: colors.text },
  subtitle: { fontSize: 13, color: colors.textMuted, marginTop: 4, lineHeight: 19 },
  errorBox: {
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorText: { color: colors.dangerText, fontSize: 13 },
  formGroup: { marginBottom: spacing.md },
  rowTwo: { flexDirection: 'row', gap: spacing.sm },
  halfCol: { flex: 1 },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  input: fieldStyle(colors),
  disabledInput: { backgroundColor: colors.neutralBg, color: colors.textMuted },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  loadingText: { fontSize: 14, color: colors.textMuted },
  hintWarning: { fontSize: 12, color: colors.warningText, marginTop: 4 },
  submitButton: {
    minHeight: dimensions.touchTarget,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.md,
  },
  disabledButton: { opacity: 0.6 },
  submitText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
}));
