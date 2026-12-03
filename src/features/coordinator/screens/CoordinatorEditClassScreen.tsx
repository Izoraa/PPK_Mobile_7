import { useSnackbar } from '@/components/common/Snackbar';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import { Dropdown } from '@/components/common/Dropdown';
import { AssistantDropdown } from '@/features/coordinator/components/AssistantDropdown';

import { AsyncState } from '@/components/common/AsyncState';
import {
  subscribeActiveAssistants,
  subscribeCoordinators,
  subscribeLaboratories,
  updateClassByCoordinator,
} from '@/features/coordinator/coordinatorService';
import type { ActiveAssistantOption, CoordinatorUserItem, LaboratoryDoc } from '@/features/coordinator/types';
import { getFirebaseFirestore } from '@/lib/firebase/client';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, contentColumn, fieldStyle } from '@/theme/styles';
import type { AppErrorCode } from '@/types';

export default function CoordinatorEditClassScreen() {
  const { classId } = useLocalSearchParams<{ classId: string }>();
  return <Editor key={classId} classId={classId} />;
}

function Editor({ classId }: { classId: string }) {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const colors = usePalette();
  const router = useRouter();

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [course, setCourse] = useState('');
  const [labId, setLabId] = useState('');
  const [assistantId, setAssistantId] = useState('');
  const [aslabId, setAslabId] = useState('');
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState('');
  const [fineAmount, setFineAmount] = useState('');
  const [isArchived, setIsArchived] = useState(false);

  const [labs, setLabs] = useState<LaboratoryDoc[]>([]);
  const [assistants, setAssistants] = useState<ActiveAssistantOption[]>([]);
  const [coordinators, setCoordinators] = useState<CoordinatorUserItem[]>([]);
  const [loading, setLoading] = useState(Boolean(classId));
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<{ code: AppErrorCode; retryable: boolean } | null>(
    classId ? null : { code: 'NOT_FOUND', retryable: false },
  );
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

  useEffect(() => {
    if (!classId) return;
    let active = true;

    const load = async () => {
      try {
        const db = getFirebaseFirestore();
        const snap = await getDoc(doc(db, 'classes', classId));
        if (!active) return;
        if (snap.exists()) {
          const d = snap.data();
          setName(d.name ?? '');
          setCode(d.code ?? '');
          setCourse(d.course ?? '');
          setLabId(typeof d.labId === 'string' ? d.labId : '');
          setAssistantId(d.assistantId ?? '');
          setAslabId(typeof d.aslabId === 'string' ? d.aslabId : '');
          setGracePeriodMinutes(String(d.gracePeriodMinutes ?? '15'));
          setFineAmount(String(d.fineAmount ?? ''));
          setIsArchived(Boolean(d.isArchived));
        } else {
          setLoadError({ code: 'NOT_FOUND', retryable: false });
        }
      } catch {
        if (active) setLoadError({ code: 'NETWORK_ERROR', retryable: true });
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();

    return () => { active = false; };
  }, [classId, attempt]);

  const selectableLabs = useMemo(
    () => labs.filter((l) => l.isActive || l.id === labId),
    [labs, labId],
  );

  const handleSubmit = async () => {
    if (!classId) return;
    setErrorMsg(null);
    const trimmedName = name.trim();
    const trimmedCode = code.trim();
    const trimmedCourse = course.trim();

    if (!trimmedName || !trimmedCode || !trimmedCourse) {
      setErrorMsg('Nama kelas, kode kelas, dan mata kuliah wajib diisi.');
      return;
    }

    if (!labId) {
      setErrorMsg('Silakan pilih ruang laboratorium default untuk kelas ini.');
      return;
    }

    if (!assistantId) {
      setErrorMsg('Silakan pilih Asprak pengampu untuk kelas ini.');
      return;
    }

    setSubmitting(true);
    const res = await updateClassByCoordinator(classId, {
      name: trimmedName,
      code: trimmedCode,
      course: trimmedCourse,
      labId,
      assistantId,
      aslabId: aslabId || null,
      isArchived,
      gracePeriodMinutes: Number(gracePeriodMinutes.trim() || NaN),
      fineAmount: Number(fineAmount.trim() || NaN),
    });
    setSubmitting(false);

    if (res.ok) {
      showSnackbar('success', 'Perubahan kelas berhasil disimpan.');
      router.back();
    } else {
      showSnackbar('error', res.error.message ?? 'Gagal menyimpan perubahan kelas. Periksa koneksi Anda.');
    }
  };

  const asyncStatus = loading ? 'loading' : loadError ? 'error' : 'ready';

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <AsyncState status={asyncStatus} error={loadError} onRetry={() => {
          setLoading(true);
          setLoadError(null);
          setAttempt((value) => value + 1);
        }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardView}
        >
          <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            <View style={styles.header}>
              <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                <Text style={styles.backText}>← Batal</Text>
              </TouchableOpacity>
              <Text accessibilityRole="header" style={styles.title}>Ubah Kelas & Kebijakan Denda</Text>
              <Text style={styles.subtitle}>
                Perubahan kebijakan toleransi & denda berlaku otomatis untuk sesi baru yang dibuat setelah ini (sesi lama tetap memakai snapshot awalnya).
              </Text>
            </View>

            {errorMsg ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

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
              <Dropdown
                label="Ruang laboratorium"
                selectedValue={labId}
                onValueChange={(val) => setLabId(String(val))}
              >
                <Dropdown.Item label="Pilih Ruang Lab Fisik..." value="" />
                {selectableLabs.map((lab) => (
                  <Dropdown.Item
                    key={lab.id}
                    label={`${lab.geotagId ? `[${lab.geotagId}] ` : ''}${lab.name}${!lab.isActive ? ' (Nonaktif)' : ''}`}
                    value={lab.id}
                  />
                ))}
              </Dropdown>
            </View>

            <View style={styles.rowTwo}>
              <View style={[styles.formGroup, styles.halfCol]}>
                <Text style={styles.label}>Toleransi (menit)</Text>
                <TextInput
                  style={styles.input}
                  accessibilityLabel="Toleransi keterlambatan dalam menit"
                  inputMode="numeric"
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
                <AssistantDropdown
                  label="Asisten pengampu"
                  placeholder="Pilih Asprak Pengampu..."
                  assistants={assistants}
                  selectedValue={assistantId}
                  onValueChange={setAssistantId}
                />
              )}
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

            <View style={styles.switchGroup}>
              <View style={styles.switchInfo}>
                <Text style={styles.label}>Status Kelas</Text>
                <Text style={styles.switchDesc}>
                  {isArchived ? 'Kelas diarsipkan (tidak aktif)' : 'Kelas aktif dan dapat digunakan'}
                </Text>
              </View>
              <Switch
                value={!isArchived}
                onValueChange={(active) => setIsArchived(!active)}
                trackColor={{ false: colors.borderStrong, true: colors.primary }}
              />
            </View>

            <TouchableOpacity
              style={[styles.submitButton, submitting && styles.disabledButton]}
              onPress={handleSubmit}
              disabled={submitting}
              activeOpacity={0.8}
            >
              {submitting ? (
                <ActivityIndicator color={colors.disabledText} />
              ) : (
                <Text style={styles.submitText}>Simpan Perubahan</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </AsyncState>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  keyboardView: { flex: 1 },
  scrollContent: { ...contentColumn, padding: spacing.md, paddingBottom: spacing.xl },
  header: { marginBottom: spacing.lg },
  backButton: { minHeight: dimensions.touchTarget, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: spacing.xs, paddingVertical: spacing.xs },
  backText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  title: { ...typography.screenTitle, color: colors.text, marginTop: spacing.xs },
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
  label: { fontSize: 13, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  input: fieldStyle(colors),
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  loadingText: { color: colors.textMuted, fontSize: 13 },
  switchGroup: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  switchInfo: { flex: 1, paddingRight: spacing.md },
  switchDesc: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  submitButton: {
    minHeight: dimensions.touchTarget,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  disabledButton: { backgroundColor: colors.disabledBg },
  submitText: { color: colors.onPrimary, fontSize: 15, fontWeight: '700' },
}));
