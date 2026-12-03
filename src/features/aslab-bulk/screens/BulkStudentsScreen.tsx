import React, { useEffect, useMemo, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Dropdown } from '@/components/common/Dropdown';

import {
  subscribeActiveStudents,
  subscribeAllClasses,
} from '@/features/coordinator/coordinatorService';
import type { CoordinatorClassDoc } from '@/features/coordinator/types';
import type { StudentUserItem } from '@/features/practicum';
import { getFirebaseFirestore } from '@/lib/firebase/client';
import { spacing, typography } from '@/theme';
import { createThemedStyles, usePalette, panelStyle, fieldStyle } from '@/theme/styles';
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
  const styles = useStyles();
  const colors = usePalette();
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

  const [previousRefs, setPreviousRefs] = useState(refs);
  if (previousRefs !== refs) {
    setPreviousRefs(refs);
    setRows((prev) => (prev.length > 0 ? revalidateStudentRows(prev, refs) : prev));
  }

  const updateRowData = (rowKey: string, patch: Partial<BulkStudentRowData>) => {
    setRows((prev) =>
      revalidateStudentRows(
        prev.map((row) =>
          row.rowKey === rowKey && !row.isDuplicate && row.commitStatus !== 'saved' && row.decision === 'accepted'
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
      onRetryLoad={() => {
          setLoading(true);
          setLoadError(null);
          setAttempt((prev) => prev + 1);
        }}
      rows={rows}
      onLoadCsvText={(csvText) => {
        const imported = buildStudentRowsFromCsv(csvText, refs);
        if (imported.length) setRows(imported);
        return imported.length;
      }}
      onAddManualRow={() =>
        setRows((prev) => [...prev, createEmptyStudentStageRow(prev.length + 1, refs)])
      }
      onToggleDecision={(rowKey, decision: RowDecision) =>
        setRows((prev) =>
          revalidateStudentRows(
            prev.map((row) => (row.rowKey === rowKey && !row.isDuplicate && row.commitStatus !== 'saved' ? { ...row, decision } : row)),
            refs,
          ),
        )
      }
      onAcceptAllValid={() =>
        setRows((prev) =>
          revalidateStudentRows(
            prev.map((row) =>
              row.errors.length === 0 && !row.isDuplicate && row.commitStatus !== 'saved' ? { ...row, decision: 'accepted' } : row,
            ),
            refs,
          ),
        )
      }
      onDenyAll={() =>
        setRows((prev) =>
          revalidateStudentRows(
            prev.map((row) => row.isDuplicate || row.commitStatus === 'saved' ? row : { ...row, decision: 'denied' }),
            refs,
          ),
        )
      }
      onClearRows={() => setRows([])}
      onRemoveRow={(rowKey) =>
        setRows((prev) =>
          revalidateStudentRows(
            prev.filter((row) => row.rowKey !== rowKey || row.isDuplicate || row.commitStatus === 'saved'),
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
          <Text accessibilityRole="header" style={styles.configTitle}>Kelas Tujuan Default</Text>
          <Text style={styles.configHint}>
            Digunakan otomatis untuk baris CSV yang kolom kelasnya kosong atau saat menambah baris manual.
          </Text>
          <Dropdown
            label="Kelas default"
            selectedValue={defaultClassId}
            onValueChange={(val) => setDefaultClassId(String(val))}
          >
            <Dropdown.Item label="Pilih Kelas Default (Opsional)..." value="" />
            {activeClasses.map((cls) => (
              <Dropdown.Item key={cls.id} label={`${cls.code} · ${cls.name}`} value={cls.id} />
            ))}
          </Dropdown>
        </View>
      }
      renderRowFields={(row, fieldsDisabled) => (
        <View style={styles.rowFields}>
          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>
              Kelas Tujuan {row.data.resolvedClassLabel ? `(${row.data.resolvedClassLabel})` : ''}
            </Text>
            <Dropdown
              enabled={!fieldsDisabled}
              label="Kelas tujuan"
              selectedValue={row.data.resolvedClassId ?? ''}
              onValueChange={(val) => updateRowData(row.rowKey, { classInput: String(val) })}
            >
              <Dropdown.Item label="Pilih Kelas..." value="" />
              {activeClasses.map((cls) => (
                <Dropdown.Item key={cls.id} label={`${cls.code} · ${cls.name}`} value={cls.id} />
              ))}
            </Dropdown>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.subLabel}>Pilih Cepat Praktikan Terdaftar</Text>
            <Dropdown
              enabled={!fieldsDisabled}
              label="Praktikan terdaftar"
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
            >
              <Dropdown.Item label="Pilih dari daftar praktikan..." value="" />
              {students.map((s) => (
                <Dropdown.Item
                  key={s.uid}
                  label={`${s.name} (${s.studentNumber})`}
                  value={s.uid}
                />
              ))}
            </Dropdown>
          </View>

          <View style={styles.rowTwo}>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>NIM Praktikan</Text>
              <TextInput
                style={[styles.input, fieldsDisabled && styles.inputDisabled]}
                editable={!fieldsDisabled}
                accessibilityState={{ disabled: fieldsDisabled }}
                placeholder="240601..."
                placeholderTextColor={colors.textMuted}
                value={row.data.studentNumber}
                onChangeText={(val) => updateRowData(row.rowKey, { studentNumber: val })}
              />
            </View>
            <View style={[styles.fieldGroup, styles.half]}>
              <Text style={styles.subLabel}>Email Praktikan</Text>
              <TextInput
                style={[styles.input, fieldsDisabled && styles.inputDisabled]}
                editable={!fieldsDisabled}
                accessibilityState={{ disabled: fieldsDisabled }}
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
              style={[styles.input, fieldsDisabled && styles.inputDisabled]}
              editable={!fieldsDisabled}
              accessibilityState={{ disabled: fieldsDisabled }}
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

const useStyles = createThemedStyles((colors) => ({
  configCard: { ...panelStyle(colors), gap: spacing.sm },
  configTitle: { ...typography.sectionTitle, color: colors.text },
  configHint: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  rowFields: { gap: spacing.xs },
  fieldGroup: { gap: 4 },
  rowTwo: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
  subLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  input: fieldStyle(colors),
  inputDisabled: { backgroundColor: colors.disabledBg, color: colors.disabledText },
}));
