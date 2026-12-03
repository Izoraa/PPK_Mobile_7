import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/common/ActionButton';
import DashboardOverview from '@/features/aslab-dashboard/DashboardOverview';
import CoordinatorDashboard from '@/features/coordinator/components/CoordinatorDashboard';
import ScheduleScreen from '@/screens/ScheduleScreen';
import { useApp } from '@/state/AppContext';
import { spacing, typography } from '@/theme';
import { brandHeaderStyle, contentColumn, createThemedStyles } from '@/theme/styles';
import { homeListTitles } from './HomeListHeading';

export default function HomeListScreen() {
  const { section, period, id } = useLocalSearchParams();
  const { currentUser } = useApp();
  const styles = useStyles();
  const router = useRouter();

  if (!currentUser) return null;
  if (currentUser.role !== 'coordinator') {
    return section === 'classes' || section === 'sessions'
      ? <ScheduleScreen key={currentUser.id} list={section} />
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
    && section !== 'history' && section !== 'finance' && section !== 'transactions') {
    return <Redirect href="/" />;
  }
  const targetId = typeof id === 'string' ? id : undefined;
  if ((section === 'lab-sessions' || section === 'transactions') && !targetId) return <Redirect href="/" />;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <ActionButton label="Kembali" variant="secondary" onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }} />
        <Text accessibilityRole="header" style={styles.title}>{homeListTitles[section]}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <DashboardOverview
          key={JSON.stringify([currentUser.id, section, period, targetId])}
          embedded
          list={section}
          initialPeriod={period === 'week' || period === 'month' ? period : 'day'}
          targetId={targetId}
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
