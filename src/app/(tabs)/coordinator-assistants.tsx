import { TabSnackbarLayout } from '@/components/common/Snackbar';
import CoordinatorAssistantsScreen from '@/features/coordinator/screens/CoordinatorAssistantsScreen';

export default function CoordinatorAssistantsTab() {
  return (
    <TabSnackbarLayout>
      <CoordinatorAssistantsScreen />
    </TabSnackbarLayout>
  );
}
