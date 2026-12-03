import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { AsyncState } from '@/components/common/AsyncState';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { TabBarDivider } from '@/components/TabBarDivider';
import { CoordinatorIconLabel } from '@/features/coordinator/components/CoordinatorIconLabel';
import {
  approveAssistant,
  rejectAssistant,
  subscribeAssistants,
} from '@/features/coordinator/coordinatorService';
import type { AssistantUser, ServiceResultError } from '@/features/coordinator/types';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, contentColumn, panelStyle } from '@/theme/styles';

export default function CoordinatorAssistantsScreen() {
  const styles = useStyles();
  const router = useRouter();
  const [assistants, setAssistants] = useState<AssistantUser[]>([]);
  const [activeTab, setActiveTab] = useState<'pending' | 'active'>('pending');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<ServiceResultError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: 'approve' | 'reject';
    user: AssistantUser;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    const unsubscribe = subscribeAssistants(
      (list) => {
        if (!active) return;
        setAssistants(list);
        setLoadError(null);
        setLoading(false);
      },
      (err) => {
        if (!active) return;
        setLoadError(err);
        setLoading(false);
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [attempt]);

  const pendingList = useMemo(() => assistants.filter((a) => a.isPending), [assistants]);
  const activeList = useMemo(
    () => assistants.filter((a) => !a.isPending && a.role === 'assistant'),
    [assistants],
  );

  const handleConfirmDecision = async () => {
    if (!confirmAction || processingId) return;
    const { type, user } = confirmAction;
    setActionError(null);
    setConfirmAction(null);
    setProcessingId(user.id);

    const res =
      type === 'approve'
        ? await approveAssistant(user.id)
        : await rejectAssistant(user.id);

    setProcessingId(null);
    if (!res.ok) {
      setActionError(
        res.error.message ??
          (type === 'approve'
            ? 'Terjadi kesalahan saat menyetujui Asprak.'
            : 'Terjadi kesalahan saat menolak pendaftaran.'),
      );
    }
  };

  const currentData = activeTab === 'pending' ? pendingList : activeList;
  const asyncStatus = loading
    ? 'loading'
    : loadError
      ? 'error'
      : currentData.length === 0
        ? 'empty'
        : 'ready';

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text accessibilityRole="header" style={styles.title}>Manajemen Asprak</Text>
          <Text style={styles.subtitle}>
            Verifikasi pendaftaran Asprak dan atur penugasan kelas
          </Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.headerPillBtn}
            onPress={() => router.push('/(coordinator)/bulk-assistants' as any)}
            activeOpacity={0.8}
          >
            <CoordinatorIconLabel icon="upload" style={styles.headerPillText}>Impor Asprak (CSV)</CoordinatorIconLabel>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.headerPillBtn, styles.headerPillGold]}
            onPress={() =>
              router.push({
                pathname: '/(coordinator)/transfer' as any,
                params: { tab: 'staff' },
              })
            }
            activeOpacity={0.8}
          >
            <CoordinatorIconLabel icon="transfer" style={styles.headerPillGoldText}>Rotasi Asprak</CoordinatorIconLabel>
          </TouchableOpacity>
        </View>

        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'pending' && styles.tabButtonActive]}
            onPress={() => setActiveTab('pending')}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, activeTab === 'pending' && styles.tabTextActive]}>
              Menunggu ACC ({pendingList.length})
            </Text>
            {pendingList.length > 0 ? <View style={styles.pendingDot} /> : null}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'active' && styles.tabButtonActive]}
            onPress={() => setActiveTab('active')}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, activeTab === 'active' && styles.tabTextActive]}>
              Asprak Aktif ({activeList.length})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {actionError ? (
        <View style={styles.inlineErrorBanner}>
          <Text style={styles.inlineErrorText}>{actionError}</Text>
        </View>
      ) : null}

      <AsyncState
        status={asyncStatus}
        error={loadError}
        onRetry={() => setAttempt((prev) => prev + 1)}
        emptyTitle={
          activeTab === 'pending'
            ? 'Tidak ada permohonan Asprak menunggu ACC'
            : 'Belum ada Asprak aktif'
        }
        emptyMessage={
          activeTab === 'pending'
            ? 'Permohonan akun baru yang mendaftar sebagai Asprak akan muncul di sini.'
            : 'Asprak yang telah disetujui dapat ditugaskan ke kelas melalui Impor Asprak atau Rotasi Asprak.'
        }
      >
        <FlatList
          data={currentData}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isProcessing = processingId === item.id;
            return (
              <View style={styles.card}>
                <View style={styles.cardInfo}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{item.name[0]?.toUpperCase() ?? 'A'}</Text>
                  </View>
                  <View style={styles.identity}>
                    <Text style={styles.name}>{item.name}</Text>
                    <Text style={styles.email}>{item.email}</Text>
                    {item.studentNumber ? (
                      <Text style={styles.nim}>NIM: {item.studentNumber}</Text>
                    ) : null}
                  </View>
                </View>

                {item.isPending ? (
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.approveBtn}
                      onPress={() => setConfirmAction({ type: 'approve', user: item })}
                      disabled={isProcessing}
                      activeOpacity={0.8}
                    >
                      {isProcessing ? (
                        <ActivityIndicator color="#FFFFFF" size="small" />
                      ) : (
                        <CoordinatorIconLabel icon="approve" style={styles.approveBtnText}>Setujui (ACC)</CoordinatorIconLabel>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.rejectBtn}
                      onPress={() => setConfirmAction({ type: 'reject', user: item })}
                      disabled={isProcessing}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.rejectBtnText}>Tolak</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.activeTagRow}>
                    <View style={styles.activeTag}>
                      <CoordinatorIconLabel icon="approve" style={styles.activeTagText}>Asprak Terdaftar</CoordinatorIconLabel>
                    </View>
                  </View>
                )}
              </View>
            );
          }}
        />
      </AsyncState>

      <ConfirmModal
        visible={confirmAction !== null}
        title={
          confirmAction?.type === 'approve'
            ? 'ACC Pendaftaran Asprak'
            : 'Tolak Pendaftaran Asprak'
        }
        message={
          confirmAction
            ? confirmAction.type === 'approve'
              ? `Setujui pendaftaran ${confirmAction.user.name} sebagai Asisten Praktikum (Asprak)?`
              : `Tolak permohonan Asprak untuk ${confirmAction.user.name}? Akun akan tetap sebagai Praktikan.`
            : ''
        }
        confirmLabel={confirmAction?.type === 'approve' ? 'Setujui (ACC)' : 'Tolak'}
        cancelLabel="Batal"
        isDestructive={confirmAction?.type === 'reject'}
        onConfirm={() => {
          void handleConfirmDecision();
        }}
        onCancel={() => setConfirmAction(null)}
      />

      <TabBarDivider />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    ...contentColumn,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.sm,
  },
  title: { ...typography.screenTitle, color: colors.text, letterSpacing: -0.3 },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  headerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  headerPillBtn: {
    flexGrow: 1,
    flexBasis: 144,
    minHeight: dimensions.touchTarget,
    justifyContent: 'center',
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 3,
    borderRadius: radius.md,
  },
  headerPillText: { ...typography.control, color: colors.primary },
  headerPillGold: {
    backgroundColor: colors.accentLight,
    borderColor: colors.accent,
  },
  headerPillGoldText: { ...typography.control, color: colors.warningText },
  tabContainer: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: colors.neutralBg,
    padding: 4,
    borderRadius: radius.md,
    marginTop: spacing.xs,
  },
  tabButton: {
    flex: 1,
    minHeight: dimensions.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    gap: 6,
  },
  tabButtonActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.onPrimary,
    fontWeight: '700',
  },
  pendingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.warning,
  },
  inlineErrorBanner: {
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  inlineErrorText: { color: colors.dangerText, fontSize: 13 },
  listContent: { ...contentColumn, padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  card: panelStyle(colors),
  cardInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.primary,
  },
  identity: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  email: { fontSize: 13, color: colors.textMuted },
  nim: { fontSize: 12, color: colors.primary, fontWeight: '600' },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  approveBtn: {
    flex: 1,
    minHeight: dimensions.touchTarget,
    backgroundColor: colors.successBg,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveBtnText: { color: colors.successText, fontWeight: '700', fontSize: 13 },
  rejectBtn: {
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectBtnText: { color: colors.dangerText, fontWeight: '700', fontSize: 13 },
  activeTagRow: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  activeTag: {
    alignSelf: 'flex-start',
    backgroundColor: colors.successBg,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.successBorder,
  },
  activeTagText: {
    color: colors.successText,
    fontSize: 12,
    fontWeight: '700',
  },
}));
