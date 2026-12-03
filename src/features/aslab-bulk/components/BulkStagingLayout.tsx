import React, { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { AsyncState } from '@/components/common/AsyncState';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { CoordinatorIconLabel } from '@/features/coordinator/components/CoordinatorIconLabel';
import { useApp } from '@/state/AppContext';
import { radius, shadows, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, contentColumn, panelStyle, fieldStyle } from '@/theme/styles';
import type { AppErrorCode } from '@/types';
import {
  BULK_CSV_TEMPLATES,
  downloadCsvTemplate,
  pickAndReadCsvFile,
} from '../csv';
import type {
  BulkCommitSummary,
  BulkFlowKind,
  BulkStagedRow,
  RowDecision,
} from '../types';

interface Props<TData> {
  kind: BulkFlowKind;
  title: string;
  subtitle: string;
  loading: boolean;
  loadError: { code: AppErrorCode; retryable: boolean } | null;
  onRetryLoad: () => void;
  rows: BulkStagedRow<TData>[];
  onLoadCsvText: (csvText: string, sourceName: string) => void;
  onAddManualRow: () => void;
  onToggleDecision: (rowKey: string, decision: RowDecision) => void;
  onAcceptAllValid: () => void;
  onDenyAll: () => void;
  onClearRows: () => void;
  onRemoveRow: (rowKey: string) => void;
  onCommit: () => Promise<BulkCommitSummary | null>;
  configSection?: ReactNode;
  renderRowFields: (row: BulkStagedRow<TData>) => ReactNode;
  rowLabel: (row: BulkStagedRow<TData>) => string;
}

export function BulkStagingLayout<TData>({
  kind,
  title,
  subtitle,
  loading,
  loadError,
  onRetryLoad,
  rows,
  onLoadCsvText,
  onAddManualRow,
  onToggleDecision,
  onAcceptAllValid,
  onDenyAll,
  onClearRows,
  onRemoveRow,
  onCommit,
  configSection,
  renderRowFields,
  rowLabel,
}: Props<TData>) {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const { currentUser } = useApp();
  const template = BULK_CSV_TEMPLATES[kind];

  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [pickingFile, setPickingFile] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [fileBanner, setFileBanner] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const [committing, setCommitting] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [summary, setSummary] = useState<BulkCommitSummary | null>(null);

  const readyRowsCount = rows.filter(
    (r) => r.decision === 'accepted' && r.errors.length === 0 && !r.isDuplicate,
  ).length;
  const duplicateRows = rows.filter((row) => row.isDuplicate);
  const previewRows = rows.filter((row) => !row.isDuplicate).concat(duplicateRows);
  const duplicateCount = duplicateRows.length;
  const deniedCount = rows.filter((r) => r.decision === 'denied' && !r.isDuplicate).length;
  const invalidCount = rows.filter(
    (r) => r.decision === 'accepted' && r.errors.length > 0 && !r.isDuplicate,
  ).length;

  const handleDownloadTemplate = async () => {
    setFileBanner(null);
    setDownloadingTemplate(true);
    const res = await downloadCsvTemplate(kind);
    setDownloadingTemplate(false);

    if (res.ok) {
      setFileBanner({
        type: 'info',
        text: `Template "${template.filename}" siap (${res.method === 'web' ? 'diunduh' : 'dibagikan/disimpan'}).`,
      });
    } else {
      setFileBanner({ type: 'error', text: res.message });
    }
  };

  const handlePickCsv = async () => {
    setFileBanner(null);
    setSummary(null);
    setPickingFile(true);
    const res = await pickAndReadCsvFile();
    setPickingFile(false);

    if (!res.ok) {
      setFileBanner({ type: 'error', text: res.message });
      return;
    }
    if (res.canceled) return;

    onLoadCsvText(res.content, res.fileName);
    setFileBanner({
      type: 'info',
      text: `File "${res.fileName}" dimuat ke staging review. Periksa tiap baris di bawah sebelum simpan.`,
    });
  };

  const handleImportPasted = () => {
    setFileBanner(null);
    setSummary(null);
    if (!pasteText.trim()) {
      setFileBanner({ type: 'error', text: 'Tempel teks CSV terlebih dahulu.' });
      return;
    }
    onLoadCsvText(pasteText, 'Teks CSV');
    setShowPasteBox(false);
    setPasteText('');
    setFileBanner({
      type: 'info',
      text: 'Data CSV teks dimuat ke staging review.',
    });
  };

  const handleConfirmCommit = async () => {
    setConfirmVisible(false);
    if (committing || readyRowsCount === 0) return;
    setCommitting(true);
    const result = await onCommit();
    setCommitting(false);
    if (result) {
      setSummary(result);
    }
  };

  if (currentUser?.role !== 'coordinator') {
    return (
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.screen}>
        <AsyncState
          status="error"
          error={{ code: 'FORBIDDEN', retryable: false }}
        />
      </SafeAreaView>
    );
  }

  const asyncStatus = loading ? 'loading' : loadError ? 'error' : 'ready';

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.screen}>
      <AsyncState status={asyncStatus} error={loadError} onRetry={onRetryLoad}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardView}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Header */}
            <View style={styles.header}>
              <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                <Text style={styles.backText}>← Kembali</Text>
              </TouchableOpacity>
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>{subtitle}</Text>
            </View>

            {/* Template & Upload Card */}
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.cardTitle}>Sumber Data</Text>
              <Text style={styles.cardDesc}>{template.description}</Text>

              <View style={styles.buttonGrid}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Unduh Template CSV"
                  style={[styles.outlineBtn, styles.csvFileButton]}
                  onPress={() => {
                    void handleDownloadTemplate();
                  }}
                  disabled={downloadingTemplate}
                >
                  {downloadingTemplate ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <CoordinatorIconLabel icon="download" style={styles.outlineBtnText}>Unduh Template CSV</CoordinatorIconLabel>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Unggah File CSV"
                  style={[styles.primaryBtn, styles.csvFileButton]}
                  onPress={() => {
                    void handlePickCsv();
                  }}
                  disabled={pickingFile}
                >
                  {pickingFile ? (
                    <ActivityIndicator size="small" color={colors.onPrimary} />
                  ) : (
                    <CoordinatorIconLabel icon="upload" style={styles.primaryBtnText}>Unggah File CSV</CoordinatorIconLabel>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.secondaryActionRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.pillBtn}
                  onPress={() => {
                    setSummary(null);
                    onAddManualRow();
                  }}
                >
                  <Text style={styles.pillBtnText}>+ Tambah 1 Baris Manual</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showPasteBox }}
                  style={styles.pillBtn}
                  onPress={() => setShowPasteBox((v) => !v)}
                >
                  <CoordinatorIconLabel icon="clipboard" style={styles.pillBtnText}>
                    {showPasteBox ? 'Tutup Input Teks CSV' : 'Tempel Teks CSV'}
                  </CoordinatorIconLabel>
                </TouchableOpacity>
              </View>

              {showPasteBox ? (
                <View style={styles.pasteBox}>
                  <TextInput
                    style={styles.pasteInput}
                    multiline
                    numberOfLines={4}
                    placeholder={template.csvContent}
                    placeholderTextColor={colors.textMuted}
                    value={pasteText}
                    onChangeText={setPasteText}
                  />
                  <TouchableOpacity accessibilityRole="button" style={styles.primaryBtn} onPress={handleImportPasted}>
                    <Text style={styles.primaryBtnText}>Proses Teks CSV</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {fileBanner ? (
                <View
                  style={[
                    styles.bannerBox,
                    fileBanner.type === 'error' ? styles.bannerError : styles.bannerInfo,
                  ]}
                >
                  <Text
                    style={
                      fileBanner.type === 'error' ? styles.bannerErrorText : styles.bannerInfoText
                    }
                  >
                    {fileBanner.text}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Screen-specific defaults */}
            {configSection}

            {/* Staging Toolbar */}
            <View style={styles.card}>
              <View style={styles.stagingHeaderRow}>
                <Text accessibilityRole="header" style={styles.cardTitle}>
                  Tinjau Data ({rows.length} Baris)
                </Text>
                {rows.length > 0 ? (
                  <TouchableOpacity onPress={onClearRows}>
                    <Text style={styles.clearLink}>Bersihkan</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.statsWrap}>
                <View style={[styles.statPill, styles.statSuccess]}>
                  <Text style={styles.statSuccessText}>Siap Simpan: {readyRowsCount}</Text>
                </View>
                <View style={[styles.statPill, styles.statNeutral]}>
                  <Text style={styles.statNeutralText}>Ditolak: {deniedCount}</Text>
                </View>
                <View style={[styles.statPill, styles.statWarn]}>
                  <Text style={styles.statWarnText}>Duplikat: {duplicateCount}</Text>
                </View>
                <View style={[styles.statPill, styles.statDanger]}>
                  <Text style={styles.statDangerText}>Perlu Lengkapi: {invalidCount}</Text>
                </View>
              </View>

              {rows.length > 0 ? (
                <View style={styles.bulkActionRow}>
                  <TouchableOpacity accessibilityRole="button" style={[styles.bulkActionButton, styles.statSuccess]} onPress={onAcceptAllValid}>
                    <CoordinatorIconLabel icon="approve" style={styles.statSuccessText}>Terima Semua Baris Valid</CoordinatorIconLabel>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" style={[styles.bulkActionButton, styles.statDanger]} onPress={onDenyAll}>
                    <CoordinatorIconLabel icon="deny" style={styles.statDangerText}>Tolak Semua Baris</CoordinatorIconLabel>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>

            {/* Staging Rows inside ScrollView */}
            {rows.length === 0 ? (
              <View style={styles.emptyStageCard}>
                <Text style={styles.emptyStageTitle}>Belum ada data di staging</Text>
                <Text style={styles.emptyStageText}>
                  Unggah file CSV, tempel teks CSV, atau tekan &quot;+ Tambah 1 Baris Manual&quot; untuk mulai mengulas dan melengkapi data.
                </Text>
              </View>
            ) : (
              previewRows.map((row) => {
                const { isDuplicate } = row;
                const isDenied = !isDuplicate && row.decision === 'denied';
                const isAccepted = !isDuplicate && row.decision === 'accepted';
                const hasErrors = row.errors.length > 0;
                const badge = isDuplicate
                  ? { label: 'Duplikat', style: styles.badgeDenied, text: styles.badgeTextDenied }
                  : isDenied
                    ? { label: 'Ditolak', style: styles.badgeDenied, text: styles.badgeTextDenied }
                    : hasErrors
                      ? { label: 'Perlu Dilengkapi', style: styles.badgeDanger, text: styles.badgeTextDanger }
                      : { label: 'Diterima & Valid', style: styles.badgeSuccess, text: styles.badgeTextSuccess };

                return (
                  <View
                    key={row.rowKey}
                    style={[
                      styles.rowCard,
                      isDuplicate && styles.rowCardDuplicate,
                      isDenied && styles.rowCardDenied,
                      isAccepted && hasErrors && styles.rowCardAttention,
                    ]}
                  >
                    <View style={styles.rowHeader}>
                      <View style={styles.rowTitleWrap}>
                        <Text style={styles.rowNumber}>Baris #{row.rowNumber}</Text>
                        <Text style={styles.rowPreviewTitle} numberOfLines={1}>
                          {rowLabel(row)}
                        </Text>
                      </View>
                      <View style={[styles.rowBadge, badge.style]}>
                        <Text style={[styles.rowBadgeText, badge.text]}>{badge.label}</Text>
                      </View>
                    </View>

                    {/* Accept / Deny Controls */}
                    <View style={styles.decisionRow}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityState={{ disabled: isDuplicate, selected: isAccepted }}
                        disabled={isDuplicate}
                        style={[
                          styles.decisionBtn,
                          isAccepted && styles.decisionAcceptActive,
                          isDuplicate && styles.duplicateControl,
                        ]}
                        onPress={() => onToggleDecision(row.rowKey, 'accepted')}
                      >
                        <Text
                          style={[
                            styles.decisionText,
                            isAccepted && styles.decisionAcceptTextActive,
                          ]}
                        >
                          ✓ Accept
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityState={{ disabled: isDuplicate, selected: isDenied }}
                        disabled={isDuplicate}
                        style={[
                          styles.decisionBtn,
                          isDenied && styles.decisionDenyActive,
                          isDuplicate && styles.duplicateControl,
                        ]}
                        onPress={() => onToggleDecision(row.rowKey, 'denied')}
                      >
                        <Text
                          style={[
                            styles.decisionText,
                            isDenied && styles.decisionDenyTextActive,
                          ]}
                        >
                          ✕ Deny
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityState={{ disabled: isDuplicate }}
                        disabled={isDuplicate}
                        style={[styles.removeRowBtn, isDuplicate && styles.duplicateControl]}
                        onPress={() => onRemoveRow(row.rowKey)}
                      >
                        <Text style={styles.removeRowText}>Hapus</Text>
                      </TouchableOpacity>
                    </View>

                    {/* Editable Fields */}
                    <View style={styles.fieldsWrap}>{renderRowFields(row)}</View>

                    {/* Warnings & Validation Errors */}
                    {row.isDuplicate && row.duplicateReason ? (
                      <View style={[styles.warnBox, styles.duplicateControl]}>
                        <CoordinatorIconLabel icon="warning" style={styles.duplicateNoticeText}>{row.duplicateReason}</CoordinatorIconLabel>
                      </View>
                    ) : null}

                    {row.warnings.map((w, idx) => (
                      <View key={`w-${idx}`} style={[styles.warnBox, isDuplicate && styles.duplicateControl]}>
                        <CoordinatorIconLabel icon="info" style={isDuplicate ? styles.duplicateNoticeText : styles.warnText}>{w}</CoordinatorIconLabel>
                      </View>
                    ))}

                    {row.errors.length > 0 ? (
                      <View style={[styles.errBox, isDuplicate && styles.duplicateControl]}>
                        {row.errors.map((err, idx) => (
                          <Text key={`e-${idx}`} style={isDuplicate ? styles.duplicateNoticeText : styles.errText}>
                            • {err}
                          </Text>
                        ))}
                      </View>
                    ) : null}

                    {row.commitStatus !== 'idle' && row.commitMessage ? (
                      <View
                        style={[
                          styles.commitStrip,
                          row.commitStatus === 'saved'
                            ? styles.commitSaved
                            : row.commitStatus === 'failed'
                              ? styles.commitFailed
                              : styles.commitSkipped,
                          isDuplicate && styles.duplicateControl,
                        ]}
                      >
                        <Text style={styles.commitStripText}>{row.commitMessage}</Text>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}

            {/* Commit Button */}
            {rows.length > 0 ? (
              <TouchableOpacity
                style={[
                  styles.commitBtn,
                  (committing || readyRowsCount === 0) && styles.disabledBtn,
                ]}
                onPress={() => setConfirmVisible(true)}
                disabled={committing || readyRowsCount === 0}
                activeOpacity={0.85}
              >
                {committing ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={styles.commitBtnText}>
                    Simpan {readyRowsCount} Baris Valid ke Firestore
                  </Text>
                )}
              </TouchableOpacity>
            ) : null}

            {/* Commit Summary Card (S4-SRS-20) */}
            {summary ? (
              <View style={styles.summaryCard}>
                <Text style={styles.summaryTitle}>Ringkasan Hasil Batch Commit</Text>
                <View style={styles.summaryGrid}>
                  <Text style={styles.summaryMetric}>Total Baris: {summary.totalRows}</Text>
                  <Text style={[styles.summaryMetric, styles.metricSuccess]}>
                    Tersimpan: {summary.savedCount}
                  </Text>
                  <Text style={styles.summaryMetric}>Ditolak: {summary.deniedCount}</Text>
                  <Text style={[styles.summaryMetric, styles.metricWarn]}>
                    Duplikat Dilewati: {summary.duplicateCount}
                  </Text>
                  <Text style={[styles.summaryMetric, styles.metricDanger]}>
                    Gagal: {summary.failedCount}
                  </Text>
                </View>

                <View style={styles.summaryList}>
                  {summary.details.map((item) => (
                    <View key={item.rowKey} style={styles.summaryRow}>
                      <Text style={styles.summaryRowTitle}>
                        #{item.rowNumber} · {item.label}
                      </Text>
                      <Text style={styles.summaryRowMsg}>
                        [{item.status.toUpperCase()}] {item.message}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </AsyncState>

      <ConfirmModal
        visible={confirmVisible}
        title="Konfirmasi Simpan Batch"
        message={`Akan menyimpan ${readyRowsCount} baris valid yang berstatus Accept ke Firestore. ${deniedCount} baris berstatus Deny dan ${duplicateCount + invalidCount} baris duplikat/tidak valid tidak akan disimpan.`}
        confirmLabel="Simpan Sekarang"
        cancelLabel="Tinjau Lagi"
        onConfirm={() => {
          void handleConfirmCommit();
        }}
        onCancel={() => setConfirmVisible(false)}
      />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  keyboardView: { flex: 1 },
  scrollContent: { ...contentColumn, padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md },
  header: { gap: spacing.xs },
  backButton: { minHeight: dimensions.touchTarget, justifyContent: 'center', alignSelf: 'flex-start', paddingVertical: spacing.xs },
  backText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  title: { ...typography.screenTitle, color: colors.text },
  subtitle: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  card: { ...panelStyle(colors), gap: spacing.sm },
  cardTitle: { ...typography.sectionTitle, color: colors.text },
  cardDesc: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  buttonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  csvFileButton: { flexGrow: 1, flexBasis: 140 },
  outlineBtn: {
    minHeight: dimensions.touchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  outlineBtnText: { color: colors.primary, fontWeight: '700', fontSize: 13, textAlign: 'center' },
  primaryBtn: {
    minHeight: dimensions.touchTarget,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  primaryBtnText: { color: colors.onPrimary, fontWeight: '700', fontSize: 13, textAlign: 'center' },
  secondaryActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  pillBtn: {
    minHeight: dimensions.touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.xs + 3,
    borderRadius: radius.full,
    backgroundColor: colors.neutralBg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  pillBtnText: { fontSize: 12, fontWeight: '600', color: colors.text },
  pasteBox: { gap: spacing.sm, marginTop: spacing.xs },
  pasteInput: { ...fieldStyle(colors), minHeight: 120, textAlignVertical: 'top' },
  bannerBox: { padding: spacing.sm, borderRadius: radius.md, borderWidth: 1 },
  bannerInfo: { backgroundColor: colors.primaryLight, borderColor: colors.infoBorder },
  bannerError: { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
  bannerInfoText: { fontSize: 12, color: colors.primary, fontWeight: '600' },
  bannerErrorText: { fontSize: 12, color: colors.dangerText, fontWeight: '600' },
  stagingHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  clearLink: { fontSize: 13, color: colors.dangerText, fontWeight: '700' },
  statsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  statPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  statSuccess: { backgroundColor: colors.successBg, borderColor: colors.successBorder },
  statSuccessText: { fontSize: 12, fontWeight: '700', color: colors.successText },
  statNeutral: { backgroundColor: colors.neutralBg, borderColor: colors.neutralBorder },
  statNeutralText: { fontSize: 12, fontWeight: '700', color: colors.neutralText },
  statWarn: { backgroundColor: colors.warningBg, borderColor: colors.warningBorder },
  statWarnText: { fontSize: 12, fontWeight: '700', color: colors.warningText },
  statDanger: { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
  statDangerText: { fontSize: 12, fontWeight: '700', color: colors.dangerText },
  bulkActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  bulkActionButton: {
    flexGrow: 1,
    flexBasis: 140,
    minHeight: dimensions.touchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStageCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    alignItems: 'center',
    gap: spacing.xs,
  },
  emptyStageTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  emptyStageText: { fontSize: 13, color: colors.textMuted, textAlign: 'center', lineHeight: 19 },
  rowCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  rowCardDenied: {
    opacity: 0.7,
    backgroundColor: colors.neutralBg,
  },
  rowCardDuplicate: { backgroundColor: colors.neutralBg, borderColor: colors.neutralBorder },
  duplicateControl: { backgroundColor: colors.disabledBg, borderColor: colors.neutralBorder },
  duplicateNoticeText: { fontSize: 12, color: colors.disabledText },
  rowCardAttention: {
    borderColor: colors.warning,
  },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  rowTitleWrap: { flex: 1 },
  rowNumber: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  rowPreviewTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  rowBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  badgeSuccess: { backgroundColor: colors.successBg, borderColor: colors.successBorder },
  badgeTextSuccess: { color: colors.successText },
  badgeDenied: { backgroundColor: colors.neutralBg, borderColor: colors.neutralBorder },
  badgeTextDenied: { color: colors.neutralText },
  badgeDanger: { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
  badgeTextDanger: { color: colors.dangerText },
  rowBadgeText: { fontSize: 11, fontWeight: '700' },
  decisionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, alignItems: 'center' },
  decisionBtn: {
    flex: 1,
    minHeight: dimensions.touchTarget,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  decisionAcceptActive: { backgroundColor: colors.successBg, borderColor: colors.success },
  decisionDenyActive: { backgroundColor: colors.dangerBg, borderColor: colors.danger },
  decisionText: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  decisionAcceptTextActive: { color: colors.successText },
  decisionDenyTextActive: { color: colors.dangerText },
  removeRowBtn: {
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeRowText: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  fieldsWrap: { gap: spacing.xs },
  warnBox: {
    padding: spacing.xs + 2,
    borderRadius: radius.sm,
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: colors.warningBorder,
  },
  warnText: { fontSize: 12, color: colors.warningText },
  errBox: {
    padding: spacing.xs + 2,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    gap: 2,
  },
  errText: { fontSize: 12, color: colors.dangerText },
  commitStrip: { padding: spacing.xs + 2, borderRadius: radius.sm },
  commitSaved: { backgroundColor: colors.successBg },
  commitFailed: { backgroundColor: colors.dangerBg },
  commitSkipped: { backgroundColor: colors.neutralBg },
  commitStripText: { fontSize: 12, fontWeight: '600', color: colors.text },
  commitBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    minHeight: dimensions.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  disabledBtn: { opacity: 0.5 },
  commitBtnText: { color: colors.onPrimary, fontSize: 15, fontWeight: '700' },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary,
    gap: spacing.sm,
    ...shadows.md,
  },
  summaryTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  summaryMetric: { fontSize: 13, fontWeight: '700', color: colors.text },
  metricSuccess: { color: colors.successText },
  metricWarn: { color: colors.warningText },
  metricDanger: { color: colors.dangerText },
  summaryList: { gap: spacing.xs, marginTop: spacing.xs },
  summaryRow: {
    padding: spacing.xs + 2,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryRowTitle: { fontSize: 12, fontWeight: '700', color: colors.text },
  summaryRowMsg: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
}));
