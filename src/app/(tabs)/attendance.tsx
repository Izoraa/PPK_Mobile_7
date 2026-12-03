import { Redirect } from 'expo-router';
import { useApp } from '@/state/AppContext';

export default function AttendanceRoute() {
  const { currentUser } = useApp();
  if (!currentUser) return null;
  if (currentUser.role === 'student') return <Redirect href="/quick-scan" />;
  return <Redirect href="/" />;
}
