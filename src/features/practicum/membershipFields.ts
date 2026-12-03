import { serverTimestamp } from 'firebase/firestore';

export function activeMembershipFields(
  course: Record<string, unknown>,
  student: Record<string, unknown>,
  studentId: string,
) {
  const { assistantId, isArchived } = course;
  const { uid, role, requestedRole, name, studentNumber } = student;
  if (isArchived !== false || typeof assistantId !== 'string' || !assistantId.trim()
    || uid !== studentId || role !== 'student' || requestedRole !== 'student'
    || typeof name !== 'string' || !name.trim() || typeof studentNumber !== 'string' || !studentNumber.trim()) {
    return null;
  }
  return { assistantId, studentName: name, studentNumber, isActive: true, updatedAt: serverTimestamp() };
}
