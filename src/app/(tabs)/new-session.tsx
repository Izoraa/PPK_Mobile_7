import { TabSnackbarLayout } from '@/components/common/Snackbar';
import { Redirect } from 'expo-router';
import CreateSessionScreen from '@/features/practicum/screens/CreateSessionScreen';
import { useApp } from '@/state/AppContext';

export default function NewSessionTab() {
  const { currentUser } = useApp();
  if (!currentUser) return null;
  if (currentUser.role !== 'coordinator') return <Redirect href="/" />;
  return (
    <TabSnackbarLayout>
      <CreateSessionScreen inTab />
    </TabSnackbarLayout>
  );
}
