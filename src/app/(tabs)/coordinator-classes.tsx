import { TabSnackbarLayout } from '@/components/common/Snackbar';
import CoordinatorClassesScreen from '@/features/coordinator/screens/CoordinatorClassesScreen';

export default function CoordinatorClassesTab() {
  return (
    <TabSnackbarLayout>
      <CoordinatorClassesScreen />
    </TabSnackbarLayout>
  );
}
