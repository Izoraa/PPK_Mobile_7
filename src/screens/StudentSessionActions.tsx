import { router } from 'expo-router';

import { ActionButton } from '@/components/common/ActionButton';
import { useAttendanceState } from '@/features/attendance/hooks';
import { LeaveRequestPanel, SessionLeaveHistory } from '@/features/leave/components/LeaveRequestPanel';
import { spacing } from '@/theme';

type Props = {
  sessionId: string;
  sessionTitle: string;
  sessionIsLive: boolean;
};

export function StudentSessionActions({ sessionId, sessionTitle, sessionIsLive }: Props) {
  const attendanceState = useAttendanceState(sessionId);

  return (
    <>
      <ActionButton
        label="Buka Presensi QR"
        style={{ marginBottom: spacing.sm }}
        onPress={() => router.push({ pathname: '/(student)/attendance/[sessionId]', params: { sessionId } })}
      />

      <LeaveRequestPanel
        sessionId={sessionId}
        sessionTitle={sessionTitle}
        sessionIsLive={sessionIsLive}
        attendanceState={attendanceState}
      />
      <SessionLeaveHistory sessionId={sessionId} />
    </>
  );
}

