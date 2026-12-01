import { router } from 'expo-router';
import { View } from 'react-native';

import { ActionButton } from '@/components/common/ActionButton';
import { useAttendanceState } from '@/features/attendance/hooks';
import { LeaveRequestPanel, SessionLeaveHistory } from '@/features/leave/components/LeaveRequestPanel';
import { spacing } from '@/theme';
import { createThemedStyles } from '@/theme/styles';

type Props = {
  sessionId: string;
  sessionTitle: string;
  sessionIsLive: boolean;
};

export function StudentSessionActions({ sessionId, sessionTitle, sessionIsLive }: Props) {
  const styles = useStyles();
  const attendanceState = useAttendanceState(sessionId);

  return (
    <>
      <View style={styles.qrAction}>
        <ActionButton
          label="Buka Presensi QR"
          variant="secondary"
          style={styles.qrButton}
          onPress={() => router.push({ pathname: '/(student)/attendance/[sessionId]', params: { sessionId } })}
        />
      </View>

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

const useStyles = createThemedStyles((colors) => ({
  qrAction: { paddingVertical: spacing.md },
  qrButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.accentLight,
    borderColor: colors.accent,
  },
}));
