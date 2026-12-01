import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { updateGeotagPoint, useGeotagPoints } from "@/features/geotag";
import { useApp } from "@/state/AppContext";
import { radius, spacing, typography, dimensions } from "@/theme";
import { createThemedStyles, usePalette, contentColumn, panelStyle, fieldStyle } from "@/theme/styles";

export default function GeotagManagementScreen() {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const { currentUser } = useApp();
  const geotags = useGeotagPoints();
  const [selectedLabId, setSelectedLabId] = useState<string | null>(null);
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radiusMeters, setRadiusMeters] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const selectedPoint = useMemo(
    () => geotags.points.find((point) => point.id === selectedLabId) ?? null,
    [geotags.points, selectedLabId],
  );

  useEffect(() => {
    if (!selectedLabId && geotags.points.length) {
      setSelectedLabId(geotags.points[0].id);
    } else if (selectedLabId && !geotags.points.some((point) => point.id === selectedLabId)) {
      setSelectedLabId(geotags.points[0]?.id ?? null);
    }
  }, [geotags.points, selectedLabId]);

  useEffect(() => {
    if (!selectedPoint) return;
    setLatitude(String(selectedPoint.latitude));
    setLongitude(String(selectedPoint.longitude));
    setRadiusMeters(String(selectedPoint.radiusMeters));
  }, [selectedPoint?.id, selectedPoint?.latitude, selectedPoint?.longitude, selectedPoint?.radiusMeters]);

  const parsedLatitude = Number(latitude.trim());
  const parsedLongitude = Number(longitude.trim());
  const parsedRadius = Number(radiusMeters.trim());
  const fieldsValid =
    latitude.trim() !== "" &&
    longitude.trim() !== "" &&
    radiusMeters.trim() !== "" &&
    Number.isFinite(parsedLatitude) &&
    parsedLatitude >= -90 &&
    parsedLatitude <= 90 &&
    Number.isFinite(parsedLongitude) &&
    parsedLongitude >= -180 &&
    parsedLongitude <= 180 &&
    Number.isFinite(parsedRadius) &&
    parsedRadius > 0;

  const handleSave = async () => {
    if (!selectedPoint || !fieldsValid || saving) return;

    setSaving(true);
    setNotice(null);
    const result = await updateGeotagPoint(
      selectedPoint.id,
      parsedLatitude,
      parsedLongitude,
      parsedRadius,
    );
    setSaving(false);

    if (result.ok) {
      setNotice({
        type: "success",
        text: `Titik ${selectedPoint.geotagId} (${selectedPoint.name}) berhasil diperbarui dan tersinkronisasi ke peta.`,
      });
    } else {
      setNotice({ type: "error", text: result.error.message });
    }
  };

  if (currentUser?.role !== "coordinator") {
    return <StatePanel title="Halaman ini hanya dapat digunakan oleh Aslab." />;
  }

  if (geotags.status === "loading") {
    return <StatePanel title="Memuat titik geotag laboratorium…" loading />;
  }

  if (geotags.status === "error" && geotags.points.length === 0) {
    return (
      <StatePanel
        title={geotags.error?.message ?? "Titik geotag gagal dimuat."}
        actionLabel={geotags.error?.retryable ? "Coba lagi" : undefined}
        onAction={geotags.error?.retryable ? geotags.retry : undefined}
      />
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} style={styles.backLink}>
              <Text style={styles.backText}>← Kembali ke Peta</Text>
            </Pressable>
            <Text accessibilityRole="header" style={styles.title}>Pengaturan Titik Geotag Lab</Text>
            <Text style={styles.subtitle}>
              Ubah koordinat dan radius presensi. Perubahan langsung tersinkronisasi ke MapsScreen.
            </Text>
          </View>

          {geotags.status === "error" ? (
            <View style={styles.noticeBox}>
              <Text style={styles.noticeText}>{geotags.error?.message}</Text>
              {geotags.error?.retryable ? (
                <Pressable onPress={geotags.retry}>
                  <Text style={styles.retryText}>Coba lagi</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Pilih Ruang Laboratorium</Text>
            <View style={styles.pointList}>
              {geotags.points.map((point) => (
                <Pressable
                  key={point.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedLabId === point.id }}
                  onPress={() => {
                    setSelectedLabId(point.id);
                    setNotice(null);
                  }}
                  style={[styles.pointButton, selectedLabId === point.id && styles.pointButtonSelected]}
                >
                  <Text
                    style={[
                      styles.pointBadge,
                      selectedLabId === point.id && styles.pointBadgeSelected,
                    ]}
                  >
                    {point.geotagId}
                  </Text>
                  <View style={styles.pointTextWrap}>
                    <Text style={styles.pointName} numberOfLines={1}>
                      {point.name}
                    </Text>
                    <Text style={styles.pointMeta}>Radius: {point.radiusMeters} m</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </View>

          {selectedPoint ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                {selectedPoint.geotagId} · {selectedPoint.name}
              </Text>
              <Text style={styles.helpText}>
                Nilai disimpan ke dokumen `laboratories/{selectedPoint.id}` dan dipakai validasi lokasi presensi.
              </Text>

              <Field
                label="Latitude"
                value={latitude}
                onChangeText={setLatitude}
                keyboardType="numbers-and-punctuation"
                placeholder="Contoh: -7.0482375"
              />
              <Field
                label="Longitude"
                value={longitude}
                onChangeText={setLongitude}
                keyboardType="numbers-and-punctuation"
                placeholder="Contoh: 110.440765625"
              />
              <Field
                label="Radius presensi (meter)"
                value={radiusMeters}
                onChangeText={setRadiusMeters}
                keyboardType="numbers-and-punctuation"
                placeholder="Contoh: 50"
              />

              {!fieldsValid ? (
                <Text style={styles.validationText}>
                  Masukkan latitude −90 sampai 90, longitude −180 sampai 180, dan radius lebih dari 0.
                </Text>
              ) : null}

              {notice ? (
                <View
                  style={[
                    styles.noticeBox,
                    notice.type === "success" ? styles.successBox : styles.errorBox,
                  ]}
                >
                  <Text style={styles.noticeText}>{notice.text}</Text>
                </View>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={() => void handleSave()}
                disabled={!fieldsValid || saving}
                style={[styles.saveButton, (!fieldsValid || saving) && styles.disabledButton]}
              >
                {saving ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={styles.saveText}>Simpan Perubahan Geotag</Text>
                )}
              </Pressable>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.helpText}>Tidak ada titik geotag laboratorium aktif yang tersedia.</Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({
  label,
  ...inputProps
}: ComponentProps<typeof TextInput> & { label: string }) {
  const styles = useStyles();
  const colors = usePalette();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...inputProps}
        style={styles.input}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
      />
    </View>
  );
}

function StatePanel({
  title,
  loading = false,
  actionLabel,
  onAction,
}: {
  title: string;
  loading?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const styles = useStyles();
  const colors = usePalette();
  return (
    <SafeAreaView style={styles.statePanel}>
      {loading ? <ActivityIndicator color={colors.primary} /> : null}
      <Text accessibilityRole={loading ? undefined : "alert"} style={styles.stateText}>
        {title}
      </Text>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} style={styles.saveButton}>
          <Text style={styles.saveText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  keyboardView: { flex: 1 },
  content: { ...contentColumn, padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  header: { gap: spacing.xs, marginBottom: spacing.xs },
  backLink: { minHeight: dimensions.touchTarget, justifyContent: "center", alignSelf: "flex-start", paddingVertical: spacing.xs },
  backText: { color: colors.primary, fontSize: 14, fontWeight: "600" },
  title: { ...typography.screenTitle, color: colors.text },
  subtitle: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  card: { ...panelStyle(colors), gap: spacing.md },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
  pointList: { gap: spacing.xs },
  pointButton: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  pointButtonSelected: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  pointBadge: {
    minWidth: 32,
    height: 32,
    paddingHorizontal: 6,
    textAlign: "center",
    textAlignVertical: "center",
    borderRadius: 16,
    overflow: "hidden",
    color: colors.textMuted,
    backgroundColor: colors.neutralBg,
    fontWeight: "800",
    lineHeight: 32,
  },
  pointBadgeSelected: { color: colors.onPrimary, backgroundColor: colors.primary },
  pointTextWrap: { flex: 1 },
  pointName: { color: colors.text, fontSize: 14, fontWeight: "700" },
  pointMeta: { color: colors.textMuted, fontSize: 12 },
  helpText: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  field: { gap: spacing.xs },
  label: { color: colors.text, fontSize: 14, fontWeight: "600" },
  input: fieldStyle(colors),
  validationText: { color: colors.dangerText, fontSize: 12, lineHeight: 17 },
  noticeBox: {
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.xs,
  },
  successBox: { borderColor: colors.successBorder, backgroundColor: colors.successBg },
  errorBox: { borderColor: colors.dangerBorder, backgroundColor: colors.dangerBg },
  noticeText: { color: colors.text, fontSize: 13, lineHeight: 18 },
  retryText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  saveButton: {
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
  },
  disabledButton: { opacity: 0.5 },
  saveText: { color: colors.onPrimary, fontSize: 15, fontWeight: "700" },
  statePanel: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
    gap: spacing.md,
    backgroundColor: colors.background,
  },
  stateText: { color: colors.text, fontSize: 15, textAlign: "center", lineHeight: 22 },
}));
