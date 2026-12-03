import { TabSnackbarLayout } from '@/components/common/Snackbar';
import StudentFinesScreen from '@/features/fines/screens/StudentFinesScreen';

export default function PaymentsTab() {
  return (
    <TabSnackbarLayout>
      <StudentFinesScreen />
    </TabSnackbarLayout>
  );
}
