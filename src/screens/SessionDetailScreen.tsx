import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SessionAttendanceQr } from "@/features/attendance/components/SessionAttendanceQr";
import { SessionLeaveReviewList } from "@/features/leave-review/components/SessionLeaveReviewList";
import { subscribeSession, type SessionDoc } from "@/features/practicum";
import type { AppErrorCode } from "@/types";
import { AsyncState } from "../components/common/AsyncState";
import { StatusBadge } from "../components/common/StatusBadge";
import { AttendanceList } from "../components/session/AttendanceList";
import { SessionControl } from "../components/session/SessionControl";
import { useApp } from "../state/AppContext";
import { radius, spacing, typography, dimensions } from "@/theme";
import { createThemedStyles, contentColumn, panelStyle } from "@/theme/styles";
import { mapFirestoreReadError } from "../utils/errors";
import { formatDate, timestampToDate } from "../utils/format";
import { StudentSessionActions } from "./StudentSessionActions";
import { APP_TIME_ZONE, formatWibDateInput } from '@/utils/timeZone';

export default function SessionDetailScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { currentUser } = useApp();
  const { sessionId, classId: routeClassId } = useLocalSearchParams<{ sessionId: string; classId?: string }>();

  const [liveSession, setLiveSession] = useState<SessionDoc | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [error, setError] = useState<{
    code: AppErrorCode;
    retryable: boolean;
  } | null>(null);
  const [listenerErrorMessage, setListenerErrorMessage] = useState<string | null>(null);
  const [metadata, setMetadata] = useState({
    fromCache: false,
    hasPendingWrites: false,
  });
  const [showAttendanceModal, setShowAttendanceModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);

  useEffect(() => {
    if (!currentUser) {
      setLiveSession(null);
      setStatus("ready");
      setError(null);
      setListenerErrorMessage(null);
      return;
    }

    if (!sessionId || typeof sessionId !== "string") {
      setLiveSession(null);
      setStatus("ready");
      setError(null);
      setListenerErrorMessage(null);
      return;
    }

    setLiveSession(null);
    setStatus("loading");
    setError(null);
    setListenerErrorMessage(null);
    setMetadata({ fromCache: false, hasPendingWrites: false });
    setShowAttendanceModal(false);
    setShowLeaveModal(false);

    const unsubscribe = subscribeSession(
      sessionId,
      (doc) => {
        setLiveSession(doc);
        setStatus("ready");
        setError(null);
        setListenerErrorMessage(null);
      },
      (loadError) => {
        setLiveSession(null);
        const mapped = mapFirestoreReadError(loadError);
        setError(mapped);
        setListenerErrorMessage(
          mapped.code === "FORBIDDEN"
            ? "Anda tidak memiliki akses ke sesi ini."
            : mapped.code === "UNAUTHENTICATED"
              ? "Sesi login tidak tersedia. Masuk kembali lalu coba lagi."
              : "Status sesi belum dapat dimuat. Periksa koneksi lalu coba lagi.",
        );
        setStatus("error");
      },
      setMetadata,
    );

    return () => unsubscribe();
  }, [currentUser?.id, currentUser?.role, sessionId, attempt]);

  if (!currentUser) return null;

  let sessionData: {
    id: string;
    course: string;
    room: string;
    date: string;
    startTime: string;
    endTime: string;
    status: "not_open" | "open" | "closed";
  } | null = null;

  if (liveSession) {
    let dateStr = "-";
    let startStr = "-";
    let endStr = "-";
    const s = timestampToDate(liveSession.startsAt);
    if (s) {
      dateStr = formatWibDateInput(s);
      startStr = s.toLocaleTimeString("id-ID", {
        timeZone: APP_TIME_ZONE,
        hour: "2-digit",
        minute: "2-digit",
      });
    }
    const e = timestampToDate(liveSession.endsAt);
    if (e) {
      endStr = e.toLocaleTimeString("id-ID", {
        timeZone: APP_TIME_ZONE,
        hour: "2-digit",
        minute: "2-digit",
      });
    }

    sessionData = {
      id: liveSession.id,
      course: liveSession.title,
      room: liveSession.room,
      date: dateStr,
      startTime: startStr,
      endTime: endStr,
      status: liveSession.status,
    };
  }

  const session = currentUser.role === "assistant" && metadata.fromCache ? null : sessionData;
  // A server-backed assistant session read is scoped to the current class assignment.
  const canManageSession = currentUser.role === "assistant" && Boolean(session)
    && status === "ready" && !liveSession?.isArchived && !metadata.hasPendingWrites;
  const classId = liveSession && liveSession.id === sessionId ? liveSession.classId : routeClassId;
  const studentClassHref =
    currentUser.role === "student" && typeof classId === "string" && classId && !classId.includes("/")
      ? { pathname: "/(student)/classes/[classId]" as const, params: { classId } }
      : null;

  return (
    <SafeAreaView
      edges={["top", "left", "right", "bottom"]}
      style={styles.screen}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.actions}>
          {currentUser.role === "student" && !studentClassHref ? (
            <Pressable
              accessibilityRole="button"
              style={styles.button}
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace("/");
              }}
            >
              <Text style={styles.buttonLabel}>← Kembali</Text>
            </Pressable>
          ) : (
            <Link href={studentClassHref ?? "/"} dismissTo asChild>
              <Pressable accessibilityRole="button" style={styles.button}>
                <Text style={styles.buttonLabel}>← Kembali ke jadwal</Text>
              </Pressable>
            </Link>
          )}

          {canManageSession && session && (
            <TouchableOpacity
              style={styles.editButton}
              onPress={() =>
                router.push({ pathname: "/(assistant)/sessions/[sessionId]/edit", params: { sessionId: session.id } })
              }
              activeOpacity={0.8}
            >
              <Text style={styles.editButtonText}>Ubah / Arsipkan Sesi</Text>
            </TouchableOpacity>
          )}
        </View>

        <AsyncState
          status={status === "ready" && !session ? "empty" : status}
          error={error}
          fromCache={metadata.fromCache}
          hasPendingWrites={metadata.hasPendingWrites}
          onRetry={() => {
            setStatus("loading");
            setAttempt((value) => value + 1);
          }}
          emptyTitle="Sesi tidak ditemukan"
          emptyMessage="Silakan kembali ke jadwal untuk memilih sesi yang tersedia."
        >
          {session ? (
            <>
              <View style={styles.details}>
                <View style={styles.detailsHeader}>
                  <Text accessibilityRole="header" style={styles.title}>
                    {session.course}
                  </Text>
                  <StatusBadge status={session.status} />
                </View>

                <View style={styles.infoGrid}>
                  <View style={styles.infoTile}>
                    <Text style={styles.label}>Laboratorium / Ruang</Text>
                    <Text style={styles.value}>{session.room}</Text>
                  </View>
                  <View style={styles.infoTile}>
                    <Text style={styles.label}>Tanggal</Text>
                    <Text style={styles.value}>{formatDate(session.date)}</Text>
                  </View>
                  <View style={styles.infoTile}>
                    <Text style={styles.label}>Waktu Mulai</Text>
                    <Text style={styles.value}>{session.startTime}</Text>
                  </View>
                  <View style={styles.infoTile}>
                    <Text style={styles.label}>Waktu Selesai</Text>
                    <Text style={styles.value}>{session.endTime}</Text>
                  </View>
                </View>
              </View>
              {currentUser.role === "assistant" && (
                <>
                  {canManageSession && <SessionControl
                    sessionId={session.id}
                    session={liveSession}
                    listenerStatus={status}
                    listenerError={listenerErrorMessage}
                    onRetry={() => {
                      setStatus("loading");
                      setError(null);
                      setListenerErrorMessage(null);
                      setMetadata({ fromCache: false, hasPendingWrites: false });
                      setAttempt((value) => value + 1);
                    }}
                  />}
                  {canManageSession && liveSession?.status === "open" &&
                    liveSession.id === sessionId &&
                    !liveSession.isArchived &&
                    !metadata.fromCache &&
                    !metadata.hasPendingWrites && (
                      <SessionAttendanceQr
                        key={session.id}
                        sessionId={session.id}
                      />
                    )}
                  {/* 1. Card Ringkasan Sesi */}
                  <AttendanceList sessionId={session.id} onlySummary />

                  {/* 2. Dua Tombol Bersebelahan */}
                  <View style={styles.buttonRow}>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.attendanceBtn]}
                      onPress={() => setShowAttendanceModal(true)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.actionBtnText}>Daftar Hadir</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.actionBtn, styles.leaveBtn]}
                      onPress={() => setShowLeaveModal(true)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.actionBtnText, styles.leaveBtnText]}>Daftar Izin</Text>
                    </TouchableOpacity>
                  </View>

                  {/* 3. Bottom Sheet: Daftar Praktikan Hadir */}
                  <Modal
                    visible={showAttendanceModal}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={() => setShowAttendanceModal(false)}
                  >
                    <SafeAreaView style={styles.sheetBackdrop}>
                      <Pressable
                        style={styles.sheetDismissArea}
                        onPress={() => setShowAttendanceModal(false)}
                      />
                      <View style={styles.bottomSheet}>
                        <View style={styles.handleBar} />
                        <View style={styles.sheetHeader}>
                          <Text style={styles.sheetTitle}>
                            Daftar Praktikan Hadir
                          </Text>
                          <TouchableOpacity
                            onPress={() => setShowAttendanceModal(false)}
                            style={styles.sheetCloseButton}
                          >
                            <Text style={styles.sheetCloseText}>Tutup</Text>
                          </TouchableOpacity>
                        </View>
                        <View style={styles.sheetBody}>
                          <AttendanceList sessionId={session.id} hideSummary />
                        </View>
                      </View>
                    </SafeAreaView>
                  </Modal>

                  {/* 4. Bottom Sheet: Daftar Pengajuan Izin */}
                  <Modal
                    visible={showLeaveModal}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={() => setShowLeaveModal(false)}
                  >
                    <SafeAreaView style={styles.sheetBackdrop}>
                      <Pressable
                        style={styles.sheetDismissArea}
                        onPress={() => setShowLeaveModal(false)}
                      />
                      <View style={styles.bottomSheet}>
                        <View style={styles.handleBar} />
                        <View style={styles.sheetHeader}>
                          <Text style={styles.sheetTitle}>
                            Pengajuan Izin Sesi
                          </Text>
                          <TouchableOpacity
                            onPress={() => setShowLeaveModal(false)}
                            style={styles.sheetCloseButton}
                          >
                            <Text style={styles.sheetCloseText}>Tutup</Text>
                          </TouchableOpacity>
                        </View>
                        <ScrollView
                          style={styles.sheetBody}
                          contentContainerStyle={{ paddingBottom: spacing.lg }}
                        >
                          <SessionLeaveReviewList sessionId={session.id} />
                        </ScrollView>
                      </View>
                    </SafeAreaView>
                  </Modal>
                </>
              )}
              {currentUser.role === "student" && (
                <StudentSessionActions
                  sessionId={session.id}
                  sessionTitle={liveSession?.title ?? session.course}
                  sessionIsLive={liveSession?.id === session.id}
                />
              )}
            </>
          ) : null}
        </AsyncState>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { ...contentColumn, flexGrow: 1, padding: spacing.md, gap: spacing.md },
  actions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  button: {
    minHeight: dimensions.touchTarget,
    justifyContent: "center",
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  buttonLabel: { color: colors.text, fontSize: 13, fontWeight: "600" },
  editButton: {
    minHeight: dimensions.touchTarget,
    justifyContent: "center",
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    backgroundColor: colors.primaryLight,
  },
  editButtonText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  details: { ...panelStyle(colors), padding: spacing.lg },
  detailsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  title: {
    color: colors.text,
    ...typography.screenTitle,
    flex: 1,
    letterSpacing: -0.3,
  },
  infoGrid: {
    gap: spacing.sm,
  },
  infoTile: {
    backgroundColor: colors.neutralBg,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: { color: colors.textMuted, fontSize: 12, fontWeight: "500", marginBottom: 2 },
  value: { color: colors.text, fontSize: 15, fontWeight: "600" },
  times: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
  time: { gap: spacing.sm },
  buttonRow: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  actionBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  attendanceBtn: {
    backgroundColor: colors.primary,
  },
  leaveBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  actionBtnText: {
    color: colors.onPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  leaveBtnText: {
    color: colors.primary,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: "flex-end",
  },
  sheetDismissArea: {
    flex: 1,
  },
  bottomSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
    height: "75%",
    maxHeight: "88%",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.lg,
  },
  handleBar: {
    width: 44,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: colors.borderStrong,
    alignSelf: "center",
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: spacing.sm,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  sheetCloseButton: {
    minHeight: dimensions.touchTarget,
    justifyContent: "center",
    padding: spacing.xs,
  },
  sheetCloseText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: "700",
  },
  sheetBody: {
    flex: 1,
    width: "100%",
  },
}));
