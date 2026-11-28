import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Picker } from '@expo/ui/community/picker';

import {
  subscribeActiveStudents,
  subscribeAllClasses,
} from '@/features/coordinator/coordinatorService';
import type { CoordinatorClassDoc } from '@/features/coordinator/types';
import type { StudentUserItem } from '@/features/practicum';
import { getFirebaseFirestore } from '@/lib/firebase/client';
import { colors, radius, shadows, spacing } from '@/theme';
import type { AppErrorCode } from '@/types';
import {
  buildStudentRowsFromCsv,
  commitBulkStudents,
  createEmptyStudentStageRow,
  revalidateStudentRows,
} from '../bulkService';
import { BulkStagingLayout } from '../components/BulkStagingLayout';
import type { BulkStagedRow, BulkStudentRowData, RowDecision } from '../types';

export default function BulkStudentsScreen() {
  const [classes, setClasses] = useState<CoordinatorClassDoc[]>([]);
  const [students, setStudents] = useState<StudentUserItem[]>([]);
  const [existingActiveMap, setExistingActiveMap] = useState<Map<string, Set<string>>>(() => new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ code: AppErrorCode; retryable: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [defaultClassId, setDefaultClassId] = useState('');
  const [rows, setRows] = useState<BulkStagedRow<BulkStudentRowData>[]>([]);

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

    const unsubStudents = subscribeActiveStudents((list) => {
      if (!active) return;
      setStudents(list);
    });

    const db = getFirebaseFirestore();
    const unsubMemberships = onSnapshot(
      query(collection(db, 'memberships'), where('isActive', '==', true)),
      (snap) => {
        if (!active) return;
        const map = new Map<string, Set<string>>();
        snap.docs.forEach((d) => {
          const data = d.data();
          const cid = typeof data.classId === 'string' ? data.classId : '';
          const sid = typeof data.studentId === 'string' ? data.studentId : '';
          if (cid && sid) {
            if (!map.has(cid)) map.set(cid, new Set());
            map.get(cid)!.add(sid);
          }
        });
        setExistingActiveMap(map);
      },
      (err) => {
        console.error('Error subscribing memberships for bulk validation:', err);
      },
    );

    return () => {
      active = false;
      unsubClasses();
      unsubStudents();
      unsubMemberships();
    };
  }, [attempt]);

  const activeClasses = useMemo(() => classes.filter((c) => !c.isArchived), [classes]);

  const refs = useMemo(
    () => ({
      classes,
      students,
      defaultClassId,
      existingActiveStudentIdsByClass: existingActiveMap,
    }),
    [classes, students, defaultClassId, existingActiveMap],
  );

  useEffect(() => {
    setRows((prev) => (prev.length > 0 ? revalidateStudentRows(prev, refs) : prev));
  }, [refs]);

  const updateRowData = (rowKey: string, patch: Partial<BulkStudentRowData>) => {
    setRows((prev) =>
      revalidateStudentRows(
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
      kind="students"
      title="Bulk & Single Insert Praktikan"
      subtitle="Masukkan praktikan terdaftar ke kelas/grup praktikum tertentu dengan deteksi duplikasi otomatis."
      loading={loading}
      loadError={loadError}
      onRetryLoad={() => setAttempt((prev) => prev + 1)}
      rows={rows}
      onLoadCsvText={(csvText) => setRows(buildStudentRowsFromCsv(csvText, refs))}
      onAddManualRow={() =>
        setRows((prev) => [...prev, createEmptyStudentStageRow(prev.length + 1, refs)])
      }
      onToggleDecision={(rowKey, decision: RowDecision) =>
        setRows((prev) =>
          revalidateStudentRows(
            prev.map((row) => (row.rowKey === rowKey ? { ...row, decision } : row)),
            refs,
          ),
        )
      }
      onAcceptAllValid={() =>
        setRows((prev) =>
          revalidateStudentRows(
            prev.map((row) =>
              row.errors.length === 0 && !row.isDuplicate ? { ...row, decision: 'accepted' } : row,
            ),
            refs,
          ),
        )
      }
      onDenyAll={() =>
        setRows((prev) =>
          revalidateStudentRows(
            prev.map((row) => ({ ...row, decision: 'denied' })),
            refs,
          ),
        )
      }
      onClearRows={() => setRows([])}
      onRemoveRow={(rowKey) =>
        setRows((prev) =>
          revalidateStudentRows(
            prev.filter((row) => row.rowKey !== rowKey),
            refs,
          ),
        )
      }
      onCommit={async () => {
        const result = await commitBulkStudents(rows, classes);
        setRows(revalidateStudentRows(result.rows, refs));
        return result.summary;
      }}
      rowLabel={(row) =>
        row.data.resolvedStudentName
          ? `${row.data.resolvedStudentName} (${row.data.resolvedStudentNumber || '-'})`
          : row.data.studentNumber || row.data.studentEmail || row.data.studentUid || 'Praktikan Baru'
      }
      configSection={
        <View style={styles.configCard}>
          <Text style={styles.configTitle}>Kelas Tujuan Default</Text>
          <Text style={styles.configHint}>
            Digunakan otomatis untuk baris CSV yang kolom kelasnya kosong atau saat menambah baris manual.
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
            <Text style={styles.subLabel}>Pilih Cepat Praktikan Terdaftar</Text>
            <Picker
              selectedValue={row.data.resolvedStudentId ?? ''}
              onValueChange={(val) => {
                const picked = students.find((s) => s.uid === String(val));
                if (picked) {
                  updateRowData(row.rowKey, {
                    studentUid: picked.uid,
                    studentNumber: picked.studentNumber,
                    studentEmail: picked.email ?? '',
                  });
                } else {
                  updateRowData(row.rowKey, { studentUid: '' });
                }
              }}
              style={styles.input}
            >
              <Picker.Item label="Pilih dari daftar praktikan..." value="" />
              {students.map((s) => (
                <Picker.Item
                  key={s.uid}
                  label={`${s.name} (${s.studentNumber})`}
                  value={s.uid}
                />
              ))}
            </Picker>
          </View>

          <View style={styles.rowTwo}>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>NIM Praktikan</Text>
              <TextInput
                style={styles.input}
                placeholder="240601..."
                placeholderTextColor={colors.textMuted}
                value={row.data.studentNumber}
                onChangeText={(val) => updateRowData(row.rowKey, { studentNumber: val })}
              />
            </View>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>Email Praktikan</Text>
              <TextInput
                style={styles.input}
                placeholder="mhs@..."
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                value={row.data.studentEmail}
                onChangeText={(val) => updateRowData(row.rowKey, { studentEmail: val })}
              />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>UID Praktikan (Opsional bila NIM/Email terisi)</Text>
            <TextInput
              style={styles.input}
              placeholder="Firebase Auth UID"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              value={row.data.studentUid}
              onChangeText={(val) => updateRowData(row.rowKey, { studentUid: val })}
            />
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
