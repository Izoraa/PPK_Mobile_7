import { getHistoricalClassLabel } from '@/features/practicum/historicalClass';
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins';
import { useFonts } from 'expo-font';
import { Link, useLocalSearchParams } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AsyncState } from '@/components/common/AsyncState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { getFirebaseFirestore } from '@/lib/firebase/client';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, contentColumn, topBarStyle, panelStyle } from '@/theme/styles';

import { AiSupportNotice } from '../components/AiSupportNotice';
import { ClassificationRetryButton } from '../components/ClassificationRetryButton';
import { subscribeMyLeave } from '../leaveSubscriptions';
import type { LeaveListenerError, LeaveRequestRecord } from '../types';

import { AiSentimentBadge } from '../components/AiSentimentBadge';
import { analyzeLocalSentiment } from '../sentiment/localSentiment';
import { APP_TIME_ZONE } from '@/utils/timeZone';

type ViewState = {
  status: 'loading' | 'ready' | 'error';
  data: LeaveRequestRecord | null;
  fromCache: boolean;
  hasPendingWrites: boolean;
  error: LeaveListenerError | null;
};

const initialState: ViewState = {
  status: 'loading',
  data: null,
  fromCache: false,
  hasPendingWrites: false,
  error: null,
};

type SessionContext = { className: string; course: string; sessionTitle: string; startsAt: Date | null };
const emptyContext: SessionContext = {
  className: 'Informasi kelas tidak tersedia',
  course: 'Informasi praktikum tidak tersedia',
  sessionTitle: 'Informasi sesi tidak tersedia',
  startsAt: null,
};

function aiLabel(status: LeaveRequestRecord['ai']['status']): string {
  switch (status) {
    case 'pending': return 'Menunggu klasifikasi AI';
    case 'processing': return 'Klasifikasi AI sedang diproses…';
    case 'succeeded': return 'Klasifikasi AI berhasil tersedia';
    case 'failed': return 'Klasifikasi AI belum tersedia. Asisten tetap dapat memeriksa.';
  }
}

function formatTimestamp(timestamp: LeaveRequestRecord['reviewedAt']): string | null {
  return timestamp
    ? timestamp.toDate().toLocaleString('id-ID', { timeZone: APP_TIME_ZONE, dateStyle: 'medium', timeStyle: 'short' })
    : null;
}

export default function LeaveDetailScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const id = typeof sessionId === 'string' ? sessionId : undefined;
  return <LeaveDetail key={id} sessionId={id} />;
}

