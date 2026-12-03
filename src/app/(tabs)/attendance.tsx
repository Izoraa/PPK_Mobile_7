import { TabSnackbarLayout } from '@/components/common/Snackbar';
import { useMemo, useState } from 'react';
import { Redirect, type Href } from 'expo-router';
import {
  FlatList,
  Modal,
  Pressable,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AttendanceList } from '@/components/session/AttendanceList';
import { useSessionParticipationSummaries } from '@/features/attendance/subscriptions';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useApp } from '@/state/AppContext';
import { spacing, typography, dimensions, radius } from '@/theme';
import { createThemedStyles, contentColumn, panelStyle, topBarStyle } from '@/theme/styles';
import type { Session } from '@/types';
import { formatDate } from '@/utils/format';
import { getErrorMessage } from '@/utils/errors';

const STATUS_LABELS: Record<Session['status'], string> = {
  not_open: 'Belum dibuka',
  open: 'Sedang berlangsung',
  closed: 'Selesai',
};

export default function AttendanceRoute() {
  return (
    <TabSnackbarLayout>
      <AttendanceScreen />
    </TabSnackbarLayout>
  );
}

function AttendanceScreen() {
  const styles = useStyles();
  const { currentUser, sessions } = useApp();
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const sessionIds = useMemo(() => sessions.map((session) => session.id), [sessions]);
  const summaryState = useSessionParticipationSummaries(
    sessionIds,
    currentUser?.role === 'assistant',
  );

  if (currentUser?.role === 'student') return <Redirect href={"/quick-scan" as Href} />;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <View style={styles.header}>
          <ThemedText style={styles.appName}>LabCheckIn</ThemedText>
        </View>
        {currentUser?.role === 'assistant' && summaryState.fromCache ? (
          <ThemedText themeColor="textSecondary" style={styles.dataNotice}>
            Menampilkan ringkasan tersimpan. Data ini belum terverifikasi dari server.
          </ThemedText>
        ) : null}
        {currentUser?.role === 'assistant' && summaryState.hasPendingWrites ? (
          <ThemedText themeColor="textSecondary" style={styles.dataNotice}>
            Perubahan ringkasan sedang disinkronkan.
          </ThemedText>
        ) : null}
        {currentUser?.role === 'assistant' && summaryState.status === 'error' ? (
          <View style={styles.errorNotice}>
            <ThemedText themeColor="textSecondary">
              {getErrorMessage(Object.values(summaryState.errors)[0]?.code ?? 'SERVICE_UNAVAILABLE')}
            </ThemedText>
            <ThemedText type="link" onPress={summaryState.retry}>Coba lagi</ThemedText>
          </View>
        ) : null}
        <FlatList
          data={sessions}
          keyExtractor={(session, index) => `${session.id}_${index}`}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={styles.headerContent}>
              <ThemedText accessibilityRole="header" type="title" style={styles.pageTitle}>
                Rekap Presensi
              </ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.pageDescription}>
                Pilih sesi untuk melihat mahasiswa yang sudah hadir.
              </ThemedText>
            </View>
          }
          renderItem={({ item }) => {
            return (
              <Pressable
                accessibilityRole="button"
                onPress={() => setSelectedSession(item)}
                style={({ pressed }) => [styles.sessionCard, pressed && styles.pressed]}>
                <View style={styles.cardHeader}>
                  <View style={styles.cardHeading}>
                    <ThemedText type="subtitle" style={styles.cardText}>
                      {item.room}
                    </ThemedText>
                    <ThemedText type="smallBold" style={styles.cardText}>
                      {item.course}
                    </ThemedText>
                  </View>
                  <View style={styles.countBadge}>
                    <ThemedText type="smallBold" style={styles.countText}>
                      {currentUser?.role === 'assistant'
                        ? `Hadir: ${summaryState.summaries[item.id]?.attendanceCount ?? '—'}`
                        : 'Live'}
                    </ThemedText>
                    <ThemedText type="small" style={styles.countLabel}>
                      {currentUser?.role === 'assistant'
                        ? (summaryState.errors[item.id] ? 'Tidak tersedia' : 'Live · Firestore')
                        : 'Firestore'}
                    </ThemedText>
                  </View>
                </View>
                <ThemedText themeColor="textSecondary" style={styles.sessionInfo}>
                  {formatDate(item.date)} · {item.startTime}–{item.endTime}
                </ThemedText>
                <ThemedText themeColor="textSecondary" type="small" style={styles.cardSecondaryText}>
                  {STATUS_LABELS[item.status]} · Ketuk untuk melihat daftar mahasiswa
                </ThemedText>
              </Pressable>
            );
          }}
        />
      </SafeAreaView>

      <Modal
        visible={selectedSession !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedSession(null)}>
        <SafeAreaView style={styles.modalBackdrop}>
          <View accessibilityViewIsModal style={styles.bottomSheet}>
            {selectedSession && (
              <>
                <View style={styles.sheetHeader}>
                  <View style={styles.sheetHeading}>
                    <ThemedText style={styles.sheetRoom}>{selectedSession.room}</ThemedText>
                    <ThemedText style={styles.sheetCourse}>{selectedSession.course}</ThemedText>
                    <ThemedText style={styles.sheetDetails}>
                      {formatDate(selectedSession.date)} · {selectedSession.startTime}–{selectedSession.endTime}
                    </ThemedText>
                  </View>
                  <Pressable
                    accessibilityLabel="Tutup detail presensi"
                    accessibilityRole="button"
                    onPress={() => setSelectedSession(null)}
                    style={styles.closeButton}>
                    <ThemedText style={styles.closeButtonText}>×</ThemedText>
                  </Pressable>
                </View>
                <View style={styles.sheetContent}>
                  <ThemedText accessibilityRole="header" type="subtitle" style={styles.sheetListTitle}>
                    Mahasiswa yang hadir
                  </ThemedText>
                  <AttendanceList
                    sessionId={selectedSession.id}
                    emptyTitle="Belum ada mahasiswa yang presensi"
                    emptyMessage="Belum ada kehadiran yang tercatat pada sesi ini."
                  />
                </View>
              </>
            )}
          </View>
        </SafeAreaView>
      </Modal>
    </ThemedView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  safeArea: {
    flex: 1,
  },
  listContent: {
    ...contentColumn,
    gap: spacing.md,
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  headerContent: {
    paddingTop: spacing.md,
    marginBottom: spacing.sm,
  },
  header: { ...topBarStyle(colors), paddingHorizontal: spacing.md },
  dataNotice: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  errorNotice: { gap: spacing.xs, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  appName: { ...typography.control, color: colors.text },
  pageTitle: { ...typography.screenTitle, marginBottom: spacing.xs },
  pageDescription: {
    marginTop: spacing.xs,
  },
  sessionCard: { ...panelStyle(colors), gap: spacing.sm },
  pressed: {
    opacity: 0.75,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  cardHeading: {
    flex: 1,
    gap: spacing.xs,
  },
  cardText: {
    color: colors.text,
  },
  countBadge: {
    minWidth: 64,
    alignItems: 'center',
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    backgroundColor: colors.successBg,
  },
  countText: {
    color: colors.successText,
    fontSize: 18,
  },
  countLabel: {
    color: colors.successText,
  },
  sessionInfo: {
    color: colors.textMuted,
    fontSize: 15,
  },
  cardSecondaryText: {
    color: colors.textMuted,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.scrim,
  },
  bottomSheet: {
    ...contentColumn,
    height: '82%',
    overflow: 'hidden',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: colors.background,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sheetHeading: {
    flex: 1,
    gap: spacing.xs,
  },
  sheetRoom: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '700',
  },
  sheetCourse: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '600',
  },
  sheetDetails: {
    color: colors.textMuted,
    fontSize: 14,
  },
  closeButton: {
    width: dimensions.touchTarget,
    minHeight: dimensions.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonText: {
    color: colors.text,
    fontSize: 34,
    fontWeight: '300',
    lineHeight: 36,
  },
  sheetContent: {
    flex: 1,
    padding: spacing.md,
  },
  sheetListTitle: {
    ...typography.sectionTitle,
    color: colors.text,
    marginBottom: spacing.sm,
  },
}));
