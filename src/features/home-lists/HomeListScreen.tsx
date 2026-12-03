import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/common/ActionButton';
import DashboardOverview, { type DashboardList } from '@/features/aslab-dashboard/DashboardOverview';
import type { DashboardPeriod } from '@/features/aslab-dashboard/types';
import CoordinatorDashboard from '@/features/coordinator/components/CoordinatorDashboard';
import ScheduleScreen from '@/screens/ScheduleScreen';
import { useApp } from '@/state/AppContext';
import { spacing, typography } from '@/theme';
import { brandHeaderStyle, contentColumn, createThemedStyles } from '@/theme/styles';
import { homeListTitles } from './HomeListHeading';
import { HomeListSearch } from './HomeListSearch';
import { getSearchTerms } from '@/utils/search';

const searchLabels: Record<DashboardList, string> = {
  laboratories: 'Cari lab, geotag, atau mata kuliah',
  'lab-sessions': 'Cari sesi, kelas, mata kuliah, atau Asprak',
  schedule: 'Cari sesi, kelas, mata kuliah, atau Asprak',
  history: 'Cari sesi, kelas, mata kuliah, atau Asprak',
  finance: 'Cari praktikan, sesi, lab, atau status denda',
  transactions: 'Cari nomor pesanan atau status pembayaran',
  'active-students': 'Cari nama atau NIM praktikan',
};

export default function HomeListScreen() {
  const { section, period, id, filter } = useLocalSearchParams();
  const { currentUser } = useApp();
  const styles = useStyles();

  if (!currentUser) return null;
  if (currentUser.role !== 'coordinator') {
    return section === 'classes' || section === 'sessions'
      ? <ScheduleScreen key={`${currentUser.id}:${section}`} list={section} />
      : <Redirect href="/" />;
  }

  if (section === 'applicants') {
    return (
      <SafeAreaView style={styles.screen}>
        <CoordinatorDashboard key={currentUser.id} fullApplicants />
      </SafeAreaView>
    );
  }

  if (section !== 'laboratories' && section !== 'lab-sessions' && section !== 'schedule'
    && section !== 'history' && section !== 'finance' && section !== 'transactions' && section !== 'active-students') {
    return <Redirect href="/" />;
  }
  const targetId = typeof id === 'string' ? id : undefined;
  if (section === 'lab-sessions' && !targetId) return <Redirect href="/" />;

  const ongoingOnly = section === 'schedule' && filter === 'ongoing';
  const activeLabsOnly = section === 'laboratories' && filter === 'active';

  return (
    <CoordinatorListPage
      key={JSON.stringify([currentUser.id, section, period, targetId, ongoingOnly, activeLabsOnly])}
      section={section}
      period={period === 'week' || period === 'month' ? period : 'day'}
      targetId={targetId}
      ongoingOnly={ongoingOnly}
      activeLabsOnly={activeLabsOnly}
    />
  );
}

function CoordinatorListPage({ section, period, targetId, ongoingOnly, activeLabsOnly }: {
  section: DashboardList;
  period: DashboardPeriod;
  targetId?: string;
  ongoingOnly: boolean;
  activeLabsOnly: boolean;
}) {
  const styles = useStyles();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const searchTerms = useMemo(() => getSearchTerms(search), [search]);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <ActionButton label="Kembali" variant="secondary" onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }} />
        <Text accessibilityRole="header" style={styles.title}>{ongoingOnly ? 'Sesi Berlangsung' : activeLabsOnly ? 'Laboratorium Aktif' : homeListTitles[section]}</Text>
      </View>
      <HomeListSearch value={search} onChangeText={setSearch} label={searchLabels[section]} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <DashboardOverview
          embedded
          list={section}
          initialPeriod={period}
          targetId={targetId}
          ongoingOnly={ongoingOnly}
          activeLabsOnly={activeLabsOnly}
          searchTerms={searchTerms}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { ...contentColumn, ...brandHeaderStyle(colors), flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.screenTitle, color: colors.text, flex: 1 },
  content: { ...contentColumn, padding: spacing.md, paddingBottom: spacing.xl },
}));
