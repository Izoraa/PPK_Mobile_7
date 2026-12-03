import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { HomeListHeading, type HomeListSection } from '@/features/home-lists/HomeListHeading';
import { HOME_LIST_LIMIT, isUpcomingSession, orderBySessionActivity, orderSessions } from '@/features/home-lists/priority';
import { EmptyState } from '@/components/common/EmptyState';
import { useSessionParticipationSummaries } from '@/features/attendance/subscriptions';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, panelStyle } from '@/theme/styles';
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

const PERIODS: { value: DashboardPeriod; label: string }[] = [
  { value: 'day', label: 'Hari Ini' },
  { value: 'week', label: 'Minggu Ini' },
  { value: 'month', label: 'Bulan Ini' },
];

function formatSchedule(value: unknown) {
  const date = timestampToDate(value);
  if (!date) return 'Waktu belum tersedia';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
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
}: {
  embedded?: boolean;
  list?: DashboardList;
  initialPeriod?: DashboardPeriod;
  targetId?: string;
}) {
  const styles = useStyles();
  const colors = usePalette();
  const [period, setPeriod] = useState<DashboardPeriod>(initialPeriod);
  const [now, setNow] = useState(() => new Date());
  const [visibleHistoryCount, setVisibleHistoryCount] = useState(HISTORY_PAGE_SIZE);
  const periodBounds = useMemo(() => getJakartaPeriodBounds(period, now), [period, now]);
  const { snapshot, retry } = useAslabDashboard();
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
  const filteredSessions = getPeriodSessions(orderedSessions, periodBounds);
  const closedSessions = useMemo(
    () => orderedSessions.filter((session) => session.status === 'closed' && inPeriod(session.startsAt, periodBounds)),
    [orderedSessions, periodBounds],
  );
  const visibleClosedSessions = useMemo(
    () => getVisibleHistoryItems(closedSessions, list === 'history' ? visibleHistoryCount : HOME_LIST_LIMIT),
    [closedSessions, list, visibleHistoryCount],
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
      const labId = session.labId || classById.get(session.classId)?.labId;
      if (!labId) continue;
      const items = groups.get(labId) ?? [];
      items.push(session);
      groups.set(labId, items);
    }
    return groups;
  }, [classById, now, orderedSessions]);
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

      {!list ? <View style={styles.kpiGrid}>
        <KpiCard value={labsReady ? activeLabs.length : '—'} label="Laboratorium aktif" hint={labsReady ? 'Data Firestore' : 'Belum tersedia'} />
        <KpiCard value={membershipsReady ? activeStudents : '—'} label="Praktikan aktif" hint={membershipsReady ? 'Keanggotaan aktif' : 'Menunggu akses data'} />
        <KpiCard value={sessionsReady ? currentOpenSessions : '—'} label="Sesi berlangsung" hint={sessionsReady ? 'Status open saat ini' : 'Menunggu akses data'} tone="success" />
        <KpiCard value={sessionsReady ? filteredSessions.length : '—'} label="Jadwal periode" hint={sessionsReady ? `${PERIODS.find((item) => item.value === period)?.label}` : 'Menunggu akses data'} />
      </View> : null}

      {(!list || list === 'laboratories' || list === 'lab-sessions') ? (
        <>
          {!list && <HomeListHeading title="Status setiap laboratorium" section="laboratories" count={labsReady ? activeLabs.length : 0} />}
          {!labsReady ? null : activeLabs.length === 0 ? (
            <EmptyState title="Belum ada laboratorium aktif" message="Laboratorium aktif dari Firestore akan muncul di sini." />
          ) : list === 'lab-sessions' && !activeLabs.some((lab) => lab.id === targetId) ? (
            <EmptyState title="Laboratorium tidak tersedia" />
          ) : (list === 'lab-sessions'
            ? activeLabs.filter((lab) => lab.id === targetId)
            : list ? activeLabs : activeLabs.slice(0, HOME_LIST_LIMIT)
          ).map((lab) => {
            const monitorSessions = scheduledByLab.get(lab.id) ?? [];
            const laboratoryStatus = monitorSessions[0]?.status === 'open' ? 'live' : monitorSessions.length ? 'scheduled' : 'idle';
            const visibleSessions = list === 'lab-sessions' ? monitorSessions : monitorSessions.slice(0, HOME_LIST_LIMIT);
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
                    <Text style={styles.sessionMeta}>{session.room || 'Ruang belum tersedia'} · {formatSchedule(session.startsAt)}</Text>
                  </View>
                )) : <Text style={styles.muted}>Belum ada sesi open atau jadwal mendatang.</Text>}
              </View>
            );
          })}
        </>
      ) : null}

      {(!list || list === 'schedule') ? (
        <>
          {!list && <HomeListHeading title="Jadwal berjalan dan mendatang" section="schedule" count={sessionsReady ? filteredSessions.length : 0} period={period} />}
          {!sessionsReady ? null : filteredSessions.length === 0 ? (
            <EmptyState title="Tidak ada jadwal pada periode ini" message="Pilih periode lain atau tunggu jadwal baru tersinkronisasi." />
          ) : (list ? filteredSessions : filteredSessions.slice(0, HOME_LIST_LIMIT)).map((session) => (
            <View key={session.id} style={styles.scheduleCard}>
              <View style={styles.sessionHeader}><View style={styles.flex}><Text style={styles.sessionTitle}>{session.title || 'Sesi praktikum'}</Text><Text style={styles.courseText}>{classById.get(session.classId)?.course || 'Mata kuliah belum tersedia'}</Text></View><View style={[styles.sessionPill, session.status === 'open' ? styles.openPill : styles.upcomingPill]}><Text style={styles.sessionPillText}>{sessionPillText(session.status)}</Text></View></View>
              <Text style={styles.sessionMeta}>{session.room || 'Ruang belum tersedia'} · {formatSchedule(session.startsAt)} - {formatSchedule(session.endsAt)}</Text>
            </View>
          ))}
        </>
      ) : null}

      {(!list || list === 'history') ? (
        <>
          {!list && <HomeListHeading title="Riwayat kegiatan laboratorium" section="history" count={sessionsReady ? closedSessions.length : 0} period={period} />}
          {!sessionsReady ? null : closedSessions.length === 0 ? (
            <EmptyState title="Belum ada riwayat kegiatan" message="Tidak ada sesi selesai pada periode yang dipilih." />
          ) : visibleClosedSessions.map((session) => {
            const sessionClass = classById.get(session.classId);
            return (
              <View key={session.id} style={styles.historyCard}>
                <View style={styles.sessionHeader}>
                  <View style={styles.flex}>
                    <Text style={styles.sessionTitle}>{session.title || 'Sesi praktikum'}</Text>
                    {sessionClass?.name ? <Text style={styles.courseText}>{sessionClass.name}</Text> : null}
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
          {list === 'history' && sessionsReady && visibleClosedSessions.length < closedSessions.length ? (
            <Pressable
              onPress={() => setVisibleHistoryCount((current) => getNextHistoryVisibleCount(current, closedSessions.length))}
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
