import { AttendanceQrScan } from '@/features/attendance/components/AttendanceQrScan';
import { useApp } from '@/state/AppContext';

export default function QuickScanScreen() {
  const { currentUser } = useApp();
  return currentUser?.role === 'student' ? <AttendanceQrScan /> : null;
}
