import AsyncStorage from '@react-native-async-storage/async-storage';
import { Link, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { HomeListHeading, type HomeListSection } from '@/features/home-lists/HomeListHeading';
import { noSearchResults, searchEmptyMessage } from '@/features/home-lists/HomeListSearch';
import { HOME_LIST_LIMIT, isUpcomingSession, newestFirst, orderBySessionActivity, orderSessions } from '@/features/home-lists/priority';
import { matchesSearch } from '@/utils/search';
import { subscribeActiveStudents } from '@/features/coordinator/coordinatorService';
import type { StudentUserItem } from '@/features/practicum';
import { EmptyState } from '@/components/common/EmptyState';
import { useSessionParticipationSummaries } from '@/features/attendance/subscriptions';
import { radius, spacing, typography, dimensions } from '@/theme';
import { contentColumn, createThemedStyles, usePalette, panelStyle } from '@/theme/styles';
import { useDashboardAssistantNames } from './assistantNames';
import { useAslabDashboard, useAslabFinance } from './hooks';
import {
  getNextHistoryVisibleCount,
  getVisibleHistoryItems,
  HISTORY_PAGE_SIZE,
} from './historyPagination';
import { filterFinanceRecordsByPeriod, getJakartaPeriodBounds, timestampToDate } from './service';
import {
  countActiveStudents,
  countCurrentOpenSessions,
  getActiveLaboratories,
  getPeriodSessions,
} from './selectors';
import { SessionParticipationSummaryCard } from './SessionParticipationSummaryCard';
import { FinanceSummaryCard } from './FinanceSummaryCard';
import type { DashboardMembership, DashboardPeriod, DashboardSession } from './types';
import { APP_TIME_ZONE } from '@/utils/timeZone';

const PERIODS: { value: DashboardPeriod; label: string }[] = [
  { value: 'day', label: 'Hari Ini' },
  { value: 'week', label: 'Minggu Ini' },
  { value: 'month', label: 'Bulan Ini' },
];
const DASHBOARD_SECTIONS = [
  { id: 'laboratories', label: 'Status Lab' },
  { id: 'schedule', label: 'Jadwal Berlangsung' },
  { id: 'history', label: 'Riwayat Kegiatan Lab' },
  { id: 'finance', label: 'Riwayat Keuangan' },
] as const;
type DashboardSection = (typeof DASHBOARD_SECTIONS)[number]['id'];
type CollapsedSections = Partial<Record<DashboardSection, boolean>>;

const PREVIEW_LIMIT = 3;
const COLLAPSED_STORAGE_KEY = '@labcheckin/coordinator-dashboard-collapsed';
let pendingPreferenceWrite = Promise.resolve();

function readCollapsedSections(raw: string | null): CollapsedSections {
  const value: unknown = raw === null ? null : JSON.parse(raw);
  const collapsed: CollapsedSections = {};
  if (value && typeof value === 'object') {
    for (const { id } of DASHBOARD_SECTIONS) {
      if (Object.getOwnPropertyDescriptor(value, id)?.value === true) collapsed[id] = true;
    }
  }
  return collapsed;
}

const NO_SEARCH_TERMS: readonly string[] = [];

function formatSchedule(value: unknown) {
  const date = timestampToDate(value);
  if (!date) return 'Waktu belum tersedia';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: APP_TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function inPeriod(value: unknown, bounds: ReturnType<typeof getJakartaPeriodBounds>) {
  const date = timestampToDate(value);
  if (!date) return false;
  return date >= bounds.start && date < bounds.end;
}

function sourceLabel(source: string) {
  if (source === 'sessions') return 'sesi praktikum';
  if (source === 'memberships') return 'praktikan aktif';
  if (source === 'laboratories') return 'laboratorium';
  return 'kelas';
}

function statusText(session: DashboardSession) {
  if (session.status === 'open') return 'Sedang berlangsung';
  if (session.status === 'not_open') return 'Akan datang';
  if (session.status === 'closed') return 'Selesai';
  return 'Status tidak dikenal';
}

function sessionPillText(status: DashboardSession['status']) {
  if (status === 'open') return 'Berlangsung';
  if (status === 'not_open') return 'Belum Dibuka';
  if (status === 'closed') return 'Selesai';
  return 'Status tidak dikenal';
}

function KpiCard({ label, value, hint, tone = 'primary', onPress }: { label: string; value: string | number; hint: string; tone?: 'primary' | 'success'; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.kpiCard, pressed && styles.controlPressed]}>
      <Text style={[styles.kpiValue, tone === 'success' && styles.kpiValueSuccess]}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={styles.kpiHint}>{hint}</Text>
    </Pressable>
  );
}

