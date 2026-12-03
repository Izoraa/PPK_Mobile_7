import { getFirebaseAuth } from '@/lib/firebase/client';
import { requestLabCheckInApi } from '@/lib/labCheckInApi';

export async function getHistoricalClassLabel(sessionId: string) {
  const user = getFirebaseAuth().currentUser;
  if (!user) return null;
  const result = await requestLabCheckInApi(`/api/v1/sessions/${encodeURIComponent(sessionId)}/historical-class`, {
    method: 'GET',
    successStatus: 200,
    user,
  });
  if (!result.ok || typeof result.data !== 'object' || result.data === null || !('data' in result.data)) return null;
  const data = result.data.data;
  if (typeof data !== 'object' || data === null) return null;
  return {
    name: 'name' in data && typeof data.name === 'string' ? data.name : null,
    course: 'course' in data && typeof data.course === 'string' ? data.course : null,
    code: 'code' in data && typeof data.code === 'string' ? data.code : null,
  };
}
