import { useLocalSearchParams, useRouter } from 'expo-router';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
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

import { ActionButton } from '@/components/common/ActionButton';
import { Dropdown } from '@/components/common/Dropdown';
import { TabBarDivider } from '@/components/TabBarDivider';
import { createSession, subscribeClasses, type ClassDoc } from '@/features/practicum';
import { subscribeAllClasses } from '@/features/coordinator/coordinatorService';
import { SessionTimeField } from '@/features/practicum/components/SessionTimeField';
import { getFirebaseFirestore } from '@/lib/firebase/client';
import { useApp } from '@/state/AppContext';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, contentColumn, fieldStyle } from '@/theme/styles';
import { getErrorMessage, mapFirestoreReadError } from '@/utils/errors';
import type { AppErrorCode } from '@/types';
import DateTimePicker from '@expo/ui/community/datetime-picker';

type ClassLoadState =
  | { ownerKey: string; status: 'ready'; list: ClassDoc[]; fromCache: boolean }
  | { ownerKey: string; status: 'error'; error: { code: AppErrorCode; retryable: boolean } };

function formatLocalDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function parseLocalDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);

  return year && month && day ? new Date(year, month - 1, day, 12) : new Date();
}


export default function CreateSessionScreen() {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const { classId: routeClassId } = useLocalSearchParams<{ classId?: string }>();
  const { currentUser } = useApp();

  const isGlobalMode = !routeClassId || routeClassId === 'general';
  const ownerKey = currentUser ? `${currentUser.role}:${currentUser.id}` : '';
  const [classIdChoice, setClassIdChoice] = useState('');
  const [classLoadState, setClassLoadState] = useState<ClassLoadState | null>(null);
  const [classLoadAttempt, setClassLoadAttempt] = useState(0);
  const classState = classLoadState?.ownerKey === ownerKey ? classLoadState : null;
  const classList = classState?.status === 'ready' ? classState.list : [];
  const selectedClassId = classList.some((item) => item.id === classIdChoice) ? classIdChoice : '';
  const [routeClassAccessState, setRouteClassAccessState] = useState<{ classId: string; status: 'allowed' | 'denied' } | null>(null);
  const routeClassAccess = !currentUser || currentUser.role !== 'coordinator'
    ? 'denied'
    : isGlobalMode
      ? 'allowed'
      : routeClassAccessState?.classId === routeClassId
        ? routeClassAccessState.status
        : 'loading';

  const [title, setTitle] = useState('');
  const [labId, setLabId] = useState('');
  const [labOptions, setLabOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [dateStr, setDateStr] = useState(formatLocalDate(new Date()));
  const [startTimeStr, setStartTimeStr] = useState('08:00');
  const [endTimeStr, setEndTimeStr] = useState('10:00');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const submitDisabled = loading || (isGlobalMode && !selectedClassId);

  useEffect(() => {
    if (isGlobalMode || !routeClassId || !currentUser || currentUser.role !== 'coordinator') return;

    let active = true;
    void getDoc(doc(getFirebaseFirestore(), 'classes', routeClassId))
      .then((snapshot) => {
        if (!active) return;
        setRouteClassAccessState({ classId: routeClassId, status: snapshot.exists() ? 'allowed' : 'denied' });
      })
      .catch(() => {
        if (active) setRouteClassAccessState({ classId: routeClassId, status: 'denied' });
      });

    return () => { active = false; };
  }, [currentUser, isGlobalMode, routeClassId]);

  useEffect(() => {
    if (!isGlobalMode || !currentUser) return;

    if (currentUser.role === 'coordinator') {
      return subscribeAllClasses(
        (classes) => {
          setClassLoadState({
            ownerKey,
            status: 'ready',
            list: classes.filter((item) => !item.isArchived),
            fromCache: false,
          });
        },
        (error) => setClassLoadState({
          ownerKey,
          status: 'error',
          error: { code: error.code, retryable: error.retryable },
        }),
      );
    }
    if (currentUser.role !== 'assistant') return;

    let loadedClasses: ClassDoc[] = [];
    return subscribeClasses(
      { assistantId: currentUser.id, includeArchived: false },
      (classes) => {
        loadedClasses = [...classes].sort((a, b) => a.name.localeCompare(b.name, 'id'));
      },
      (error) => setClassLoadState({ ownerKey, status: 'error', error: mapFirestoreReadError(error) }),
      ({ fromCache }) => setClassLoadState({ ownerKey, status: 'ready', list: loadedClasses, fromCache }),
    );
  }, [isGlobalMode, currentUser, ownerKey, classLoadAttempt]);

  useEffect(() => {
    const fetchLaboratories = async () => {
      try {
        const db = getFirebaseFirestore();
        const labSnapshot = await getDocs(
          query(collection(db, 'laboratories'), where('isActive', '==', true)),
        );

        setLabOptions(
          labSnapshot.docs
            .map((labDoc) => ({
              id: labDoc.id,
              name: labDoc.data().name,
            }))
            .filter((lab) => typeof lab.name === 'string' && lab.name.trim())
            .sort((a, b) => a.name.localeCompare(b.name, 'id')),
        );
      } catch (err: any) {
        console.error('Gagal memuat laboratorium:', err);
      }
    };

    fetchLaboratories();
  }, []);

  const handleSubmit = async () => {
    if (loading) return;
    if (!currentUser || currentUser.role !== 'coordinator') {
      setErrorMsg('Hanya coordinator yang dapat membuat sesi baru.');
      return;
    }

    if (!isGlobalMode && routeClassAccess !== 'allowed') {
      setErrorMsg('Anda tidak memiliki akses untuk membuat sesi pada kelas ini.');
      return;
    }
    const targetClassId = isGlobalMode ? selectedClassId : routeClassId;

    if (!targetClassId) {
      setErrorMsg('Silakan pilih kelas terlebih dahulu.');
      return;
    }

    setErrorMsg(null);

    const trimmedTitle = title.trim();
    const selectedLab = labOptions.find((lab) => lab.id === labId);
    if (!trimmedTitle || !selectedLab) {
      setErrorMsg('Isi judul sesi dan pilih laboratorium yang aktif.');
      return;
    }

    const isValidTime = (
      val: string,
      minHour: number,
      maxHour: number,
      lastHourOnlyZeroMinutes = false,
    ) => {
      if (!/^\d{2}:\d{2}$/.test(val)) return false;

      const [hourText, minuteText] = val.split(':');
      const hour = Number(hourText);
      const minute = Number(minuteText);

      return (
        hour >= minHour &&
        hour <= maxHour &&
        minute >= 0 &&
        minute <= 59 &&
        (!lastHourOnlyZeroMinutes || hour !== maxHour || minute === 0)
      );
    };

    if (!isValidTime(startTimeStr, 7, 19)) {
      setErrorMsg('Jam mulai harus antara 07:00 dan 19:59.');
      return;
    }

    if (!isValidTime(endTimeStr, 8, 21, true)) {
      setErrorMsg('Jam selesai harus antara 08:00 dan 21:00.');
      return;
    }

    const startsAt = new Date(`${dateStr.trim()}T${startTimeStr.trim()}:00`);
    const endsAt = new Date(`${dateStr.trim()}T${endTimeStr.trim()}:00`);

    if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime())) {
      setErrorMsg('Format tanggal atau jam tidak valid.');
      return;
    }

    if (endsAt.getTime() <= startsAt.getTime()) {
      setErrorMsg('Waktu selesai harus sesudah waktu mulai.');
      return;
    }

    setLoading(true);
    const result = await createSession({
      classId: targetClassId,
      title: trimmedTitle,
      labId: selectedLab.id,
      startsAt,
      endsAt,
      timeZone: 'Asia/Jakarta',
    });
    setLoading(false);

    if (result.ok) {
      if (isGlobalMode) {
        // Reset form input setelah berhasil menambah sesi via tab navbar
        setTitle('');
        setLabId('');
        setErrorMsg(null);
        router.push('/');
      } else {
        router.back();
      }
    } else {
      setErrorMsg(result.error.message || 'Gagal membuat sesi.');
    }
  };

  if (!isGlobalMode && routeClassAccess !== 'allowed') {
    return (
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
        <View style={styles.accessDeniedBox}>
          <Text style={styles.errorText}>
            {routeClassAccess === 'loading'
              ? 'Memeriksa kepemilikan kelas...'
              : 'Anda tidak memiliki akses untuk membuat sesi pada kelas ini.'}
          </Text>
          <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backText}>Kembali</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={isGlobalMode ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']} style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.header}>
            {!isGlobalMode ? (
              <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                <Text style={styles.backText}>← Batal</Text>
              </TouchableOpacity>
            ) : null}
            <Text accessibilityRole="header" style={styles.title}>Tambah Sesi Praktikum</Text>
            <Text style={styles.subtitle}>Sesi baru akan dibuat dengan status Belum Dibuka.</Text>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          {/* Form Pemilihan Kelas (Hanya muncul jika diakses dari Navbar / Global Mode) */}
          {isGlobalMode ? (
            <View style={styles.formGroup}>
              <Text style={styles.label}>Kelas Praktikum</Text>
              {!currentUser ? (
                <Text style={styles.loadingClassText}>Sesi login coordinator tidak tersedia. Silakan masuk kembali.</Text>
              ) : !classState ? (
                <View style={[styles.input, styles.loadingClassRow]}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.loadingClassText}>Memuat daftar kelas…</Text>
                </View>
              ) : classState.status === 'error' ? (
                <View style={styles.classNotice}>
                  <Text accessibilityRole="alert" style={styles.errorText}>{getErrorMessage(classState.error.code)}</Text>
                  {classState.error.retryable && (
                    <ActionButton
                      label="Coba muat kelas lagi"
                      variant="secondary"
                      onPress={() => {
                        setClassLoadState(null);
                        setClassLoadAttempt((attempt) => attempt + 1);
                      }}
                    />
                  )}
                </View>
              ) : classList.length === 0 ? (
                <Text accessibilityLiveRegion="polite" style={styles.loadingClassText}>
                  {classState.fromCache
                    ? 'Daftar kelas belum tersinkron. Periksa koneksi internet.'
                    : 'Belum ada kelas aktif. Buat atau aktifkan kelas terlebih dahulu.'}
                </Text>
              ) : (
                <Dropdown
                  label="Kelas praktikum"
                  selectedValue={selectedClassId}
                  onValueChange={setClassIdChoice}
                  enabled={!loading}
                >
                  <Dropdown.Item label="Pilih kelas..." value="" />
                  {classList.map((c) => (
                    <Dropdown.Item
                      key={c.id}
                      label={c.course ? `${c.name} (${c.course})` : c.name}
                      value={c.id}
                    />
                  ))}
                </Dropdown>
              )}
            </View>
          ) : null}

          {/* Judul / Pertemuan */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>Judul / Pertemuan</Text>
            <TextInput
              style={styles.input}
              placeholder="Contoh: Pertemuan 1 - Pengenalan Modul"
              placeholderTextColor={colors.textMuted}
              value={title}
              onChangeText={setTitle}
            />
          </View>

          {/* Ruangan / Laboratorium Dropdown */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>Ruangan / Laboratorium</Text>
            <Dropdown
              label="Ruang laboratorium"
              selectedValue={labId}
              onValueChange={(value) => setLabId(String(value))}
              enabled={!loading}
            >
              <Dropdown.Item label="Pilih laboratorium" value="" />
              {labOptions.map((lab) => (
                <Dropdown.Item key={lab.id} label={lab.name} value={lab.id} />
              ))}
            </Dropdown>
          </View>

          {/* Tanggal Picker */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>Tanggal (YYYY-MM-DD)</Text>
            <TouchableOpacity
              style={styles.input}
              onPress={() => setShowDatePicker(true)}
              activeOpacity={0.8}
            >
              <Text style={{ color: dateStr ? colors.text : colors.textMuted }}>
                {dateStr || 'Pilih tanggal'}
              </Text>
            </TouchableOpacity>

            {showDatePicker ? (
              <DateTimePicker
                value={parseLocalDate(dateStr)}
                mode="date"
                presentation="dialog"
                onValueChange={(_event, selectedDate) => {
                  setDateStr(formatLocalDate(selectedDate));
                  setShowDatePicker(false);
                }}
                onDismiss={() => setShowDatePicker(false)}
              />
            ) : null}
          </View>

          {/* Jam Mulai & Jam Selesai TimeField */}
          <View style={styles.row}>
            <View style={[styles.formGroup, styles.flex1]}>
              <Text style={styles.label}>Jam Mulai (HH:mm)</Text>
              <SessionTimeField
                label="Jam Mulai"
                value={startTimeStr}
                onChange={setStartTimeStr}
                disabled={loading}
              />
            </View>

            <View style={[styles.formGroup, styles.flex1]}>
              <Text style={styles.label}>Jam Selesai (HH:mm)</Text>
              <SessionTimeField
                label="Jam Selesai"
                value={endTimeStr}
                onChange={setEndTimeStr}
                disabled={loading}
              />
            </View>
          </View>

          {/* Tombol Simpan */}
          <TouchableOpacity
            style={[styles.submitButton, submitDisabled && styles.disabledButton]}
            onPress={handleSubmit}
            disabled={submitDisabled}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Text style={styles.submitText}>Simpan Sesi</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
      {isGlobalMode ? <TabBarDivider /> : null}
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    ...contentColumn,
    padding: spacing.md,
  },
  header: {
    marginBottom: spacing.lg,
  },
  backButton: {
    minHeight: dimensions.touchTarget,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginBottom: spacing.xs,
  },
  backText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '500',
  },
  title: {
    ...typography.screenTitle,
    color: colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  errorBox: {
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  accessDeniedBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
    gap: spacing.md,
  },
  errorText: {
    color: colors.dangerText,
    fontSize: 14,
  },
  formGroup: {
    marginBottom: spacing.md,
  },
  loadingClassRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  loadingClassText: {
    fontSize: 14,
    color: colors.textMuted,
  },
  classNotice: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  flex1: {
    flex: 1,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    marginBottom: spacing.xs,
  },
  input: fieldStyle(colors),
  disabledInput: {
    backgroundColor: colors.disabledBg,
    color: colors.textMuted,
  },
  submitButton: {
    minHeight: dimensions.touchTarget,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  disabledButton: {
    opacity: 0.6,
  },
  submitText: {
    color: colors.onPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
}));