function SourceNotice({ source, message, onRetry }: { source: string; message: string; onRetry: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeTitle}>Data {sourceLabel(source)} belum tersedia</Text>
      <Text style={styles.noticeText}>{message}</Text>
      <Pressable onPress={onRetry} accessibilityRole="button">
        <Text style={styles.retryText}>Coba lagi</Text>
      </Pressable>
    </View>
  );
}

export type DashboardList = Extract<HomeListSection, 'laboratories' | 'lab-sessions' | 'schedule' | 'history' | 'finance' | 'transactions' | 'active-students'>;

export default function DashboardOverview({
  embedded = false,
  list,
  initialPeriod = 'day',
  targetId,
  ongoingOnly = false,
  activeLabsOnly = false,
  dashboardHeader,
  searchTerms = NO_SEARCH_TERMS,
}: {
  embedded?: boolean;
  list?: DashboardList;
  initialPeriod?: DashboardPeriod;
  targetId?: string;
  ongoingOnly?: boolean;
  activeLabsOnly?: boolean;
  dashboardHeader?: ReactNode;
  searchTerms?: readonly string[];
}) {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const scroll = useRef<ScrollView>(null);
  const sectionOffsets = useRef<Partial<Record<DashboardSection, number>>>({});
  const navHeight = useRef(0);
  const pendingExpansion = useRef<DashboardSection | null>(null);
  const [collapsed, setCollapsed] = useState<CollapsedSections>({});
  const collapsedRef = useRef<CollapsedSections>({});
  const [preferencesReady, setPreferencesReady] = useState(false);

  useEffect(() => {
    if (list) return;
    let active = true;
    void pendingPreferenceWrite
      .then(() => AsyncStorage.getItem(COLLAPSED_STORAGE_KEY))
      .then(readCollapsedSections)
      .catch((): CollapsedSections => ({}))
      .then((saved) => {
        if (active) {
          collapsedRef.current = saved;
          setCollapsed(saved);
          setPreferencesReady(true);
        }
      });
    return () => { active = false; };
  }, [list]);

  function updateCollapsed(section: DashboardSection, next: boolean) {
    if (!preferencesReady || Boolean(collapsedRef.current[section]) === next) return;
    const updated = { ...collapsedRef.current, [section]: next };
    collapsedRef.current = updated;
    setCollapsed(updated);
    pendingPreferenceWrite = pendingPreferenceWrite
      .then(() => AsyncStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(updated)))
      .catch(() => undefined);
  }
  const [selectedSection, setSelectedSection] = useState<DashboardSection>();

  function jumpTo(section: DashboardSection) {
    if (!preferencesReady) return;
    setSelectedSection(section);
    pendingExpansion.current = collapsed[section] ? section : null;
    updateCollapsed(section, false);
    const y = sectionOffsets.current[section];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - navHeight.current), animated: true });
  }
  const [period, setPeriod] = useState<DashboardPeriod>(initialPeriod);
  const [now, setNow] = useState(() => new Date());
  const [visibleHistoryCount, setVisibleHistoryCount] = useState(HISTORY_PAGE_SIZE);
  const periodBounds = useMemo(() => getJakartaPeriodBounds(period, now), [period, now]);
  const isSessionList = list === 'schedule' || list === 'history' || list === 'lab-sessions';
  const { snapshot, retry } = useAslabDashboard(isSessionList);
  const { snapshot: financeSnapshot, retry: retryFinance } = useAslabFinance(periodBounds, !list || list === 'finance' || list === 'transactions');

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const classById = useMemo(() => new Map(snapshot.classes.map((item) => [item.id, item])), [snapshot.classes]);
  const coursesByLabId = useMemo(() => {
    const courses = new Map<string, Set<string>>();
    snapshot.classes.forEach((item) => {
      if (item.isArchived || !item.labId || !item.course.trim()) return;
      const labCourses = courses.get(item.labId) ?? new Set<string>();
      labCourses.add(item.course.trim());
      courses.set(item.labId, labCourses);
    });
    return new Map([...courses].map(([labId, coursesForLab]) => [labId, [...coursesForLab].join(', ')]));
  }, [snapshot.classes]);
  const orderedSessions = useMemo(
    () => orderSessions(snapshot.sessions.filter((session) => !session.isArchived), now.getTime()),
    [snapshot.sessions, now],
  );
  const activeLabCount = useMemo(
    () => getActiveLaboratories(snapshot.laboratories).length,
    [snapshot.laboratories],
  );
  const laboratoriesByStatus = useMemo(() => {
    const ongoingLabIds = new Set(orderedSessions
      .filter((session) => session.status === 'open')
      .map((session) => session.labId || classById.get(session.classId)?.labId));
    const rank = (lab: (typeof snapshot.laboratories)[number]) =>
      ongoingLabIds.has(lab.id) ? 0 : lab.isActive ? 1 : 2;
    return [...snapshot.laboratories].sort((first, second) => (
      rank(first) - rank(second) || first.name.localeCompare(second.name, 'id') || first.id.localeCompare(second.id)
    ));
  }, [snapshot.laboratories, orderedSessions, classById]);
  const visibleLabs = useMemo(() => activeLabsOnly
    ? getActiveLaboratories(laboratoriesByStatus)
    : laboratoriesByStatus, [activeLabsOnly, laboratoriesByStatus]);
  const currentOpenSessions = countCurrentOpenSessions(snapshot.sessions);
  const periodSessions = useMemo(() => ongoingOnly
    ? orderedSessions.filter((session) => session.status === 'open')
    : getPeriodSessions(orderedSessions, periodBounds).filter((session) => (
      session.status === 'open' || isUpcomingSession(session, now.getTime())
    )), [now, ongoingOnly, orderedSessions, periodBounds]);
  const closedSessions = useMemo(
    () => orderedSessions.filter((session) => session.status === 'closed' && inPeriod(session.startsAt, periodBounds)),
    [orderedSessions, periodBounds],
  );
  const filteredFines = useMemo(() => filterFinanceRecordsByPeriod(financeSnapshot.fines, periodBounds), [financeSnapshot.fines, periodBounds]);
  const filteredPaymentTransactions = useMemo(() => filterFinanceRecordsByPeriod(financeSnapshot.paymentTransactions, periodBounds).sort(newestFirst), [financeSnapshot.paymentTransactions, periodBounds]);
  const financeStatuses = Object.values(financeSnapshot.sourceStatus);
  const laboratoryNameById = useMemo(
    () => new Map(snapshot.laboratories.map((laboratory) => [laboratory.id, laboratory.name])),
    [snapshot.laboratories],
  );
  const filteredFinesWithLaboratoryNames = useMemo(() => orderBySessionActivity(
    filteredFines, orderedSessions, (session) => session.id, now.getTime(), (fine) => fine.sessionId,
  ).map((fine) => ({
    ...fine,
    labName: fine.labName.trim() || laboratoryNameById.get(fine.labId) || '',
  })), [filteredFines, laboratoryNameById, now, orderedSessions]);
  const financeStatus = financeStatuses.some((status) => status === 'loading')
    ? 'loading'
    : financeStatuses.some((status) => status === 'permission-denied' || status === 'error')
      ? 'error'
      : filteredFines.length === 0 && filteredPaymentTransactions.length === 0
        ? 'empty'
        : 'ready';
  const financeError = Object.values(financeSnapshot.sourceErrors)[0];

  const scheduledByLab = useMemo(() => {
    const groups = new Map<string, DashboardSession[]>();
    for (const session of orderedSessions) {
      if (session.status !== 'open' && !isUpcomingSession(session, now.getTime())) continue;
      const item = classById.get(session.classId);
      const labId = session.labId || (!item?.isArchived ? item?.labId : null);
      if (!labId) continue;
      const items = groups.get(labId) ?? [];
      items.push(session);
      groups.set(labId, items);
    }
    return groups;
  }, [classById, now, orderedSessions]);
  const getAssistantId = useCallback((session: DashboardSession) => (
    session.assistantId || classById.get(session.classId)?.assistantId || ''
  ), [classById]);
  const assistantIds = useMemo(() => {
    if (list === 'schedule') return periodSessions.map(getAssistantId);
    if (list === 'history') return closedSessions.map(getAssistantId);
    if (list === 'lab-sessions' && targetId) return (scheduledByLab.get(targetId) ?? []).map(getAssistantId);
    return [];
  }, [closedSessions, getAssistantId, list, periodSessions, scheduledByLab, targetId]);
  const assistantNames = useDashboardAssistantNames(assistantIds);
  const isSearching = searchTerms.length > 0;
  const sessionSearchPending = isSessionList && isSearching && (
    assistantNames.loading || snapshot.sourceStatus.classes === 'loading'
  );
  const sessionFields = useCallback((session: DashboardSession) => {
    const item = classById.get(session.classId);
    return [item?.name, item?.course, assistantNames.names.get(getAssistantId(session))] as const;
  }, [assistantNames.names, classById, getAssistantId]);
  const matchesSession = useCallback((session: DashboardSession) => (
    matchesSearch(searchTerms, session.title, session.room, ...sessionFields(session))
  ), [searchTerms, sessionFields]);
  const matchingSchedule = useMemo(
    () => list === 'schedule' && isSearching ? periodSessions.filter(matchesSession) : periodSessions,
    [isSearching, list, matchesSession, periodSessions],
  );
  const matchingHistory = useMemo(
    () => list === 'history' && isSearching ? closedSessions.filter(matchesSession) : closedSessions,
    [closedSessions, isSearching, list, matchesSession],
  );
  const visibleClosedSessions = useMemo(
    () => getVisibleHistoryItems(matchingHistory, list === 'history' ? visibleHistoryCount : PREVIEW_LIMIT),
    [matchingHistory, list, visibleHistoryCount],
  );
  const matchingLabs = useMemo(
    () => list === 'laboratories' && isSearching
      ? visibleLabs.filter((lab) => matchesSearch(searchTerms, lab.name, lab.description, lab.geotagId, coursesByLabId.get(lab.id)))
      : visibleLabs,
    [visibleLabs, coursesByLabId, isSearching, list, searchTerms],
  );
  const labsReady = snapshot.sourceStatus.laboratories === 'ready';
  const membershipsReady = snapshot.sourceStatus.memberships === 'ready';
  const sessionsReady = snapshot.sourceStatus.sessions === 'ready';
  const closedSessionIds = useMemo(
    () => visibleClosedSessions.map((session) => session.id),
    [visibleClosedSessions],
  );
  const participationState = useSessionParticipationSummaries(
    closedSessionIds,
    ((!list && preferencesReady && !collapsed.history) || list === 'history') && sessionsReady && closedSessionIds.length > 0,
  );
  const renderSessionContext = (session: DashboardSession) => {
    const context = sessionFields(session).filter(Boolean).join(' · ');
    return context ? <Text style={styles.courseText}>{context}</Text> : null;
  };
  const activeStudents = countActiveStudents(snapshot.memberships);
  const sourceErrors = Object.entries(snapshot.sourceErrors);
  const loading = Object.values(snapshot.sourceStatus).some((status) => status === 'loading');

  const intro = (
    <>
      {!embedded ? (
        <View style={styles.header}>
          <View style={styles.brandBadge}><Text style={styles.brandText}>LABCHECKIN</Text></View>
          <Text accessibilityRole="header" style={styles.title}>Dashboard Keberlangsungan Lab</Text>
        </View>
      ) : null}

      {list !== 'laboratories' && list !== 'lab-sessions' && list !== 'transactions' && list !== 'active-students' && !ongoingOnly ? (
        <View style={styles.periodCard}>
          <Text style={styles.sectionLabel}>Periode jadwal</Text>
          <View style={styles.segmentRow}>
            {PERIODS.map((item) => (
              <Pressable
                key={item.value}
                onPress={() => {
                  setPeriod(item.value);
                  setVisibleHistoryCount(HISTORY_PAGE_SIZE);
                }}
                style={[styles.segment, period === item.value && styles.segmentActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: period === item.value }}
              >
                <Text style={[styles.segmentText, period === item.value && styles.segmentTextActive]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

      ) : null}

      {loading ? <View style={styles.loadingRow}><ActivityIndicator size="small" color={colors.primary} /><Text style={styles.muted}>Menyinkronkan data dashboard...</Text></View> : null}
      {sourceErrors.map(([source, message]) => <SourceNotice key={source} source={source} message={message ?? 'Data tidak dapat dimuat.'} onRetry={retry} />)}
      {sessionSearchPending ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text accessibilityLiveRegion="polite" style={styles.muted}>Memuat nama kelas dan Asprak…</Text>
        </View>
      ) : null}
      {assistantNames.error ? (
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Nama Asprak belum dapat dimuat</Text>
          <Text style={styles.noticeText}>{assistantNames.error}</Text>
          <Pressable accessibilityRole="button" onPress={assistantNames.retry}>
            <Text style={styles.retryText}>Coba lagi</Text>
          </Pressable>
        </View>
      ) : null}

    </>
  );

  const kpis = (
    <View style={styles.kpiGrid}>
      <KpiCard
        onPress={() => router.push({ pathname: '/home-list/[section]', params: { section: 'laboratories', filter: 'active' } })}
        value={labsReady ? activeLabCount : '—'}
        label="Laboratorium aktif"
        hint={labsReady ? 'Data Firestore' : 'Belum tersedia'}
      />
      <KpiCard
        onPress={() => router.push({ pathname: '/home-list/[section]', params: { section: 'active-students' } })}
        value={membershipsReady ? activeStudents : '—'}
        label="Praktikan aktif"
        hint={membershipsReady ? 'Keanggotaan aktif' : 'Menunggu akses data'}
      />
      <KpiCard
        onPress={() => router.push({ pathname: '/home-list/[section]', params: { section: 'schedule', filter: 'ongoing' } })}
        value={sessionsReady ? currentOpenSessions : '—'}
        label="Sesi berlangsung"
        hint={sessionsReady ? 'Status open saat ini' : 'Menunggu akses data'}
        tone="success"
      />
      <KpiCard
        onPress={() => jumpTo('schedule')}
        value={sessionsReady ? periodSessions.length : '—'}
        label="Jadwal periode"
        hint={sessionsReady ? `${PERIODS.find((item) => item.value === period)?.label}` : 'Menunggu akses data'}
      />
    </View>
  );

  const laboratories = (!list || list === 'laboratories' || list === 'lab-sessions') && (
    <>
      {!labsReady ? null : visibleLabs.length === 0 ? (
        <EmptyState title={activeLabsOnly ? 'Belum ada laboratorium aktif' : 'Belum ada laboratorium'} />
      ) : list === 'laboratories' && matchingLabs.length === 0 ? (
        <EmptyState title={noSearchResults} message={searchEmptyMessage} />
      ) : list === 'lab-sessions' && !visibleLabs.some((lab) => lab.id === targetId) ? (
        <EmptyState title="Laboratorium tidak tersedia" />
      ) : (list === 'lab-sessions'
        ? visibleLabs.filter((lab) => lab.id === targetId)
        : list ? matchingLabs : visibleLabs.slice(0, PREVIEW_LIMIT)
      ).map((lab) => {
        const monitorSessions = scheduledByLab.get(lab.id) ?? [];
        const laboratoryStatus = monitorSessions[0]?.status === 'open' ? 'live'
          : !lab.isActive ? 'inactive' : monitorSessions.length ? 'scheduled' : 'idle';
        const visibleSessions = list === 'lab-sessions'
          ? monitorSessions.filter(matchesSession)
          : monitorSessions.slice(0, HOME_LIST_LIMIT);
        return (
          <View key={lab.id} style={styles.labCard}>
            <View style={styles.labHeader}>
              <View style={styles.flex}><Text style={styles.labName}>{lab.name || 'Laboratorium tanpa nama'}</Text><Text style={styles.courseText}>{coursesByLabId.get(lab.id) || 'Mata kuliah belum tersedia'}</Text></View>
              <View style={[styles.labStatus, laboratoryStatus === 'live' ? styles.labStatusLive : laboratoryStatus === 'scheduled' ? styles.labStatusScheduled : styles.labStatusIdle]}><Text style={[styles.labStatusText, laboratoryStatus === 'live' ? styles.labStatusTextLive : laboratoryStatus === 'scheduled' ? styles.labStatusTextScheduled : styles.labStatusTextIdle]}>{laboratoryStatus === 'live' ? 'Berlangsung' : laboratoryStatus === 'scheduled' ? 'Terjadwal' : laboratoryStatus === 'inactive' ? 'Tidak aktif' : 'Tersedia'}</Text></View>
            </View>
            <Text style={styles.locationText}>{lab.description || (lab.latitude !== null && lab.longitude !== null ? `Koordinat ${lab.latitude}, ${lab.longitude}` : 'Lokasi belum tersedia')}</Text>
            {!list && monitorSessions.length > 0 ? (
              <Link href={{ pathname: '/home-list/[section]', params: { section: 'lab-sessions', id: lab.id } }} asChild>
                <Pressable accessibilityRole="link" style={styles.detailLink}>
                  <Text style={styles.navigationLabel}>Lihat sesi ({monitorSessions.length})</Text>
                </Pressable>
              </Link>
            ) : list === 'laboratories' && monitorSessions.length > HOME_LIST_LIMIT ? (
              <HomeListHeading title="Sesi Laboratorium" section="lab-sessions" count={monitorSessions.length} id={lab.id} compact />
            ) : null}
            {!list ? null : visibleSessions.length > 0 ? visibleSessions.map((session) => (
              <View key={session.id} style={styles.sessionBox}>
                <View style={styles.sessionHeader}>
                  <Text style={styles.sessionTitle}>{session.title || 'Sesi praktikum'}</Text>
                  <Text style={styles.sessionStatus}>{statusText(session)}</Text>
                </View>
                {list === 'lab-sessions' ? renderSessionContext(session) : null}
                <Text style={styles.sessionMeta}>{session.room || 'Ruang belum tersedia'} · {formatSchedule(session.startsAt)}</Text>
              </View>
            )) : list === 'lab-sessions' && isSearching ? (
              !sessionSearchPending && sessionsReady ? <Text style={styles.muted}>{noSearchResults}</Text> : null
            ) : <Text style={styles.muted}>Belum ada sesi open atau jadwal mendatang.</Text>}
          </View>
        );
      })}
    </>
  );

  const schedule = (!list || list === 'schedule') && (
    <>
      {!sessionsReady ? null : matchingSchedule.length === 0 ? (
        sessionSearchPending ? null : (
          <EmptyState
            title={isSearching ? noSearchResults : ongoingOnly ? 'Tidak ada sesi berlangsung' : 'Tidak ada jadwal pada periode ini'}
            message={isSearching ? searchEmptyMessage : ongoingOnly ? undefined : 'Pilih periode lain atau tunggu jadwal baru tersinkronisasi.'}
          />
        )
      ) : (list ? matchingSchedule : periodSessions.slice(0, PREVIEW_LIMIT)).map((session) => (
        <View key={session.id} style={styles.scheduleCard}>
          <View style={styles.sessionHeader}>
            <View style={styles.flex}>
              <Text style={styles.sessionTitle}>{session.title || 'Sesi praktikum'}</Text>
              {list === 'schedule'
                ? renderSessionContext(session)
                : <Text style={styles.courseText}>{classById.get(session.classId)?.course || 'Mata kuliah belum tersedia'}</Text>}
            </View>
            <View style={[styles.sessionPill, session.status === 'open' ? styles.openPill : styles.upcomingPill]}>
              <Text style={styles.sessionPillText}>{sessionPillText(session.status)}</Text>
            </View>
          </View>
          <Text style={styles.sessionMeta}>{session.room || 'Ruang belum tersedia'} · {formatSchedule(session.startsAt)} - {formatSchedule(session.endsAt)}</Text>
        </View>
      ))}
    </>
  );

  const history = (!list || list === 'history') && (
    <>
      {!sessionsReady ? null : matchingHistory.length === 0 ? (
        sessionSearchPending ? null : (
          <EmptyState
            title={isSearching ? noSearchResults : 'Belum ada riwayat kegiatan'}
            message={isSearching ? searchEmptyMessage : 'Tidak ada sesi selesai pada periode yang dipilih.'}
          />
        )
      ) : visibleClosedSessions.map((session) => {
        const sessionClass = classById.get(session.classId);
        return (
          <View key={session.id} style={styles.historyCard}>
            <View style={styles.sessionHeader}>
              <View style={styles.flex}>
                <Text style={styles.sessionTitle}>{session.title || 'Sesi praktikum'}</Text>
                {list === 'history'
                  ? renderSessionContext(session)
                  : sessionClass?.name ? <Text style={styles.courseText}>{sessionClass.name}</Text> : null}
              </View>
              <View style={styles.closedPill}><Text style={styles.sessionPillText}>Selesai</Text></View>
            </View>
            <Text style={styles.sessionMeta}>{session.room || 'Ruang belum tersedia'} · {formatSchedule(session.startsAt)} - {formatSchedule(session.endsAt)}</Text>
            <SessionParticipationSummaryCard
              summary={participationState.summaries[session.id] ?? null}
              status={participationState.errors[session.id]
                ? 'error'
                : participationState.summaries[session.id]
                  ? 'ready'
                  : 'loading'}
              errorMessage={participationState.errors[session.id]?.code === 'FORBIDDEN'
                ? 'Akses ringkasan participation ditolak oleh aturan akses.'
                : participationState.errors[session.id]
                  ? 'Ringkasan participation gagal dimuat.'
                  : undefined}
              onRetry={participationState.errors[session.id] ? participationState.retry : undefined}
            />
          </View>
        );
      })}
      {list === 'history' && sessionsReady && visibleClosedSessions.length < matchingHistory.length ? (
        <Pressable
          onPress={() => setVisibleHistoryCount((current) => getNextHistoryVisibleCount(current, matchingHistory.length))}
          style={styles.loadMoreButton}
          accessibilityRole="button"
        >
          <Text style={styles.loadMoreText}>Muat lebih banyak</Text>
        </Pressable>
      ) : null}

    </>
  );

  const finance = (!list || list === 'finance' || list === 'transactions') && (
    <>
      <FinanceSummaryCard
        period={period}
        fullList={list === 'finance'}
        transactionPreviewLimit={list ? undefined : PREVIEW_LIMIT}
        showAllTransactions={list === 'transactions' && !targetId}
        transactionFineId={list === 'transactions' ? targetId : undefined}
        searchTerms={list ? searchTerms : undefined}
        fines={filteredFinesWithLaboratoryNames}
        paymentTransactions={filteredPaymentTransactions}
        status={financeStatus}
        errorMessage={financeError}
        onRetry={financeStatus === 'error' ? retryFinance : undefined}
      />
      {!list ? (
        <Link href={{ pathname: '/home-list/[section]', params: { section: 'finance', period } }} asChild>
          <Pressable accessibilityRole="link" style={styles.detailLink}>
            <Text style={styles.navigationLabel}>Lihat rincian denda</Text>
          </Pressable>
        </Link>
      ) : null}
    </>
  );

  if (list) {
    return (
      <View style={[styles.container, embedded && styles.embeddedContainer]}>
        {intro}
        {laboratories}
        {schedule}
        {history}
        {finance}
        {list === 'active-students' && membershipsReady ? (
          <ActiveStudentList memberships={snapshot.memberships} searchTerms={searchTerms} />
        ) : null}
      </View>
    );
  }

  const sections = { laboratories, schedule, history, finance };
  const sectionCounts = {
    laboratories: labsReady ? visibleLabs.length : undefined,
    schedule: sessionsReady ? periodSessions.length : undefined,
    history: sessionsReady ? closedSessions.length : undefined,
    finance: financeStatus === 'ready' || financeStatus === 'empty' ? filteredPaymentTransactions.length : undefined,
  };

  return (
    <ScrollView
      ref={scroll}
      stickyHeaderIndices={[1]}
      contentContainerStyle={styles.dashboardContent}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.introGroup}>
        {dashboardHeader}
        {intro}
        {kpis}
      </View>
      <View style={styles.sectionNavigation} onLayout={({ nativeEvent }) => { navHeight.current = nativeEvent.layout.height; }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.navigationItems}>
          {DASHBOARD_SECTIONS.map(({ id, label }) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedSection === id, disabled: !preferencesReady }}
              disabled={!preferencesReady}
              onPress={() => jumpTo(id)}
              style={[styles.navigationItem, selectedSection === id && styles.navigationItemSelected]}
            >
              <Text style={styles.navigationLabel}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {DASHBOARD_SECTIONS.map(({ id, label }) => (
        <View key={id} style={styles.dashboardSection} onLayout={({ nativeEvent }) => {
          const y = nativeEvent.layout.y;
          sectionOffsets.current[id] = y;
          if (pendingExpansion.current === id) {
            pendingExpansion.current = null;
            scroll.current?.scrollTo({ y: Math.max(0, y - navHeight.current), animated: true });
          }
        }}>
          <HomeListHeading
            title={label}
            section={id === 'finance' ? 'transactions' : id}
            count={sectionCounts[id] ?? 0}
            limit={PREVIEW_LIMIT}
            summary={collapsed[id]
              ? `${sectionCounts[id] ?? '—'} ${id === 'laboratories' ? 'lab' : id === 'finance' ? 'transaksi' : 'sesi'}`
              : undefined}
            period={id === 'laboratories' ? undefined : period}
            expanded={!collapsed[id]}
            onToggle={preferencesReady ? () => updateCollapsed(id, !collapsedRef.current[id]) : undefined}
          />
          {collapsed[id] ? null : sections[id]}
        </View>
      ))}
    </ScrollView>
  );
}

function ActiveStudentList({ memberships, searchTerms }: {
  memberships: DashboardMembership[];
  searchTerms: readonly string[];
}) {
  const styles = useStyles();
  const [students, setStudents] = useState<StudentUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => subscribeActiveStudents((items) => {
    setStudents(items);
    setLoading(false);
  }, (failure) => {
    setError(failure.message ?? 'Daftar praktikan belum dapat dimuat.');
    setLoading(false);
  }), [attempt]);

  const activeIds = new Set(memberships.filter((item) => item.isActive).map((item) => item.studentId));
  const studentsById = new Map(students.map((student) => [student.uid, student]));
  const matching = [...activeIds]
    .filter(Boolean)
    .map((uid) => ({
      uid,
      name: studentsById.get(uid)?.name.trim() || 'Profil praktikan tidak tersedia',
      studentNumber: studentsById.get(uid)?.studentNumber ?? '',
    }))
    .filter((student) => matchesSearch(searchTerms, student.name, student.studentNumber))
    .sort((a, b) => a.name.localeCompare(b.name, 'id') || a.studentNumber.localeCompare(b.studentNumber));

  if (loading) return <Text style={styles.muted}>Memuat daftar praktikan…</Text>;
  if (error) return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>{error}</Text>
      <Pressable accessibilityRole="button" onPress={() => {
        setError(undefined);
        setLoading(true);
        setAttempt((value) => value + 1);
      }}>
        <Text style={styles.retryText}>Coba lagi</Text>
      </Pressable>
    </View>
  );
  if (!matching.length) return (
    <EmptyState title={searchTerms.length ? noSearchResults : 'Belum ada praktikan aktif'} />
  );

  return matching.map((student) => (
    <View key={student.uid} style={styles.labCard}>
      <Text style={styles.labName}>{student.name}</Text>
      {student.studentNumber ? <Text style={styles.muted}>{student.studentNumber}</Text> : null}
    </View>
  ));
}

