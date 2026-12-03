import { TabSnackbarLayout } from '@/components/common/Snackbar';
import CreateSessionScreen from '../(assistant)/classes/[classId]/sessions/new';

export default function NewSessionTab() {
  return (
    <TabSnackbarLayout>
      <CreateSessionScreen />
    </TabSnackbarLayout>
  );
}
