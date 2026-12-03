import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AsyncState } from "@/components/common/AsyncState";
import { StatusBadge } from "@/components/common/StatusBadge";
import { ActionButton } from "@/components/common/ActionButton";
import { HomeListHeading } from "@/features/home-lists/HomeListHeading";
import { HomeListSearch, noSearchResults, searchEmptyMessage } from "@/features/home-lists/HomeListSearch";
import { HOME_LIST_LIMIT, orderBySessionActivity, orderSessions } from "@/features/home-lists/priority";
import { getSearchTerms, matchesSearch } from "@/utils/search";
import { TabBarDivider } from "@/components/TabBarDivider";
import CoordinatorDashboard from "@/features/coordinator/components/CoordinatorDashboard";
import MapsScreen from "@/features/geotag/screens/MapsScreen";
import {
  subscribeClasses,
  subscribeSessions,
  type ClassDoc,
  type SessionDoc,
} from "@/features/practicum";
import { useApp } from "@/state/AppContext";
import { radius, spacing, typography } from "@/theme";
import { brandHeaderStyle, createThemedStyles, contentColumn, panelStyle } from "@/theme/styles";
import type { AppErrorCode } from "@/types";
import { mapFirestoreReadError } from "@/utils/errors";
import { APP_TIME_ZONE } from '@/utils/timeZone';

type LoadStatus = "loading" | "ready" | "error";
type DataMetadata = { fromCache: boolean; hasPendingWrites: boolean };

