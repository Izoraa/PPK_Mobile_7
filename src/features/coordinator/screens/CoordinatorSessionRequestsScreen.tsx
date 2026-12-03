import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmModal } from '@/components/common/ConfirmModal';
import {
  decideScheduleChangeRequest,
  listPendingScheduleChangeRequests,
  type ScheduleChangeRequest,
} from '@/features/practicum';
import { useApp } from '@/state/AppContext';
import { dimensions, radius, spacing, typography } from '@/theme';
import { createThemedStyles, panelStyle, usePalette } from '@/theme/styles';
import { formatSessionDateTime, timestampToDate } from '@/utils/format';

type Decision = { request: ScheduleChangeRequest; value: 'approved' | 'rejected' } | null;

function formatDateTime(value: string | null | undefined) {
  const date = timestampToDate(value);
  return date ? `${formatSessionDateTime(date, true)} WIB` : 'Jadwal tidak tersedia';
}

export default function CoordinatorSessionRequestsScreen() {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const { currentUser } = useApp();
  const [requests, setRequests] = useState<ScheduleChangeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshAttempt, setRefreshAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision>(null);
  const [saving, setSaving] = useState(false);
  const decisionInFlight = useRef(false);

  useEffect(() => {
    let active = true;
    void listPendingScheduleChangeRequests().then((result) => {
      if (!active) return;
      if (result.ok) setRequests(result.data);
      else setError(result.error.message);
      setLoading(false);
    });
    return () => { active = false; };
  }, [refreshAttempt]);

  const confirmDecision = async () => {
    if (!decision || decisionInFlight.current) return;
    decisionInFlight.current = true;
    setSaving(true);
    try {
      const result = await decideScheduleChangeRequest(decision.request.id, decision.value);
      if (result.ok) {
        setRequests((current) => current.filter((item) => item.id !== decision.request.id));
        setError(null);
      } else {
        setError(result.error.message);
      }
    } catch {
      setError('Keputusan belum dapat dipastikan. Muat ulang daftar permintaan.');
    } finally {
      setDecision(null);
      decisionInFlight.current = false;
      setSaving(false);
    }
  };

  if (currentUser?.role !== 'coordinator') {
    return <SafeAreaView style={styles.screen}><Text style={styles.errorText}>Halaman ini hanya dapat digunakan oleh coordinator.</Text></SafeAreaView>;
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.screen}>
      <FlatList
        data={requests}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.header}>
            <Pressable accessibilityRole="button" style={styles.backButton} onPress={() => router.dismissTo('/')}>
              <Text style={styles.refreshText}>← Kembali ke Beranda</Text>
            </Pressable>
            <Text accessibilityRole="header" style={styles.title}>Persetujuan Perubahan Jadwal</Text>
            <Text style={styles.subtitle}>Tinjau permintaan Asprak untuk memindahkan waktu atau ruang sesi. Perubahan diterapkan setelah disetujui.</Text>
            <Pressable accessibilityRole="button" style={styles.refreshButton} disabled={saving} onPress={() => {
              if (decisionInFlight.current) return;
              setLoading(true);
              setError(null);
              setRefreshAttempt((value) => value + 1);
            }}>
              <Text style={styles.refreshText}>Muat ulang</Text>
            </Pressable>
            {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.empty}><ActivityIndicator color={colors.primary} /><Text style={styles.bodyText}>Memuat permintaan…</Text></View>
          ) : !error ? (
            <View style={styles.empty}><Text style={styles.bodyText}>Tidak ada permintaan perubahan jadwal yang menunggu persetujuan.</Text></View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const proposed = item.proposedSchedule;
          const previous = item.baseSchedule;
          return (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{item.sessionTitle}</Text>
              <Text style={styles.bodyText}>{item.className}{item.classCode ? ` · ${item.classCode}` : ''} — diminta oleh {item.assistantName}</Text>
              <View style={styles.scheduleBox}>
                <Text style={styles.label}>Jadwal saat ini</Text>
                <Text style={styles.bodyText}>{previous?.room ?? 'Ruang tidak diketahui'}</Text>
                <Text style={styles.bodyText}>{formatDateTime(previous?.startsAt)} – {formatDateTime(previous?.endsAt)}</Text>
              </View>
              <View style={styles.scheduleBox}>
                <Text style={styles.label}>Jadwal yang diminta</Text>
                <Text style={styles.bodyText}>{proposed?.room ?? 'Ruang tidak diketahui'}</Text>
                <Text style={styles.bodyText}>{formatDateTime(proposed?.startsAt)} – {formatDateTime(proposed?.endsAt)}</Text>
              </View>
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" style={styles.rejectButton} disabled={loading || saving} onPress={() => setDecision({ request: item, value: 'rejected' })}>
                  <Text style={styles.rejectText}>Tolak</Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={styles.approveButton} disabled={loading || saving} onPress={() => setDecision({ request: item, value: 'approved' })}>
                  <Text style={styles.approveText}>Setujui</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
      />
      <ConfirmModal
        visible={Boolean(decision)}
        title={decision?.value === 'approved' ? 'Setujui perubahan jadwal?' : 'Tolak permintaan jadwal?'}
        message={decision?.value === 'approved'
          ? 'Jadwal dan ruang sesi akan diperbarui jika sesi belum dibuka dan tidak bentrok dengan jadwal lain.'
          : 'Permintaan ini akan ditandai ditolak. Jadwal sesi tetap seperti semula.'}
        confirmLabel={saving ? 'Memproses…' : decision?.value === 'approved' ? 'Setujui' : 'Tolak'}
        busy={saving}
        isDestructive={decision?.value === 'rejected'}
        onConfirm={() => void confirmDecision()}
        onCancel={() => { if (!decisionInFlight.current) setDecision(null); }}
      />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: dimensions.contentWidth, alignSelf: 'center', padding: spacing.md, gap: spacing.md, flexGrow: 1 },
  header: { gap: spacing.sm, marginBottom: spacing.sm },
  backButton: { minHeight: dimensions.touchTarget, alignSelf: 'flex-start', justifyContent: 'center' },
  title: { ...typography.screenTitle, color: colors.text },
  subtitle: { ...typography.body, color: colors.textMuted },
  refreshButton: { minHeight: dimensions.touchTarget, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  refreshText: { color: colors.primary, fontWeight: '700' },
  card: { ...panelStyle(colors), gap: spacing.sm },
  cardTitle: { ...typography.sectionTitle, color: colors.text },
  bodyText: { ...typography.body, color: colors.textMuted },
  label: { ...typography.caption, color: colors.text, fontWeight: '700' },
  scheduleBox: { padding: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.background, gap: spacing.xs },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.xs },
  rejectButton: { minHeight: dimensions.touchTarget, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.dangerBorder },
  rejectText: { color: colors.dangerText, fontWeight: '700' },
  approveButton: { minHeight: dimensions.touchTarget, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.primary },
  approveText: { color: colors.onPrimary, fontWeight: '700' },
  empty: { ...panelStyle(colors), minHeight: 130, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  errorText: { ...typography.body, color: colors.dangerText, backgroundColor: colors.dangerBg, padding: spacing.md, borderRadius: radius.md },
}));
