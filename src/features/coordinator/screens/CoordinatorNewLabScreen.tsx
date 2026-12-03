import { useSnackbar } from '@/components/common/Snackbar';
import React, { useState } from 'react';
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
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';

import { createLaboratory } from '@/features/coordinator/coordinatorService';
import { CoordinatorIconLabel } from '@/features/coordinator/components/CoordinatorIconLabel';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, contentColumn, fieldStyle } from '@/theme/styles';

const QUICK_GEOTAGS = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function CoordinatorNewLabScreen() {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const colors = usePalette();
  const router = useRouter();
  const [name, setName] = useState('');
  const [geotagId, setGeotagId] = useState('A');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [radiusMeters, setRadiusMeters] = useState('50');
  const [capacity, setCapacity] = useState('');
  const [description, setDescription] = useState('');

  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleUseCurrentLocation = async () => {
    setErrorMsg(null);
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        showSnackbar('error', 'Izin lokasi ditolak. Masukkan koordinat secara manual atau aktifkan izin lokasi.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setLatitude(pos.coords.latitude.toFixed(7));
      setLongitude(pos.coords.longitude.toFixed(7));
      showSnackbar('success', 'Koordinat GPS berhasil diisi.');
    } catch {
      showSnackbar('error', 'Gagal membaca lokasi GPS saat ini. Silakan isi koordinat secara manual.');
    } finally {
      setLocating(false);
    }
  };

  const handleSubmit = async () => {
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
      setErrorMsg('Kode geotag (1–10 karakter, mis. A/B/C/D) wajib diisi.');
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
      setErrorMsg('Koordinat latitude (-90..90) dan longitude (-180..180) wajib diisi dengan benar.');
      return;
    }
    if (radiusMeters.trim() === '' || !Number.isFinite(parsedRadius) || parsedRadius <= 0) {
      setErrorMsg('Radius presensi (meter) harus lebih dari 0.');
      return;
    }

    const parsedCapacity = capacity.trim() ? Number(capacity.trim()) : undefined;
    if (parsedCapacity !== undefined && (!Number.isFinite(parsedCapacity) || parsedCapacity <= 0)) {
      setErrorMsg('Kapasitas mahasiswa harus lebih dari 0.');
      return;
    }

    setSubmitting(true);
    const res = await createLaboratory({
      name: trimmedName,
      geotagId: trimmedGeotag,
      latitude: parsedLat,
      longitude: parsedLng,
      radiusMeters: parsedRadius,
      capacity: parsedCapacity,
      description: description.trim() || undefined,
    });
    setSubmitting(false);

    if (res.ok) {
      showSnackbar('success', 'Laboratorium berhasil ditambahkan.');
      router.back();
    } else {
      showSnackbar('error', res.error.message ?? 'Gagal menambahkan laboratorium. Periksa kembali jaringan Anda.');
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
            <Text accessibilityRole="header" style={styles.title}>Tambah Ruang Lab Fisik</Text>
            <Text style={styles.subtitle}>
              Ruang fisik dapat digunakan bersama oleh berbagai mata kuliah. Kebijakan denda diatur per kelas.
            </Text>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <View style={styles.formGroup}>
            <Text style={styles.label}>Nama Laboratorium / Ruangan</Text>
            <TextInput
              style={styles.input}
              placeholder="Contoh: Lab Komputer 3"
              placeholderTextColor={colors.textMuted}
              value={name}
              onChangeText={setName}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Kode Geotag (Badge Peta)</Text>
            <View style={styles.chipRow}>
              {QUICK_GEOTAGS.map((tag) => (
                <TouchableOpacity
                  key={tag}
                  style={[styles.chip, geotagId.trim().toUpperCase() === tag && styles.chipActive]}
                  onPress={() => setGeotagId(tag)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      geotagId.trim().toUpperCase() === tag && styles.chipTextActive,
                    ]}
                  >
                    {tag}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Atau ketik kode lain, mis. E atau LAB1"
              placeholderTextColor={colors.textMuted}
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
                <CoordinatorIconLabel icon="location" style={styles.gpsButtonText}>Ambil Lokasi Saat Ini</CoordinatorIconLabel>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.rowTwo}>
            <View style={[styles.formGroup, styles.halfCol]}>
              <Text style={styles.subLabel}>Latitude</Text>
              <TextInput
                style={styles.input}
                placeholder="-7.0482375"
                placeholderTextColor={colors.textMuted}
                keyboardType="numbers-and-punctuation"
                value={latitude}
                onChangeText={setLatitude}
              />
            </View>
            <View style={[styles.formGroup, styles.halfCol]}>
              <Text style={styles.subLabel}>Longitude</Text>
              <TextInput
                style={styles.input}
                placeholder="110.4407656"
                placeholderTextColor={colors.textMuted}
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
                placeholder="50"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={radiusMeters}
                onChangeText={setRadiusMeters}
              />
            </View>
            <View style={[styles.formGroup, styles.halfCol]}>
              <Text style={styles.label}>Kapasitas (Opsional)</Text>
              <TextInput
                style={styles.input}
                placeholder="40"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={capacity}
                onChangeText={setCapacity}
              />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Keterangan / Lokasi Fisik (Opsional)</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Contoh: Gedung Bersama Lantai 2 Sayap Barat"
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={3}
              value={description}
              onChangeText={setDescription}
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
              <Text style={styles.submitText}>Simpan Laboratorium</Text>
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
  errorText: { color: colors.dangerText, fontSize: 13, lineHeight: 18 },
  formGroup: { marginBottom: spacing.md },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  subLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted, marginBottom: spacing.xs },
  input: fieldStyle(colors),
  textArea: {
    height: 84,
    textAlignVertical: 'top',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.xs },
  chip: {
    minWidth: 38,
    height: 36,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: { fontSize: 13, fontWeight: '700', color: colors.text },
  chipTextActive: { color: colors.onPrimary },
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
