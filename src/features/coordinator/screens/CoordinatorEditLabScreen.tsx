import { useSnackbar } from '@/components/common/Snackbar';
import React, { useEffect, useState } from 'react';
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
import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { doc, GeoPoint, getDoc } from 'firebase/firestore';

import { AsyncState } from '@/components/common/AsyncState';
import { CoordinatorIconLabel } from '@/features/coordinator/components/CoordinatorIconLabel';
import { updateLaboratory } from '@/features/coordinator/coordinatorService';
import { getFirebaseFirestore } from '@/lib/firebase/client';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, contentColumn, fieldStyle } from '@/theme/styles';
import type { AppErrorCode } from '@/types';

export default function CoordinatorEditLabScreen() {
  const { labId } = useLocalSearchParams<{ labId: string }>();
  return <Editor key={labId} labId={labId} />;
}

function Editor({ labId }: { labId: string }) {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const colors = usePalette();
  const router = useRouter();

  const [name, setName] = useState('');
  const [geotagId, setGeotagId] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [radiusMeters, setRadiusMeters] = useState('50');
  const [capacity, setCapacity] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [loading, setLoading] = useState(Boolean(labId));
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<{ code: AppErrorCode; retryable: boolean } | null>(
    labId ? null : { code: 'NOT_FOUND', retryable: false },
  );
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!labId) return;
    let active = true;

    const load = async () => {
      try {
        const db = getFirebaseFirestore();
        const snap = await getDoc(doc(db, 'laboratories', labId));
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data();
          setName(data.name || '');
          setGeotagId(typeof data.geotagId === 'string' ? data.geotagId : '');
          if (data.geoPoint instanceof GeoPoint) {
            setLatitude(String(data.geoPoint.latitude));
            setLongitude(String(data.geoPoint.longitude));
          } else if (data.geoPoint && typeof data.geoPoint.latitude === 'number') {
            setLatitude(String(data.geoPoint.latitude));
            setLongitude(String(data.geoPoint.longitude));
          }
          setRadiusMeters(
            typeof data.radiusMeters === 'number' && Number.isFinite(data.radiusMeters)
              ? String(data.radiusMeters)
              : '50',
          );
          setCapacity(data.capacity ? String(data.capacity) : '');
          setDescription(data.description || '');
          setIsActive(data.isActive ?? true);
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
  }, [labId, attempt]);

  const handleUseCurrentLocation = async () => {
    setErrorMsg(null);
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        showSnackbar('error', 'Izin lokasi ditolak. Masukkan koordinat secara manual.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setLatitude(pos.coords.latitude.toFixed(7));
      setLongitude(pos.coords.longitude.toFixed(7));
      showSnackbar('success', 'Koordinat GPS berhasil diisi.');
    } catch {
      showSnackbar('error', 'Gagal membaca lokasi GPS perangkat.');
    } finally {
      setLocating(false);
    }
  };

  const handleSubmit = async () => {
    if (!labId) return;
    setErrorMsg(null);
    const trimmedName = name.trim();
    const trimmedGeotag = geotagId.trim().toUpperCase();
    const parsedLat = Number(latitude.trim());
    const parsedLng = Number(longitude.trim());
    const parsedRadius = Number(radiusMeters.trim());

    if (!trimmedName) {
      setErrorMsg('Nama laboratorium wajib diisi.');
      return;
    }
    if (!trimmedGeotag || trimmedGeotag.length > 10) {
      setErrorMsg('Kode geotag (1–10 karakter) wajib diisi.');
      return;
    }
    if (
      latitude.trim() === '' ||
      longitude.trim() === '' ||
      !Number.isFinite(parsedLat) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      !Number.isFinite(parsedLng) ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      setErrorMsg('Latitude (-90..90) dan longitude (-180..180) harus valid.');
      return;
    }
    if (radiusMeters.trim() === '' || !Number.isFinite(parsedRadius) || parsedRadius <= 0) {
      setErrorMsg('Radius presensi harus lebih dari 0 meter.');
      return;
    }

    const parsedCapacity = capacity.trim() ? Number(capacity.trim()) : null;
    if (parsedCapacity !== null && (!Number.isFinite(parsedCapacity) || parsedCapacity <= 0)) {
      setErrorMsg('Kapasitas mahasiswa harus lebih dari 0.');
      return;
    }

    setSubmitting(true);
    const res = await updateLaboratory(labId, {
      name: trimmedName,
      geotagId: trimmedGeotag,
      latitude: parsedLat,
      longitude: parsedLng,
      radiusMeters: parsedRadius,
      capacity: parsedCapacity,
      description: description.trim(),
      isActive,
    });
    setSubmitting(false);

    if (res.ok) {
      showSnackbar('success', 'Perubahan laboratorium berhasil disimpan.');
      router.back();
    } else {
      showSnackbar('error', res.error.message ?? 'Gagal menyimpan perubahan.');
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
              <Text accessibilityRole="header" style={styles.title}>Ubah Ruang Laboratorium</Text>
              <Text style={styles.subtitle}>
                Perubahan koordinat & radius langsung tersinkronisasi ke peta interaktif.
              </Text>
            </View>

            {errorMsg ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <View style={styles.formGroup}>
              <Text style={styles.label}>Nama Laboratorium / Ruangan</Text>
              <TextInput style={styles.input} value={name} onChangeText={setName} />
            </View>

            <View style={styles.formGroup}>
              <Text style={styles.label}>Kode Geotag (Badge Peta)</Text>
              <TextInput
                style={styles.input}
                value={geotagId}
                onChangeText={(val) => setGeotagId(val.toUpperCase())}
                autoCapitalize="characters"
                maxLength={10}
              />
            </View>

            <View style={styles.locationHeader}>
              <Text style={styles.label}>Koordinat GPS Laboratorium</Text>
              <TouchableOpacity
                style={styles.gpsButton}
                onPress={handleUseCurrentLocation}
                disabled={locating}
              >
                {locating ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <CoordinatorIconLabel icon="location" style={styles.gpsButtonText}>Gunakan Lokasi Sekarang</CoordinatorIconLabel>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.rowTwo}>
              <View style={[styles.formGroup, styles.halfCol]}>
                <Text style={styles.subLabel}>Latitude</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numbers-and-punctuation"
                  value={latitude}
                  onChangeText={setLatitude}
                />
              </View>
              <View style={[styles.formGroup, styles.halfCol]}>
                <Text style={styles.subLabel}>Longitude</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numbers-and-punctuation"
                  value={longitude}
                  onChangeText={setLongitude}
                />
              </View>
            </View>

            <View style={styles.rowTwo}>
              <View style={[styles.formGroup, styles.halfCol]}>
                <Text style={styles.label}>Radius Presensi (meter)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  value={radiusMeters}
                  onChangeText={setRadiusMeters}
                />
              </View>
              <View style={[styles.formGroup, styles.halfCol]}>
                <Text style={styles.label}>Kapasitas (Opsional)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  value={capacity}
                  onChangeText={setCapacity}
                />
              </View>
            </View>

            <View style={styles.formGroup}>
              <Text style={styles.label}>Keterangan / Lokasi (Opsional)</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                numberOfLines={3}
                value={description}
                onChangeText={setDescription}
              />
            </View>

            <View style={[styles.formGroup, styles.switchRow]}>
              <View style={styles.switchInfo}>
                <Text style={styles.label}>Status Laboratorium</Text>
                <Text style={styles.hintText}>
                  {isActive ? 'Aktif (Tampil di peta & pilihan kelas)' : 'Nonaktif (Disembunyikan dari peta)'}
                </Text>
              </View>
              <Switch
                value={isActive}
                onValueChange={setIsActive}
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
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  subLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted, marginBottom: spacing.xs },
  hintText: { fontSize: 12, color: colors.textMuted },
  input: fieldStyle(colors),
  textArea: { height: 84, textAlignVertical: 'top' },
  locationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
    gap: spacing.sm,
  },
  gpsButton: {
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  gpsButtonText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  rowTwo: { flexDirection: 'row', gap: spacing.sm },
  halfCol: { flex: 1 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  switchInfo: { flex: 1, paddingRight: spacing.md },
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
  submitText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
}));
