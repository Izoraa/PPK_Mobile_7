import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { HomeListHeading, type HomeListSection } from '@/features/home-lists/HomeListHeading';
import { noSearchResults, searchEmptyMessage } from '@/features/home-lists/HomeListSearch';
import { HOME_LIST_LIMIT, isUpcomingSession, orderBySessionActivity, orderSessions } from '@/features/home-lists/priority';
import { matchesSearch } from '@/features/home-lists/search';
import { EmptyState } from '@/components/common/EmptyState';
import { useSessionParticipationSummaries } from '@/features/attendance/subscriptions';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, panelStyle } from '@/theme/styles';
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
import type { DashboardPeriod, DashboardSession } from './types';
import { APP_TIME_ZONE } from '@/utils/timeZone';

const PERIODS: { value: DashboardPeriod; label: string }[] = [
  { value: 'day', label: 'Hari Ini' },
  { value: 'week', label: 'Minggu Ini' },
  { value: 'month', label: 'Bulan Ini' },
];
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

function KpiCard({ label, value, hint, tone = 'primary' }: { label: string; value: string | number; hint: string; tone?: 'primary' | 'success' }) {
  const styles = useStyles();
  return (
    <View style={styles.kpiCard}>
      <Text style={[styles.kpiValue, tone === 'success' && styles.kpiValueSuccess]}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={styles.kpiHint}>{hint}</Text>
    </View>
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

export type DashboardList = Extract<HomeListSection, 'laboratories' | 'lab-sessions' | 'schedule' | 'history' | 'finance' | 'transactions'>;

export default function DashboardOverview({
  embedded = false,
  list,
  initialPeriod = 'day',
  targetId,
  searchTerms = NO_SEARCH_TERMS,
}: {
  embedded?: boolean;
  list?: DashboardList;
  initialPeriod?: DashboardPeriod;
  targetId?: string;
  searchTerms?: readonly string[];
}) {
  const styles = useStyles();
  const colors = usePalette();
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
  const activeLabs = useMemo(
    () => orderBySessionActivity(
      getActiveLaboratories(snapshot.laboratories),
      orderedSessions,
      (session) => session.labId || classById.get(session.classId)?.labId || null,
      now.getTime(),
    ),
    [snapshot.laboratories, orderedSessions, classById, now],
  );
  const currentOpenSessions = countCurrentOpenSessions(snapshot.sessions);
  const periodSessions = useMemo(() => getPeriodSessions(orderedSessions, periodBounds), [orderedSessions, periodBounds]);
  const closedSessions = useMemo(
    () => orderedSessions.filter((session) => session.status === 'closed' && inPeriod(session.startsAt, periodBounds)),
    [orderedSessions, periodBounds],
  );
  const filteredFines = useMemo(() => filterFinanceRecordsByPeriod(financeSnapshot.fines, periodBounds), [financeSnapshot.fines, periodBounds]);
  const filteredPaymentTransactions = useMemo(() => filterFinanceRecordsByPeriod(financeSnapshot.paymentTransactions, periodBounds), [financeSnapshot.paymentTransactions, periodBounds]);
  const financeStatuses = Object.values(financeSnapshot.sourceStatus);
  const laboratoryNameById = useMemo(
    () => new Map(snapshot.laboratories.map((laboratory) => [laboratory.id, laboratory.name])),
    [snapshot.laboratories],
  );
  const filteredFinesWithLaboratoryNames = useMemo(() => orderBySessionActivity(
    filteredFines,
    orderedSessions,
    (session) => session.id,
    now.getTime(),
    (fine) => fine.sessionId,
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
    () => getVisibleHistoryItems(matchingHistory, list === 'history' ? visibleHistoryCount : HOME_LIST_LIMIT),
    [matchingHistory, list, visibleHistoryCount],
  );
  const matchingLabs = useMemo(
    () => list === 'laboratories' && isSearching
      ? activeLabs.filter((lab) => matchesSearch(searchTerms, lab.name, lab.description, lab.geotagId, coursesByLabId.get(lab.id)))
      : activeLabs,
    [activeLabs, coursesByLabId, isSearching, list, searchTerms],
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
    (!list || list === 'history') && sessionsReady && closedSessionIds.length > 0,
  );
  const renderSessionContext = (session: DashboardSession) => {
    const context = sessionFields(session).filter(Boolean).join(' · ');
    return context ? <Text style={styles.courseText}>{context}</Text> : null;
  };
  const activeStudents = countActiveStudents(snapshot.memberships);
  const sourceErrors = Object.entries(snapshot.sourceErrors);
  const loading = Object.values(snapshot.sourceStatus).some((status) => status === 'loading');

  return (
    <View style={[styles.container, embedded && styles.embeddedContainer]}>
      {!embedded ? (
        <View style={styles.header}>
          <View style={styles.brandBadge}><Text style={styles.brandText}>LABCHECKIN</Text></View>
          <Text accessibilityRole="header" style={styles.title}>Dashboard Keberlangsungan Lab</Text>
        </View>
      ) : null}

      {list !== 'laboratories' && list !== 'lab-sessions' && list !== 'transactions' ? (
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

      {!list ? <View style={styles.kpiGrid}>
        <KpiCard value={labsReady ? activeLabs.length : '—'} label="Laboratorium aktif" hint={labsReady ? 'Data Firestore' : 'Belum tersedia'} />
        <KpiCard value={membershipsReady ? activeStudents : '—'} label="Praktikan aktif" hint={membershipsReady ? 'Keanggotaan aktif' : 'Menunggu akses data'} />
        <KpiCard value={sessionsReady ? currentOpenSessions : '—'} label="Sesi berlangsung" hint={sessionsReady ? 'Status open saat ini' : 'Menunggu akses data'} tone="success" />
        <KpiCard value={sessionsReady ? periodSessions.length : '—'} label="Jadwal periode" hint={sessionsReady ? `${PERIODS.find((item) => item.value === period)?.label}` : 'Menunggu akses data'} />
      </View> : null}

      {(!list || list === 'laboratories' || list === 'lab-sessions') ? (
        <>
          {!list && <HomeListHeading title="Status setiap laboratorium" section="laboratories" count={labsReady ? activeLabs.length : 0} />}
          {!labsReady ? null : activeLabs.length === 0 ? (
            <EmptyState title="Belum ada laboratorium aktif" message="Laboratorium aktif dari Firestore akan muncul di sini." />
          ) : list === 'laboratories' && matchingLabs.length === 0 ? (
            <EmptyState title={noSearchResults} message={searchEmptyMessage} />
          ) : list === 'lab-sessions' && !activeLabs.some((lab) => lab.id === targetId) ? (
            <EmptyState title="Laboratorium tidak tersedia" />
          ) : (list === 'lab-sessions'
            ? activeLabs.filter((lab) => lab.id === targetId)
            : list ? matchingLabs : activeLabs.slice(0, HOME_LIST_LIMIT)
          ).map((lab) => {
            const monitorSessions = scheduledByLab.get(lab.id) ?? [];
            const laboratoryStatus = monitorSessions[0]?.status === 'open' ? 'live' : monitorSessions.length ? 'scheduled' : 'idle';
            const visibleSessions = list === 'lab-sessions'
              ? monitorSessions.filter(matchesSession)
              : monitorSessions.slice(0, HOME_LIST_LIMIT);
            return (
              <View key={lab.id} style={styles.labCard}>
                <View style={styles.labHeader}>
                  <View style={styles.flex}><Text style={styles.labName}>{lab.name || 'Laboratorium tanpa nama'}</Text><Text style={styles.courseText}>{coursesByLabId.get(lab.id) || 'Mata kuliah belum tersedia'}</Text></View>
                  <View style={[styles.labStatus, laboratoryStatus === 'live' ? styles.labStatusLive : laboratoryStatus === 'scheduled' ? styles.labStatusScheduled : styles.labStatusIdle]}><Text style={[styles.labStatusText, laboratoryStatus === 'live' ? styles.labStatusTextLive : laboratoryStatus === 'scheduled' ? styles.labStatusTextScheduled : styles.labStatusTextIdle]}>{laboratoryStatus === 'live' ? 'Berlangsung' : laboratoryStatus === 'scheduled' ? 'Terjadwal' : 'Tidak aktif'}</Text></View>
                </View>
                <Text style={styles.locationText}>{lab.description || (lab.latitude !== null && lab.longitude !== null ? `Koordinat ${lab.latitude}, ${lab.longitude}` : 'Lokasi belum tersedia')}</Text>
                {list !== 'lab-sessions' && monitorSessions.length > HOME_LIST_LIMIT ? (
                  <HomeListHeading title="Sesi Laboratorium" section="lab-sessions" count={monitorSessions.length} id={lab.id} compact />
                ) : null}
                {visibleSessions.length > 0 ? visibleSessions.map((session) => (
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
      ) : null}

      {(!list || list === 'schedule') ? (
        <>
          {!list && <HomeListHeading title="Jadwal berjalan dan mendatang" section="schedule" count={sessionsReady ? periodSessions.length : 0} period={period} />}
          {!sessionsReady ? null : matchingSchedule.length === 0 ? (
            sessionSearchPending ? null : (
              <EmptyState
                title={isSearching ? noSearchResults : 'Tidak ada jadwal pada periode ini'}
                message={isSearching ? searchEmptyMessage : 'Pilih periode lain atau tunggu jadwal baru tersinkronisasi.'}
              />
            )
          ) : (list ? matchingSchedule : periodSessions.slice(0, HOME_LIST_LIMIT)).map((session) => (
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
      ) : null}

      {(!list || list === 'history') ? (
        <>
          {!list && <HomeListHeading title="Riwayat kegiatan laboratorium" section="history" count={sessionsReady ? closedSessions.length : 0} period={period} />}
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
      ) : null}

      {(!list || list === 'finance' || list === 'transactions') ? (
        <>
          {!list && <HomeListHeading title="Riwayat keuangan" section="finance" count={financeStatus === 'ready' ? filteredFines.length : 0} period={period} />}
          <FinanceSummaryCard
            period={period}
            fullList={list === 'finance'}
            transactionFineId={list === 'transactions' ? targetId : undefined}
            searchTerms={list ? searchTerms : undefined}
            fines={filteredFinesWithLaboratoryNames}
            paymentTransactions={filteredPaymentTransactions}
            status={financeStatus}
            errorMessage={financeError}
            onRetry={financeStatus === 'error' ? retryFinance : undefined}
          />
        </>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: { backgroundColor: colors.background, padding: spacing.md, gap: spacing.md },
  embeddedContainer: { padding: 0 },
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
