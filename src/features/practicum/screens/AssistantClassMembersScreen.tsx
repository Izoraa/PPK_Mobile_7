import { useFocusEffect, useRouter } from 'expo-router';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AsyncState } from '@/components/common/AsyncState';
import { EmptyState } from '@/components/common/EmptyState';
import { HomeListSearch } from '@/features/home-lists/HomeListSearch';
import { getFirebaseFirestore } from '@/lib/firebase/client';
import { dimensions, spacing, typography } from '@/theme';
import { contentColumn, createThemedStyles, panelStyle, topBarStyle } from '@/theme/styles';
import { mapFirestoreReadError } from '@/utils/errors';
import { getSearchTerms, matchesSearch } from '@/utils/search';

type Member = { id: string; name: string; nim: string };
type ReadError = ReturnType<typeof mapFirestoreReadError>;
type Roster = { status: 'loading' } | { status: 'error'; error: ReadError }
  | { status: 'ready'; className: string; members: Member[] };
const loadingRoster: Roster = { status: 'loading' };

export default function AssistantClassMembersScreen({ classId, assistantId }: { classId: string; assistantId: string }) {
  const styles = useStyles();
  const router = useRouter();
  const [result, setResult] = useState<{ attempt: number; roster: Roster }>();
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const roster = result?.attempt === attempt ? result.roster : loadingRoster;

  useFocusEffect(useCallback(() => {
    const publish = (next: Roster) => setResult({ attempt, roster: next });
    publish(loadingRoster);
    const db = getFirebaseFirestore();
    let active = true;
    let allowed = false;
    let className = 'Kelas Praktikum';
    let stopMembers: (() => void) | undefined;

    function fail(error: ReadError) {
      if (!active) return;
      allowed = false;
      stopMembers?.();
      stopMembers = undefined;
      publish({ status: 'error', error });
    }

    const stopClass = onSnapshot(doc(db, 'classes', classId), { includeMetadataChanges: true }, (snapshot) => {
      if (!active || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      const course = snapshot.data();
      if (course?.assistantId !== assistantId) {
        fail({ code: 'FORBIDDEN', retryable: false });
        return;
      }
      className = typeof course.name === 'string' && course.name.trim() ? course.name : 'Kelas Praktikum';
      if (stopMembers) {
        setResult((current) => current?.attempt === attempt && current.roster.status === 'ready'
          ? { attempt, roster: { ...current.roster, className } }
          : current);
        return;
      }
      allowed = true;
      const members = query(collection(db, 'memberships'), where('classId', '==', classId), where('isActive', '==', true));
      stopMembers = onSnapshot(members, { includeMetadataChanges: true }, (rows) => {
        if (!active || !allowed || rows.metadata.fromCache || rows.metadata.hasPendingWrites) return;
        const ordered = rows.docs.map((row) => {
          const { studentName, studentNumber } = row.data();
          return {
            id: row.id,
            name: typeof studentName === 'string' ? studentName.trim() : '',
            nim: typeof studentNumber === 'string' ? studentNumber.trim() : '',
          };
        }).sort((a, b) => a.name.localeCompare(b.name, 'id') || a.nim.localeCompare(b.nim, 'id'));
        publish({ status: 'ready', className, members: ordered });
      }, (error) => fail(mapFirestoreReadError(error)));
    }, (error) => fail(mapFirestoreReadError(error)));

    return () => {
      active = false;
      stopMembers?.();
      stopClass();
    };
  }, [assistantId, attempt, classId]));

  const filtered = useMemo(() => {
    if (roster.status !== 'ready') return [];
    const terms = getSearchTerms(search);
    return roster.members.filter((member) => matchesSearch(terms, member.name, member.nim));
  }, [roster, search]);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" style={styles.backButton}
          onPress={() => router.dismissTo({ pathname: '/(assistant)/classes/[classId]', params: { classId } })}>
          <Text style={styles.backText}>← Kembali ke Kelas</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>Daftar Praktikan</Text>
        {roster.status === 'ready' ? <Text style={styles.subtitle}>{roster.className} · {roster.members.length} praktikan aktif</Text> : null}
      </View>
      <AsyncState status={roster.status} error={roster.status === 'error' ? roster.error : null} onRetry={() => setAttempt((value) => value + 1)}>
        <HomeListSearch value={search} onChangeText={setSearch} label="Cari nama atau NIM" />
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View style={styles.member}>
              <Text style={styles.name}>{item.name || 'Nama belum tersedia'}</Text>
              <Text style={styles.subtitle}>NIM {item.nim || 'belum tersedia'}</Text>
            </View>
          )}
          ListEmptyComponent={search.trim()
            ? <EmptyState title="Tidak ada hasil pencarian" message="Coba nama atau NIM lain." />
            : <EmptyState title="Belum ada praktikan aktif" message="Praktikan aktif di kelas ini akan muncul di sini." />}
        />
      </AsyncState>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { ...topBarStyle(colors), gap: spacing.xs },
  backButton: { minHeight: dimensions.touchTarget, justifyContent: 'center', alignSelf: 'flex-start' },
  backText: { ...typography.control, color: colors.primary },
  title: { ...typography.screenTitle, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted },
  list: { ...contentColumn, padding: spacing.md, gap: spacing.sm },
  member: { ...panelStyle(colors), gap: spacing.xs },
  name: { ...typography.control, color: colors.text },
}));
