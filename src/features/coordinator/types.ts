import type { Timestamp } from 'firebase/firestore';
import type { ClassDoc } from '@/features/practicum';
import type { AttendancePolicy } from '@/features/practicum/attendancePolicy';
import type { AppErrorCode, Role } from '@/types';

export interface ServiceResultError {
  code: AppErrorCode;
  retryable: boolean;
  message?: string;
}

export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ServiceResultError };

export interface LaboratoryDoc {
  id: string;
  name: string;
  capacity?: number;
  description?: string;
  geotagId: string;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number | null;
  isActive: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CreateLaboratoryInput {
  name: string;
  capacity?: number;
  description?: string;
  geotagId: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface UpdateLaboratoryInput {
  name?: string;
  capacity?: number | null;
  description?: string;
  geotagId?: string;
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
  isActive?: boolean;
}

export interface AssistantUser {
  id: string;
  name: string;
  email: string;
  studentNumber?: string;
  role: Role;
  requestedRole: Role;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  isPending: boolean;
}

export interface CoordinatorUserItem {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface ActiveAssistantOption {
  id: string;
  name: string;
  email: string;
  studentNumber?: string;
}

export interface CoordinatorClassDoc extends ClassDoc {
  labId: string;
  gracePeriodMinutes: number;
  fineAmount: number;
  aslabId?: string | null;
}

export interface CreateClassByCoordinatorInput extends AttendancePolicy {
  name: string;
  code: string;
  course: string;
  assistantId: string;
  labId: string;
  aslabId?: string | null;
}

export interface UpdateClassByCoordinatorInput {
  name?: string;
  code?: string;
  course?: string;
  assistantId?: string;
  labId?: string;
  gracePeriodMinutes?: number;
  fineAmount?: number;
  aslabId?: string | null;
  isArchived?: boolean;
}

export interface CoordinatorStats {
  totalClasses: number;
  totalLaboratories: number;
  totalAssistants: number;
  pendingAssistantsCount: number;
}
