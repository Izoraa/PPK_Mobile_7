import { usePreventRemove, useRouter } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ActionButton } from "@/components/common/ActionButton";
import { AsyncState } from "@/components/common/AsyncState";
import { SnackbarHost, useSnackbar } from "@/components/common/Snackbar";
import { CoordinatorIconLabel } from "@/features/coordinator/components/CoordinatorIconLabel";
import { useApp } from "@/state/AppContext";
import { dimensions, radius, shadows, spacing, typography } from "@/theme";
import {
  contentColumn,
  createThemedStyles,
  fieldStyle,
  panelStyle,
  usePalette,
} from "@/theme/styles";
import type { AppErrorCode } from "@/types";
import {
  BULK_CSV_TEMPLATES,
  downloadCsvTemplate,
  pickAndReadCsvFile,
} from "../csv";
import type {
  BulkCommitSummary,
  BulkFlowKind,
  BulkStagedRow,
  RowDecision,
} from "../types";

interface Props<TData> {
  kind: BulkFlowKind;
  title: string;
  subtitle: string;
  loading: boolean;
  loadError: { code: AppErrorCode; retryable: boolean } | null;
  onRetryLoad: () => void;
  rows: BulkStagedRow<TData>[];
  onLoadCsvText: (csvText: string) => number;
  onAddManualRow: () => void;
  onToggleDecision: (rowKey: string, decision: RowDecision) => void;
  onAcceptAllValid: () => void;
  onDenyAll: () => void;
  onClearRows: () => void;
  onRemoveRow: (rowKey: string) => void;
  onCommit: () => Promise<BulkCommitSummary | null>;
  configSection?: ReactNode;
  renderRowFields: (
    row: BulkStagedRow<TData>,
    fieldsDisabled: boolean,
  ) => ReactNode;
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
  const showSnackbar = useSnackbar();
  const colors = usePalette();
  const router = useRouter();
  const { currentUser } = useApp();
  const template = BULK_CSV_TEMPLATES[kind];

  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [pickingFile, setPickingFile] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteError, setPasteError] = useState(false);
  const [step, setStep] = useState<"input" | "review">("input");
  const [committing, setCommitting] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [summary, setSummary] = useState<BulkCommitSummary | null>(null);
  const submissionInProgress = useRef(false);

  usePreventRemove(committing);

  const readyRowsCount = rows.filter(
    (r) =>
      r.decision === "accepted" &&
      r.errors.length === 0 &&
      !r.isDuplicate &&
      r.commitStatus !== "saved",
  ).length;
  const duplicateRows = rows.filter((row) => row.isDuplicate);
  const previewRows = rows
    .filter((row) => !row.isDuplicate)
    .concat(duplicateRows);
  const duplicateCount = duplicateRows.length;
  const deniedCount = rows.filter(
    (r) => r.decision === "denied" && !r.isDuplicate,
  ).length;
  const invalidCount = rows.filter(
    (r) => r.decision === "accepted" && r.errors.length > 0 && !r.isDuplicate,
  ).length;

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    const res = await downloadCsvTemplate(kind);
    setDownloadingTemplate(false);

    if (res.ok) {
      showSnackbar("success", `Template "${template.filename}" siap.`);
    } else {
      showSnackbar("error", res.message);
    }
  };

  const importCsv = (text: string) => {
    if (onLoadCsvText(text) === 0) {
      showSnackbar("error", "CSV tidak berisi baris yang dapat ditinjau.");
      return false;
    }
    setSummary(null);
    showSnackbar("success", "Data CSV berhasil dimuat.");
    return true;
  };

  const handlePickCsv = async () => {
    setPickingFile(true);
    const res = await pickAndReadCsvFile();
    setPickingFile(false);

    if (!res.ok) {
      showSnackbar("error", res.message);
      return;
    }
    if (res.canceled) return;

    importCsv(res.content);
  };

  const handleImportPasted = () => {
    if (!pasteText.trim()) {
      setPasteError(true);
      return;
    }
    if (importCsv(pasteText)) setShowPasteBox(false);
  };

  const handleConfirmCommit = async () => {
    if (submissionInProgress.current || !confirmVisible || readyRowsCount === 0)
      return;
    submissionInProgress.current = true;
    setCommitting(true);
    setConfirmVisible(false);
    try {
      const result = await onCommit();
      if (!result) {
        showSnackbar("error", "Batch belum dapat disimpan. Coba lagi.");
        return;
      }
      setSummary(result);
      const newlySaved =
        result.savedCount -
        rows.filter((row) => row.commitStatus === "saved").length;
      if (result.failedCount > 0) {
        showSnackbar(
          "error",
          `${newlySaved} baris tersimpan, ${result.failedCount} gagal. Periksa ringkasan batch.`,
        );
      } else if (newlySaved > 0) {
        showSnackbar("success", `${newlySaved} baris berhasil disimpan.`);
      } else {
        showSnackbar(
          "info",
          "Tidak ada baris baru yang disimpan. Periksa ringkasan batch.",
        );
      }
    } catch {
      showSnackbar(
        "error",
        "Batch belum dapat disimpan. Periksa koneksi lalu coba lagi.",
      );
    } finally {
      submissionInProgress.current = false;
      setCommitting(false);
    }
  };

  const close = () => {
    if (submissionInProgress.current || pickingFile) return;
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/coordinator-classes");
  };

  const goBack = () => {
    if (submissionInProgress.current) return;
    if (confirmVisible) setConfirmVisible(false);
    else if (step === "review") setStep("input");
    else close();
  };

  if (currentUser?.role !== "coordinator") {
    return (
      <SafeAreaView
        edges={["top", "left", "right", "bottom"]}
        style={styles.screen}
      >
        <AsyncState
          status="error"
          error={{ code: "FORBIDDEN", retryable: false }}
        />
      </SafeAreaView>
    );
  }

  const asyncStatus = loading ? "loading" : loadError ? "error" : "ready";

  return (
    <Modal visible transparent animationType="slide" onRequestClose={goBack}>
      <SafeAreaView style={styles.modalBackdrop}>
        <View accessibilityViewIsModal style={styles.modalPanel}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            <Text style={styles.subtitle}>
              {step === "input"
                ? "1 dari 2 · Masukkan data"
                : "2 dari 2 · Tinjau dan konfirmasi"}
            </Text>
          </View>
          <AsyncState
            status={asyncStatus}
            error={loadError}
            onRetry={onRetryLoad}
          >
            <KeyboardAvoidingView
              behavior={Platform.select({ ios: "padding", android: "height" })}
              style={styles.keyboardView}
            >
              <ScrollView
                key={
                  confirmVisible ? "confirmation" : committing ? "saving" : step
                }
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
              >
                {committing ? (
                  <View style={styles.card} accessibilityLiveRegion="polite">
                    <ActivityIndicator color={colors.primary} />
                    <Text style={styles.cardDesc}>Menyimpan data…</Text>
                  </View>
                ) : confirmVisible ? (
                  <View style={styles.card}>
                    <Text accessibilityRole="header" style={styles.cardTitle}>
                      Konfirmasi Penyimpanan
                    </Text>
                    <Text style={styles.cardDesc}>
                      {readyRowsCount} baris valid akan disimpan. {deniedCount}{" "}
                      ditolak, {duplicateCount} duplikat, dan {invalidCount}{" "}
                      belum valid akan dilewati.
                    </Text>
                  </View>
                ) : step === "input" ? (
                  <>
                    <Text style={styles.subtitle}>{subtitle}</Text>
                    {/* Template & Upload Card */}
                    <View style={styles.card}>
                      <Text accessibilityRole="header" style={styles.cardTitle}>
                        Sumber Data
                      </Text>
                      <Text style={styles.cardDesc}>
                        {template.description}
                      </Text>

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
                            <ActivityIndicator
                              size="small"
                              color={colors.primary}
                            />
                          ) : (
                            <CoordinatorIconLabel
                              icon="download"
                              style={styles.outlineBtnText}
                            >
                              Unduh Template CSV
                            </CoordinatorIconLabel>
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
                            <ActivityIndicator
                              size="small"
                              color={colors.onPrimary}
                            />
                          ) : (
                            <CoordinatorIconLabel
                              icon="upload"
                              style={styles.primaryBtnText}
                            >
                              Unggah File CSV
                            </CoordinatorIconLabel>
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
                          <Text style={styles.pillBtnText}>
                            + Tambah 1 Baris Manual
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityState={{ expanded: showPasteBox }}
                          style={styles.pillBtn}
                          onPress={() => setShowPasteBox((v) => !v)}
                        >
                          <CoordinatorIconLabel
                            icon="clipboard"
                            style={styles.pillBtnText}
                          >
                            {showPasteBox
                              ? "Tutup Input Teks CSV"
                              : "Tempel Teks CSV"}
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
                            onChangeText={(value) => {
                              setPasteText(value);
                              setPasteError(false);
                            }}
                          />
                          {pasteError ? (
                            <Text style={styles.pasteError}>
                              Tempel teks CSV terlebih dahulu.
                            </Text>
                          ) : null}
                          <TouchableOpacity
                            accessibilityRole="button"
                            style={styles.primaryBtn}
                            onPress={handleImportPasted}
                          >
                            <Text style={styles.primaryBtnText}>
                              Proses Teks CSV
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ) : null}
                    </View>

                    {/* Screen-specific defaults */}
                    {configSection}

                    {previewRows
                      .filter((row) => row.source === "manual")
                      .map((row) => {
                        const fieldsDisabled =
                          row.isDuplicate ||
                          row.decision === "denied" ||
                          row.commitStatus === "saved";
                        return (
                          <View
                            key={row.rowKey}
                            style={[
                              styles.card,
                              fieldsDisabled && styles.rowCardReadOnly,
                            ]}
                          >
                            <Text
                              accessibilityRole="header"
                              style={styles.cardTitle}
                            >
                              Baris manual #{row.rowNumber}
                            </Text>
                            {row.isDuplicate ? (
                              <Text style={styles.duplicateNoticeText}>
                                Duplikat · {row.duplicateReason}
                              </Text>
                            ) : null}
                            {renderRowFields(row, fieldsDisabled)}
                          </View>
                        );
                      })}

                    <Text
                      accessibilityLiveRegion="polite"
                      style={styles.subtitle}
                    >
                      {rows.length} baris siap ditinjau
                    </Text>
                  </>
                ) : (
                  <>
                    {/* Staging Toolbar */}
                    <View style={styles.card}>
                      <View style={styles.stagingHeaderRow}>
                        <Text
                          accessibilityRole="header"
                          style={styles.cardTitle}
                        >
                          Tinjau Data ({rows.length} Baris)
                        </Text>
                        {rows.length > 0 ? (
                          <TouchableOpacity
                            accessibilityRole="button"
                            onPress={() => {
                              onClearRows();
                              setSummary(null);
                              setStep("input");
                            }}
                          >
                            <Text style={styles.clearLink}>Bersihkan</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>

                      <View style={styles.statsWrap}>
                        {summary && summary.savedCount > 0 ? (
                          <View style={[styles.statPill, styles.statSuccess]}>
                            <Text style={styles.statSuccessText}>
                              Tersimpan: {summary.savedCount}
                            </Text>
                          </View>
                        ) : null}
                        <View style={[styles.statPill, styles.statSuccess]}>
                          <Text style={styles.statSuccessText}>
                            Siap Simpan: {readyRowsCount}
                          </Text>
                        </View>
                        <View style={[styles.statPill, styles.statNeutral]}>
                          <Text style={styles.statNeutralText}>
                            Ditolak: {deniedCount}
                          </Text>
                        </View>
                        <View style={[styles.statPill, styles.statWarn]}>
                          <Text style={styles.statWarnText}>
                            Duplikat: {duplicateCount}
                          </Text>
                        </View>
                        <View style={[styles.statPill, styles.statDanger]}>
                          <Text style={styles.statDangerText}>
                            Perlu Lengkapi: {invalidCount}
                          </Text>
                        </View>
                      </View>

                      {/* {rows.length > 0 ? (
                          <View style={styles.bulkActionRow}>
                            <TouchableOpacity accessibilityRole="button" style={[styles.bulkActionButton, styles.statSuccess]} onPress={onAcceptAllValid}>
                              <CoordinatorIconLabel icon="approve" style={styles.statSuccessText}>Terima Semua Baris Valid</CoordinatorIconLabel>
                            </TouchableOpacity>
                            <TouchableOpacity accessibilityRole="button" style={[styles.bulkActionButton, styles.statDanger]} onPress={onDenyAll}>
                              <CoordinatorIconLabel icon="deny" style={styles.statDangerText}>Tolak Semua Baris</CoordinatorIconLabel>
                            </TouchableOpacity>
                          </View>
                        ) : null} */}
                    </View>

                    {/* Staging Rows inside ScrollView */}
                    {rows.length === 0 ? (
                      <View style={styles.emptyStageCard}>
                        <Text style={styles.emptyStageTitle}>
                          Belum ada data di staging
                        </Text>
                        <Text style={styles.emptyStageText}>
                          Unggah file CSV, tempel teks CSV, atau tekan &quot;+
                          Tambah 1 Baris Manual&quot; untuk mulai mengulas dan
                          melengkapi data.
                        </Text>
                      </View>
                    ) : (
                      previewRows.map((row) => {
                        const { isDuplicate } = row;
                        const isSaved = row.commitStatus === "saved";
                        const decisionsDisabled = isDuplicate || isSaved;
                        const isDenied =
                          !decisionsDisabled && row.decision === "denied";
                        const isAccepted =
                          !decisionsDisabled && row.decision === "accepted";
                        const hasErrors = row.errors.length > 0;
                        const badge = isDuplicate
                          ? {
                              label: "Duplikat",
                              style: styles.badgeDuplicate,
                              text: styles.badgeTextDuplicate,
                            }
                          : isSaved
                            ? {
                                label: "Tersimpan",
                                style: styles.badgeSuccess,
                                text: styles.badgeTextSuccess,
                              }
                            : isDenied
                              ? {
                                  label: "Ditandai untuk ditolak",
                                  style: styles.badgeDanger,
                                  text: styles.badgeTextDanger,
                                }
                              : hasErrors
                                ? {
                                    label: "Perlu Dilengkapi",
                                    style: styles.badgeDanger,
                                    text: styles.badgeTextDanger,
                                  }
                                : {
                                    label: "Diterima & Valid",
                                    style: styles.badgeSuccess,
                                    text: styles.badgeTextSuccess,
                                  };

                        return (
                          <View
                            key={row.rowKey}
                            style={[
                              styles.rowCard,
                              !isAccepted && styles.rowCardReadOnly,
                              isAccepted &&
                                hasErrors &&
                                styles.rowCardAttention,
                            ]}
                          >
                            <View style={styles.rowHeader}>
                              <View style={styles.rowTitleWrap}>
                                <Text style={styles.rowNumber}>
                                  Baris #{row.rowNumber}
                                </Text>
                                <Text
                                  style={styles.rowPreviewTitle}
                                  numberOfLines={1}
                                >
                                  {rowLabel(row)}
                                </Text>
                              </View>
                              <View style={[styles.rowBadge, badge.style]}>
                                <Text style={[styles.rowBadgeText, badge.text]}>
                                  {badge.label}
                                </Text>
                              </View>
                            </View>

                            {/* Accept / Deny Controls */}
                            <View style={styles.decisionRow}>
                              <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityState={{
                                  disabled: decisionsDisabled,
                                  selected: isAccepted,
                                }}
                                disabled={decisionsDisabled}
                                style={[
                                  styles.decisionBtn,
                                  isAccepted && styles.decisionAcceptActive,
                                  decisionsDisabled && styles.duplicateControl,
                                ]}
                                onPress={() =>
                                  onToggleDecision(row.rowKey, "accepted")
                                }
                              >
                                <Text
                                  style={[
                                    styles.decisionText,
                                    isAccepted &&
                                      styles.decisionAcceptTextActive,
                                  ]}
                                >
                                  ✓ Accept
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityState={{
                                  disabled: decisionsDisabled,
                                  selected: isDenied,
                                }}
                                disabled={decisionsDisabled}
                                style={[
                                  styles.decisionBtn,
                                  isDenied && styles.decisionDenyActive,
                                  decisionsDisabled && styles.duplicateControl,
                                ]}
                                onPress={() =>
                                  onToggleDecision(row.rowKey, "denied")
                                }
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
                                accessibilityState={{
                                  disabled: decisionsDisabled,
                                }}
                                disabled={decisionsDisabled}
                                style={[
                                  styles.removeRowBtn,
                                  decisionsDisabled && styles.duplicateControl,
                                ]}
                                onPress={() => onRemoveRow(row.rowKey)}
                              >
                                <Text style={styles.removeRowText}>Hapus</Text>
                              </TouchableOpacity>
                            </View>

                            {/* Editable Fields */}
                            <View style={styles.fieldsWrap}>
                              {renderRowFields(row, !isAccepted)}
                            </View>

                            {/* Warnings & Validation Errors */}
                            {row.isDuplicate && row.duplicateReason ? (
                              <View
                                style={[
                                  styles.warnBox,
                                  styles.duplicateControl,
                                ]}
                              >
                                <CoordinatorIconLabel
                                  icon="warning"
                                  style={styles.duplicateNoticeText}
                                >
                                  {row.duplicateReason}
                                </CoordinatorIconLabel>
                              </View>
                            ) : null}

                            {row.warnings.map((w, idx) => (
                              <View
                                key={`w-${idx}`}
                                style={[
                                  styles.warnBox,
                                  isDuplicate && styles.duplicateControl,
                                ]}
                              >
                                <CoordinatorIconLabel
                                  icon="info"
                                  style={
                                    isDuplicate
                                      ? styles.duplicateNoticeText
                                      : styles.warnText
                                  }
                                >
                                  {w}
                                </CoordinatorIconLabel>
                              </View>
                            ))}

                            {row.errors.length > 0 ? (
                              <View
                                style={[
                                  styles.errBox,
                                  isDuplicate && styles.duplicateControl,
                                ]}
                              >
                                {row.errors.map((err, idx) => (
                                  <Text
                                    key={`e-${idx}`}
                                    style={
                                      isDuplicate
                                        ? styles.duplicateNoticeText
                                        : styles.errText
                                    }
                                  >
                                    • {err}
                                  </Text>
                                ))}
                              </View>
                            ) : null}

                            {row.commitStatus !== "idle" &&
                            row.commitMessage ? (
                              <View
                                style={[
                                  styles.commitStrip,
                                  row.commitStatus === "saved"
                                    ? styles.commitSaved
                                    : row.commitStatus === "failed"
                                      ? styles.commitFailed
                                      : styles.commitSkipped,
                                  isDuplicate && styles.duplicateControl,
                                ]}
                              >
                                <Text style={styles.commitStripText}>
                                  {row.commitMessage}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        );
                      })
                    )}

                    {/* Commit Summary Card (S4-SRS-20) */}
                    {summary ? (
                      <View style={styles.summaryCard}>
                        <Text style={styles.summaryTitle}>
                          Ringkasan Hasil Batch Commit
                        </Text>
                        <View style={styles.summaryGrid}>
                          <Text style={styles.summaryMetric}>
                            Total Baris: {summary.totalRows}
                          </Text>
                          <Text
                            style={[styles.summaryMetric, styles.metricSuccess]}
                          >
                            Tersimpan: {summary.savedCount}
                          </Text>
                          <Text style={styles.summaryMetric}>
                            Ditolak: {summary.deniedCount}
                          </Text>
                          <Text
                            style={[styles.summaryMetric, styles.metricWarn]}
                          >
                            Duplikat Dilewati: {summary.duplicateCount}
                          </Text>
                          <Text
                            style={[styles.summaryMetric, styles.metricDanger]}
                          >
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
                  </>
                )}
              </ScrollView>
              <View style={styles.footer}>
                {!committing ? (
                  <View style={styles.footerActions}>
                    {confirmVisible ? (
                      <>
                        <ActionButton
                          label="Tinjau Lagi"
                          variant="secondary"
                          onPress={goBack}
                        />
                        <ActionButton
                          label="Simpan Sekarang"
                          disabled={readyRowsCount === 0}
                          onPress={handleConfirmCommit}
                        />
                      </>
                    ) : (
                      <>
                        <ActionButton
                          label={
                            summary && readyRowsCount === 0 && step === "review"
                              ? "Tutup"
                              : "Batal"
                          }
                          variant="secondary"
                          disabled={pickingFile}
                          onPress={close}
                        />
                        {step === "review" ? (
                          <>
                            <ActionButton
                              label="Kembali"
                              variant="secondary"
                              onPress={goBack}
                            />
                            <ActionButton
                              label={`Simpan ${readyRowsCount} Baris`}
                              disabled={readyRowsCount === 0}
                              onPress={() => setConfirmVisible(true)}
                            />
                          </>
                        ) : (
                          <ActionButton
                            label="Lanjut"
                            disabled={rows.length === 0 || pickingFile}
                            onPress={() => setStep("review")}
                          />
                        )}
                      </>
                    )}
                  </View>
                ) : null}
              </View>
            </KeyboardAvoidingView>
          </AsyncState>
          {asyncStatus !== "ready" ? (
            <View style={styles.footer}>
              <ActionButton label="Batal" variant="secondary" onPress={close} />
            </View>
          ) : null}
          <SnackbarHost layer="modal" />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  keyboardView: { flex: 1 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    alignItems: "center",
    padding: spacing.sm,
  },
  modalPanel: {
    ...contentColumn,
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  scrollContent: { padding: spacing.md, gap: spacing.md },
  header: {
    gap: spacing.xs,
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  footer: {
    padding: spacing.sm,
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  footerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: spacing.xs,
  },
  title: { ...typography.screenTitle, color: colors.text },
  subtitle: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  card: { ...panelStyle(colors), gap: spacing.sm },
  cardTitle: { ...typography.sectionTitle, color: colors.text },
  cardDesc: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  buttonGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  csvFileButton: { flexGrow: 1, flexBasis: 140 },
  outlineBtn: {
    minHeight: dimensions.touchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  outlineBtnText: {
    color: colors.primary,
    fontWeight: "700",
    fontSize: 13,
    textAlign: "center",
  },
  primaryBtn: {
    minHeight: dimensions.touchTarget,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  primaryBtnText: {
    color: colors.onPrimary,
    fontWeight: "700",
    fontSize: 13,
    textAlign: "center",
  },
  secondaryActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  pillBtn: {
    minHeight: dimensions.touchTarget,
    justifyContent: "center",
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.xs + 3,
    borderRadius: radius.full,
    backgroundColor: colors.neutralBg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  pillBtnText: { fontSize: 12, fontWeight: "600", color: colors.text },
  pasteBox: { gap: spacing.sm, marginTop: spacing.xs },
  pasteInput: {
    ...fieldStyle(colors),
    minHeight: 120,
    textAlignVertical: "top",
  },
  pasteError: { ...typography.caption, color: colors.dangerText },
  stagingHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  clearLink: { fontSize: 13, color: colors.dangerText, fontWeight: "700" },
  statsWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  statPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  statSuccess: {
    backgroundColor: colors.successBg,
    borderColor: colors.successBorder,
  },
  statSuccessText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.successText,
  },
  statNeutral: {
    backgroundColor: colors.neutralBg,
    borderColor: colors.neutralBorder,
  },
  statNeutralText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.neutralText,
  },
  statWarn: {
    backgroundColor: colors.warningBg,
    borderColor: colors.warningBorder,
  },
  statWarnText: { fontSize: 12, fontWeight: "700", color: colors.warningText },
  statDanger: {
    backgroundColor: colors.dangerBg,
    borderColor: colors.dangerBorder,
  },
  statDangerText: { fontSize: 12, fontWeight: "700", color: colors.dangerText },
  bulkActionRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  bulkActionButton: {
    flexGrow: 1,
    flexBasis: 140,
    minHeight: dimensions.touchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyStageCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.borderStrong,
    alignItems: "center",
    gap: spacing.xs,
  },
  emptyStageTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  emptyStageText: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: "center",
    lineHeight: 19,
  },
  rowCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  rowCardReadOnly: {
    backgroundColor: colors.neutralBg,
    borderColor: colors.neutralBorder,
  },
  duplicateControl: {
    backgroundColor: colors.disabledBg,
    borderColor: colors.neutralBorder,
  },
  duplicateNoticeText: { fontSize: 12, color: colors.disabledText },
  rowCardAttention: {
    borderColor: colors.warning,
  },
  rowHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  rowTitleWrap: { flex: 1 },
  rowNumber: { fontSize: 11, fontWeight: "700", color: colors.textMuted },
  rowPreviewTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  rowBadge: {
    flexShrink: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  badgeSuccess: {
    backgroundColor: colors.successBg,
    borderColor: colors.successBorder,
  },
  badgeTextSuccess: { color: colors.successText },
  badgeDuplicate: {
    backgroundColor: colors.neutralBg,
    borderColor: colors.neutralBorder,
  },
  badgeTextDuplicate: { color: colors.neutralText },
  badgeDanger: {
    backgroundColor: colors.dangerBg,
    borderColor: colors.dangerBorder,
  },
  badgeTextDanger: { color: colors.dangerText },
  rowBadgeText: { fontSize: 11, fontWeight: "700" },
  decisionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    alignItems: "center",
  },
  decisionBtn: {
    flex: 1,
    minHeight: dimensions.touchTarget,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  decisionAcceptActive: {
    backgroundColor: colors.successBg,
    borderColor: colors.success,
  },
  decisionDenyActive: {
    backgroundColor: colors.dangerBg,
    borderColor: colors.danger,
  },
  decisionText: { fontSize: 12, fontWeight: "700", color: colors.textMuted },
  decisionAcceptTextActive: { color: colors.successText },
  decisionDenyTextActive: { color: colors.dangerText },
  removeRowBtn: {
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  removeRowText: { fontSize: 12, fontWeight: "600", color: colors.textMuted },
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
  commitStripText: { fontSize: 12, fontWeight: "600", color: colors.text },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary,
    gap: spacing.sm,
    ...shadows.md,
  },
  summaryTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  summaryMetric: { fontSize: 13, fontWeight: "700", color: colors.text },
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
  summaryRowTitle: { fontSize: 12, fontWeight: "700", color: colors.text },
  summaryRowMsg: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
}));