function formatSessionSchedule({ startsAt, endsAt }: SessionDoc) {
  if (!startsAt || !endsAt) return "Jadwal belum tersedia";
  const start = startsAt.toDate();
  const end = endsAt.toDate();
  const dateStr = start.toLocaleDateString("id-ID", {
    timeZone: APP_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const startTime = start.toLocaleTimeString("id-ID", {
    timeZone: APP_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const endTime = end.toLocaleTimeString("id-ID", {
    timeZone: APP_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${dateStr}, ${startTime} - ${endTime}`;
}

export default function ScheduleScreen({ list }: { list?: "classes" | "sessions" } = {}) {
  const styles = useStyles();
  const { currentUser } = useApp();
  const router = useRouter();
  const [now, setNow] = useState(Date.now);
  const [search, setSearch] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [classes, setClasses] = useState<ClassDoc[]>([]);
  const [sessions, setSessions] = useState<SessionDoc[]>([]);
  const [sessionsReady, setSessionsReady] = useState(false);
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [error, setError] = useState<{
    code: AppErrorCode;
    retryable: boolean;
  } | null>(null);
  const [metadata, setMetadata] = useState<DataMetadata>({
    fromCache: false,
    hasPendingWrites: false,
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const userId = currentUser?.id;
  const role = currentUser?.role;

  useEffect(() => {
    if (!userId || (role !== "assistant" && role !== "student")) return;

    let active = true;
    let failed = false;
    const sessionListeners = new Map<string, {
      unsubscribe: () => void;
      sessions?: SessionDoc[];
    }>();

    const stopSessions = () => {
      const listeners = [...sessionListeners.values()];
      sessionListeners.clear();
      for (const listener of listeners) listener.unsubscribe();
    };
    const onFailure = (loadError: Error) => {
      if (!active || failed) return;
      failed = true;
      stopSessions();
      setError(mapFirestoreReadError(loadError));
      setStatus("error");
    };
    const onMetadata = (next: DataMetadata) => {
      if (active && !failed) setMetadata(next);
    };
    const options = role === "assistant"
      ? { assistantId: userId, includeArchived: false }
      : { studentId: userId };

    const publish = () => {
      const listeners = [...sessionListeners.values()];
      const unique = new Map(listeners.flatMap(({ sessions }) =>
        (sessions ?? []).map((session) => [session.id, session] as const)));
      setSessions([...unique.values()]);
      setSessionsReady(listeners.every(({ sessions }) => sessions !== undefined));
    };

    const unsubscribeClasses = subscribeClasses(options, (classList) => {
      if (!active || failed) return;
      setClasses(classList);
      setStatus("ready");
      const classIds = new Set(classList.map((item) => item.id));
      let changed = classIds.size !== sessionListeners.size;
      for (const [classId, listener] of sessionListeners) {
        if (classIds.has(classId)) continue;
        sessionListeners.delete(classId);
        listener.unsubscribe();
        changed = true;
      }

      for (const classId of classIds) {
        if (sessionListeners.has(classId)) continue;
        changed = true;
        const listener: { unsubscribe: () => void; sessions?: SessionDoc[] } = { unsubscribe: () => {} };
        sessionListeners.set(classId, listener);
        const isCurrent = () => active && !failed && sessionListeners.get(classId) === listener;
        const unsubscribe = subscribeSessions(classId, (classSessions) => {
          if (!isCurrent()) return;
          listener.sessions = classSessions;
          publish();
        }, (loadError) => {
          if (isCurrent()) onFailure(loadError);
        }, (next) => {
          if (isCurrent()) onMetadata(next);
        });
        if (!isCurrent()) {
          unsubscribe();
          return;
        }
        listener.unsubscribe = unsubscribe;
      }
      if (changed || classIds.size === 0) publish();
    }, onFailure, onMetadata);

    return () => {
      active = false;
      unsubscribeClasses();
      stopSessions();
    };
  }, [attempt, role, userId]);

  const retry = () => {
    setStatus("loading");
    setSessionsReady(false);
    setError(null);
    setAttempt((value) => value + 1);
  };

  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);
  const orderedSessions = useMemo(
    () => orderSessions(sessions.filter((session) => !session.isArchived), now),
    [sessions, now],
  );
  const orderedClasses = useMemo(
    () => orderBySessionActivity(classes, orderedSessions, (session) => session.classId, now),
    [classes, orderedSessions, now],
  );
  const searchTerms = useMemo(() => getSearchTerms(search), [search]);
  const matchingClasses = useMemo(
    () => list === "classes" && searchTerms.length
      ? orderedClasses.filter((item) => matchesSearch(searchTerms, item.name, item.course, item.code))
      : orderedClasses,
    [list, orderedClasses, searchTerms],
  );
  const matchingSessions = useMemo(
    () => list === "sessions" && searchTerms.length
      ? orderedSessions.filter((session) => {
        const item = classMap.get(session.classId);
        return matchesSearch(searchTerms, session.title, session.room, item?.name, item?.course, item?.code);
      })
      : orderedSessions,
    [classMap, list, orderedSessions, searchTerms],
  );

  if (!currentUser) return null;

  const isAssistant = currentUser.role === "assistant";
  const isAssistantHome = isAssistant && !list;
  const sectionTitle = isAssistant
    ? "Daftar Kelas yang Diampu"
    : "Daftar Kelas yang Diikuti";
  const emptyTitle = isAssistant
    ? "Belum ada kelas aktif"
    : "Belum terdaftar di kelas praktikum";
  const emptyMessage = isAssistant
    ? "Kelas yang menjadi tanggung jawab Anda akan muncul di sini. Hubungi koordinator jika kelas belum tersedia."
    : "Anda belum terdaftar dalam kelas praktikum apa pun. Hubungi asisten praktikum Anda untuk mendaftarkan akun.";

  const loadStatus = status !== "ready"
    ? status
    : list === "sessions" && !sessionsReady
      ? "loading"
      : (list === "sessions" ? matchingSessions.length === 0 : matchingClasses.length === 0) ? "empty" : "ready";
  const hasSearch = Boolean(list && searchTerms.length);

  const renderSummarySessionCard = (session: SessionDoc) => {
    const isOpen = session.status === "open";
    const cls = classMap.get(session.classId);
    const classTitle = cls?.name || cls?.course;
    const hintText = isAssistant
      ? isOpen
        ? "Kelola presensi sesi ini →"
        : "Lihat detail sesi praktikum →"
      : isOpen
        ? "Masuk ke sesi presensi →"
        : "Lihat detail sesi praktikum →";

    return (
      <TouchableOpacity
        accessibilityRole="button"
        key={session.id}
        style={[
          styles.sessionSummaryCard,
          isAssistantHome && styles.assistantHomeCard,
          isOpen && styles.sessionSummaryCardOpen,
        ]}
        onPress={() => {
          if (isAssistant) {
            router.push({
              pathname: "/(assistant)/assistant/sessions/[sessionId]",
              params: { sessionId: session.id },
            });
          } else {
            router.push({
              pathname: "/(student)/sessions/[sessionId]",
              params: { sessionId: session.id, classId: session.classId },
            });
          }
        }}
        activeOpacity={0.75}
      >
        <View style={styles.sessionSummaryHeader}>
          {classTitle ? (
            <Text style={styles.sessionSummaryClass} numberOfLines={1}>
              {classTitle}
            </Text>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          <StatusBadge status={session.status} size="sm" />
        </View>

        <Text style={styles.sessionSummaryTitle} numberOfLines={1}>
          {session.title || "Sesi Praktikum"}
        </Text>
        {list === "sessions" && cls?.name && cls.course && cls.course !== cls.name ? (
          <Text style={styles.sessionSummaryTime}>{cls.course}</Text>
        ) : null}

        <View style={[styles.sessionSummaryMetaRow, isAssistantHome && styles.assistantSessionMetaRow]}>
          <Text style={styles.sessionSummaryRoom}>Ruang: {session.room}</Text>
          <Text style={styles.sessionSummaryBullet}>•</Text>
          <Text style={styles.sessionSummaryTime}>
            {formatSessionSchedule(session)}
          </Text>
        </View>

        <View style={[styles.sessionSummaryFooter, isAssistantHome && styles.assistantSessionFooter]}>
          <Text style={styles.sessionSummaryHint}>{hintText}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  if (currentUser.role === "coordinator") {
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
        <CoordinatorDashboard />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
      <View style={[styles.headerRow, isAssistantHome && styles.assistantHomeHeader]}>
        {list && (
          <ActionButton label="Kembali" variant="secondary" onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/");
          }} />
        )}
        <View style={styles.headerLeft}>
          <View style={styles.brandBadge}>
            <Text style={styles.brandBadgeText}>LABCHECKIN</Text>
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            {list === "classes" ? sectionTitle : list === "sessions" ? "Jadwal Praktikum" : currentUser.name}
          </Text>
          {!list && <Text style={styles.userName}>
            {currentUser.role === "assistant" ? "Asisten Praktikum" : currentUser.studentNumber}
          </Text>}
        </View>
      </View>
      {list ? (
        <HomeListSearch
          label={list === "sessions" ? "Cari sesi, kelas, atau ruang" : "Cari kelas, kode, atau mata kuliah"}
          value={search}
          onChangeText={setSearch}
        />
      ) : null}

      <AsyncState
        status={loadStatus}
        error={error}
        fromCache={metadata.fromCache}
        hasPendingWrites={metadata.hasPendingWrites}
        onRetry={retry}
        emptyTitle={hasSearch ? noSearchResults : list === "sessions" ? "Belum ada sesi praktikum" : emptyTitle}
        emptyMessage={hasSearch ? searchEmptyMessage : list === "sessions" ? "Jadwal praktikum Anda akan muncul di sini." : emptyMessage}
      >
        {list === "sessions" ? (
          <FlatList
            data={matchingSessions}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => renderSummarySessionCard(item)}
          />
        ) : (
          <FlatList
            data={list ? matchingClasses : orderedClasses.slice(0, HOME_LIST_LIMIT)}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            ListHeaderComponentStyle={isAssistantHome ? styles.assistantClassHeading : undefined}
            ListHeaderComponent={!list ? (
              <>
                {!isAssistant && <MapsScreen embedded />}
                <HomeListHeading title={sectionTitle} section="classes" count={orderedClasses.length} />
              </>
            ) : undefined}
            renderItem={({ item }) => (
              <TouchableOpacity
                accessibilityRole="button"
                style={[styles.classCard, isAssistantHome && styles.assistantHomeCard]}
                onPress={() => {
                  if (isAssistant) {
                    router.push(`/(assistant)/classes/${item.id}` as never);
                  } else {
                    router.push(`/(student)/classes/${item.id}` as never);
                  }
                }}
                activeOpacity={0.7}
              >
                <View style={[styles.classCardTop, isAssistantHome && styles.assistantClassCardTop]}>
                  <Text style={styles.courseName}>{item.course}</Text>
                  <View style={styles.codeBadge}>
                    <Text style={styles.codeText}>{item.code}</Text>
                  </View>
                </View>
                <Text style={styles.className}>{item.name}</Text>
                <Text style={[styles.cardHint, isAssistantHome && styles.assistantCardHint]}>
                  {isAssistant
                    ? "Ketuk untuk detail, sesi, dan peserta →"
                    : "Ketuk untuk melihat daftar sesi praktikum →"}
                </Text>
              </TouchableOpacity>
            )}
            ListFooterComponent={!list ? (
              <View style={[styles.summarySectionContainer, isAssistantHome && styles.assistantSummarySection]}>
                <HomeListHeading title="Jadwal Praktikum" section="sessions" count={orderedSessions.length} />
                {orderedSessions.slice(0, HOME_LIST_LIMIT).map(renderSummarySessionCard)}
                {sessionsReady && orderedSessions.length === 0 && (
                  <View style={[styles.emptySummaryCard, isAssistantHome && styles.assistantEmptySummary]}>
                    <Text style={styles.emptySummaryText}>Belum ada jadwal praktikum.</Text>
                  </View>
                )}
              </View>
            ) : undefined}
          />
        )}
      </AsyncState>
      <TabBarDivider />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  headerRow: {
    ...contentColumn,
    ...brandHeaderStyle(colors),
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  headerLeft: {
    flex: 1,
  },
  brandBadge: { marginBottom: spacing.xs },
  brandBadgeText: { ...typography.caption, color: colors.accentText, fontWeight: "700" },
  title: { ...typography.screenTitle, color: colors.text },
  userName: { color: colors.textMuted, fontSize: 14, marginTop: 2 },
  content: {
    ...contentColumn,
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
  assistantHomeHeader: { paddingVertical: spacing.sm },
  assistantClassHeading: { marginBottom: spacing.sm },
  assistantHomeCard: { paddingVertical: spacing.sm, marginBottom: 0 },
  assistantClassCardTop: { gap: spacing.sm },
  assistantCardHint: { marginTop: 0 },
  assistantSummarySection: {
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  assistantSessionMetaRow: { columnGap: spacing.sm, rowGap: spacing.xs, marginTop: spacing.xs },
  assistantSessionFooter: { paddingTop: spacing.xs },
  assistantEmptySummary: { padding: spacing.md },
  separator: { height: spacing.sm },
  classCard: panelStyle(colors),
  classCardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.xs,
  },
  courseName: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textMuted,
    flex: 1,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  codeBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  codeText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.primary,
  },
  className: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
    marginBottom: spacing.xs,
  },
  cardHint: {
    fontSize: 13,
    color: colors.primary,
    fontWeight: "600",
    marginTop: spacing.xs,
  },

  // Styling Ringkasan Sesi
  summarySectionContainer: {
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  sessionSummaryCard: { ...panelStyle(colors), marginBottom: spacing.sm },
  sessionSummaryCardOpen: {
    borderColor: colors.successBorder,
    borderWidth: 1.5,
    backgroundColor: colors.successBg,
  },
  sessionSummaryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.xs,
  },
  sessionSummaryClass: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.primary,
    flex: 1,
    marginRight: spacing.sm,
  },
  sessionSummaryTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  sessionSummaryMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 4,
  },
  sessionSummaryBullet: {
    color: colors.textMuted,
    fontSize: 12,
  },
  sessionSummaryRoom: {
    fontSize: 13,
    color: colors.textMuted,
  },
  sessionSummaryTime: {
    fontSize: 13,
    color: colors.textMuted,
  },
  sessionSummaryFooter: {
    marginTop: spacing.sm,
    paddingTop: spacing.xs + 2,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  sessionSummaryHint: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: "700",
  },
  emptySummaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: "dashed",
    alignItems: "center",
  },
  emptySummaryText: {
    fontSize: 13,
    color: colors.textMuted,
  },
}));
