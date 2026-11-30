import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';

import { TabBarDivider } from '@/components/TabBarDivider';
import { approveAssistant, subscribeAssistants } from '@/features/coordinator/coordinatorService';
import type { AssistantUser } from '@/features/coordinator/types';
import { useApp } from '@/state/AppContext';
import { colors, radius, spacing } from '@/theme';
import DashboardOverview from '@/features/aslab-dashboard/DashboardOverview';

export default function CoordinatorDashboard() {
  const router = useRouter();
  const { currentUser } = useApp();
  const [assistants, setAssistants] = useState<AssistantUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [listenerError, setListenerError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setListenerError(null);

    const unsubscribe = subscribeAssistants((list) => {
      if (!active) return;
      if (error.code === 'FORBIDDEN' || error.code === 'UNAUTHENTICATED') {
        // Tangani sesi habis / akses ditolak
        setErrorMessage(error.message ?? 'Akses ke daftar Asprak ditolak.');
        return;
      }
      setAssistants(list);
      setLoading(false);
    }, (error) => {
      if (!active) return;
      setLoading(false);
      const code = 'code' in error ? String(error.code) : '';
      setListenerError(code === 'permission-denied'
        ? 'Akses data asisten ditolak oleh Firestore Rules.'
        : code === 'unauthenticated'
          ? 'Sesi autentikasi tidak tersedia. Silakan masuk kembali.'
          : 'Data asisten gagal dimuat. Periksa koneksi lalu coba lagi.');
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
          <Text style={styles.title}>Dashboard Koordinator</Text>
          <Text style={styles.userName}>{currentUser?.name} • Administrator Lab</Text>
        </View>
        <TouchableOpacity
          style={styles.addButton}
          onPress={() => router.push('/(coordinator)/classes/new' as any)}
          activeOpacity={0.8}
        >
          <Text style={styles.addButtonText}>+ Buka Kelas</Text>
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
                  <TouchableOpacity onPress={() => setAttempt((value) => value + 1)} activeOpacity={0.8}>
                    <Text style={styles.retryText}>Coba lagi</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {pendingAssistants.length > 0 ? (
                <View style={styles.pendingSection}>
                  <View style={styles.pendingSectionHeader}>
                    <Text style={styles.pendingSectionTitle}>
                      Permohonan Akun Asisten ({pendingAssistants.length})
                    </Text>
                    <TouchableOpacity onPress={() => router.push('/(tabs)/coordinator-assistants' as any)}>
                      <Text style={styles.seeAllText}>Lihat Semua →</Text>
                    </TouchableOpacity>
                  </View>
                  {pendingAssistants.slice(0, 3).map((item) => (
                    <View key={item.id} style={styles.pendingItem}>
                      <View style={styles.pendingItemInfo}>
                        <Text style={styles.pendingItemName}>{item.name}</Text>
                        <Text style={styles.pendingItemEmail}>{item.email}</Text>
                      </View>
                      <TouchableOpacity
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm,
    backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  headerLeft: { flex: 1, marginRight: spacing.sm },
  brandBadge: {
    alignSelf: 'flex-start', backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.full, marginBottom: spacing.xs,
  },
  brandBadgeText: { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: colors.text, fontSize: 22, fontWeight: '700' },
  userName: { color: colors.textMuted, fontSize: 14, marginTop: 2 },
  addButton: {
    backgroundColor: colors.primary, paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: radius.md, flexShrink: 0, alignItems: 'center', justifyContent: 'center',
  },
  addButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xl },
  loadingText: { marginTop: spacing.sm, color: colors.textMuted, fontSize: 14 },
  content: { padding: spacing.md, paddingBottom: spacing.xl },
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
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.sm + 2,
    marginBottom: 6, borderWidth: 1, borderColor: colors.border,
  },
  pendingItemInfo: { flex: 1 },
  pendingItemName: { fontSize: 14, fontWeight: '700', color: colors.text },
  pendingItemEmail: { fontSize: 12, color: colors.textMuted },
  quickApproveBtn: { backgroundColor: colors.success, paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.sm },
  quickApproveText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
});
