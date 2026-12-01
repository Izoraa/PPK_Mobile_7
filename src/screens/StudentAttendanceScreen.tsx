import { Link, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AsyncState } from '@/components/common/AsyncState';
import { AttendanceQrScan } from '@/features/attendance/components/AttendanceQrScan';
import { formatAttendanceTimestamp } from '@/features/attendance/format';
import { useMyConfirmedSessionAttendance } from '@/features/attendance/subscriptions';
import { subscribeSession, type SessionDoc } from '@/features/practicum';
import { radius, spacing, dimensions } from '@/theme';
import { createThemedStyles } from '@/theme/styles';
import type { AppErrorCode } from '@/types';

type LoadError = { code: AppErrorCode; retryable: boolean };

function mapSessionError(error: Error): LoadError {
  const code = 'code' in error ? error.code : null;
  switch (code) {
    case 'permission-denied':
      return { code: 'FORBIDDEN', retryable: false };
    case 'unauthenticated':
      return { code: 'UNAUTHENTICATED', retryable: false };
    case 'deadline-exceeded':
    case 'unavailable':
      return { code: 'NETWORK_ERROR', retryable: true };
    default:
      return { code: 'SERVICE_UNAVAILABLE', retryable: true };
  }
}

function StudentAttendanceSession({ sessionId }: { sessionId: string }) {
  const attendance = useMyConfirmedSessionAttendance(sessionId);
  const [session, setSession] = useState<SessionDoc | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<LoadError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [metadata, setMetadata] = useState({ fromCache: false, hasPendingWrites: false });

  useEffect(() => subscribeSession(
    sessionId,
    (value) => {
      setSession(value);
      setStatus('ready');
      setError(null);
    },
    (listenerError) => {
      setError(mapSessionError(listenerError));
      setStatus('error');
    },
    setMetadata,
  ), [sessionId, attempt]);

  const confirmedMessage = attendance.status === 'ready' && attendance.checkedInAt
    ? `Presensi Anda berhasil tercatat pada ${formatAttendanceTimestamp(attendance.checkedInAt)}.`
    : undefined;
  let unavailableMessage: string | undefined;
  if (session?.isArchived) {
    unavailableMessage = 'Sesi praktikum ini sudah diarsipkan.';
  } else if (session?.status !== 'open') {
    unavailableMessage = 'Presensi untuk sesi ini belum dibuka atau sudah ditutup.';
  } else if (metadata.fromCache || metadata.hasPendingWrites) {
    unavailableMessage = 'Sesi perlu disinkronkan dengan server sebelum membuka kamera.';
  }

  return (
    <AsyncState
      status={status === 'ready' && !session ? 'empty' : status}
      error={error}
      fromCache={metadata.fromCache}
      hasPendingWrites={metadata.hasPendingWrites}
      onRetry={() => {
        setStatus('loading');
        setAttempt((value) => value + 1);
      }}
      emptyTitle="Sesi Tidak Ditemukan"
      emptyMessage="Kembali ke jadwal untuk memilih sesi praktikum yang tersedia."
    >
      <AttendanceQrScan
        sessionId={sessionId}
        sessionTitle={session?.title}
        confirmedMessage={confirmedMessage}
        unavailableMessage={unavailableMessage}
      />
    </AsyncState>
  );
}

export default function StudentAttendanceScreen() {
  const styles = useStyles();
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const id = typeof sessionId === 'string' && sessionId && !sessionId.includes('/') ? sessionId : null;

  return (
    <SafeAreaView style={styles.screen}>
      <Link
        href={id ? { pathname: '/(student)/sessions/[sessionId]', params: { sessionId: id } } : '/'}
        dismissTo
        asChild
      >
        <Pressable accessibilityRole="button" style={styles.backButton}>
          <Text style={styles.backLabel}>← {id ? 'Kembali ke detail sesi' : 'Kembali ke jadwal'}</Text>
        </Pressable>
      </Link>
      {id ? (
        <StudentAttendanceSession key={id} sessionId={id} />
      ) : (
        <AsyncState status="empty" emptyTitle="Sesi tidak ditemukan" />
      )}
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: dimensions.touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    marginHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  backLabel: { color: colors.text, fontSize: 13, fontWeight: '600' },
}));
