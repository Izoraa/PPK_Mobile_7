import React, { useEffect, useState } from 'react';
import {
  FlatList,
  Switch,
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
  deleteLaboratory,
  subscribeLaboratories,
  toggleLaboratoryActive,
} from '@/features/coordinator/coordinatorService';
import type { LaboratoryDoc, ServiceResultError } from '@/features/coordinator/types';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, contentColumn, panelStyle } from '@/theme/styles';

export default function CoordinatorLaboratoriesScreen() {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const [laboratories, setLaboratories] = useState<LaboratoryDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<ServiceResultError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeleteLab, setConfirmDeleteLab] = useState<LaboratoryDoc | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    const unsubscribe = subscribeLaboratories(
      (list) => {
        if (!active) return;
        setLaboratories(list);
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

  const handleToggleActive = async (lab: LaboratoryDoc) => {
    setActionError(null);
    setTogglingId(lab.id);
    const res = await toggleLaboratoryActive(lab.id, lab.isActive);
    setTogglingId(null);
    if (!res.ok) {
      setActionError(res.error.message ?? 'Terjadi kesalahan saat mengubah status laboratorium.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteLab || deleting) return;
    setActionError(null);
    setDeleting(true);
    const res = await deleteLaboratory(confirmDeleteLab.id);
    setDeleting(false);
    setConfirmDeleteLab(null);
    if (!res.ok) {
      setActionError(res.error.message ?? 'Terjadi kesalahan saat menghapus laboratorium.');
    }
  };

  const asyncStatus = loading
    ? 'loading'
    : loadError
      ? 'error'
      : laboratories.length === 0
        ? 'empty'
        : 'ready';

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.backLink}
          activeOpacity={0.75}
        >
          <Text style={styles.backLinkText}>‹ Kembali ke peta</Text>
        </TouchableOpacity>
        <View style={styles.headerTop}>
          <View style={styles.headerTitleContainer}>
            <Text accessibilityRole="header" style={styles.title}>Manajemen Ruang Lab</Text>
            <Text style={styles.subtitle}>
              Satu ruang fisik bebas digunakan oleh banyak mata kuliah berbeda.
            </Text>
          </View>
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => router.push('/(coordinator)/laboratories/new' as any)}
            activeOpacity={0.8}
          >
            <Text style={styles.addButtonText}>+ Tambah Lab</Text>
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
        emptyTitle="Belum ada ruang laboratorium"
        emptyMessage="Tambahkan ruang laboratorium fisik beserta koordinat dan radius agar dapat ditautkan ke kelas."
      >
        <FlatList
          data={laboratories}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isToggling = togglingId === item.id;
            const hasCoords = item.latitude !== null && item.longitude !== null;
            return (
              <View style={[styles.card, !item.isActive && styles.cardInactive]}>
                <View style={styles.cardHeader}>
                  <View style={styles.geotagBadge}>
                    <Text style={styles.geotagBadgeText}>{item.geotagId || '—'}</Text>
                  </View>

                  <View style={styles.titleGroup}>
                    <Text style={styles.labName}>{item.name}</Text>
                    {item.capacity ? (
                      <Text style={styles.metaText}>Kapasitas: {item.capacity} mahasiswa</Text>
                    ) : null}
                    {item.description ? (
                      <Text style={styles.descText}>{item.description}</Text>
                    ) : null}
                  </View>

                  <View style={styles.switchGroup}>
                    <Text
                      style={[
                        styles.statusLabel,
                        item.isActive ? styles.statusActive : styles.statusInactive,
                      ]}
                    >
                      {item.isActive ? 'Aktif' : 'Nonaktif'}
                    </Text>
                    <Switch
                      value={item.isActive}
                      onValueChange={() => handleToggleActive(item)}
                      disabled={isToggling}
                      trackColor={{ false: colors.borderStrong, true: colors.primary }}
                    />
                  </View>
                </View>

                <View style={styles.geoStrip}>
                  <CoordinatorIconLabel icon="location" style={styles.geoText}>
                    {hasCoords
                      ? `${item.latitude!.toFixed(6)}, ${item.longitude!.toFixed(6)}`
                      : 'Koordinat belum diatur'}
                  </CoordinatorIconLabel>
                  <Text style={styles.radiusBadge}>
                    {item.radiusMeters ? `Radius ${item.radiusMeters} m` : 'Radius belum diatur'}
                  </Text>
                </View>

                <View style={styles.divider} />

                <View style={styles.cardFooter}>
                  <TouchableOpacity
                    style={styles.editBtn}
                    onPress={() =>
                      router.push({
                        pathname: '/(coordinator)/laboratories/[labId]/edit' as any,
                        params: { labId: item.id },
                      })
                    }
                    activeOpacity={0.7}
                  >
                    <Text style={styles.editBtnText}>Ubah & Lokasi</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.deleteBtn}
                    onPress={() => setConfirmDeleteLab(item)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.deleteBtnText}>Hapus</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      </AsyncState>

      <ConfirmModal
        visible={confirmDeleteLab !== null}
        title="Hapus Laboratorium"
        message={
          confirmDeleteLab
            ? `Apakah Anda yakin ingin menghapus "${confirmDeleteLab.name}"? Jika masih ada kelas/riwayat terkait, disarankan cukup menonaktifkan ruang lab melalui switch.`
            : ''
        }
        confirmLabel={deleting ? 'Menghapus…' : 'Hapus'}
        cancelLabel="Batal"
        isDestructive
        onConfirm={() => {
          void handleConfirmDelete();
        }}
        onCancel={() => {
          if (!deleting) setConfirmDeleteLab(null);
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
  },
  backLink: { minHeight: dimensions.touchTarget, justifyContent: 'center', alignSelf: 'flex-start', paddingVertical: spacing.xs, marginBottom: spacing.xs },
  backLinkText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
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
  subtitle: { fontSize: 13, color: colors.textMuted, marginTop: 2, lineHeight: 18 },
  addButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: dimensions.touchTarget,
  },
  addButtonText: { color: colors.onPrimary, fontWeight: '700', fontSize: 13 },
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
  listContent: { ...contentColumn, padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  card: panelStyle(colors),
  cardInactive: {
    opacity: 0.72,
    backgroundColor: colors.neutralBg,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
  geotagBadge: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  geotagBadgeText: { color: colors.primary, fontWeight: '800', fontSize: 14 },
  titleGroup: { flex: 1 },
  labName: { fontSize: 16, fontWeight: '700', color: colors.text },
  metaText: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  descText: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  switchGroup: { alignItems: 'center', gap: 2 },
  statusLabel: { fontSize: 11, fontWeight: '700' },
  statusActive: { color: colors.successText },
  statusInactive: { color: colors.textMuted },
  geoStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radius.sm,
  },
  geoText: { fontSize: 12, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  radiusBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.md,
  },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.sm },
  cardFooter: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.sm },
  editBtn: {
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBtnText: { fontSize: 13, color: colors.primary, fontWeight: '700' },
  deleteBtn: {
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: { fontSize: 13, color: colors.dangerText, fontWeight: '700' },
}));
