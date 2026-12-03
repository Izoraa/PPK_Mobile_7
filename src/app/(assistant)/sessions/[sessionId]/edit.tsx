import { useSnackbar } from '@/components/common/Snackbar';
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
  getSessionScheduleRequestStatus,
  toSessionDoc,
  updateSession,
  type SessionDoc,
  type SessionScheduleRequestStatus,
} from "@/features/practicum";
import { SessionDateField } from "@/features/practicum/components/SessionDateField";
import { SessionTimeField } from "@/features/practicum/components/SessionTimeField";
import { getFirebaseFirestore } from "@/lib/firebase/client";
import { useApp } from "@/state/AppContext";
import { radius, spacing, typography, dimensions } from "@/theme";
import { createThemedStyles, usePalette, contentColumn, fieldStyle } from "@/theme/styles";
import { formatWibDateInput, formatWibTimeInput, parseWibDateTime } from "@/utils/timeZone";
import { Dropdown } from "@/components/common/Dropdown";

export default function EditSessionScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { currentUser } = useApp();
  return <SessionEditor key={JSON.stringify([sessionId, currentUser?.id, currentUser?.role])} sessionId={sessionId} />;
}

function SessionEditor({ sessionId }: { sessionId: string }) {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const colors = usePalette();
  const router = useRouter();
  const { currentUser } = useApp();
  const accessError = !sessionId || typeof sessionId !== "string"
    ? "Parameter sesi tidak valid."
    : currentUser?.role !== "assistant" ? "Masuk sebagai Asprak untuk mengubah sesi." : null;

  const [session, setSession] = useState<SessionDoc | null>(null);
  const [title, setTitle] = useState("");
  const [labId, setLabId] = useState("");
  const [labOptions, setLabOptions] = useState<
    { id: string; name: string }[]
  >([]);
  const [dateStr, setDateStr] = useState("");
  const [startTimeStr, setStartTimeStr] = useState("");
  const [endTimeStr, setEndTimeStr] = useState("");

  const [loading, setLoading] = useState(!accessError);
  const [saving, setSaving] = useState(false);
  const [requestSubmitted, setRequestSubmitted] = useState(false);
  const [scheduleRequest, setScheduleRequest] = useState<SessionScheduleRequestStatus | null>(null);
  const [requestStatusError, setRequestStatusError] = useState<string | null>(null);
  const [refreshAttempt, setRefreshAttempt] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [unconfirmedSessionId, setUnconfirmedSessionId] = useState<string | null>(null);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const requiresRefresh = unconfirmedSessionId === sessionId;

  useEffect(() => {
    if (accessError) return;
    let active = true;

    setLoading(true);
    setSession(null);
    setTitle("");
    setLabId("");
    setDateStr("");
    setStartTimeStr("");
    setEndTimeStr("");
    setErrorMsg(null);
    setRequestStatusError(null);
    setAccessDenied(false);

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
        const statusResult = await getSessionScheduleRequestStatus(sessionId);
        if (!active) return;
        const db = getFirebaseFirestore();
        const snap = await getDocFromServer(doc(db, "sessions", sessionId));
        if (!active) return;

        if (!snap.exists()) {
          setErrorMsg("Sesi tidak ditemukan.");
          return;
        }

        if (statusResult.ok) {
          setScheduleRequest(statusResult.data);
          setRequestSubmitted(false);
          setUnconfirmedSessionId(null);
        } else {
          setRequestStatusError(statusResult.error.message);
        }

        const sess = toSessionDoc(snap.id, snap.data());

        setSession(sess);
        setTitle(sess.title);
        setLabId(sess.labId ?? "");

        if (sess.startsAt) {
          const sDate = sess.startsAt.toDate();
          setDateStr(formatWibDateInput(sDate));
          setStartTimeStr(formatWibTimeInput(sDate));
        }
        if (sess.endsAt) {
          const eDate = sess.endsAt.toDate();
          setEndTimeStr(formatWibTimeInput(eDate));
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
  }, [accessError, currentUser?.role, refreshAttempt, sessionId]);

  const awaitingDecision = requestSubmitted || scheduleRequest?.status === "pending";

  const handleSave = async () => {
    if (
      !sessionId ||
      !session ||
      currentUser?.role !== "assistant" ||
      accessDenied ||
      session.id !== sessionId ||
      requiresRefresh || awaitingDecision || saving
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

    const originalStart = session.startsAt?.toDate();
    const originalEnd = session.endsAt?.toDate();
    const originalStartDate = originalStart && formatWibDateInput(originalStart);
    const originalEndDate = originalEnd && formatWibDateInput(originalEnd);
    const dateChanged = dateStr !== originalStartDate;
    const startChanged = dateChanged || !originalStart || startTimeStr !== formatWibTimeInput(originalStart);
    const endChanged = dateChanged || !originalEnd || endTimeStr !== formatWibTimeInput(originalEnd);

    if (startChanged && !isValidTime(startTimeStr, 7, 19)) {
      setErrorMsg("Jam mulai harus antara 07:00 dan 19:59.");
      return;
    }

    if (endChanged && !isValidTime(endTimeStr, 8, 21, true)) {
      setErrorMsg("Jam selesai harus antara 08:00 dan 21:00.");
      return;
    }
    const selectedDay = parseWibDateTime(dateStr, "00:00");
    const oldStartDay = originalStartDate ? parseWibDateTime(originalStartDate, "00:00") : null;
    const oldEndDay = originalEndDate ? parseWibDateTime(originalEndDate, "00:00") : null;
    const endDayOffset = oldStartDay && oldEndDay ? oldEndDay.getTime() - oldStartDay.getTime() : 0;
    const endDate = selectedDay && formatWibDateInput(new Date(selectedDay.getTime() + endDayOffset));
    const startsAt = startChanged ? parseWibDateTime(dateStr, startTimeStr) : originalStart;
    const endsAt = endChanged && endDate ? parseWibDateTime(endDate, endTimeStr) : originalEnd;

    if (!selectedDay || !startsAt || !endsAt) {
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
      ...(startChanged ? { startsAt } : {}),
      ...(endChanged ? { endsAt } : {}),
    });
    setSaving(false);

    if (res.ok) {
      setRequestSubmitted(true);
      setScheduleRequest(null);
    } else {
      if (res.error.code === "SESSION_STATE_UNCONFIRMED") {
        setUnconfirmedSessionId(sessionId);
      }
      showSnackbar("error", res.error.message || "Gagal memperbarui sesi.");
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
      showSnackbar("success", "Sesi berhasil diarsipkan.");
      router.replace("/" as any);
    } else {
      showSnackbar("error", res.error.message || "Gagal mengarsipkan sesi.");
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
  const requestNotice = scheduleRequest?.stale
    ? "Permintaan masih tercatat sebagai menunggu, tetapi jadwal atau penugasannya sudah berubah atau tidak lagi memenuhi syarat. Hubungi Aslab untuk meninjau permintaan ini."
    : awaitingDecision ? "Permintaan perubahan jadwal menunggu keputusan Aslab."
    : scheduleRequest?.status === "approved" ? "Permintaan perubahan jadwal terakhir disetujui."
    : scheduleRequest?.status === "rejected" ? "Permintaan perubahan jadwal terakhir ditolak."
    : null;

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

          {requestNotice ? (
            <View style={scheduleRequest?.stale ? styles.lockedBox : styles.requestNotice}>
              <Text style={scheduleRequest?.stale ? styles.lockedText : styles.requestNoticeText}>{requestNotice}</Text>
            </View>
          ) : null}
          {requestStatusError || requiresRefresh ? (
            <Text style={styles.lockedText} accessibilityRole="alert">
              {requestStatusError ?? "Pengiriman belum dapat dipastikan. Muat ulang status permintaan sebelum mengirim ulang."}
            </Text>
          ) : null}
          <TouchableOpacity accessibilityRole="button" onPress={() => setRefreshAttempt((value) => value + 1)} disabled={saving}>
            <Text style={styles.backText}>Muat ulang status permintaan</Text>
          </TouchableOpacity>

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
              enabled={!isLocked && !awaitingDecision && !saving}
            >
              <Dropdown.Item label="Pilih laboratorium" value="" />
              {labOptions.map((lab) => (
                <Dropdown.Item key={lab.id} label={lab.name} value={lab.id} />
              ))}
            </Dropdown>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Tanggal (WIB)</Text>
            <SessionDateField value={dateStr} onChange={setDateStr} disabled={isLocked || saving || awaitingDecision} />
          </View>

          <View style={styles.row}>
            <View style={[styles.formGroup, styles.flex1]}>
              <Text style={styles.label}>Jam Mulai (WIB)</Text>
              <SessionTimeField
                label="Jam Mulai"
                value={startTimeStr}
                onChange={setStartTimeStr}
                disabled={isLocked || awaitingDecision || saving}
              />
            </View>

            <View style={[styles.formGroup, styles.flex1]}>
              <Text style={styles.label}>Jam Selesai (WIB)</Text>
              <SessionTimeField
                label="Jam Selesai"
                value={endTimeStr}
                onChange={setEndTimeStr}
                disabled={isLocked || awaitingDecision || saving}
              />
            </View>
          </View>

          {!isLocked && !awaitingDecision ? (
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
