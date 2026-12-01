import type { Timestamp } from 'firebase/firestore';

export type LeaveDecisionStatus = 'pending' | 'approved' | 'rejected';

export type LeaveAiStatus = 'pending' | 'processing' | 'succeeded' | 'failed';

export type LeaveAiSentiment = 'positive' | 'neutral' | 'negative';

export type LeaveAbsenceType = 'excused_absence';

export interface LeaveAiClassification {
  status: LeaveAiStatus;
  category: string | null;
  confidence: number | null;
  modelVersion: string | null;
  classifiedAt: Timestamp | null;
  errorCode: string | null;
  requestId: string | null;
  startedAt: Timestamp | null;
  attemptCount: number;
  sentiment?: LeaveAiSentiment | null;
  sentimentScore?: number | null;
  sentimentSummary?: string | null;
  localSentiment?: LeaveAiSentiment | null;
  localSentimentScore?: number | null;
}

export interface LeaveRequestRecord {
  id?: string;
  sessionId: string;
  classId: string;
  assistantId: string;
  studentId: string;
  studentName: string | null;
  studentNumber: string | null;
  reason: string;
  status: LeaveDecisionStatus;
  createdAt: Timestamp | null;
  reviewedAt: Timestamp | null;
  reviewedBy: string | null;
  reviewNote: string | null;
  absenceType?: LeaveAbsenceType | null;
  fineExempt?: boolean;
  ai: LeaveAiClassification;
  updatedAt: Timestamp | null;
}

export type LeaveSnapshot<T> = {
  data: T;
  fromCache: boolean;
  hasPendingWrites: boolean;
};

export type LeaveListenerError = {
  code:
    | 'UNAUTHENTICATED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'SERVICE_UNAVAILABLE'
    | 'NETWORK_ERROR'
    | 'VALIDATION_ERROR';
  message?: string;
  retryable: boolean;
};