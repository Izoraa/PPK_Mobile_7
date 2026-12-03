import React, { useEffect, useMemo, useState } from "react";
import { FlatList, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { doc, getDoc } from "firebase/firestore";

import { getFirebaseFirestore } from "@/lib/firebase/client";
import {
  subscribeSessions,
  type ClassDoc,
  type SessionDoc,
} from "@/features/practicum";
import { radius, spacing, typography, dimensions } from "@/theme";
import { createThemedStyles, contentColumn, panelStyle } from "@/theme/styles";
import { StatusBadge } from "@/components/common/StatusBadge";
import { AsyncState } from "@/components/common/AsyncState";
import { EmptyState } from "@/components/common/EmptyState";
import type { AppErrorCode } from "@/types";
import { mapFirestoreReadError } from "@/utils/errors";
import { formatSessionDateTime } from "@/utils/format";
import { APP_TIME_ZONE } from '@/utils/timeZone';

export default function StudentClassDetailScreen() {
  const { classId } = useLocalSearchParams<{ classId: string }>();
  const validClassId = typeof classId === 'string' ? classId : '';
  return <ClassDetail key={validClassId} classId={validClassId} />;
}

function ClassDetail({ classId }: { classId: string }) {
  const styles = useStyles();
  const router = useRouter();

  const [classData, setClassData] = useState<ClassDoc | null>(null);
  const [sessions, setSessions] = useState<SessionDoc[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    classId ? "loading" : "ready",
  );
  const [error, setError] = useState<{
    code: AppErrorCode;
    retryable: boolean;
  } | null>(null);
  const [metadata, setMetadata] = useState({
    fromCache: false,
    hasPendingWrites: false,
  });

  useEffect(() => {
    if (!classId) return;

    let active = true;
    let failed = false;
    let classLoaded = false;
    let sessionsLoaded = false;
    const db = getFirebaseFirestore();

    const fail = (loadError: Error) => {
      if (!active || failed) return;
      failed = true;
      setError(mapFirestoreReadError(loadError));
      setStatus("error");
    };

    const fetchClass = async () => {
      try {
        const snap = await getDoc(doc(db, "classes", classId));
        if (!active || failed) return;
        if (snap.exists()) {
          const d = snap.data();
          setClassData({
            id: snap.id,
            name: d.name ?? "",
            code: d.code ?? "",
            course: d.course ?? "",
            timeZone: d.timeZone ?? APP_TIME_ZONE,
            assistantId: d.assistantId ?? "",
            isArchived: Boolean(d.isArchived),
            createdAt: d.createdAt ?? null,
            updatedAt: d.updatedAt ?? null,
          });
        } else {
          setClassData(null);
        }
        setMetadata((previous) => ({
          fromCache: previous.fromCache || snap.metadata.fromCache,
          hasPendingWrites:
            previous.hasPendingWrites || snap.metadata.hasPendingWrites,
        }));
        classLoaded = true;
        if (sessionsLoaded) setStatus("ready");
      } catch (loadError) {
        fail(
          loadError instanceof Error
            ? loadError
            : new Error("SERVICE_UNAVAILABLE"),
        );
      }
    };

    const unsubscribe = subscribeSessions(
      classId,
      (list) => {
        if (!active || failed) return;
        setSessions(list);
        sessionsLoaded = true;
        if (classLoaded) setStatus("ready");
      },
      fail,
      (snapshotMetadata) => {
        if (!active || failed) return;
        setMetadata((previous) => ({
          fromCache: previous.fromCache || snapshotMetadata.fromCache,
          hasPendingWrites:
            previous.hasPendingWrites || snapshotMetadata.hasPendingWrites,
        }));
      },
    );
    void fetchClass();

    return () => {
      active = false;
      unsubscribe();
    };
  }, [classId, attempt]);

  const sortedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => {
      const aClosed = a.status === "closed";
      const bClosed = b.status === "closed";

      // ATURAN UTAMA: Sesi yang belum ditutup (open atau not_open) MUTLAK berada di atas sesi yang sudah ditutup,
      // meskipun jadwalnya secara waktu sudah lewat.
      if (aClosed !== bClosed) {
        return aClosed ? 1 : -1;
      }

      // Sesi yang sedang dibuka didahulukan sebelum pengurutan jadwal.
      if (!aClosed) {
        if (a.status === "open" && b.status !== "open") return -1;
        if (a.status !== "open" && b.status === "open") return 1;
      }

      // Jika keduanya sudah ditutup: urutkan dari yang paling baru selesai/ditutup (startsAt menurun)
      if (!a.startsAt) return b.startsAt ? 1 : 0;
      if (!b.startsAt) return -1;
      const difference = a.startsAt.toMillis() - b.startsAt.toMillis();
      return aClosed ? -difference : difference;
    });
  }, [sessions]);

  const backButton = (
    <Link href="/" dismissTo asChild>
      <TouchableOpacity accessibilityRole="button" style={styles.backButton}>
        <Text style={styles.backText}>← Kembali ke Beranda</Text>
      </TouchableOpacity>
    </Link>
  );

  if (status !== "ready" || !classData) {
    return (
      <SafeAreaView
        edges={["top", "left", "right", "bottom"]}
        style={styles.centerContainer}
      >
        {backButton}
        <AsyncState
          status={status === "ready" ? "empty" : status}
          error={error}
          fromCache={metadata.fromCache}
          hasPendingWrites={metadata.hasPendingWrites}
          onRetry={() => {
            setStatus("loading");
            setError(null);
            setAttempt((value) => value + 1);
          }}
          emptyTitle="Kelas tidak ditemukan"
          emptyMessage="Kelas ini tidak tersedia di akun Anda."
        >
          <View />
        </AsyncState>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={["top", "left", "right", "bottom"]}
      style={styles.container}
    >
      <View style={styles.header}>
        {backButton}
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.title}>
            {classData.name}
          </Text>
          <View style={styles.codeBadge}>
            <Text style={styles.codeText}>{classData.code}</Text>
          </View>
        </View>
        <Text style={styles.courseSubtitle}>{classData.course}</Text>
        {metadata.fromCache ? (
          <Text style={styles.metadataNotice}>
            Menampilkan data tersimpan; belum terverifikasi dari server.
          </Text>
        ) : null}
        {metadata.hasPendingWrites ? (
          <Text style={styles.metadataNotice}>
            Perubahan sedang disinkronkan.
          </Text>
        ) : null}
      </View>

      <FlatList
        data={sortedSessions}
        keyExtractor={(item, index) => `${item.id}_${index}`}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <Text accessibilityRole="header" style={styles.sectionHeader}>
            Daftar Sesi Praktikum ({sessions.length})
          </Text>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.sessionCard}
            onPress={() =>
              router.push({
                pathname: "/(student)/sessions/[sessionId]",
                params: { sessionId: item.id, classId: classData.id },
              })
            }
            activeOpacity={0.7}
          >
            <View style={styles.sessionCardHeader}>
              <Text style={styles.sessionTitle}>{item.title}</Text>
              <StatusBadge status={item.status} />
            </View>
            <Text style={styles.sessionRoom}>Ruang: {item.room}</Text>
            <Text style={styles.sessionTime}>
              {formatSessionDateTime(item.startsAt)}
            </Text>
            <View style={styles.sessionCardFooter}>
              <Text style={styles.sessionHint}>
                {item.status === "open"
                  ? "Buka sesi untuk presensi →"
                  : "Lihat detail sesi →"}
              </Text>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <EmptyState
            title="Belum ada sesi"
            message="Belum ada sesi praktikum yang dijadwalkan untuk kelas ini."
          />
        }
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
    padding: spacing.md,
  },
  header: {
    ...contentColumn,
    padding: spacing.md,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: {
    alignSelf: "flex-start",
    minHeight: dimensions.touchTarget,
    justifyContent: "center",
    marginBottom: spacing.xs,
  },
  backText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: "500",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.xs,
  },
  title: {
    ...typography.screenTitle,
    color: colors.text,
    flex: 1,
  },
  codeBadge: {
    backgroundColor: colors.background,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  codeText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.text,
  },
  courseSubtitle: {
    fontSize: 15,
    color: colors.textMuted,
    marginTop: 2,
  },
  metadataNotice: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: spacing.xs,
  },
  listContent: {
    ...contentColumn,
    padding: spacing.md,
    flexGrow: 1,
  },
  sectionHeader: {
    ...typography.sectionTitle,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  sessionCard: { ...panelStyle(colors), marginBottom: spacing.sm },
  sessionCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.xs,
  },
  sessionTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.text,
    flex: 1,
    marginRight: spacing.sm,
  },
  sessionRoom: {
    fontSize: 14,
    color: colors.textMuted,
    marginBottom: 2,
  },
  sessionTime: {
    fontSize: 13,
    color: colors.textMuted,
  },
  sessionCardFooter: {
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  sessionHint: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: "500",
  },
}));
