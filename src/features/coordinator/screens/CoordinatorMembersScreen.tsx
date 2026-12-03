import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { Dropdown } from '@/components/common/Dropdown';
import {
  subscribeActiveStudents,
  subscribeAllClasses,
} from '@/features/coordinator/coordinatorService';
import type { CoordinatorClassDoc } from '@/features/coordinator/types';
import { getFirebaseFirestore } from '@/lib/firebase/client';
import { upsertMembership, type MembershipDoc, type StudentUserItem } from '@/features/practicum';
import { dimensions, radius, spacing, typography } from '@/theme';
import { createThemedStyles, contentColumn, panelStyle, usePalette } from '@/theme/styles';

export default function CoordinatorMembersScreen() {
  const [classes, setClasses] = useState<CoordinatorClassDoc[]>([]);
  const [students, setStudents] = useState<StudentUserItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [loading, setLoading] = useState(true);
  const [classError, setClassError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const stopClasses = subscribeAllClasses((list) => {
      if (!active) return;
      const activeClasses = list.filter((item) => !item.isArchived);
      setClasses(activeClasses);
      setClassError(null);
      setLoading(false);
      setSelectedClassId((current) => current && activeClasses.some((item) => item.id === current) ? current : activeClasses[0]?.id ?? '');
    }, (loadError) => {
      if (!active) return;
      setClassError(loadError.message ?? 'Gagal memuat daftar kelas.');
      setLoading(false);
    });
    const stopStudents = subscribeActiveStudents((list) => {
      if (active) setStudents(list);
    });
    return () => {
      active = false;
      stopClasses();
      stopStudents();
    };
  }, []);

  return (
    <ClassRoster
      key={selectedClassId}
      selectedClassId={selectedClassId}
      onSelectClass={setSelectedClassId}
      classes={classes}
      students={students}
      loading={loading}
      classError={classError}
    />
  );
}

