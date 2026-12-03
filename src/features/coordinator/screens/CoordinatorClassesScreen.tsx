import { useSnackbar } from '@/components/common/Snackbar';
import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Text,
  TextInput,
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
  archiveClassByCoordinator,
  subscribeActiveAssistants,
  subscribeAllClasses,
  subscribeCoordinators,
  subscribeLaboratories,
} from '@/features/coordinator/coordinatorService';
import type {
  CoordinatorClassDoc,
  CoordinatorUserItem,
  LaboratoryDoc,
  ServiceResultError,
} from '@/features/coordinator/types';
import { formatRupiah } from '@/features/payments/paymentPresentation';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, contentColumn, panelStyle, fieldStyle } from '@/theme/styles';

export default function CoordinatorClassesScreen() {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const colors = usePalette();
  const router = useRouter();
  const [classes, setClasses] = useState<CoordinatorClassDoc[]>([]);
  const [assistants, setAssistants] = useState<{ id: string; name: string; email: string }[]>([]);
  const [coordinators, setCoordinators] = useState<CoordinatorUserItem[]>([]);
  const [labs, setLabs] = useState<LaboratoryDoc[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<ServiceResultError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [confirmArchiveItem, setConfirmArchiveItem] = useState<CoordinatorClassDoc | null>(null);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    let active = true;

    const unsubClasses = subscribeAllClasses(
      (list) => {
        if (!active) return;
        setClasses(list);
        setLoadError(null);
        setLoading(false);
      },
      (err) => {
        if (!active) return;
        setLoadError(err);
        setLoading(false);
      },
    );

    const unsubAssistants = subscribeActiveAssistants((list) => {
      if (!active) return;
      setAssistants(list);
    });

    const unsubCoordinators = subscribeCoordinators((list) => {
      if (!active) return;
      setCoordinators(list);
    });

    const unsubLabs = subscribeLaboratories((list) => {
      if (!active) return;
      setLabs(list);
    });

    return () => {
      active = false;
      unsubClasses();
      unsubAssistants();
      unsubCoordinators();
      unsubLabs();
    };
  }, [attempt]);

  const assistantMap = useMemo(() => {
    const map = new Map<string, string>();
    assistants.forEach((a) => map.set(a.id, a.name));
    return map;
  }, [assistants]);

  const coordinatorMap = useMemo(() => {
    const map = new Map<string, string>();
    coordinators.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [coordinators]);

  const labMap = useMemo(() => {
    const map = new Map<string, LaboratoryDoc>();
    labs.forEach((l) => map.set(l.id, l));
    return map;
  }, [labs]);

  const filteredClasses = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return classes;
    return classes.filter((c) => {
      const labName = labMap.get(c.labId)?.name ?? '';
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.course.toLowerCase().includes(q) ||
        labName.toLowerCase().includes(q) ||
        (assistantMap.get(c.assistantId) || '').toLowerCase().includes(q)
      );
    });
  }, [classes, searchQuery, assistantMap, labMap]);

  const handleConfirmArchive = async () => {
    if (!confirmArchiveItem || archiving) return;
    setArchiving(true);
    const res = await archiveClassByCoordinator(confirmArchiveItem.id);
    setArchiving(false);
    setConfirmArchiveItem(null);
    if (res.ok) {
      showSnackbar('success', 'Kelas berhasil diarsipkan.');
    } else {
      showSnackbar('error', res.error.message ?? 'Tidak dapat mengarsipkan kelas.');
    }
  };

  const asyncStatus = loading
    ? 'loading'
    : loadError
      ? 'error'
      : filteredClasses.length === 0
        ? 'empty'
        : 'ready';

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={styles.headerTitleContainer}>
            <Text accessibilityRole="header" style={styles.title}>Manajemen Kelas</Text>
            <Text style={styles.subtitle}>
              Kelola ruang lab, toleransi keterlambatan, dan denda kelas.
            </Text>
          </View>
        </View>

        <Text accessibilityRole="header" style={styles.quickActionHeading}>Impor CSV dan pindah lab</Text>
        <View style={styles.quickActionRow}>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.quickActionBtn}
            onPress={() => router.push('/(coordinator)/bulk-classes' as any)}
            activeOpacity={0.8}
          >
            <CoordinatorIconLabel icon="class" style={styles.quickActionText}>Impor Kelas</CoordinatorIconLabel>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.quickActionBtn}
            onPress={() => router.push('/(coordinator)/bulk-students' as any)}
            activeOpacity={0.8}
          >
            <CoordinatorIconLabel icon="students" style={styles.quickActionText}>Impor Praktikan</CoordinatorIconLabel>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.quickActionBtn}
            onPress={() => router.push('/(coordinator)/bulk-assistants' as any)}
            activeOpacity={0.8}
          >
            <CoordinatorIconLabel icon="assistant" style={styles.quickActionText}>Impor Asprak</CoordinatorIconLabel>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.quickActionBtn, styles.quickActionGold]}
            onPress={() => router.push('/(coordinator)/transfer' as any)}
            activeOpacity={0.8}
          >
            <CoordinatorIconLabel icon="transfer" style={[styles.quickActionText, styles.quickActionGoldText]}>Pindah Lab</CoordinatorIconLabel>
          </TouchableOpacity>
        </View>

        <TextInput
          style={styles.searchInput}
          placeholder="Cari kelas, kode, mata kuliah, lab, atau Asprak…"
          placeholderTextColor={colors.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        <View style={styles.primaryActionRow}>
          <TouchableOpacity
            style={[styles.primaryActionButton, styles.addButton]}
            onPress={() => router.push('/(coordinator)/classes/new' as any)}
            activeOpacity={0.8}
          >
            <Text style={styles.addButtonText}>+ Kelas Baru</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.primaryActionButton, styles.addButton, styles.manageStudentsButton]}
            onPress={() => router.push('/(coordinator)/manage-students' as any)}
            activeOpacity={0.8}
          >
            <Text style={styles.manageStudentsText}>Kelola Praktikan</Text>
          </TouchableOpacity>
        </View>
      </View>

      <AsyncState
        status={asyncStatus}
        error={loadError}
        onRetry={() => {
          setLoading(true);
          setLoadError(null);
          setAttempt((prev) => prev + 1);
        }}
        emptyTitle={searchQuery.trim() ? 'Kelas tidak ditemukan' : 'Belum ada kelas praktikum'}
        emptyMessage={
          searchQuery.trim()
            ? 'Coba ubah kata kunci pencarian Anda.'
            : 'Tambahkan kelas secara satuan atau gunakan Impor Kelas.'
        }
      >
        <FlatList
          data={filteredClasses}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const assistantName = assistantMap.get(item.assistantId) || 'Asprak belum ditetapkan';
            const aslabName = item.aslabId ? coordinatorMap.get(item.aslabId) : null;
            const lab = labMap.get(item.labId);
            return (
              <View style={[styles.card, item.isArchived && styles.cardArchived]}>
                <View style={styles.cardHeader}>
                  <View style={styles.badgeRow}>
                    <View style={styles.codeBadge}>
                      <Text style={styles.codeText}>{item.code}</Text>
                    </View>
                    {item.isArchived ? (
                      <View style={styles.archivedBadge}>
                        <Text style={styles.archivedText}>Diarsipkan</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.courseName} numberOfLines={1}>
                    {item.course}
                  </Text>
                </View>

                <Text style={styles.className}>{item.name}</Text>

                <View style={styles.metaGrid}>
                  <CoordinatorIconLabel icon="lab" style={styles.metaLine}>
                    Ruang Lab:{' '}
                    {lab ? `${lab.geotagId ? `${lab.geotagId} · ` : ''}${lab.name}` : 'Belum ditautkan'}
                  </CoordinatorIconLabel>
                  <CoordinatorIconLabel icon="assistant" style={styles.metaLine}>Asprak: {assistantName}</CoordinatorIconLabel>
                  {aslabName ? <CoordinatorIconLabel icon="staff" style={styles.metaLine}>Aslab: {aslabName}</CoordinatorIconLabel> : null}
                </View>

                <View style={styles.policyRow}>
                  <View style={styles.policyChip}>
                    <CoordinatorIconLabel icon="time" style={styles.policyChipText}>
                      Toleransi {item.gracePeriodMinutes} mnt
                    </CoordinatorIconLabel>
                  </View>
                  <View style={[styles.policyChip, item.fineAmount <= 0 && styles.policyChipWarn]}>
                    <CoordinatorIconLabel
                      icon="fine"
                      style={[
                        styles.policyChipText,
                        item.fineAmount <= 0 && styles.policyChipWarnText,
                      ]}
                    >
                      Denda {item.fineAmount > 0 ? formatRupiah(item.fineAmount) : 'Belum diatur'}
                    </CoordinatorIconLabel>
                  </View>
                </View>

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={styles.editBtn}
                    onPress={() => router.push(`/(coordinator)/classes/${item.id}/edit` as any)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.editBtnText}>Ubah & Kebijakan</Text>
                  </TouchableOpacity>

                  {!item.isArchived ? (
                    <TouchableOpacity
                      style={styles.archiveBtn}
                      onPress={() => setConfirmArchiveItem(item)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.archiveBtnText}>Arsipkan</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          }}
        />
      </AsyncState>

      <ConfirmModal
        visible={confirmArchiveItem !== null}
        title="Arsipkan Kelas"
        message={
          confirmArchiveItem
            ? `Apakah Anda yakin ingin mengarsipkan kelas "${confirmArchiveItem.name}"? Riwayat presensi dan denda tetap tersimpan.`
            : ''
        }
        confirmLabel={archiving ? 'Mengarsipkan…' : 'Arsipkan'}
        cancelLabel="Batal"
        isDestructive
        onConfirm={() => {
          void handleConfirmArchive();
        }}
        onCancel={() => {
          if (!archiving) setConfirmArchiveItem(null);
        }}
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
  headerTop: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerTitleContainer: {
    flex: 1,
    flexBasis: 160,
    marginRight: spacing.xs,
  },
  title: { ...typography.screenTitle, color: colors.text },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 2, lineHeight: 17 },
  addButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    flexShrink: 0,
    minHeight: dimensions.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: { color: colors.onPrimary, fontWeight: '700', fontSize: 13 },
  primaryActionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  primaryActionButton: {
    flex: 1,
  },
  manageStudentsButton: {
    backgroundColor: colors.accent,
  },
  manageStudentsText: { color: colors.onAccent, fontWeight: '700', fontSize: 13 },
  quickActionRow: { gap: spacing.xs, paddingVertical: 2, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  quickActionHeading: { ...typography.control, color: colors.text },
  quickActionBtn: {
    flexGrow: 1,
    flexBasis: 144,
    minHeight: dimensions.touchTarget,
    justifyContent: 'center',
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.xs + 3,
    borderRadius: radius.md,
  },
  quickActionText: { ...typography.control, color: colors.primary },
  quickActionGold: {
    backgroundColor: colors.accentLight,
    borderColor: colors.accent,
  },
  quickActionGoldText: { color: colors.warningText },
  searchInput: fieldStyle(colors),
  listContent: { ...contentColumn, padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  card: panelStyle(colors),
  cardArchived: { opacity: 0.65 },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
    gap: spacing.sm,
  },
  badgeRow: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center' },
  codeBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  codeText: { fontSize: 11, fontWeight: '700', color: colors.primary },
  archivedBadge: {
    backgroundColor: colors.neutralBg,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.md,
  },
  archivedText: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  courseName: { fontSize: 13, color: colors.textMuted, fontWeight: '600', flex: 1, textAlign: 'right' },
  className: { fontSize: 17, fontWeight: '700', color: colors.text, marginBottom: spacing.xs },
  metaGrid: { gap: 3, marginBottom: spacing.sm },
  metaLine: { fontSize: 13, color: colors.textMuted },
  policyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  policyChip: {
    backgroundColor: colors.neutralBg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  policyChipText: { fontSize: 12, fontWeight: '600', color: colors.neutralText },
  policyChipWarn: {
    backgroundColor: colors.warningBg,
    borderColor: colors.warningBorder,
  },
  policyChipWarnText: { color: colors.warningText },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  editBtn: {
    flex: 1,
    minHeight: dimensions.touchTarget,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBtnText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  archiveBtn: {
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  archiveBtnText: { color: colors.dangerText, fontWeight: '700', fontSize: 13 },
}));
