import { TabSnackbarLayout } from '@/components/common/Snackbar';
import { AttendanceQrScan } from '@/features/attendance/components/AttendanceQrScan';
import { useApp } from '@/state/AppContext';

export default function QuickScanScreen() {
  const { currentUser } = useApp();
  if (currentUser?.role !== 'student') return null;
  return (
    <TabSnackbarLayout>
      <AttendanceQrScan />
    </TabSnackbarLayout>
  );
}
