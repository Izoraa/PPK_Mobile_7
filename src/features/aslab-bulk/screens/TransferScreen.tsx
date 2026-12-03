import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Dropdown } from '@/components/common/Dropdown';
import { AssistantDropdown } from '@/features/coordinator/components/AssistantDropdown';

import { AsyncState } from '@/components/common/AsyncState';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { CoordinatorIconLabel } from '@/features/coordinator/components/CoordinatorIconLabel';
import {
  subscribeActiveAssistants,
  subscribeAllClasses,
  subscribeCoordinators,
  subscribeLaboratories,
} from '@/features/coordinator/coordinatorService';
import type {
  ActiveAssistantOption,
  CoordinatorClassDoc,
  CoordinatorUserItem,
  LaboratoryDoc,
} from '@/features/coordinator/types';
import type { MembershipDoc } from '@/features/practicum';
import { useApp } from '@/state/AppContext';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, contentColumn, panelStyle } from '@/theme/styles';
import type { AppErrorCode } from '@/types';
import {
  fetchActiveMembersForClass,
  transferStaffAssignment,
  transferStudentsBetweenClasses,
} from '../bulkService';
import type { TransferStudentSummary } from '../types';

export default function TransferScreen() {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { currentUser } = useApp();

  const [activeTab, setActiveTab] = useState<'students' | 'staff'>(
    tab === 'staff' ? 'staff' : 'students',
  );

  const [classes, setClasses] = useState<CoordinatorClassDoc[]>([]);
  const [labs, setLabs] = useState<LaboratoryDoc[]>([]);
  const [assistants, setAssistants] = useState<ActiveAssistantOption[]>([]);
  const [coordinators, setCoordinators] = useState<CoordinatorUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ code: AppErrorCode; retryable: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Student Transfer State (S4-SRS-18)
  const [fromStudentClassId, setFromStudentClassId] = useState('');
  const [toStudentClassId, setToStudentClassId] = useState('');
  const [members, setMembers] = useState<MembershipDoc[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(() => new Set());
  const [studentSubmitting, setStudentSubmitting] = useState(false);
  const [confirmStudentModal, setConfirmStudentModal] = useState(false);
  const [studentSummary, setStudentSummary] = useState<TransferStudentSummary | null>(null);

  // Staff Transfer State (S4-SRS-19)
  const [roleScope, setRoleScope] = useState<'assistant' | 'aslab'>('assistant');
  const [staffMode, setStaffMode] = useState<'reassign' | 'swap'>('reassign');
  const [staffSourceClassId, setStaffSourceClassId] = useState('');
  const [staffTargetClassId, setStaffTargetClassId] = useState('');
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [staffSubmitting, setStaffSubmitting] = useState(false);
  const [confirmStaffModal, setConfirmStaffModal] = useState(false);
  const [staffFeedback, setStaffFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (tab === 'staff') setActiveTab('staff');
  }, [tab]);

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
    const unsubLabs = subscribeLaboratories((list) => {
      if (!active) return;
      setLabs(list);
    });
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
      unsubLabs();
      unsubAssistants();
      unsubCoordinators();
    };
  }, [attempt]);

  const activeClasses = useMemo(() => classes.filter((c) => !c.isArchived), [classes]);
  const labNameMap = useMemo(() => new Map(labs.map((l) => [l.id, l.name])), [labs]);
  const assistantMap = useMemo(() => new Map(assistants.map((a) => [a.id, a])), [assistants]);
  const coordinatorMap = useMemo(() => new Map(coordinators.map((c) => [c.id, c])), [coordinators]);

  const loadMembersForSource = useCallback(async (classId: string) => {
    setSelectedStudentIds(new Set());
    setStudentSummary(null);
    setMembersError(null);
    if (!classId) {
      setMembers([]);
      return;
    }
    setMembersLoading(true);
    const res = await fetchActiveMembersForClass(classId);
    setMembersLoading(false);
    if (res.ok) {
      setMembers(res.members);
    } else {
      setMembers([]);
      setMembersError(res.message);
    }
  }, []);

  useEffect(() => {
    void loadMembersForSource(fromStudentClassId);
  }, [fromStudentClassId, loadMembersForSource]);

  const fromStudentClass = useMemo(
    () => activeClasses.find((c) => c.id === fromStudentClassId) ?? null,
    [activeClasses, fromStudentClassId],
  );
  const toStudentClass = useMemo(
    () => activeClasses.find((c) => c.id === toStudentClassId) ?? null,
    [activeClasses, toStudentClassId],
  );

  const toggleStudentSelection = (studentId: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const handleConfirmStudentTransfer = async () => {
    setConfirmStudentModal(false);
    if (!fromStudentClass || !toStudentClass || selectedStudentIds.size === 0 || studentSubmitting) {
      return;
    }
    const chosenMembers = members.filter((m) => selectedStudentIds.has(m.studentId));
    setStudentSubmitting(true);
    const summary = await transferStudentsBetweenClasses({
      fromClass: fromStudentClass,
      toClass: toStudentClass,
      members: chosenMembers,
    });
    setStudentSubmitting(false);
    setStudentSummary(summary);
    if (summary.movedCount > 0) {
      await loadMembersForSource(fromStudentClass.id);
      setStudentSummary(summary);
    }
  };

  const staffSourceClass = useMemo(
    () => activeClasses.find((c) => c.id === staffSourceClassId) ?? null,
    [activeClasses, staffSourceClassId],
  );
  const staffTargetClass = useMemo(
    () => activeClasses.find((c) => c.id === staffTargetClassId) ?? null,
    [activeClasses, staffTargetClassId],
  );

  const handleConfirmStaffTransfer = async () => {
    setConfirmStaffModal(false);
    if (!staffTargetClass || staffSubmitting) return;
    setStaffFeedback(null);

    const chosenStaffName =
      roleScope === 'assistant'
        ? assistantMap.get(selectedStaffId)?.name
        : coordinatorMap.get(selectedStaffId)?.name;

    setStaffSubmitting(true);
    const res = await transferStaffAssignment({
      roleScope,
      mode: staffMode,
      targetClass: staffTargetClass,
      sourceClass: staffSourceClass,
      staffId: selectedStaffId,
      staffName: chosenStaffName,
    });
    setStaffSubmitting(false);

    if (res.ok) {
      setStaffFeedback({ type: 'success', text: res.data.message });
    } else {
      setStaffFeedback({ type: 'error', text: res.message });
    }
  };

  if (currentUser?.role !== 'coordinator') {
    return (
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.screen}>
        <AsyncState status="error" error={{ code: 'FORBIDDEN', retryable: false }} />
      </SafeAreaView>
    );
  }

  const asyncStatus = loading ? 'loading' : loadError ? 'error' : 'ready';
  const canSubmitStudent =
    Boolean(fromStudentClass && toStudentClass && fromStudentClass.id !== toStudentClass.id) &&
    selectedStudentIds.size > 0 &&
    !studentSubmitting;

  const canSubmitStaff =
    Boolean(staffTargetClass) &&
    (staffMode === 'swap'
      ? Boolean(staffSourceClass && staffSourceClass.id !== staffTargetClass?.id)
      : Boolean(selectedStaffId)) &&
    !staffSubmitting;

  const classLabel = (c: CoordinatorClassDoc) => {
    const labName = labNameMap.get(c.labId);
    return `${c.code} · ${c.name}${labName ? ` (${labName})` : ''}`;
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.screen}>
      <AsyncState
        status={asyncStatus}
        error={loadError}
        onRetry={() => setAttempt((prev) => prev + 1)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardView}
        >
          <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            <View style={styles.header}>
              <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                <Text style={styles.backText}>← Kembali</Text>
              </TouchableOpacity>
              <Text accessibilityRole="header" style={styles.title}>Pemindahan Antar Kelas / Lab</Text>
              <Text style={styles.subtitle}>
                Pindahkan praktikan atau rotasi penugasan Aslab/Asprak tanpa memindahkan jadwal sesi dan tanpa menghapus riwayat lama.
              </Text>

              <View style={styles.tabSwitch}>
                <TouchableOpacity
                  style={[styles.tabBtn, activeTab === 'students' && styles.tabBtnActive]}
                  onPress={() => setActiveTab('students')}
                >
                  <CoordinatorIconLabel icon="students" style={[styles.tabBtnText, activeTab === 'students' && styles.tabBtnTextActive]}>
                    Pindah Praktikan
                  </CoordinatorIconLabel>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.tabBtn, activeTab === 'staff' && styles.tabBtnActive]}
                  onPress={() => setActiveTab('staff')}
                >
                  <CoordinatorIconLabel icon="staff" style={[styles.tabBtnText, activeTab === 'staff' && styles.tabBtnTextActive]}>
                    Pindah Aslab / Asprak
                  </CoordinatorIconLabel>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.ruleNotice}>
              <CoordinatorIconLabel icon="info" style={styles.ruleNoticeText}>
                Jadwal praktikum tetap melekat pada kelas asal. Riwayat presensi, izin, dan denda tetap tersimpan.
              </CoordinatorIconLabel>
            </View>

            {activeTab === 'students' ? (
              <View style={styles.section}>
                <View style={styles.card}>
                  <Text accessibilityRole="header" style={styles.cardTitle}>1. Pilih Kelas Asal & Kelas Tujuan</Text>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>Kelas / Grup Asal</Text>
                    <Dropdown
                      label="Kelas atau grup asal"
                      selectedValue={fromStudentClassId}
                      onValueChange={(val) => setFromStudentClassId(String(val))}
                    >
                      <Dropdown.Item label="Pilih Kelas Asal..." value="" />
                      {activeClasses.map((cls) => (
                        <Dropdown.Item key={cls.id} label={classLabel(cls)} value={cls.id} />
                      ))}
                    </Dropdown>
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>Kelas / Grup Tujuan</Text>
                    <Dropdown
                      label="Kelas atau grup tujuan"
                      selectedValue={toStudentClassId}
                      onValueChange={(val) => setToStudentClassId(String(val))}
                    >
                      <Dropdown.Item label="Pilih Kelas Tujuan..." value="" />
                      {activeClasses
                        .filter((cls) => cls.id !== fromStudentClassId)
                        .map((cls) => (
                          <Dropdown.Item key={cls.id} label={classLabel(cls)} value={cls.id} />
                        ))}
                    </Dropdown>
                  </View>
                </View>

                <View style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text accessibilityRole="header" style={styles.cardTitle}>
                      2. Pilih Praktikan ({selectedStudentIds.size}/{members.length})
                    </Text>
                    {members.length > 0 ? (
                      <TouchableOpacity
                        onPress={() => {
                          if (selectedStudentIds.size === members.length) {
                            setSelectedStudentIds(new Set());
                          } else {
                            setSelectedStudentIds(new Set(members.map((m) => m.studentId)));
                          }
                        }}
                      >
                        <Text style={styles.linkText}>
                          {selectedStudentIds.size === members.length ? 'Batal Semua' : 'Pilih Semua'}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  {!fromStudentClassId ? (
                    <Text style={styles.mutedText}>
                      Pilih kelas asal terlebih dahulu untuk menampilkan daftar praktikan aktif.
                    </Text>
                  ) : membersLoading ? (
                    <View style={styles.loadingRow}>
                      <ActivityIndicator size="small" color={colors.primary} />
                      <Text style={styles.mutedText}>Memuat daftar praktikan…</Text>
                    </View>
                  ) : membersError ? (
                    <View style={styles.errorBox}>
                      <Text style={styles.errorText}>{membersError}</Text>
                      <TouchableOpacity onPress={() => void loadMembersForSource(fromStudentClassId)}>
                        <Text style={styles.linkText}>Coba lagi</Text>
                      </TouchableOpacity>
                    </View>
                  ) : members.length === 0 ? (
                    <Text style={styles.mutedText}>
                      Tidak ada praktikan aktif di kelas asal ini.
                    </Text>
                  ) : (
                    <View style={styles.memberList}>
                      {members.map((m) => {
                        const selected = selectedStudentIds.has(m.studentId);
                        return (
                          <TouchableOpacity
                            key={m.id}
                            style={[styles.memberItem, selected && styles.memberItemSelected]}
                            onPress={() => toggleStudentSelection(m.studentId)}
                            activeOpacity={0.75}
                          >
                            <View style={[styles.checkbox, selected && styles.checkboxSelected]}>
                              <Text style={styles.checkboxMark}>{selected ? '✓' : ''}</Text>
                            </View>
                            <View style={styles.memberInfo}>
                              <Text style={styles.memberName}>{m.studentName}</Text>
                              <Text style={styles.memberNim}>NIM: {m.studentNumber || '-'}</Text>
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>

                <TouchableOpacity
                  style={[styles.submitBtn, !canSubmitStudent && styles.disabledBtn]}
                  onPress={() => setConfirmStudentModal(true)}
                  disabled={!canSubmitStudent}
                >
                  {studentSubmitting ? (
                    <ActivityIndicator color={colors.onPrimary} />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      Pindahkan {selectedStudentIds.size} Praktikan
                    </Text>
                  )}
                </TouchableOpacity>

                {studentSummary ? (
                  <View style={styles.summaryCard}>
                    <Text accessibilityRole="header" style={styles.cardTitle}>Ringkasan Pemindahan Praktikan</Text>
                    {studentSummary.error ? (
                      <Text style={styles.errorText}>{studentSummary.error.message}</Text>
                    ) : (
                      <>
                        <Text style={styles.mutedText}>
                          Dipindahkan: {studentSummary.movedCount} · Dilewati: {studentSummary.skippedCount} · Gagal: {studentSummary.failedCount}
                        </Text>
                        {studentSummary.details.map((d) => (
                          <View key={d.studentId} style={styles.summaryRow}>
                            <Text style={styles.summaryName}>{d.studentName}</Text>
                            <Text style={styles.summaryMsg}>
                              [{d.status.toUpperCase()}] {d.message}
                            </Text>
                          </View>
                        ))}
                      </>
                    )}
                  </View>
                ) : null}
              </View>
            ) : (
              <View style={styles.section}>
                <View style={styles.card}>
                  <Text accessibilityRole="header" style={styles.cardTitle}>1. Jenis Pengampu & Metode Rotasi</Text>

                  <View style={styles.pillSwitchRow}>
                    <TouchableOpacity
                      style={[styles.choicePill, roleScope === 'assistant' && styles.choicePillActive]}
                      onPress={() => {
                        setRoleScope('assistant');
                        setSelectedStaffId('');
                        setStaffFeedback(null);
                      }}
                    >
                      <Text
                        style={[
                          styles.choicePillText,
                          roleScope === 'assistant' && styles.choicePillTextActive,
                        ]}
                      >
                        Asprak (assistant)
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.choicePill, roleScope === 'aslab' && styles.choicePillActive]}
                      onPress={() => {
                        setRoleScope('aslab');
                        setSelectedStaffId('');
                        setStaffFeedback(null);
                      }}
                    >
                      <Text
                        style={[
                          styles.choicePillText,
                          roleScope === 'aslab' && styles.choicePillTextActive,
                        ]}
                      >
                        Aslab (coordinator)
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.pillSwitchRow}>
                    <TouchableOpacity
                      style={[styles.choicePill, staffMode === 'reassign' && styles.choicePillActive]}
                      onPress={() => {
                        setStaffMode('reassign');
                        setStaffFeedback(null);
                      }}
                    >
                      <Text
                        style={[
                          styles.choicePillText,
                          staffMode === 'reassign' && styles.choicePillTextActive,
                        ]}
                      >
                        Tugaskan / Pindah ke Kelas
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.choicePill, staffMode === 'swap' && styles.choicePillActive]}
                      onPress={() => {
                        setStaffMode('swap');
                        setStaffFeedback(null);
                      }}
                    >
                      <Text
                        style={[
                          styles.choicePillText,
                          staffMode === 'swap' && styles.choicePillTextActive,
                        ]}
                      >
                        Tukar Antar 2 Kelas
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.card}>
                  <Text accessibilityRole="header" style={styles.cardTitle}>2. Detail Kelas & Pengampu</Text>

                  {(staffMode === 'swap' || roleScope === 'aslab') && (
                    <View style={styles.fieldGroup}>
                      <Text style={styles.label}>
                        {staffMode === 'swap' ? 'Kelas Pertama (Asal)' : 'Kelas Asal (Opsional, lepas Aslab lama)'}
                      </Text>
                      <Dropdown
                        label="Kelas asal"
                        selectedValue={staffSourceClassId}
                        onValueChange={(val) => setStaffSourceClassId(String(val))}
                      >
                        <Dropdown.Item label="Pilih Kelas..." value="" />
                        {activeClasses.map((cls) => (
                          <Dropdown.Item key={cls.id} label={classLabel(cls)} value={cls.id} />
                        ))}
                      </Dropdown>
                      {staffSourceClass ? (
                        <Text style={styles.currentStaffHint}>
                          Pengampu saat ini:{' '}
                          {roleScope === 'assistant'
                            ? assistantMap.get(staffSourceClass.assistantId)?.name ?? '-'
                            : staffSourceClass.aslabId
                              ? coordinatorMap.get(staffSourceClass.aslabId)?.name ?? '-'
                              : 'Belum ditentukan'}
                        </Text>
                      ) : null}
                    </View>
                  )}

                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>
                      {staffMode === 'swap' ? 'Kelas Kedua (Tujuan)' : 'Kelas Tujuan'}
                    </Text>
                    <Dropdown
                      label="Kelas tujuan"
                      selectedValue={staffTargetClassId}
                      onValueChange={(val) => setStaffTargetClassId(String(val))}
                    >
                      <Dropdown.Item label="Pilih Kelas Tujuan..." value="" />
                      {activeClasses
                        .filter((cls) => staffMode !== 'swap' || cls.id !== staffSourceClassId)
                        .map((cls) => (
                          <Dropdown.Item key={cls.id} label={classLabel(cls)} value={cls.id} />
                        ))}
                    </Dropdown>
                    {staffTargetClass ? (
                      <Text style={styles.currentStaffHint}>
                        Pengampu saat ini:{' '}
                        {roleScope === 'assistant'
                          ? assistantMap.get(staffTargetClass.assistantId)?.name ?? '-'
                          : staffTargetClass.aslabId
                            ? coordinatorMap.get(staffTargetClass.aslabId)?.name ?? '-'
                            : 'Belum ditentukan'}
                      </Text>
                    ) : null}
                  </View>

                  {staffMode === 'reassign' ? (
                    <View style={styles.fieldGroup}>
                      <Text style={styles.label}>
                        Pilih {roleScope === 'assistant' ? 'Asprak' : 'Aslab'} Baru untuk Kelas Tujuan
                      </Text>
                      {roleScope === 'assistant' ? (
                        <AssistantDropdown
                          label="Asprak baru"
                          placeholder="Pilih Asprak..."
                          assistants={assistants}
                          selectedValue={selectedStaffId}
                          onValueChange={setSelectedStaffId}
                        />
                      ) : (
                        <Dropdown
                          label="Pengampu baru"
                          selectedValue={selectedStaffId}
                          onValueChange={setSelectedStaffId}
                        >
                          <Dropdown.Item label="Pilih Aslab..." value="" />
                          {coordinators.map((person) => (
                            <Dropdown.Item key={person.id} label={`${person.name} (${person.email})`} value={person.id} />
                          ))}
                        </Dropdown>
                      )}
                    </View>
                  ) : null}
                </View>

                {staffFeedback ? (
                  <View
                    style={[
                      styles.feedbackBox,
                      staffFeedback.type === 'success' ? styles.feedbackSuccess : styles.errorBox,
                    ]}
                  >
                    <Text
                      style={
                        staffFeedback.type === 'success' ? styles.feedbackSuccessText : styles.errorText
                      }
                    >
                      {staffFeedback.text}
                    </Text>
                  </View>
                ) : null}

                <TouchableOpacity
                  style={[styles.submitBtn, !canSubmitStaff && styles.disabledBtn]}
                  onPress={() => setConfirmStaffModal(true)}
                  disabled={!canSubmitStaff}
                >
                  {staffSubmitting ? (
                    <ActivityIndicator color={colors.onPrimary} />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      {staffMode === 'swap'
                        ? `Tukar Penugasan ${roleScope === 'assistant' ? 'Asprak' : 'Aslab'}`
                        : `Pindahkan / Tetapkan ${roleScope === 'assistant' ? 'Asprak' : 'Aslab'}`}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </AsyncState>

      <ConfirmModal
        visible={confirmStudentModal}
        title="Konfirmasi Pindah Praktikan"
        message={`Pindahkan ${selectedStudentIds.size} praktikan dari ${fromStudentClass?.code ?? ''} ke ${toStudentClass?.code ?? ''}? Jadwal sesi tidak dipindahkan dan riwayat lama (presensi, izin, denda) tetap utuh.`}
        confirmLabel="Pindahkan"
        cancelLabel="Batal"
        onConfirm={() => {
          void handleConfirmStudentTransfer();
        }}
        onCancel={() => setConfirmStudentModal(false)}
      />

      <ConfirmModal
        visible={confirmStaffModal}
        title="Konfirmasi Rotasi Pengampu"
        message={
          staffMode === 'swap'
            ? `Tukar penugasan ${roleScope === 'assistant' ? 'Asprak' : 'Aslab'} antara ${staffSourceClass?.code ?? ''} dan ${staffTargetClass?.code ?? ''}? Jadwal praktikum tetap melekat di masing-masing kelas.`
            : `Tetapkan pengampu baru pada kelas ${staffTargetClass?.code ?? ''}? Jadwal praktikum kelas tidak dipindahkan.`
        }
        confirmLabel="Konfirmasi"
        cancelLabel="Batal"
        onConfirm={() => {
          void handleConfirmStaffTransfer();
        }}
        onCancel={() => setConfirmStaffModal(false)}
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
  tabSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.neutralBg,
    padding: 4,
    borderRadius: radius.full,
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  tabBtn: {
    flex: 1,
    minHeight: dimensions.touchTarget,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnActive: {
    backgroundColor: colors.primary,
  },
  tabBtnText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  tabBtnTextActive: { color: colors.onPrimary, fontWeight: '700' },
  ruleNotice: {
    backgroundColor: colors.accentLight,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
  },
  ruleNoticeText: { fontSize: 12, color: colors.warningText, lineHeight: 18 },
  section: { gap: spacing.md },
  card: { ...panelStyle(colors), gap: spacing.sm },
  cardTitle: { ...typography.sectionTitle, color: colors.text },
  fieldGroup: { gap: 4 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  linkText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  mutedText: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  memberList: { gap: spacing.xs },
  memberItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  memberItemSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkboxMark: { color: colors.onPrimary, fontSize: 13, fontWeight: '800' },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 14, fontWeight: '700', color: colors.text },
  memberNim: { fontSize: 12, color: colors.textMuted },
  pillSwitchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  choicePill: {
    flex: 1,
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choicePillActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  choicePillText: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textAlign: 'center' },
  choicePillTextActive: { color: colors.primary, fontWeight: '700' },
  currentStaffHint: { fontSize: 12, color: colors.primary, fontWeight: '600', marginTop: 2 },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    minHeight: dimensions.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  disabledBtn: { opacity: 0.5 },
  submitBtnText: { color: colors.onPrimary, fontSize: 15, fontWeight: '700' },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary,
    gap: spacing.xs,
  },
  summaryRow: {
    padding: spacing.xs + 2,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryName: { fontSize: 12, fontWeight: '700', color: colors.text },
  summaryMsg: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  feedbackBox: {
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  feedbackSuccess: { backgroundColor: colors.successBg, borderColor: colors.successBorder },
  feedbackSuccessText: { fontSize: 13, color: colors.successText, fontWeight: '600' },
  errorBox: {
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    gap: spacing.xs,
  },
  errorText: { fontSize: 13, color: colors.dangerText },
}));
