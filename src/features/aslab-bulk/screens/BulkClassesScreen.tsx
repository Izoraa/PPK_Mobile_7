import { Dropdown } from "@/components/common/Dropdown";
import { AssistantDropdown } from "@/features/coordinator/components/AssistantDropdown";
import { useEffect, useMemo, useState } from "react";
import { Switch, Text, TextInput, TouchableOpacity, View } from "react-native";

import {
  subscribeActiveAssistants,
  subscribeAllClasses,
  subscribeLaboratories,
} from "@/features/coordinator/coordinatorService";
import type {
  ActiveAssistantOption,
  CoordinatorClassDoc,
  LaboratoryDoc,
} from "@/features/coordinator/types";
import { dimensions, radius, spacing, typography } from "@/theme";
import {
  createThemedStyles,
  fieldStyle,
  panelStyle,
  usePalette,
} from "@/theme/styles";
import type { AppErrorCode } from "@/types";
import {
  buildClassRowsFromCsv,
  commitBulkClasses,
  createEmptyClassStageRow,
  revalidateClassRows,
} from "../bulkService";
import { BulkStagingLayout } from "../components/BulkStagingLayout";
import type { BulkClassRowData, BulkStagedRow, RowDecision } from "../types";

export default function BulkClassesScreen() {
  const styles = useStyles();
  const colors = usePalette();
  const [labs, setLabs] = useState<LaboratoryDoc[]>([]);
  const [assistants, setAssistants] = useState<ActiveAssistantOption[]>([]);
  const [existingClasses, setExistingClasses] = useState<CoordinatorClassDoc[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{
    code: AppErrorCode;
    retryable: boolean;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [defaultCourse, setDefaultCourse] = useState("");
  const [enforceSingleCourse, setEnforceSingleCourse] = useState(true);
  const [defaultLabId, setDefaultLabId] = useState("");
  const [defaultGracePeriodMinutes, setDefaultGracePeriodMinutes] =
    useState("15");
  const [defaultFineAmount, setDefaultFineAmount] = useState("10000");

  const [rows, setRows] = useState<BulkStagedRow<BulkClassRowData>[]>([]);

  useEffect(() => {
    let active = true;

    const unsubLabs = subscribeLaboratories(
      (list) => {
        if (!active) return;
        setLabs(list);
        setLoading(false);
      },
      (err) => {
        if (!active) return;
        setLoadError({ code: err.code, retryable: err.retryable });
        setLoading(false);
      },
    );
    const unsubAssistants = subscribeActiveAssistants((list) => {
      if (!active) return;
      setAssistants(list);
    });
    const unsubClasses = subscribeAllClasses((list) => {
      if (!active) return;
      setExistingClasses(list);
    });

    return () => {
      active = false;
      unsubLabs();
      unsubAssistants();
      unsubClasses();
    };
  }, [attempt]);

  const refs = useMemo(
    () => ({
      labs,
      assistants,
      existingClasses,
      defaultCourse,
      defaultLabId,
      defaultGracePeriodMinutes,
      defaultFineAmount,
      enforceSingleCourse,
    }),
    [
      labs,
      assistants,
      existingClasses,
      defaultCourse,
      defaultLabId,
      defaultGracePeriodMinutes,
      defaultFineAmount,
      enforceSingleCourse,
    ],
  );

  const [previousRefs, setPreviousRefs] = useState(refs);
  if (previousRefs !== refs) {
    setPreviousRefs(refs);
    setRows((prev) =>
      prev.length > 0 ? revalidateClassRows(prev, refs) : prev,
    );
  }

  const activeLabs = useMemo(() => labs.filter((l) => l.isActive), [labs]);

  const updateRowData = (rowKey: string, patch: Partial<BulkClassRowData>) => {
    setRows((prev) =>
      revalidateClassRows(
        prev.map((row) =>
          row.rowKey === rowKey && !row.isDuplicate && row.commitStatus !== "saved" && row.decision === "accepted"
            ? { ...row, data: { ...row.data, ...patch }, commitStatus: "idle" }
            : row,
        ),
        refs,
      ),
    );
  };

  const handleApplyDefaultsToBlank = () => {
    setRows((prev) =>
      revalidateClassRows(
        prev.map((row) => {
          if (row.isDuplicate || row.commitStatus === "saved" || row.decision === "denied") return row;

          return {
            ...row,
            data: {
              ...row.data,
              course: row.data.course.trim()
                ? row.data.course
                : defaultCourse.trim(),
              labInput: row.data.labInput.trim()
                ? row.data.labInput
                : defaultLabId,
              gracePeriodMinutes: row.data.gracePeriodMinutes.trim()
                ? row.data.gracePeriodMinutes
                : defaultGracePeriodMinutes,
              fineAmount: row.data.fineAmount.trim()
                ? row.data.fineAmount
                : defaultFineAmount,
            },
            commitStatus: "idle",
          };
        }),
        refs,
      ),
    );
  };

  return (
    <BulkStagingLayout
      kind="classes"
      title="Bulk & Single Insert Kelas"
      subtitle="Buat beberapa kelas/grup praktikum sekaligus berdasarkan satu mata kuliah beserta ruang lab fisik, grace period, dan denda tetap."
      loading={loading}
      loadError={loadError}
      onRetryLoad={() => {
          setLoading(true);
          setLoadError(null);
          setAttempt((prev) => prev + 1);
        }}
      rows={rows}
      onLoadCsvText={(csvText) => {
        const imported = buildClassRowsFromCsv(csvText, refs);
        if (imported.length) setRows(imported);
        return imported.length;
      }}
      onAddManualRow={() =>
        setRows((prev) => [
          ...prev,
          createEmptyClassStageRow(prev.length + 1, refs),
        ])
      }
      onToggleDecision={(rowKey, decision: RowDecision) =>
        setRows((prev) =>
          revalidateClassRows(
            prev.map((row) =>
              row.rowKey === rowKey && !row.isDuplicate && row.commitStatus !== "saved" ? { ...row, decision } : row,
            ),
            refs,
          ),
        )
      }
      onAcceptAllValid={() =>
        setRows((prev) =>
          revalidateClassRows(
            prev.map((row) =>
              row.errors.length === 0 && !row.isDuplicate && row.commitStatus !== "saved"
                ? { ...row, decision: "accepted" }
                : row,
            ),
            refs,
          ),
        )
      }
      onDenyAll={() =>
        setRows((prev) =>
          revalidateClassRows(
            prev.map((row) => row.isDuplicate || row.commitStatus === "saved" ? row : { ...row, decision: "denied" }),
            refs,
          ),
        )
      }
      onClearRows={() => setRows([])}
      onRemoveRow={(rowKey) =>
        setRows((prev) =>
          revalidateClassRows(
            prev.filter((row) => row.rowKey !== rowKey || row.isDuplicate || row.commitStatus === "saved"),
            refs,
          ),
        )
      }
      onCommit={async () => {
        const result = await commitBulkClasses(rows);
        setRows(revalidateClassRows(result.rows, refs));
        return result.summary;
      }}
      rowLabel={(row) =>
        row.data.code.trim() ||
        row.data.name.trim() ||
        "Kelas Baru (Belum Lengkap)"
      }
      configSection={
        <View style={styles.configCard}>
          <Text accessibilityRole="header" style={styles.configTitle}>
            Pengaturan Default Mata Kuliah & Kebijakan
          </Text>
          <Text style={styles.configHint}>
            Nilai ini otomatis mengisi kolom yang kosong saat impor CSV atau
            tambah baris manual.
          </Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              Mata Kuliah (1 Batch = 1 Mata Kuliah)
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Contoh: Pemrograman Perangkat Keras"
              placeholderTextColor={colors.textMuted}
              value={defaultCourse}
              onChangeText={setDefaultCourse}
            />
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              Kunci semua baris ke mata kuliah di atas
            </Text>
            <Switch
              value={enforceSingleCourse}
              onValueChange={setEnforceSingleCourse}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Ruang Lab Fisik Default</Text>
            <Dropdown
              label="Ruang laboratorium default"
              selectedValue={defaultLabId}
              onValueChange={(val) => setDefaultLabId(String(val))}
            >
              <Dropdown.Item label="Pilih Ruang Lab Default..." value="" />
              {activeLabs.map((lab) => (
                <Dropdown.Item
                  key={lab.id}
                  label={`${lab.geotagId ? `[${lab.geotagId}] ` : ""}${lab.name}`}
                  value={lab.id}
                />
              ))}
            </Dropdown>
          </View>

          <View style={styles.rowTwo}>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.label}>Toleransi (mnt)</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                value={defaultGracePeriodMinutes}
                onChangeText={setDefaultGracePeriodMinutes}
              />
            </View>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.label}>Denda Tetap (Rp)</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                value={defaultFineAmount}
                onChangeText={setDefaultFineAmount}
              />
            </View>
          </View>

          {rows.length > 0 ? (
            <TouchableOpacity
              style={styles.applyDefaultBtn}
              onPress={handleApplyDefaultsToBlank}
            >
              <Text style={styles.applyDefaultText}>
                Isi Kolom Kosong dengan Default
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      }
      renderRowFields={(row, fieldsDisabled) => (
        <View style={styles.rowFields}>
          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>Mata Kuliah</Text>
            <TextInput
              style={[styles.input, fieldsDisabled && styles.inputDisabled]}
              editable={!fieldsDisabled}
              accessibilityState={{ disabled: fieldsDisabled }}
              placeholder="Mata Kuliah"
              placeholderTextColor={colors.textMuted}
              value={row.data.course}
              onChangeText={(val) => updateRowData(row.rowKey, { course: val })}
            />
          </View>

          <View style={styles.rowTwo}>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>Nama Kelas</Text>
              <TextInput
                style={[styles.input, fieldsDisabled && styles.inputDisabled]}
                editable={!fieldsDisabled}
                accessibilityState={{ disabled: fieldsDisabled }}
                placeholder="Kelas A"
                placeholderTextColor={colors.textMuted}
                value={row.data.name}
                onChangeText={(val) => updateRowData(row.rowKey, { name: val })}
              />
            </View>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>Kode Kelas</Text>
              <TextInput
                style={[styles.input, fieldsDisabled && styles.inputDisabled]}
                editable={!fieldsDisabled}
                accessibilityState={{ disabled: fieldsDisabled }}
                placeholder="PPK-A"
                placeholderTextColor={colors.textMuted}
                value={row.data.code}
                onChangeText={(val) => updateRowData(row.rowKey, { code: val })}
              />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>
              Ruang Lab{" "}
              {row.data.resolvedLabName ? `(${row.data.resolvedLabName})` : ""}
            </Text>
            <Dropdown
              enabled={!fieldsDisabled}
              label="Ruang laboratorium"
              selectedValue={row.data.resolvedLabId ?? ""}
              onValueChange={(val) =>
                updateRowData(row.rowKey, { labInput: String(val) })
              }
            >
              <Dropdown.Item label="Pilih Ruang Lab..." value="" />
              {activeLabs.map((lab) => (
                <Dropdown.Item
                  key={lab.id}
                  label={`${lab.geotagId ? `[${lab.geotagId}] ` : ""}${lab.name}`}
                  value={lab.id}
                />
              ))}
            </Dropdown>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>
              Asprak Pengampu{" "}
              {row.data.resolvedAssistantName
                ? `(${row.data.resolvedAssistantName})`
                : ""}
            </Text>
            <AssistantDropdown
              enabled={!fieldsDisabled}
              label="Asisten Praktikum"
              placeholder="Pilih Asprak Aktif..."
              assistants={assistants}
              selectedValue={row.data.resolvedAssistantId ?? ""}
              onValueChange={(val) =>
                updateRowData(row.rowKey, { assistantInput: String(val) })
              }
            />
          </View>

          <View style={styles.rowTwo}>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>Toleransi (mnt)</Text>
              <TextInput
                style={[styles.input, fieldsDisabled && styles.inputDisabled]}
                editable={!fieldsDisabled}
                accessibilityState={{ disabled: fieldsDisabled }}
                keyboardType="number-pad"
                value={row.data.gracePeriodMinutes}
                onChangeText={(val) =>
                  updateRowData(row.rowKey, { gracePeriodMinutes: val })
                }
              />
            </View>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>Denda (Rp)</Text>
              <TextInput
                style={[styles.input, fieldsDisabled && styles.inputDisabled]}
                editable={!fieldsDisabled}
                accessibilityState={{ disabled: fieldsDisabled }}
                keyboardType="number-pad"
                value={row.data.fineAmount}
                onChangeText={(val) =>
                  updateRowData(row.rowKey, { fineAmount: val })
                }
              />
            </View>
          </View>
        </View>
      )}
    />
  );
}

const useStyles = createThemedStyles((colors) => ({
  configCard: { ...panelStyle(colors), gap: spacing.sm },
  configTitle: { ...typography.sectionTitle, color: colors.text },
  configHint: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  fieldGroup: { gap: 4 },
  rowFields: { gap: spacing.xs },
  rowTwo: { flexDirection: "row", gap: spacing.sm },
  half: { flex: 1 },
  label: { fontSize: 13, fontWeight: "600", color: colors.text },
  subLabel: { fontSize: 12, fontWeight: "600", color: colors.textMuted },
  input: fieldStyle(colors),
  inputDisabled: { backgroundColor: colors.disabledBg, color: colors.disabledText },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  switchLabel: {
    fontSize: 13,
    color: colors.text,
    flex: 1,
    paddingRight: spacing.sm,
  },
  applyDefaultBtn: {
    minHeight: dimensions.touchTarget,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  applyDefaultText: { fontSize: 13, fontWeight: "700", color: colors.primary },
}));