function ClassRoster({ selectedClassId, onSelectClass, classes, students, loading, classError }: {
  selectedClassId: string;
  onSelectClass: (id: string) => void;
  classes: CoordinatorClassDoc[];
  students: StudentUserItem[];
  loading: boolean;
  classError: string | null;
}) {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const [members, setMembers] = useState<MembershipDoc[]>([]);
  const [studentId, setStudentId] = useState('');
  const [search, setSearch] = useState('');
  const [rosterStatus, setRosterStatus] = useState<'loading' | 'unconfirmed' | 'ready' | 'error'>('loading');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saveInFlight = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!selectedClassId) return;
    let active = true;
    const stop = onSnapshot(
      query(collection(getFirebaseFirestore(), 'memberships'), where('classId', '==', selectedClassId)),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!active) return;
        const list = snapshot.docs.map((item) => {
          const data = item.data();
          return {
            id: item.id,
            classId: data.classId ?? selectedClassId,
            studentId: data.studentId ?? '',
            assistantId: data.assistantId ?? '',
            studentName: data.studentName ?? '',
            studentNumber: data.studentNumber ?? '',
            isActive: data.isActive === true,
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          } satisfies MembershipDoc;
        });
        list.sort((a, b) => a.studentName.localeCompare(b.studentName, 'id'));
        setMembers(list);
        setRosterStatus(snapshot.metadata.fromCache ? 'unconfirmed' : 'ready');
      },
      () => {
        if (!active) return;
        setMembers([]);
        setRosterStatus('error');
      },
    );
    return () => {
      active = false;
      stop();
    };
  }, [selectedClassId]);

  const selectedClass = classes.find((item) => item.id === selectedClassId);
  const membersLoading = Boolean(selectedClass && rosterStatus === 'loading');
  const rosterReady = Boolean(selectedClass && !classError && rosterStatus === 'ready');
  const memberIds = useMemo(() => new Set(members.filter((item) => item.isActive).map((item) => item.studentId)), [members]);
  const filteredMembers = useMemo(() => {
    if (!selectedClassId) return [];
    const keyword = search.trim().toLowerCase();
    if (!keyword) return members;
    return members.filter((item) => `${item.studentName} ${item.studentNumber}`.toLowerCase().includes(keyword));
  }, [members, search, selectedClassId]);
  const availableStudents = rosterReady ? students.filter((item) => !memberIds.has(item.uid)) : [];

  const saveMembership = async (nextStudentId: string, isActive: boolean) => {
    if (!rosterReady || !nextStudentId || saveInFlight.current) return;
    saveInFlight.current = true;
    setSubmitting(true);
    setError(null);
    setMessage(null);
    const result = await upsertMembership({ classId: selectedClassId, studentId: nextStudentId, isActive });
    saveInFlight.current = false;
    if (!mounted.current) return;
    setSubmitting(false);
    if (result.ok) {
      setStudentId('');
      setMessage(isActive ? 'Praktikan ditambahkan ke kelas.' : 'Akses praktikan dinonaktifkan.');
    } else {
      setError(result.error.message ?? 'Perubahan anggota gagal disimpan.');
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>‹ Kembali ke Kelas</Text>
        </TouchableOpacity>
        <Text accessibilityRole="header" style={styles.title}>Kelola Praktikan</Text>
        <Text style={styles.subtitle}>Atur praktikan yang boleh mengikuti setiap kelas.</Text>
      </View>

      <FlatList
        data={filteredMembers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={(
          <View>
            <View style={styles.section}>
              <Dropdown label="Kelas" selectedValue={selectedClassId} onValueChange={(value) => onSelectClass(String(value))}>
                <Dropdown.Item label={loading ? 'Memuat kelas...' : 'Pilih kelas'} value="" />
                {classes.map((item) => <Dropdown.Item key={item.id} label={`${item.code} · ${item.name}`} value={item.id} />)}
              </Dropdown>
              {selectedClass ? <Text style={styles.classHint}>{selectedClass.course}</Text> : null}
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Tambah praktikan</Text>
              <Dropdown label="Praktikan terdaftar" selectedValue={studentId} onValueChange={(value) => setStudentId(String(value))} enabled={rosterReady && !submitting}>
                <Dropdown.Item label="Pilih praktikan..." value="" />
                {availableStudents.map((item) => <Dropdown.Item key={item.uid} label={`${item.name} (${item.studentNumber})`} value={item.uid} />)}
              </Dropdown>
              <TouchableOpacity style={styles.addButton} disabled={!rosterReady || !availableStudents.some((item) => item.uid === studentId) || submitting} onPress={() => void saveMembership(studentId, true)}>
                {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.addButtonText}>Tambahkan ke Kelas</Text>}
              </TouchableOpacity>
            </View>

            {classError ? <Text style={styles.error}>{classError}</Text> : null}
            {rosterStatus === 'unconfirmed' ? <Text style={styles.empty}>Daftar tersimpan belum dikonfirmasi oleh server.</Text> : null}
            {rosterStatus === 'error' ? <Text style={styles.error}>Gagal memuat anggota kelas.</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {message ? <Text style={styles.message}>{message}</Text> : null}
            <TextInput style={styles.search} placeholder="Cari nama atau NIM praktikan" placeholderTextColor={colors.textMuted} value={search} onChangeText={setSearch} />
            <Text style={styles.listTitle}>Daftar praktikan ({members.length})</Text>
            {membersLoading ? <ActivityIndicator color={colors.primary} /> : null}
          </View>
        )}
        renderItem={({ item }) => (
          <View style={[styles.memberCard, !item.isActive && styles.inactiveCard]}>
            <View style={styles.memberInfo}>
              <Text style={styles.memberName}>{item.studentName || 'Nama belum tersedia'}</Text>
              <Text style={styles.memberMeta}>NIM: {item.studentNumber || '-'} · {item.isActive ? 'Boleh mengikuti kelas' : 'Tidak aktif'}</Text>
            </View>
            <TouchableOpacity style={styles.toggleButton} onPress={() => void saveMembership(item.studentId, !item.isActive)} disabled={!rosterReady || submitting}>
              <Text style={styles.toggleText}>{item.isActive ? 'Nonaktifkan' : 'Aktifkan'}</Text>
            </TouchableOpacity>
          </View>
        )}
        ListEmptyComponent={rosterReady ? <Text style={styles.empty}>{search.trim() ? 'Tidak ada praktikan yang cocok dengan pencarian.' : 'Belum ada praktikan di kelas ini.'}</Text> : undefined}
      />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { ...contentColumn, padding: spacing.md, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  backButton: { minHeight: dimensions.touchTarget, justifyContent: 'center' },
  backText: { color: colors.primary, fontWeight: '600' },
  title: { ...typography.screenTitle, color: colors.text },
  subtitle: { color: colors.textMuted, marginTop: spacing.xs },
  content: { ...contentColumn, padding: spacing.md, paddingBottom: spacing.xl },
  section: { ...panelStyle(colors), marginBottom: spacing.md, gap: spacing.xs },
  sectionTitle: { ...typography.sectionTitle, color: colors.text },
  classHint: { color: colors.textMuted, fontSize: 13 },
  addButton: { minHeight: dimensions.touchTarget, backgroundColor: colors.accentLight, borderWidth: 1, borderColor: colors.accent, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm },
  addButtonText: { color: colors.warningText, fontWeight: '700' },
  error: { color: colors.dangerText, backgroundColor: colors.dangerBg, padding: spacing.sm, borderRadius: radius.md, marginBottom: spacing.sm },
  message: { color: colors.success, backgroundColor: colors.successBg, padding: spacing.sm, borderRadius: radius.md, marginBottom: spacing.sm },
  search: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md, minHeight: dimensions.touchTarget, color: colors.text, marginBottom: spacing.md },
  listTitle: { ...typography.sectionTitle, color: colors.text, marginBottom: spacing.sm },
  memberCard: { ...panelStyle(colors), flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  inactiveCard: { opacity: 0.65 },
  memberInfo: { flex: 1 },
  memberName: { color: colors.text, fontWeight: '700', fontSize: 15 },
  memberMeta: { color: colors.textMuted, fontSize: 12, marginTop: 3 },
  toggleButton: { minHeight: dimensions.touchTarget, paddingHorizontal: spacing.sm, borderRadius: radius.md, backgroundColor: colors.neutralBg, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  toggleText: { color: colors.primary, fontWeight: '700', fontSize: 12 },
  empty: { color: colors.textMuted, textAlign: 'center', padding: spacing.lg },
}));
