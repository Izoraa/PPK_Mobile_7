import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from 'react-native';

import { TabBarDivider } from '@/components/TabBarDivider';
import DashboardOverview from '@/features/aslab-dashboard/DashboardOverview';
import { approveAssistant, subscribeAssistants } from '@/features/coordinator/coordinatorService';
import type { AssistantUser } from '@/features/coordinator/types';
import { useApp } from '@/state/AppContext';
import { radius, spacing, typography, dimensions } from '@/theme';
import { brandHeaderStyle, createThemedStyles, usePalette, contentColumn, panelStyle } from '@/theme/styles';

export default function CoordinatorDashboard() {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const { currentUser } = useApp();
  const [assistants, setAssistants] = useState<AssistantUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [listenerError, setListenerError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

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

  const pendingAssistants = useMemo(
    () => assistants.filter((assistant) => assistant.isPending),
    [assistants],
  );

  const handleQuickApprove = async (id: string) => {
    await approveAssistant(id);
  };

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
                    <Text accessibilityRole="header" style={styles.pendingSectionTitle}>
                      Permohonan Akun Asisten ({pendingAssistants.length})
                    </Text>
                    <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/(tabs)/coordinator-assistants' as any)}>
                      <Text style={styles.seeAllText}>Lihat Semua →</Text>
                    </TouchableOpacity>
                  </View>
                  {pendingAssistants.slice(0, 3).map((item) => (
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
                  ))}
                </View>
              ) : null}

              <DashboardOverview embedded />
            </View>
          }
        />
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
    backgroundColor: colors.warningBg, borderRadius: radius.lg, padding: spacing.md,
    borderWidth: 1, borderColor: colors.warningBorder, marginBottom: spacing.lg,
  },
  pendingSectionHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm,
  },
  pendingSectionTitle: { fontSize: 14, fontWeight: '700', color: colors.warningText },
  seeAllText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  pendingItem: {
    ...panelStyle(colors), flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
    gap: spacing.sm, padding: spacing.sm, marginBottom: spacing.sm,
  },
  pendingItemInfo: { flex: 1, flexBasis: 144 },
  pendingItemName: { fontSize: 14, fontWeight: '700', color: colors.text },
  pendingItemEmail: { fontSize: 12, color: colors.textMuted },
  quickApproveBtn: { minHeight: dimensions.touchTarget, justifyContent: 'center', backgroundColor: colors.successBg, borderWidth: 1, borderColor: colors.successBorder, paddingHorizontal: spacing.md, borderRadius: radius.md },
  quickApproveText: { color: colors.successText, fontSize: 12, fontWeight: '700' },
}));
