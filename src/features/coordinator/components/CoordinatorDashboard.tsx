import { useSnackbar } from '@/components/common/Snackbar';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from 'react-native';

import { TabBarDivider } from '@/components/TabBarDivider';
import { ActionButton } from '@/components/common/ActionButton';
import { HomeListHeading } from '@/features/home-lists/HomeListHeading';
import { HomeListSearch, noSearchResults } from '@/features/home-lists/HomeListSearch';
import { HOME_LIST_LIMIT, newestFirst } from '@/features/home-lists/priority';
import { getSearchTerms, matchesSearch } from '@/utils/search';
import DashboardOverview from '@/features/aslab-dashboard/DashboardOverview';
import { approveAssistant, subscribeAssistants } from '@/features/coordinator/coordinatorService';
import type { AssistantUser } from '@/features/coordinator/types';
import { useApp } from '@/state/AppContext';
import { radius, spacing, typography, dimensions } from '@/theme';
import { brandHeaderStyle, createThemedStyles, usePalette, contentColumn } from '@/theme/styles';

export default function CoordinatorDashboard({ fullApplicants = false }: { fullApplicants?: boolean } = {}) {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const colors = usePalette();
  const router = useRouter();
  const { currentUser } = useApp();
  const [assistants, setAssistants] = useState<AssistantUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [listenerError, setListenerError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;

    const unsubscribe = subscribeAssistants((list) => {
      if (!active) return;
      setAssistants(list);
      setLoading(false);
    }, (error) => {
      if (!active) return;
      setLoading(false);
      setListenerError(
        error.message ??
        (error.code === 'FORBIDDEN'
          ? 'Akses data asisten ditolak oleh Firestore Rules.'
          : error.code === 'UNAUTHENTICATED'
            ? 'Sesi autentikasi tidak tersedia. Silakan masuk kembali.'
            : 'Data asisten gagal dimuat. Periksa koneksi lalu coba lagi.'),
      );
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [attempt]);

  const retry = () => {
    setLoading(true);
    setListenerError(null);
    setAttempt((value) => value + 1);
  };

  const pendingAssistants = useMemo(
    () => assistants.filter((assistant) => assistant.isPending).sort(newestFirst),
    [assistants],
  );
  const searchTerms = useMemo(() => getSearchTerms(search), [search]);
  const matchingApplicants = useMemo(
    () => fullApplicants && searchTerms.length
      ? pendingAssistants.filter((item) => matchesSearch(searchTerms, item.name, item.email, item.studentNumber))
      : pendingAssistants,
    [fullApplicants, pendingAssistants, searchTerms],
  );

  const handleQuickApprove = async (id: string) => {
    const result = await approveAssistant(id);
    if (result.ok) showSnackbar('success', 'Pendaftaran Asprak disetujui.');
    else showSnackbar('error', result.error.message ?? 'Pendaftaran Asprak belum dapat disetujui.');
  };

  const renderApplicant = (item: AssistantUser) => (
    <View key={item.id} style={styles.pendingItem}>
      <View style={styles.pendingItemInfo}>
        <Text style={styles.pendingItemName}>{item.name}</Text>
        <Text style={styles.pendingItemEmail}>{item.email}</Text>
      </View>
      <TouchableOpacity accessibilityRole="button"
        style={styles.quickApproveBtn}
        onPress={() => handleQuickApprove(item.id)}
        activeOpacity={0.8}
      >
        <Text style={styles.quickApproveText}>ACC Cepat</Text>
      </TouchableOpacity>
    </View>
  );

  const retryNotice = listenerError ? (
    <View style={styles.listenerErrorBox}>
      <Text style={styles.listenerErrorText}>{listenerError}</Text>
      <TouchableOpacity accessibilityRole="button" onPress={retry} activeOpacity={0.8}>
        <Text style={styles.retryText}>Coba lagi</Text>
      </TouchableOpacity>
    </View>
  ) : null;

  if (fullApplicants) {
    return (
      <View style={styles.container}>
        <View style={styles.headerRow}>
          <ActionButton label="Kembali" variant="secondary" onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/');
          }} />
          <Text accessibilityRole="header" style={[styles.title, styles.headerLeft]}>Permohonan Akun Asisten</Text>
        </View>
        <HomeListSearch label="Cari nama, email, atau NIM Asprak" value={search} onChangeText={setSearch} />
        {loading ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            data={matchingApplicants}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => renderApplicant(item)}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={retryNotice ?? undefined}
            ListEmptyComponent={!listenerError ? (
              <Text style={styles.loadingText}>{searchTerms.length ? noSearchResults : 'Belum ada permohonan akun asisten.'}</Text>
            ) : undefined}
          />
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.brandBadge}><Text style={styles.brandBadgeText}>LABCHECKIN</Text></View>
          <Text accessibilityRole="header" style={styles.title}>Dashboard Koordinator</Text>
          <Text style={styles.userName}>{currentUser?.name} • Administrator Lab</Text>
        </View>
        <TouchableOpacity accessibilityRole="button"
          style={styles.addButton}
          onPress={() => router.push('/(coordinator)/classes/new' as any)}
          activeOpacity={0.8}
        >
          <Text style={styles.addButtonText}>+ Buka Kelas</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.sessionActions}>
        <TouchableOpacity accessibilityRole="button"
          style={styles.sessionActionButton}
          onPress={() => router.push('/(tabs)/new-session' as any)}
          activeOpacity={0.8}
        >
          <Text style={styles.sessionActionText}>+ Tambah Sesi</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button"
          style={[styles.sessionActionButton, styles.reviewActionButton]}
          onPress={() => router.push('/(coordinator)/session-requests' as any)}
          activeOpacity={0.8}
        >
          <Text style={styles.reviewActionText}>Persetujuan Jadwal</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Memuat data asisten…</Text>
        </View>
      ) : (
        <FlatList
          data={[]}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <View>
              {listenerError ? (
                <View style={styles.listenerErrorBox}>
                  <Text style={styles.listenerErrorText}>{listenerError}</Text>
                      <TouchableOpacity accessibilityRole="button" onPress={() => {
                        setLoading(true);
                        setListenerError(null);
                        setAttempt((value) => value + 1);
                      }} activeOpacity={0.8}>
                    <Text style={styles.retryText}>Coba lagi</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

            {pendingAssistants.length > 0 ? (
              <View style={styles.pendingSection}>
                <View style={styles.pendingSectionHeader}>
                  <HomeListHeading
                    title={`Permohonan Akun Asisten (${pendingAssistants.length})`}
                    section="applicants"
                    count={pendingAssistants.length}
                    compact
                  />
                </View>
                {pendingAssistants.slice(0, HOME_LIST_LIMIT).map(renderApplicant)}
              </View>
            ) : null}
          </>
        )} />
      )}
      <TabBarDivider />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  headerRow: {
    ...contentColumn, ...brandHeaderStyle(colors), flexDirection: 'row', flexWrap: 'wrap',
    gap: spacing.sm, justifyContent: 'space-between', alignItems: 'center',
  },
  headerLeft: { flex: 1, marginRight: spacing.sm },
  brandBadge: { marginBottom: spacing.xs },
  brandBadgeText: { ...typography.caption, color: colors.accentText, fontWeight: '700' },
  title: { ...typography.screenTitle, color: colors.text },
  userName: { color: colors.textMuted, fontSize: 14, marginTop: 2 },
  addButton: {
    minHeight: dimensions.touchTarget, backgroundColor: colors.accent, paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: radius.md, flexShrink: 0, alignItems: 'center', justifyContent: 'center',
  },
  addButtonText: { color: colors.onAccent, fontWeight: '700', fontSize: 13 },
  sessionActions: { ...contentColumn, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.md },
  sessionActionButton: { minHeight: dimensions.touchTarget, backgroundColor: colors.primary, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  reviewActionButton: { backgroundColor: colors.accent },
  sessionActionText: { color: colors.onPrimary, fontWeight: '700', fontSize: 13 },
  reviewActionText: { color: colors.onAccent, fontWeight: '700', fontSize: 13 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xl },
  loadingText: { marginTop: spacing.sm, color: colors.textMuted, fontSize: 14 },
  content: { ...contentColumn, padding: spacing.md, paddingBottom: spacing.xl },
  listenerErrorBox: {
    backgroundColor: colors.warningBg, borderWidth: 1, borderColor: colors.warningBorder,
    borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm,
  },
  listenerErrorText: { color: colors.warningText, fontSize: 12, lineHeight: 18 },
  retryText: { color: colors.primary, fontSize: 12, fontWeight: '700', marginTop: spacing.xs },
  pendingSection: {
    backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: spacing.md,
    borderWidth: 1, borderColor: colors.border,
  },
  pendingSectionHeader: { paddingVertical: spacing.sm },
  pendingItem: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm,
    paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border,
  },
  pendingItemInfo: { flex: 1, flexBasis: 144 },
  pendingItemName: { fontSize: 14, fontWeight: '700', color: colors.text },
  pendingItemEmail: { fontSize: 12, color: colors.textMuted },
  quickApproveBtn: { minHeight: dimensions.touchTarget, justifyContent: 'center', backgroundColor: colors.successBg, borderWidth: 1, borderColor: colors.successBorder, paddingHorizontal: spacing.md, borderRadius: radius.md },
  quickApproveText: { color: colors.successText, fontSize: 12, fontWeight: '700' },
}));