function LeaveDetail({ sessionId }: { sessionId?: string }) {
  const styles = useStyles();
  const [fontsLoaded] = useFonts({ Poppins_600SemiBold });
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ViewState>(sessionId === undefined
    ? { ...initialState, status: 'error', error: { code: 'NOT_FOUND', retryable: false } }
    : initialState);
  const [sessionContext, setSessionContext] = useState<SessionContext>(emptyContext);

  useEffect(() => {
    if (sessionId === undefined) return;

    return subscribeMyLeave(
      sessionId,
      (snapshot) => setState({
        status: 'ready',
        data: snapshot.data,
        fromCache: snapshot.fromCache,
        hasPendingWrites: snapshot.hasPendingWrites,
        error: null,
      }),
      (error) => setState((previous) => ({ ...previous, status: 'error', error })),
    );
  }, [sessionId, attempt]);

  useEffect(() => {
    let active = true;
    const request = state.data;
    if (!request) return () => { active = false; };

    void Promise.all([
      getDoc(doc(getFirebaseFirestore(), 'sessions', request.sessionId)),
      getDoc(doc(getFirebaseFirestore(), 'classes', request.classId))
        .then((snapshot) => snapshot.data())
        .catch(() => getHistoricalClassLabel(request.sessionId).catch(() => null)),
    ]).then(([sessionSnapshot, course]) => {
      if (!active) return;
      const session = sessionSnapshot.data();
      setSessionContext({
        className: typeof course?.name === 'string' ? course.name : emptyContext.className,
        course: typeof course?.course === 'string' ? course.course : emptyContext.course,
        sessionTitle: typeof session?.title === 'string' ? session.title : emptyContext.sessionTitle,
        startsAt: session?.startsAt && typeof session.startsAt.toDate === 'function'
          ? session.startsAt.toDate()
          : null,
      });
    }).catch(() => {
      if (active) setSessionContext(emptyContext);
    });

    return () => { active = false; };
  }, [state.data]);

  const displayStatus = state.status === 'ready' && state.data === null
    ? 'empty'
    : state.status;
  const request = state.data;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Link
          href={typeof sessionId === 'string'
            ? { pathname: '/(student)/sessions/[sessionId]', params: { sessionId } }
            : '/'}
          asChild
        >
          <Pressable accessibilityRole="button" accessibilityLabel="Kembali ke sesi" style={styles.backButton}>
            <Text style={styles.backText}>←</Text>
          </Pressable>
        </Link>
        <Text accessibilityRole="header" style={[styles.title, fontsLoaded && styles.poppins]}>Detail Pengajuan Izin</Text>
        <View style={styles.headerSpacer} />
      </View>

      <AsyncState
        status={displayStatus}
        error={state.error}
        fromCache={state.fromCache}
        hasPendingWrites={state.hasPendingWrites}
        onRetry={() => {
          setState(initialState);
          setAttempt((value) => value + 1);
        }}
        emptyTitle="Pengajuan Izin Tidak Ditemukan"
        emptyMessage="Data izin ini tidak tersedia di akun Anda."
      >
        {request ? (
          <ScrollView contentContainerStyle={styles.content}>
            {/* Status & Praktikum Card */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.sectionHeading}>Sesi Praktikum</Text>
                <StatusBadge status={request.status} />
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Judul Sesi:</Text>
                <Text style={styles.infoValue}>{sessionContext.sessionTitle}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Kelas:</Text>
                <Text style={styles.infoValue}>{sessionContext.className}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Mata Praktikum:</Text>
                <Text style={styles.infoValue}>{sessionContext.course}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Waktu Mulai:</Text>
                <Text style={styles.infoValue}>{sessionContext.startsAt?.toLocaleString('id-ID', { timeZone: APP_TIME_ZONE }) ?? 'Tanggal tidak tersedia'}</Text>
              </View>

              {request.status === 'approved' ? (
                <View style={styles.excusedBox}>
                  <Text style={styles.excusedTitle}>
                    Status Kehadiran: Tidak Hadir dengan Izin (Excused Absence)
                  </Text>
                  <Text style={styles.excusedDesc}>
                    Pengajuan izin disetujui. Anda dibebaskan dari denda keterlambatan pada sesi ini, dan status kehadiran tetap tercatat sebagai izin (bukan hadir).
                  </Text>
                </View>
              ) : null}
            </View>


            {/* Informasi Izin */}
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>Alasan Izin</Text>
              <View style={styles.reasonBox}>
                <Text style={styles.reasonText}>{request.reason}</Text>
              </View>

              {request.reviewNote ? (
                <View style={styles.reviewNoteBox}>
                  <Text style={styles.reviewNoteLabel}>Catatan Pemeriksa:</Text>
                  <Text style={styles.reviewNoteText}>{request.reviewNote}</Text>
                  {formatTimestamp(request.reviewedAt) ? (
                    <Text style={styles.muted}>Diperiksa pada {formatTimestamp(request.reviewedAt)}</Text>
                  ) : null}
                </View>
              ) : null}
            </View>

            {/* Informasi AI */}
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>Dukungan AI</Text>
              <View style={styles.aiStatusBadge}>
                <Text style={styles.aiStatusText}>{aiLabel(request.ai.status)}</Text>
              </View>

              {request.ai.status === 'succeeded' && request.ai.category ? (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Kategori Terdeteksi:</Text>
                  <Text style={[styles.infoValue, styles.categoryText]}>{request.ai.category}</Text>
                </View>
              ) : null}

              <View style={styles.sentimentRow}>
                <AiSentimentBadge
                  sentiment={request.ai.sentiment ?? analyzeLocalSentiment(request.reason).sentiment}
                  score={request.ai.sentiment ? request.ai.sentimentScore : null}
                  sourceLabel={request.ai.sentiment ? 'AI Sentimen' : 'Model Lokal'}
                />
              </View>

              {request.ai.sentimentSummary ? (
                <Text style={styles.muted}>{request.ai.sentimentSummary}</Text>
              ) : null}

              {request.ai.status !== 'succeeded' ? (
                <Text style={styles.muted}>
                  Pengajuan tetap tersimpan dan asisten tetap dapat memeriksa permohonan izin ini.
                </Text>
              ) : null}

              {request.status === 'pending' && !state.fromCache && !state.hasPendingWrites ? (
                <ClassificationRetryButton
                  key={`${request.sessionId}:${request.studentId}`}
                  sessionId={request.sessionId}
                  studentId={request.studentId}
                  ai={request.ai}
                />
              ) : null}
              <AiSupportNotice />
            </View>
          </ScrollView>
        ) : null}
      </AsyncState>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { ...topBarStyle(colors), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  content: { ...contentColumn, padding: spacing.md, gap: spacing.md },
  title: { ...typography.sectionTitle, flex: 1, textAlign: 'center', color: colors.text },
  poppins: { fontFamily: 'Poppins_600SemiBold' },
  backButton: { width: dimensions.touchTarget, minHeight: dimensions.touchTarget, alignItems: 'center', justifyContent: 'center' },
  backText: { color: colors.text, fontSize: 24, fontWeight: '600' },
  headerSpacer: { width: dimensions.touchTarget },
  card: { ...panelStyle(colors), gap: spacing.sm },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  sectionHeading: { ...typography.sectionTitle, color: colors.text },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  infoLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '500' },
  infoValue: { color: colors.text, fontSize: 14, fontWeight: '600', maxWidth: '65%', textAlign: 'right' },
  reasonBox: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.neutralBg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reasonText: { color: colors.text, fontSize: 14, lineHeight: 22 },
  reviewNoteBox: {
    marginTop: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    gap: 4,
  },
  reviewNoteLabel: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  reviewNoteText: { color: colors.text, fontSize: 13, lineHeight: 20 },
  aiStatusBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  aiStatusText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  categoryText: { color: colors.primary, fontWeight: '700' },
  muted: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  excusedBox: {
    marginTop: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.successBg,
    borderWidth: 1,
    borderColor: colors.successBorder,
    gap: 4,
  },
  excusedTitle: {
    color: colors.successText,
    fontSize: 13,
    fontWeight: '700',
  },
  excusedDesc: {
    color: colors.text,
    fontSize: 12,
    lineHeight: 18,
  },
  sentimentRow: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
}));
