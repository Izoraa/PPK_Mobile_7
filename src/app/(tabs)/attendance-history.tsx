import { TabSnackbarLayout } from '@/components/common/Snackbar';
import { useFonts } from 'expo-font';
import { Redirect } from 'expo-router';
import { Inter_400Regular, Inter_500Medium } from '@expo-google-fonts/inter';
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AsyncState } from '@/components/common/AsyncState';
import { TabBarDivider } from '@/components/TabBarDivider';
import { formatAttendanceTimestamp } from '@/features/attendance/format';
import {
  useAttendanceClassNames,
  useAttendanceSessionMetadata,
  useMyAttendanceHistory,
} from '@/features/attendance/subscriptions';
import { subscribeClasses, type ClassDoc } from '@/features/practicum';
import { useApp } from '@/state/AppContext';
import { spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, contentColumn, panelStyle, topBarStyle } from '@/theme/styles';
import { StatusBadge } from '@/components/common/StatusBadge';

export default function AttendanceHistoryScreen() {
  const { currentUser } = useApp();
  if (currentUser?.role !== 'student') return <Redirect href="/" />;
  return (
    <TabSnackbarLayout>
      <StudentAttendanceHistory key={currentUser.id} studentId={currentUser.id} />
    </TabSnackbarLayout>
  );
}

function StudentAttendanceHistory({ studentId }: { studentId: string }) {
  const styles = useStyles();
  const [fontsLoaded] = useFonts({ Poppins_600SemiBold, Inter_400Regular, Inter_500Medium });
  const [studentClasses, setStudentClasses] = useState<ClassDoc[]>([]);
  const historyState = useMyAttendanceHistory(studentId);
  const sessionIds = useMemo(
    () => historyState.records.map((record) => record.sessionId),
    [historyState.records],
  );
  const classIds = useMemo(
    () => historyState.records.map((record) => record.classId).filter(Boolean),
    [historyState.records],
  );
  const sessionMetadata = useAttendanceSessionMetadata(sessionIds);
  const directClassNames = useAttendanceClassNames(classIds);

  useEffect(() => {
    const unsubscribe = subscribeClasses({ studentId, includeArchived: true }, (classes) => {
      setStudentClasses(classes);
    });
    return () => {
      unsubscribe();
    };
  }, [studentId]);

  const classMap = useMemo(() => {
    return new Map<string, ClassDoc>(studentClasses.map((c) => [c.id, c]));
  }, [studentClasses]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.topBar}>
        <Text accessibilityRole="header" style={[styles.topBarTitle, fontsLoaded && styles.poppins]}>
          Riwayat presensi
        </Text>
      </View>
      <View style={styles.content}>
        <AsyncState
          status={historyState.status === 'ready' && historyState.records.length === 0
            && !historyState.hasMore && !historyState.loadingMore ? 'empty' : historyState.status}
          error={historyState.error}
          fromCache={historyState.fromCache}
          hasPendingWrites={historyState.hasPendingWrites}
          onRetry={historyState.retry}
          emptyTitle="Belum ada riwayat presensi"
          emptyMessage="Presensi yang sudah tercatat akan muncul di sini."
        >
          <FlatList
            data={historyState.records}
            keyExtractor={(attendance) => attendance.sessionId}
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            ListFooterComponent={historyState.hasMore || historyState.loadingMore ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: historyState.loadingMore, busy: historyState.loadingMore }}
                disabled={historyState.loadingMore}
                onPress={historyState.loadMore}
                style={styles.loadMore}
              >
                <Text style={styles.loadMoreText}>
                  {historyState.loadingMore ? 'Memuat riwayat…' : 'Muat riwayat lainnya'}
                </Text>
              </Pressable>
            ) : undefined}
            renderItem={({ item }) => {
              const metadata = sessionMetadata[item.sessionId];
              const attendanceTime = formatAttendanceTimestamp(item.checkedInAt ?? item.createdAt ?? '');
              const matchedClass = classMap.get(item.classId);
              const className =
                matchedClass?.name ||
                matchedClass?.course ||
                directClassNames[item.classId] ||
                metadata?.className ||
                (studentClasses.length === 1 ? studentClasses[0]?.name : null) ||
                'Kelas Praktikum';

              return (
                <View style={styles.attendanceCard}>
                  <View style={styles.cardTopRow}>
                    <View style={styles.cardHeading}>
                      <Text style={[styles.cardTitle, fontsLoaded && styles.poppins]}>{className}</Text>
                      <Text style={[styles.cardSubtitle, fontsLoaded && styles.inter]}>
                        {metadata?.title ?? `Sesi ${item.sessionId}`}
                        {metadata?.room ? `  ·  Ruang ${metadata.room}` : ''}
                      </Text>
                    </View>
                    <StatusBadge status="present" size="sm" />
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.timeRow}>
                    <View style={styles.timeCopy}>
                      <Text style={[styles.timeLabel, fontsLoaded && styles.interMedium]}>Waktu presensi</Text>
                      <Text style={[styles.timeValue, fontsLoaded && styles.inter]}>{attendanceTime}</Text>
                    </View>
                  </View>

                </View>
              );
            }}
          />
        </AsyncState>
      </View>
      <TabBarDivider />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  topBar: { ...topBarStyle(colors), alignItems: 'center' },
  topBarTitle: { ...typography.sectionTitle, textAlign: 'center', color: colors.text },
  content: { ...contentColumn, flex: 1, padding: spacing.md, paddingBottom: 0 },
  poppins: { fontFamily: 'Poppins_600SemiBold' },
  inter: { fontFamily: 'Inter_400Regular' },
  interMedium: { fontFamily: 'Inter_500Medium' },
  listContent: { paddingBottom: spacing.xl },
  separator: { height: spacing.md },
  loadMore: { alignItems: 'center', justifyContent: 'center', minHeight: dimensions.touchTarget, marginTop: spacing.md },
  loadMoreText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  attendanceCard: { ...panelStyle(colors), gap: spacing.md },
  cardTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  cardHeading: { flex: 1, gap: spacing.xs },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  cardSubtitle: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  divider: { height: 1, backgroundColor: colors.border },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  timeCopy: { flex: 1, gap: 3 },
  timeLabel: { color: colors.textMuted, fontSize: 12 },
  timeValue: { color: colors.text, fontSize: 14 },
}));