const useStyles = createThemedStyles((colors) => ({
  container: { backgroundColor: colors.background, padding: spacing.md, gap: spacing.md },
  embeddedContainer: { padding: 0 },
  dashboardContent: { ...contentColumn, paddingBottom: spacing.xl },
  introGroup: { padding: spacing.md, gap: spacing.md },
  sectionNavigation: { backgroundColor: colors.background, borderBottomWidth: 1, borderBottomColor: colors.border },
  navigationItems: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, gap: spacing.xs },
  navigationItem: {
    minHeight: dimensions.touchTarget, paddingHorizontal: spacing.sm, justifyContent: 'center',
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface,
  },
  navigationItemSelected: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  navigationLabel: { ...typography.caption, color: colors.primary, fontWeight: '700' },
  dashboardSection: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.sm },
  detailLink: { alignSelf: 'flex-start', minHeight: dimensions.touchTarget, justifyContent: 'center' },
  controlPressed: { backgroundColor: colors.primaryLight },
  header: { paddingBottom: spacing.xs },
  brandBadge: { alignSelf: 'flex-start', backgroundColor: colors.primaryLight, paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.sm, marginBottom: spacing.xs },
  brandText: { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { ...typography.screenTitle, color: colors.text },
  periodCard: panelStyle(colors),
  sectionLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: spacing.sm },
  segmentRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  segment: { flexGrow: 1, flexBasis: 86, minHeight: dimensions.touchTarget, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  segmentActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  segmentText: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  segmentTextActive: { color: colors.onPrimary },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  muted: { color: colors.textMuted, fontSize: 12 },
  notice: { backgroundColor: colors.warningBg, borderWidth: 1, borderColor: colors.warningBorder, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
  noticeTitle: { color: colors.warningText, fontSize: 13, fontWeight: '700' },
  noticeText: { color: colors.warningText, fontSize: 12, lineHeight: 18 },
  retryText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  kpiCard: { flexBasis: '48%', flexGrow: 1, ...panelStyle(colors) },
  kpiValue: { color: colors.primary, fontSize: 26, fontWeight: '800' },
  kpiValueSuccess: { color: colors.successText },
  kpiLabel: { color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 2 },
  kpiHint: { color: colors.textMuted, fontSize: 11, marginTop: spacing.xs },
  labCard: { ...panelStyle(colors), gap: spacing.xs },
  labHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  flex: { flex: 1 },
  labName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  courseText: { color: colors.primary, fontSize: 12, fontWeight: '600', marginTop: 2 },
  labStatus: { borderRadius: radius.sm, borderWidth: 1, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  labStatusLive: { backgroundColor: colors.successBg, borderColor: colors.successBorder },
  labStatusScheduled: { backgroundColor: colors.primaryLight, borderColor: colors.infoBorder },
  labStatusIdle: { backgroundColor: colors.neutralBg, borderColor: colors.neutralBorder },
  labStatusText: { fontSize: 11, fontWeight: '700' },
  labStatusTextLive: { color: colors.successText },
  labStatusTextScheduled: { color: colors.primary },
  labStatusTextIdle: { color: colors.neutralText },
  locationText: { color: colors.textMuted, fontSize: 12 },
  sessionBox: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm, marginTop: spacing.xs },
  sessionHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  sessionTitle: { color: colors.text, fontSize: 13, fontWeight: '700', flex: 1 },
  sessionStatus: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  sessionMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  scheduleCard: { ...panelStyle(colors), gap: spacing.xs },
  historyCard: { ...panelStyle(colors), gap: spacing.xs },
  sessionPill: { borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  openPill: { backgroundColor: colors.successBg },
  upcomingPill: { backgroundColor: colors.neutralBg },
  closedPill: { backgroundColor: colors.neutralBg, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  sessionPillText: { color: colors.text, fontSize: 11, fontWeight: '700' },
  loadMoreButton: { alignSelf: 'center', minHeight: dimensions.touchTarget, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.primaryLight, borderWidth: 1, borderColor: colors.infoBorder },
  loadMoreText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
}));
