import { useLocalSearchParams, useRouter } from "expo-router";
import {
  collection,
  doc,
  getDocFromServer,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ConfirmModal } from "@/components/common/ConfirmModal";
import { StatusBadge } from "@/components/common/StatusBadge";
import {
  archiveSession,
  toSessionDoc,
  updateSession,
  type SessionDoc,
} from "@/features/practicum";
import { SessionTimeField } from "@/features/practicum/components/SessionTimeField";
import { getFirebaseFirestore } from "@/lib/firebase/client";
import { useApp } from "@/state/AppContext";
import { radius, spacing, typography, dimensions } from "@/theme";
import { createThemedStyles, usePalette, contentColumn, fieldStyle } from "@/theme/styles";
import DateTimePicker from "@expo/ui/community/datetime-picker";
import { Dropdown } from "@/components/common/Dropdown";

function formatLocalDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function parseLocalDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);

  return year && month && day ? new Date(year, month - 1, day, 12) : new Date();
}


export default function EditSessionScreen() {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { currentUser } = useApp();

  const [session, setSession] = useState<SessionDoc | null>(null);
  const [title, setTitle] = useState("");
  const [labId, setLabId] = useState("");
  const [labOptions, setLabOptions] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [dateStr, setDateStr] = useState("");
  const [startTimeStr, setStartTimeStr] = useState("");
  const [endTimeStr, setEndTimeStr] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [requestSubmitted, setRequestSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [unconfirmedSessionId, setUnconfirmedSessionId] = useState<string | null>(null);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const requiresRefresh = unconfirmedSessionId === sessionId;

  useEffect(() => {
    let active = true;

    setLoading(true);
    setSession(null);
    setTitle("");
    setLabId("");
    setDateStr("");
    setStartTimeStr("");
    setEndTimeStr("");
    setErrorMsg(null);
    setRequestSubmitted(false);
    setAccessDenied(false);
    setUnconfirmedSessionId(null);
    setShowDatePicker(false);

    if (!sessionId || typeof sessionId !== "string") {
      setErrorMsg("Parameter sesi tidak valid.");
      setLoading(false);
      return () => {
        active = false;
      };
    }

    if (currentUser?.role !== "assistant") {
      setErrorMsg("Masuk sebagai Asprak untuk mengubah sesi.");
      setLoading(false);
      return () => {
        active = false;
      };
    }

    const fetchSession = async () => {
      try {
        const db = getFirebaseFirestore();
        const snap = await getDocFromServer(doc(db, "sessions", sessionId));
        if (!active) return;

        if (!snap.exists()) {
          setErrorMsg("Sesi tidak ditemukan.");
          return;
        }

        const sess = toSessionDoc(snap.id, snap.data());

        setSession(sess);
        setTitle(sess.title);
        setLabId(sess.labId ?? "");

        if (sess.startsAt) {
          const sDate = sess.startsAt.toDate();
          setDateStr(formatLocalDate(sDate));
          setStartTimeStr(sDate.toTimeString().substring(0, 5));
        }
        if (sess.endsAt) {
          const eDate = sess.endsAt.toDate();
          setEndTimeStr(eDate.toTimeString().substring(0, 5));
        }

        try {
          const labSnapshot = await getDocs(
            query(collection(db, "laboratories"), where("isActive", "==", true)),
          );
          if (!active) return;

          setLabOptions(
            labSnapshot.docs
              .map((labDoc) => ({
                id: labDoc.id,
                name: labDoc.data().name,
              }))
              .filter((lab) => typeof lab.name === "string" && lab.name.trim())
              .sort((a, b) => a.name.localeCompare(b.name, "id")),
          );
        } catch {
          if (active) {
            setLabOptions([]);
            setErrorMsg("Daftar laboratorium belum dapat dimuat.");
          }
        }
      } catch (err: any) {
        if (!active) return;
        const code = typeof err?.code === "string" ? err.code : "";
        if (code === "permission-denied") {
          setAccessDenied(true);
          setErrorMsg("Anda tidak memiliki izin untuk mengakses sesi ini.");
        } else if (code === "unauthenticated") {
          setErrorMsg("Sesi login tidak tersedia. Silakan masuk kembali.");
        } else if (code === "unavailable" || code === "deadline-exceeded") {
          setErrorMsg("Sesi gagal dimuat karena masalah jaringan.");
        } else {
          setErrorMsg("Gagal memuat sesi. Silakan coba lagi.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchSession();

    return () => {
      active = false;
    };
  }, [currentUser, sessionId]);

  const handleSave = async () => {
    if (
      !sessionId ||
      !session ||
      currentUser?.role !== "assistant" ||
      accessDenied ||
      session.id !== sessionId ||
      requiresRefresh
    ) {
      setErrorMsg("Aksi dihentikan karena kepemilikan sesi belum terverifikasi.");
      return;
    }
    setErrorMsg(null);

    const selectedLab = labOptions.find((lab) => lab.id === labId);
    if (!selectedLab) {
      setErrorMsg("Pilih laboratorium aktif untuk sesi ini.");
      return;
    }

    const isValidTime = (
      value: string,
      minHour: number,
      maxHour: number,
      lastHourOnlyZeroMinutes = false,
    ) => {
      if (!/^\d{2}:\d{2}$/.test(value)) return false;

      const [hourText, minuteText] = value.split(":");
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
      setErrorMsg("Jam mulai harus antara 07:00 dan 19:59.");
      return;
    }

    if (!isValidTime(endTimeStr, 8, 21, true)) {
      setErrorMsg("Jam selesai harus antara 08:00 dan 21:00.");
      return;
    }
    const startsAt = new Date(`${dateStr.trim()}T${startTimeStr.trim()}:00`);
    const endsAt = new Date(`${dateStr.trim()}T${endTimeStr.trim()}:00`);

    if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime())) {
      setErrorMsg("Format tanggal atau jam tidak valid.");
      return;
    }

    if (endsAt.getTime() <= startsAt.getTime()) {
      setErrorMsg("Waktu selesai harus sesudah waktu mulai.");
      return;
    }

    if (startsAt.getTime() < Date.now()) {
      setErrorMsg("Waktu mulai tidak boleh kurang dari waktu saat ini.");
      return;
    }

    setSaving(true);
    const res = await updateSession(sessionId, {
      labId: selectedLab.id,
      startsAt,
      endsAt,
    });
    setSaving(false);

    if (res.ok) {
      setRequestSubmitted(true);
    } else {
      if (res.error.code === "SESSION_STATE_UNCONFIRMED") {
        setUnconfirmedSessionId(sessionId);
      }
      setErrorMsg(res.error.message || "Gagal memperbarui sesi.");
    }
  };

  const handleArchive = async () => {
    if (
      !sessionId ||
      !session ||
      currentUser?.role !== "assistant" ||
      accessDenied ||
      session.id !== sessionId
    ) {
      setErrorMsg("Aksi dihentikan karena kepemilikan sesi belum terverifikasi.");
      return;
    }
    setShowArchiveModal(false);
    setSaving(true);
    const res = await archiveSession(sessionId);
    setSaving(false);

    if (res.ok) {
      router.replace("/" as any);
    } else {
      setErrorMsg(res.error.message || "Gagal mengarsipkan sesi.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView
        edges={["top", "left", "right", "bottom"]}
        style={styles.centerContainer}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <SafeAreaView
        edges={["top", "left", "right", "bottom"]}
        style={styles.centerContainer}
      >
        <Text style={styles.errorText}>{errorMsg || "Sesi tidak ditemukan."}</Text>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Text style={styles.backText}>← Kembali</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (
    accessDenied ||
    currentUser?.role !== "assistant" ||
    session.id !== sessionId
  ) {
    return (
      <SafeAreaView
        edges={["top", "left", "right", "bottom"]}
        style={styles.centerContainer}
      >
        <Text style={styles.errorText}>
          {errorMsg || "Anda tidak memiliki akses untuk mengubah sesi ini."}
        </Text>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Text style={styles.backText}>â† Kembali</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const isLocked = session.isArchived || session.status !== "not_open";

  return (
    <SafeAreaView
      edges={["top", "left", "right", "bottom"]}
      style={styles.container}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={styles.backButton}
            >
              <Text style={styles.backText}>← Kembali</Text>
            </TouchableOpacity>
            <View style={styles.titleRow}>
              <Text accessibilityRole="header" style={styles.title}>Ubah Sesi Praktikum</Text>
              <StatusBadge status={session.status} />
            </View>
          </View>

          {isLocked ? (
            <View style={styles.lockedBox}>
              <Text style={styles.lockedTitle}>
                Perubahan Metadata Terkunci
              </Text>
              <Text style={styles.lockedText}>
                Sesi yang sudah dibuka atau ditutup tidak dapat diubah
                metadatanya agar bukti catatan riwayat presensi tetap konsisten.
              </Text>
            </View>
          ) : null}

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          {requestSubmitted ? (
            <View style={styles.requestNotice}>
              <Text style={styles.requestNoticeText}>Permintaan perubahan jadwal sudah dikirim. Jadwal dan ruang belum berubah sampai disetujui coordinator.</Text>
            </View>
          ) : null}

          <View style={styles.formGroup}>
            <Text style={styles.label}>Judul / Pertemuan</Text>
            <TextInput
              style={[styles.input, styles.disabledInput]}
              value={title}
              onChangeText={setTitle}
              editable={false}
            />
            <Text style={styles.lockedText}>Asprak hanya dapat mengusulkan perubahan waktu dan ruang. Judul sesi tidak dapat diubah.</Text>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Ruangan / Laboratorium</Text>
            <Dropdown
              label="Ruang laboratorium"
              selectedValue={labOptions.some((lab) => lab.id === labId) ? labId : ""}
              onValueChange={(value) => setLabId(String(value))}
              enabled={!isLocked && !requestSubmitted}
            >
              <Dropdown.Item label="Pilih laboratorium" value="" />
              {labOptions.map((lab) => (
                <Dropdown.Item key={lab.id} label={lab.name} value={lab.id} />
              ))}
            </Dropdown>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Tanggal (YYYY-MM-DD)</Text>
            <TouchableOpacity
              style={[styles.input, isLocked && styles.disabledInput]}
              onPress={() => setShowDatePicker(true)}
              disabled={isLocked || requestSubmitted}
              activeOpacity={0.8}
            >
              <Text style={{ color: dateStr ? colors.text : colors.textMuted }}>
                {dateStr || "Pilih tanggal"}
              </Text>
            </TouchableOpacity>

            {showDatePicker && !isLocked ? (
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

          <View style={styles.row}>
            <View style={[styles.formGroup, styles.flex1]}>
              <Text style={styles.label}>Jam Mulai (HH:mm)</Text>
              <SessionTimeField
                label="Jam Mulai"
                value={startTimeStr}
                onChange={setStartTimeStr}
                disabled={isLocked || requestSubmitted}
              />
            </View>

            <View style={[styles.formGroup, styles.flex1]}>
              <Text style={styles.label}>Jam Selesai (HH:mm)</Text>
              <SessionTimeField
                label="Jam Selesai"
                value={endTimeStr}
                onChange={setEndTimeStr}
                disabled={isLocked || requestSubmitted}
              />
            </View>
          </View>

          {!isLocked && !requestSubmitted ? (
            <TouchableOpacity
              style={[styles.saveButton, (saving || requiresRefresh) && styles.disabledButton]}
              onPress={handleSave}
              disabled={saving || requiresRefresh}
              activeOpacity={0.8}
            >
              {saving ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Text style={styles.saveText}>Simpan Perubahan Sesi</Text>
              )}
            </TouchableOpacity>
          ) : null}

          <View style={styles.divider} />

          <TouchableOpacity
            style={[
              styles.archiveButton,
              session.status === "open" && styles.disabledButton,
            ]}
            onPress={() => {
              if (session.status === "open") {
                setErrorMsg(
                  "Sesi yang sedang dibuka harus ditutup terlebih dahulu sebelum dapat diarsipkan.",
                );
              } else {
                setShowArchiveModal(true);
              }
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.archiveText}>Arsipkan Sesi Ini</Text>
          </TouchableOpacity>
          <Text style={styles.archiveHint}>
            Sesi yang diarsipkan akan dihapus dari daftar aktif. Riwayat dan
            izin yang sudah ada tetap tersimpan.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmModal
        visible={showArchiveModal}
        title="Arsipkan Sesi?"
        message="Sesi akan disembunyikan dari daftar aktif. Presensi dan izin yang tercatat tidak akan dihapus."
        confirmLabel="Ya, Arsipkan"
        cancelLabel="Batal"
        isDestructive={true}
        onConfirm={handleArchive}
        onCancel={() => setShowArchiveModal(false)}
      />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    ...contentColumn,
    padding: spacing.md,
  },
  header: {
    marginBottom: spacing.md,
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
    fontWeight: "500",
  },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    ...typography.screenTitle,
    color: colors.text,
    flex: 1,
  },
  lockedBox: {
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  lockedTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.warningText,
    marginBottom: 2,
  },
  lockedText: {
    fontSize: 13,
    color: colors.warningText,
    lineHeight: 18,
  },
  errorBox: {
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  requestNotice: {
    backgroundColor: colors.successBg,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  requestNoticeText: { color: colors.successText, fontSize: 14 },
  errorText: {
    color: colors.dangerText,
    fontSize: 14,
  },
  formGroup: {
    marginBottom: spacing.md,
  },
  row: {
    flexDirection: "row",
    gap: spacing.md,
  },
  flex1: {
    flex: 1,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.text,
    marginBottom: spacing.xs,
  },
  input: fieldStyle(colors),
  disabledInput: {
    backgroundColor: colors.disabledBg,
    color: colors.textMuted,
  },
  saveButton: {
    minHeight: dimensions.touchTarget,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: "center",
    marginTop: spacing.sm,
  },
  disabledButton: {
    opacity: 0.6,
  },
  saveText: {
    color: colors.onPrimary,
    fontSize: 16,
    fontWeight: "600",
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.xl,
  },
  archiveButton: {
    minHeight: dimensions.touchTarget,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: "center",
    backgroundColor: colors.dangerBg,
  },
  archiveText: {
    color: colors.dangerText,
    fontSize: 15,
    fontWeight: "600",
  },
  archiveHint: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.xs,
  },
}));
