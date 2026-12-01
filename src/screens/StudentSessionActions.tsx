import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useAttendanceState } from '@/features/attendance/hooks';
import { LeaveRequestPanel, SessionLeaveHistory } from '@/features/leave/components/LeaveRequestPanel';
import { colors, radius, spacing } from '@/theme';

type Props = {
  sessionId: string;
  sessionTitle: string;
  sessionIsLive: boolean;
};

export function StudentSessionActions({ sessionId, sessionTitle, sessionIsLive }: Props) {
  const attendanceState = useAttendanceState(sessionId);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [styles.attendanceButton, pressed && styles.pressed]}
        onPress={() => router.push({ pathname: '/(student)/attendance/[sessionId]', params: { sessionId } })}
      >
        <Text style={styles.attendanceLabel}>Buka Presensi QR</Text>
      </Pressable>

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

const styles = StyleSheet.create({
  attendanceButton: {
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    elevation: 2,
    shadowColor: colors.primary,
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  pressed: {
    opacity: 0.85,
  },
  attendanceLabel: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
