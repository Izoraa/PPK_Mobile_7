import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Picker } from '@expo/ui/community/picker';

import {
  subscribeActiveAssistants,
  subscribeAllClasses,
  subscribeCoordinators,
} from '@/features/coordinator/coordinatorService';
import type { CoordinatorClassDoc, CoordinatorUserItem } from '@/features/coordinator/types';
import { colors, radius, shadows, spacing } from '@/theme';
import type { AppErrorCode } from '@/types';
import {
  buildAssistantRowsFromCsv,
  commitBulkAssistants,
  createEmptyAssistantStageRow,
  revalidateAssistantRows,
} from '../bulkService';
import { BulkStagingLayout } from '../components/BulkStagingLayout';
import type { BulkAssistantRowData, BulkStagedRow, RowDecision } from '../types';

export default function BulkAssistantsScreen() {
  const [classes, setClasses] = useState<CoordinatorClassDoc[]>([]);
  const [assistants, setAssistants] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [coordinators, setCoordinators] = useState<CoordinatorUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ code: AppErrorCode; retryable: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [defaultClassId, setDefaultClassId] = useState('');
  const [rows, setRows] = useState<BulkStagedRow<BulkAssistantRowData>[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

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

  const activeClasses = useMemo(() => classes.filter((c) => !c.isArchived), [classes]);

  const refs = useMemo(
    () => ({
      classes,
      assistants,
      coordinators,
      defaultClassId,
    }),
    [classes, assistants, coordinators, defaultClassId],
  );

  useEffect(() => {
    setRows((prev) => (prev.length > 0 ? revalidateAssistantRows(prev, refs) : prev));
  }, [refs]);

  const updateRowData = (rowKey: string, patch: Partial<BulkAssistantRowData>) => {
    setRows((prev) =>
      revalidateAssistantRows(
        prev.map((row) =>
          row.rowKey === rowKey
            ? { ...row, data: { ...row.data, ...patch }, commitStatus: 'idle' }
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
      onRetryLoad={() => setAttempt((prev) => prev + 1)}
      rows={rows}
      onLoadCsvText={(csvText) => setRows(buildAssistantRowsFromCsv(csvText, refs))}
      onAddManualRow={() =>
        setRows((prev) => [...prev, createEmptyAssistantStageRow(prev.length + 1, refs)])
      }
      onToggleDecision={(rowKey, decision: RowDecision) =>
        setRows((prev) =>
          revalidateAssistantRows(
            prev.map((row) => (row.rowKey === rowKey ? { ...row, decision } : row)),
            refs,
          ),
        )
      }
      onAcceptAllValid={() =>
        setRows((prev) =>
          revalidateAssistantRows(
            prev.map((row) =>
              row.errors.length === 0 && !row.isDuplicate ? { ...row, decision: 'accepted' } : row,
            ),
            refs,
          ),
        )
      }
      onDenyAll={() =>
        setRows((prev) =>
          revalidateAssistantRows(
            prev.map((row) => ({ ...row, decision: 'denied' })),
            refs,
          ),
        )
      }
      onClearRows={() => setRows([])}
      onRemoveRow={(rowKey) =>
        setRows((prev) =>
          revalidateAssistantRows(
            prev.filter((row) => row.rowKey !== rowKey),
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
        `${row.data.resolvedClassLabel || row.data.classInput || 'Kelas?'} → ${row.data.resolvedAssistantName || row.data.assistantEmail || row.data.assistantUid || 'Asprak?'}`
      }
      configSection={
        <View style={styles.configCard}>
          <Text style={styles.configTitle}>Kelas Tujuan Default</Text>
          <Text style={styles.configHint}>
            Digunakan bila baris CSV tidak mengisi kode kelas atau saat menambah baris manual.
          </Text>
          <Picker
            selectedValue={defaultClassId}
            onValueChange={(val) => setDefaultClassId(String(val))}
            style={styles.input}
          >
            <Picker.Item label="Pilih Kelas Default (Opsional)..." value="" />
            {activeClasses.map((cls) => (
              <Picker.Item key={cls.id} label={`${cls.code} · ${cls.name}`} value={cls.id} />
            ))}
          </Picker>
        </View>
      }
      renderRowFields={(row) => (
        <View style={styles.rowFields}>
          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>
              Kelas Tujuan {row.data.resolvedClassLabel ? `(${row.data.resolvedClassLabel})` : ''}
            </Text>
            <Picker
              selectedValue={row.data.resolvedClassId ?? ''}
              onValueChange={(val) => updateRowData(row.rowKey, { classInput: String(val) })}
              style={styles.input}
            >
              <Picker.Item label="Pilih Kelas..." value="" />
              {activeClasses.map((cls) => (
                <Picker.Item key={cls.id} label={`${cls.code} · ${cls.name}`} value={cls.id} />
              ))}
            </Picker>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>Pilih Cepat Asprak Aktif</Text>
            <Picker
              selectedValue={row.data.resolvedAssistantId ?? ''}
              onValueChange={(val) => {
                const picked = assistants.find((a) => a.id === String(val));
                if (picked) {
                  updateRowData(row.rowKey, {
                    assistantUid: picked.id,
                    assistantEmail: picked.email,
                  });
                } else {
                  updateRowData(row.rowKey, { assistantUid: '' });
                }
              }}
              style={styles.input}
            >
              <Picker.Item label="Pilih Asprak..." value="" />
              {assistants.map((ast) => (
                <Picker.Item key={ast.id} label={`${ast.name} (${ast.email})`} value={ast.id} />
              ))}
            </Picker>
          </View>

          <View style={styles.rowTwo}>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>Email Asprak</Text>
              <TextInput
                style={styles.input}
                placeholder="asprak@..."
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                value={row.data.assistantEmail}
                onChangeText={(val) => updateRowData(row.rowKey, { assistantEmail: val })}
              />
            </View>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>UID Asprak (Opsional)</Text>
              <TextInput
                style={styles.input}
                placeholder="UID"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                value={row.data.assistantUid}
                onChangeText={(val) => updateRowData(row.rowKey, { assistantUid: val })}
              />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>Aslab Penanggung Jawab (Opsional)</Text>
            <Picker
              selectedValue={row.data.resolvedAslabId ?? ''}
              onValueChange={(val) => updateRowData(row.rowKey, { aslabInput: String(val) })}
              style={styles.input}
            >
              <Picker.Item label="Biarkan seperti saat ini" value="" />
              {coordinators.map((coord) => (
                <Picker.Item key={coord.id} label={`${coord.name} (${coord.email})`} value={coord.id} />
              ))}
            </Picker>
          </View>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  configCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
    ...shadows.sm,
  },
  configTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  configHint: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  rowFields: { gap: spacing.xs },
  fieldGroup: { gap: 4 },
  rowTwo: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
  subLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.xs + 2,
    minHeight: 42,
    fontSize: 14,
    color: colors.text,
  },
});
