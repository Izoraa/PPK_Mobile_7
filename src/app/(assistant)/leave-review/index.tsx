import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  FlatList,
  Pressable,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AsyncState } from '@/components/common/AsyncState';
import { LeaveReviewCard } from '@/features/leave-review/components/LeaveReviewCard';
import { LeaveReviewDetail } from '@/features/leave-review/components/LeaveReviewDetail';
import {
  useLeaveReviewMetadata,
  usePendingLeaveReviews,
} from '@/features/leave-review/hooks';
import type { LeaveReviewRecord } from '@/features/leave-review/types';
import { spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, contentColumn } from '@/theme/styles';
import { useApp } from '@/state/AppContext';

export default function LeaveReviewQueueScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { currentUser } = useApp();
  const isAssistant = currentUser?.role === 'assistant';
  const queue = usePendingLeaveReviews(isAssistant ? currentUser.id : null);
  const metadata = useLeaveReviewMetadata(queue.records);
  const [selected, setSelected] = useState<LeaveReviewRecord | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedRecord = selected && queue.status === 'ready'
    ? queue.records.find((record) =>
      record.sessionId === selected.sessionId && record.studentId === selected.studentId) ?? null
    : null;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  if (!isAssistant) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>Akses dibatasi</Text>
          <Text style={styles.subtitle}>Review izin hanya tersedia untuk Asprak.</Text>
          <Pressable onPress={handleBack} accessibilityRole="button" style={styles.backButton}>
            <Text style={styles.backArrow}>Kembali</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
          hitSlop={10}
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.backArrow}>←</Text>
        </Pressable>

        <Text accessibilityRole="header" style={styles.title}>
          Review pengajuan izin
        </Text>
        <Text style={styles.subtitle}>
          Antrean pending yang perlu diputuskan secara manual.
        </Text>

        {notice ? (
          <Text accessibilityRole="alert" style={styles.notice}>
            {notice}
          </Text>
        ) : null}
      </View>

      <AsyncState
        status={
          queue.status === 'ready' && queue.records.length === 0
            ? 'empty'
            : queue.status
        }
        error={queue.error}
        fromCache={queue.fromCache}
        hasPendingWrites={queue.hasPendingWrites}
        onRetry={queue.retry}
        emptyTitle="Tidak ada pengajuan pending"
        emptyMessage="Antrean izin yang perlu direview akan muncul di sini."
      >
        <FlatList
          data={queue.records}
          keyExtractor={(record, index) => `${record.sessionId}_${record.studentId}_${index}`}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => {
            const key = item.sessionId + ':' + item.classId;

            return (
              <LeaveReviewCard
                record={item}
                metadata={metadata[key]}
                onPress={() => {
                  setNotice(null);
                  setSelected(item);
                }}
              />
            );
          }}
        />
      </AsyncState>

      <LeaveReviewDetail
        record={selectedRecord}
        metadata={
          selectedRecord
            ? metadata[selectedRecord.sessionId + ':' + selectedRecord.classId]
            : undefined
        }
        onClose={() => setSelected(null)}
        onError={(message) => {
          setNotice(message);
          setSelected(null);
        }}
        onSuccess={(message) => {
          setNotice(message);
          setSelected(null);
        }}
      />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  list: {
    ...contentColumn,
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  header: {
    ...contentColumn,
    gap: spacing.sm,
    padding: spacing.md,
    paddingBottom: spacing.sm,
  },
  backButton: {
    minHeight: dimensions.touchTarget,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    padding: spacing.xs,
  },
  backArrow: {
    color: colors.primary,
    fontSize: 28,
    lineHeight: 32,
  },
  title: { ...typography.screenTitle, color: colors.text },
  subtitle: {
    color: colors.textMuted,
    fontSize: 15,
  },
  notice: {
    color: colors.successText,
    fontSize: 14,
  },
  separator: {
    height: spacing.sm,
  },
  pressed: {
    opacity: 0.75,
  },
}));
