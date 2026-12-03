import { Dropdown } from "@/components/common/Dropdown";
import { AssistantDropdown } from "@/features/coordinator/components/AssistantDropdown";
import { useEffect, useMemo, useState } from "react";
import { Text, TextInput, View } from "react-native";

import {
  subscribeActiveAssistants,
  subscribeAllClasses,
  subscribeCoordinators,
} from "@/features/coordinator/coordinatorService";
import type {
  ActiveAssistantOption,
  CoordinatorClassDoc,
  CoordinatorUserItem,
} from "@/features/coordinator/types";
import { spacing, typography } from "@/theme";
import {
  createThemedStyles,
  fieldStyle,
  panelStyle,
  usePalette,
} from "@/theme/styles";
import type { AppErrorCode } from "@/types";
import {
  buildAssistantRowsFromCsv,
  commitBulkAssistants,
  createEmptyAssistantStageRow,
  revalidateAssistantRows,
} from "../bulkService";
import { BulkStagingLayout } from "../components/BulkStagingLayout";
import type {
  BulkAssistantRowData,
  BulkStagedRow,
  RowDecision,
} from "../types";

export default function BulkAssistantsScreen() {
  const styles = useStyles();
  const colors = usePalette();
  const [classes, setClasses] = useState<CoordinatorClassDoc[]>([]);
  const [assistants, setAssistants] = useState<ActiveAssistantOption[]>([]);
  const [coordinators, setCoordinators] = useState<CoordinatorUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{
    code: AppErrorCode;
    retryable: boolean;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [defaultClassId, setDefaultClassId] = useState("");
  const [rows, setRows] = useState<BulkStagedRow<BulkAssistantRowData>[]>([]);

  useEffect(() => {
    let active = true;

    const unsubClasses = subscribeAllClasses(
      (list) => {
        if (!active) return;
        setClasses(list);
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

    const unsubCoordinators = subscribeCoordinators((list) => {
      if (!active) return;
      setCoordinators(list);
    });

    return () => {
      active = false;
      unsubClasses();
      unsubAssistants();
      unsubCoordinators();
    };
  }, [attempt]);

  const activeClasses = useMemo(
    () => classes.filter((c) => !c.isArchived),
    [classes],
  );

  const refs = useMemo(
    () => ({
      classes,
      assistants,
      coordinators,
      defaultClassId,
    }),
    [classes, assistants, coordinators, defaultClassId],
  );

  const [previousRefs, setPreviousRefs] = useState(refs);
  if (previousRefs !== refs) {
    setPreviousRefs(refs);
    setRows((prev) =>
      prev.length > 0 ? revalidateAssistantRows(prev, refs) : prev,
    );
  }

  const updateRowData = (
    rowKey: string,
    patch: Partial<BulkAssistantRowData>,
  ) => {
    setRows((prev) =>
      revalidateAssistantRows(
        prev.map((row) =>
          row.rowKey === rowKey && !row.isDuplicate && row.commitStatus !== "saved" && row.decision === "accepted"
            ? { ...row, data: { ...row.data, ...patch }, commitStatus: "idle" }
            : row,
        ),
        refs,
      ),
    );
  };

  return (
    <BulkStagingLayout
      kind="assistants"
      title="Bulk & Single Insert Penugasan Asprak"
      subtitle="Tetapkan atau perbarui Asprak pengampu (dan opsional Aslab PIC) ke kelas/grup laboratorium tertentu."
      loading={loading}
      loadError={loadError}
      onRetryLoad={() => {
          setLoading(true);
          setLoadError(null);
          setAttempt((prev) => prev + 1);
        }}
      rows={rows}
      onLoadCsvText={(csvText) => {
        const imported = buildAssistantRowsFromCsv(csvText, refs);
        if (imported.length) setRows(imported);
        return imported.length;
      }}
      onAddManualRow={() =>
        setRows((prev) => [
          ...prev,
          createEmptyAssistantStageRow(prev.length + 1, refs),
        ])
      }
      onToggleDecision={(rowKey, decision: RowDecision) =>
        setRows((prev) =>
          revalidateAssistantRows(
            prev.map((row) =>
              row.rowKey === rowKey && !row.isDuplicate && row.commitStatus !== "saved" ? { ...row, decision } : row,
            ),
            refs,
          ),
        )
      }
      onAcceptAllValid={() =>
        setRows((prev) =>
          revalidateAssistantRows(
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
          revalidateAssistantRows(
            prev.map((row) => row.isDuplicate || row.commitStatus === "saved" ? row : { ...row, decision: "denied" }),
            refs,
          ),
        )
      }
      onClearRows={() => setRows([])}
      onRemoveRow={(rowKey) =>
        setRows((prev) =>
          revalidateAssistantRows(
            prev.filter((row) => row.rowKey !== rowKey || row.isDuplicate || row.commitStatus === "saved"),
            refs,
          ),
        )
      }
      onCommit={async () => {
        const result = await commitBulkAssistants(rows);
        setRows(revalidateAssistantRows(result.rows, refs));
        return result.summary;
      }}
      rowLabel={(row) =>
        `${row.data.resolvedClassLabel || row.data.classInput || "Kelas?"} → ${row.data.resolvedAssistantName || row.data.assistantEmail || row.data.assistantUid || "Asprak?"}`
      }
      configSection={
        <View style={styles.configCard}>
          <Text accessibilityRole="header" style={styles.configTitle}>
            Kelas Tujuan Default
          </Text>
          <Text style={styles.configHint}>
            Digunakan bila baris CSV tidak mengisi kode kelas atau saat menambah
            baris manual.
          </Text>
          <Dropdown
            label="Kelas default"
            selectedValue={defaultClassId}
            onValueChange={(val) => setDefaultClassId(String(val))}
          >
            <Dropdown.Item label="Pilih Kelas Default (Opsional)..." value="" />
            {activeClasses.map((cls) => (
              <Dropdown.Item
                key={cls.id}
                label={`${cls.code} · ${cls.name}`}
                value={cls.id}
              />
            ))}
          </Dropdown>
        </View>
      }
      renderRowFields={(row, fieldsDisabled) => (
        <View style={styles.rowFields}>
          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>
              Kelas Tujuan{" "}
              {row.data.resolvedClassLabel
                ? `(${row.data.resolvedClassLabel})`
                : ""}
            </Text>
            <Dropdown
              enabled={!fieldsDisabled}
              label="Kelas tujuan"
              selectedValue={row.data.resolvedClassId ?? ""}
              onValueChange={(val) =>
                updateRowData(row.rowKey, { classInput: String(val) })
              }
            >
              <Dropdown.Item label="Pilih Kelas..." value="" />
              {activeClasses.map((cls) => (
                <Dropdown.Item
                  key={cls.id}
                  label={`${cls.code} · ${cls.name}`}
                  value={cls.id}
                />
              ))}
            </Dropdown>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>Pilih Cepat Asprak Aktif</Text>
            <AssistantDropdown
              enabled={!fieldsDisabled}
              label="Asisten Praktikum"
              placeholder="Pilih Asprak..."
              assistants={assistants}
              selectedValue={row.data.resolvedAssistantId ?? ""}
              onValueChange={(val) => {
                const picked = assistants.find((a) => a.id === String(val));
                if (picked) {
                  updateRowData(row.rowKey, {
                    assistantUid: picked.id,
                    assistantEmail: picked.email,
                  });
                } else {
                  updateRowData(row.rowKey, { assistantUid: "", assistantEmail: "" });
                }
              }}
            />
          </View>

          <View style={styles.rowTwo}>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>Email Asprak</Text>
              <TextInput
                style={[styles.input, fieldsDisabled && styles.inputDisabled]}
                editable={!fieldsDisabled}
                accessibilityState={{ disabled: fieldsDisabled }}
                placeholder="asprak@..."
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                value={row.data.assistantEmail}
                onChangeText={(val) =>
                  updateRowData(row.rowKey, { assistantEmail: val })
                }
              />
            </View>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>UID Asprak (Opsional)</Text>
              <TextInput
                style={[styles.input, fieldsDisabled && styles.inputDisabled]}
                editable={!fieldsDisabled}
                accessibilityState={{ disabled: fieldsDisabled }}
                placeholder="UID"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                value={row.data.assistantUid}
                onChangeText={(val) =>
                  updateRowData(row.rowKey, { assistantUid: val })
                }
              />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>
              Aslab Penanggung Jawab (Opsional)
            </Text>
            <Dropdown
              enabled={!fieldsDisabled}
              label="Aslab penanggung jawab"
              selectedValue={row.data.resolvedAslabId ?? ""}
              onValueChange={(val) =>
                updateRowData(row.rowKey, { aslabInput: String(val) })
              }
            >
              <Dropdown.Item label="Biarkan seperti saat ini" value="" />
              {coordinators.map((coord) => (
                <Dropdown.Item
                  key={coord.id}
                  label={`${coord.name} (${coord.email})`}
                  value={coord.id}
                />
              ))}
            </Dropdown>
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
  rowFields: { gap: spacing.xs },
  fieldGroup: { gap: 4 },
  rowTwo: { flexDirection: "row", gap: spacing.sm },
  half: { flex: 1 },
  subLabel: { fontSize: 12, fontWeight: "600", color: colors.textMuted },
  input: fieldStyle(colors),
  inputDisabled: { backgroundColor: colors.disabledBg, color: colors.disabledText },
}));
