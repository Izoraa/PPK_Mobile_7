import { FlatList, StyleSheet, Text, View } from 'react-native';

import { formatAttendanceTimestamp } from '@/features/attendance/format';
import {
  useSessionAttendance,
  useSessionFines,
  useSessionParticipationSummary,
} from '@/features/attendance/subscriptions';
import { useApp } from '../../state/AppContext';
import { colors, radius, spacing, shadows } from '../../theme';
import type { Attendance } from '../../types';
import { formatDate, formatTime } from '../../utils/format';
import { EmptyState } from '../common/EmptyState';

const fineStatusLabels: Record<string, string> = {
  unpaid: 'Belum dibayar',
  pending: 'Menunggu pembayaran',
  paid: 'Lunas',
  failed: 'Gagal',
};

export interface AttendanceListProps {
  sessionId?: string;
  attendances?: Attendance[];
  emptyTitle?: string;
  emptyMessage?: string;
  hideSummary?: boolean;
  onlySummary?: boolean;
}

export function AttendanceList({
  sessionId,
  attendances,
  emptyTitle = 'Belum ada praktikan yang presensi',
  emptyMessage = 'Daftar kehadiran masih kosong untuk konteks ini.',
  hideSummary = false,
  onlySummary = false,
}: AttendanceListProps) {
  const { currentUser, getAttendancesBySession, getSession, getUserById } = useApp();
  const showSummary = currentUser?.role === 'assistant' && (onlySummary || !hideSummary);
  const remote = useSessionAttendance(attendances || onlySummary ? null : sessionId ?? null);
  const fines = useSessionFines(
    sessionId ?? null,
    Boolean(currentUser?.role === 'assistant' && !attendances && sessionId && !onlySummary),
  );
  const summary = useSessionParticipationSummary(
    sessionId ?? null,
    !attendances && showSummary,
  );

  const summaryCard = showSummary ? (
    <View style={styles.summary}>
      <Text style={styles.summaryTitle}>Ringkasan Kehadiran Sesi</Text>
      {summary.fromCache ? (
        <Text style={styles.summaryMessage}>Menampilkan data tersimpan; belum terverifikasi dari server.</Text>
      ) : null}
      {summary.hasPendingWrites ? (
        <Text style={styles.summaryMessage}>Perubahan sedang disinkronkan ke server…</Text>
      ) : null}
      {summary.status === 'loading' ? (
        <Text style={styles.summaryMessage}>Memuat ringkasan kehadiran…</Text>
      ) : summary.status === 'error' ? (
        <View>
          <Text style={styles.summaryMessage}>Ringkasan sesi belum dapat dimuat.</Text>
          {summary.error?.retryable ? (
            <Text accessibilityRole="button" onPress={summary.retry} style={styles.retryText}>
              Coba lagi
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.summaryGrid}>
          <View style={[styles.summaryTile, styles.tileHadir]}>
            <Text style={[styles.summaryNumber, styles.textHadir]}>{summary.records[0]?.attendanceCount ?? 0}</Text>
            <Text style={[styles.summaryLabel, styles.textHadir]}>Hadir</Text>
          </View>
          <View style={[styles.summaryTile, styles.tilePending]}>
            <Text style={[styles.summaryNumber, styles.textPending]}>{summary.records[0]?.pendingLeaveCount ?? 0}</Text>
            <Text style={[styles.summaryLabel, styles.textPending]}>Izin Menunggu</Text>
          </View>
          <View style={[styles.summaryTile, styles.tileApproved]}>
            <Text style={[styles.summaryNumber, styles.textApproved]}>{summary.records[0]?.approvedLeaveCount ?? 0}</Text>
            <Text style={[styles.summaryLabel, styles.textApproved]}>Izin Disetujui</Text>
          </View>
          <View style={[styles.summaryTile, styles.tileRejected]}>
            <Text style={[styles.summaryNumber, styles.textRejected]}>{summary.records[0]?.rejectedLeaveCount ?? 0}</Text>
            <Text style={[styles.summaryLabel, styles.textRejected]}>Izin Ditolak</Text>
          </View>
        </View>
      )}
    </View>
  ) : null;

  if (onlySummary) return summaryCard;

  if (!attendances && sessionId && remote.status === 'loading') {
    return <EmptyState title="Memuat rekap presensi" message="Mengambil data kehadiran dari server." />;
  }

  if (!attendances && sessionId && remote.status === 'error') {
    return (
      <View style={styles.emptyList}>
        <EmptyState title="Rekap presensi gagal dimuat" message="Periksa koneksi atau hak akses sesi ini." />
        {remote.error?.retryable && (
          <Text accessibilityRole="button" onPress={remote.retry} style={styles.retryText}>
            Coba lagi
          </Text>
        )}
      </View>
    );
  }

  if (!attendances && sessionId) {
    const attendanceRecords = remote.records.filter((record) => record.kind === 'attendance');
    const leaveRecords = remote.records.filter((record) => record.kind === 'leave');
    return (
      <View style={styles.remoteContainer}>
        {summaryCard}
        {remote.fromCache ? (
          <Text style={styles.dataNotice}>Menampilkan daftar tersimpan; belum terverifikasi dari server.</Text>
        ) : null}
        {remote.hasPendingWrites ? <Text style={styles.dataNotice}>Perubahan sedang disinkronkan.</Text> : null}
        {fines.status === 'error' ? (
          <View style={styles.fineNotice}>
            <Text style={styles.dataNotice}>
              {fines.error?.code === 'FORBIDDEN'
                ? 'Status denda tidak dapat diakses untuk sesi ini.'
                : 'Status denda belum dapat dimuat.'}
            </Text>
            {fines.error?.retryable ? (
              <Text accessibilityRole="button" onPress={fines.retry} style={styles.retryText}>Coba lagi</Text>
            ) : null}
          </View>
        ) : null}
        <FlatList
          data={attendanceRecords}
          keyExtractor={(record, index) => `${record.id || record.studentId || index}_${index}`}
          contentContainerStyle={attendanceRecords.length === 0 ? styles.emptyList : styles.list}
          ListEmptyComponent={<EmptyState title={emptyTitle} message={emptyMessage} />}
          ListFooterComponent={leaveRecords.length > 0 ? (
            <View style={styles.leaveSection}>
              <Text style={styles.leaveSectionTitle}>Status izin</Text>
              {leaveRecords.map((leave) => (
                <View key={`${leave.id}_leave`} style={styles.leaveRow}>
                  <Text style={styles.name}>{leave.studentName}</Text>
                  {leave.leaveStatus === 'approved' ? (
                    <>
                      <Text style={styles.excusedAbsence}>Tidak Hadir dengan Izin (Excused Absence)</Text>
                      {leave.absenceType === 'excused_absence' && leave.fineExempt === true ? (
                        <Text style={styles.fineExempt}>Bebas Denda</Text>
                      ) : (
                        <Text style={styles.fineUnavailable}>Pembebasan denda belum tersedia.</Text>
                      )}
                    </>
                  ) : leave.leaveStatus === 'pending' ? (
                    <Text style={styles.pendingLeave}>Izin menunggu persetujuan</Text>
                  ) : (
                    <Text style={styles.rejectedLeave}>Izin ditolak</Text>
                  )}
                </View>
              ))}
            </View>
          ) : undefined}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>✓</Text>
              </View>
              <View style={styles.textContainer}>
                <Text style={styles.name}>{item.studentName}</Text>
                {item.studentNumber ? (
                  <Text style={styles.studentNumber}>NIM {item.studentNumber}</Text>
                ) : null}
                <Text style={styles.time}>
                  Waktu: {formatAttendanceTimestamp(item.checkedInAt ?? item.createdAt ?? '')}
                </Text>
                {item.attendanceStatus === 'on_time' ? (
                  <Text style={[styles.attendanceStatus, styles.onTimeStatus]}>Tepat Waktu</Text>
                ) : item.attendanceStatus === 'late' ? (
                  <Text style={[styles.attendanceStatus, styles.lateStatus]}>
                    Terlambat{typeof item.lateMinutes === 'number' ? ` (+${item.lateMinutes} menit)` : ''}
                  </Text>
                ) : null}
                {item.fineId ? (
                  fines.status === 'ready' ? (
                    (() => {
                      const fine = fines.records.find((record) => record.fineId === item.fineId);
                      return fine ? (
                        <Text style={styles.fineStatus}>Denda: {fineStatusLabels[fine.status || ''] || fine.status}</Text>
                      ) : (
                        <Text style={styles.fineUnavailable}>Denda belum tersedia</Text>
                      );
                    })()
                  ) : fines.status === 'loading' ? (
                    <Text style={styles.fineUnavailable}>Memuat status denda...</Text>
                  ) : (
                    <Text style={styles.fineUnavailable}>Status denda belum dapat dimuat.</Text>
                  )
                ) : null}
              </View>
            </View>
          )}
        />
      </View>
    );
  }

  const records = attendances ?? (sessionId ? getAttendancesBySession(sessionId) : []);

  return (
    <FlatList
      data={records}
      keyExtractor={(attendance, index) => `${attendance.id || attendance.studentId || index}_${index}`}
      contentContainerStyle={records.length === 0 ? styles.emptyList : styles.list}
      ListEmptyComponent={<EmptyState title={emptyTitle} message={emptyMessage} />}
      renderItem={({ item }) => {
        const student = getUserById(item.studentId);
        const session = getSession(item.sessionId);

        return (
          <View style={styles.row}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>✓</Text>
            </View>
            <View style={styles.textContainer}>
              <Text style={styles.name}>{student?.name ?? 'Praktikan tidak ditemukan'}</Text>
              {student?.studentNumber && (
                <Text style={styles.studentNumber}>NIM {student.studentNumber}</Text>
              )}
              <Text style={styles.time}>
                {session ? `${session.course} · ` : ''}
                {session ? `${formatDate(session.date)} · ` : ''}
                {formatTime(item.checkedInAt)}
              </Text>
            </View>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm,
    paddingBottom: spacing.lg,
  },
  emptyList: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingBottom: spacing.lg,
  },
  remoteContainer: { flex: 1 },
  dataNotice: { paddingVertical: spacing.xs, color: colors.textMuted, fontSize: 13 },
  fineNotice: { paddingVertical: spacing.xs },
  summary: {
    gap: spacing.sm,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  summaryTitle: { color: colors.text, fontSize: 16, fontWeight: '700', letterSpacing: -0.2 },
  summaryMessage: { color: colors.textMuted, fontSize: 13 },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  summaryTile: {
    flex: 1,
    minWidth: '45%',
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  tileHadir: { backgroundColor: colors.successBg, borderColor: colors.successBorder },
  tilePending: { backgroundColor: colors.warningBg, borderColor: colors.warningBorder },
  tileApproved: { backgroundColor: colors.primaryLight, borderColor: '#C7D7FE' },
  tileRejected: { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
  summaryNumber: { fontSize: 20, fontWeight: '800' },
  summaryLabel: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  textHadir: { color: colors.successText },
  textPending: { color: colors.warningText },
  textApproved: { color: colors.primary },
  textRejected: { color: colors.dangerText },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.successBg,
    borderWidth: 1,
    borderColor: colors.successBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.successText,
    fontSize: 16,
    fontWeight: '700',
  },
  textContainer: {
    flex: 1,
    gap: 2,
  },
  name: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  studentNumber: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  time: {
    color: colors.textMuted,
    fontSize: 12,
  },
  attendanceStatus: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  onTimeStatus: { color: colors.successText },
  lateStatus: { color: colors.warningText },
  fineStatus: { color: colors.text, fontSize: 12, fontWeight: '600', marginTop: 2 },
  fineUnavailable: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  leaveSection: { marginTop: spacing.md, gap: spacing.xs },
  leaveSectionTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  leaveRow: { padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.neutralBg, borderWidth: 1, borderColor: colors.border, gap: 2 },
  excusedAbsence: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  fineExempt: { color: colors.successText, fontSize: 12, fontWeight: '700' },
  pendingLeave: { color: colors.warningText, fontSize: 12, fontWeight: '700' },
  rejectedLeave: { color: colors.dangerText, fontSize: 12, fontWeight: '700' },
  retryText: {
    alignSelf: 'center',
    color: colors.primary,
    fontSize: 14,
    fontWeight: '600',
    marginTop: spacing.sm,
  },
});
