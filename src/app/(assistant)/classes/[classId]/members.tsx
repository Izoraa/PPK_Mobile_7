import { Redirect, useLocalSearchParams } from 'expo-router';
import AssistantClassMembersScreen from '@/features/practicum/screens/AssistantClassMembersScreen';
import { useApp } from '@/state/AppContext';

export default function ClassMembersScreen() {
  const { classId } = useLocalSearchParams<{ classId: string }>();
  const { currentUser } = useApp();
  if (currentUser?.role !== 'assistant' || typeof classId !== 'string'
    || !classId.trim() || classId.includes('/') || classId === '.' || classId === '..') return <Redirect href="/" />;

  return <AssistantClassMembersScreen key={JSON.stringify([currentUser.id, classId])} classId={classId} assistantId={currentUser.id} />;
}
