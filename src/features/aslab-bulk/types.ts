import type { ServiceResultError } from '@/features/coordinator/types';

export type BulkFlowKind = 'classes' | 'students' | 'assistants';

export type RowDecision = 'accepted' | 'denied';

export type BulkRowCommitStatus =
  | 'idle'
  | 'saved'
  | 'skipped_denied'
  | 'skipped_duplicate'
  | 'failed';

export interface BulkStagedRow<TData> {
  rowKey: string;
  rowNumber: number;
  source: 'csv' | 'manual';
  decision: RowDecision;
  data: TData;
  errors: string[];
  warnings: string[];
  isDuplicate: boolean;
  duplicateReason?: string;
  commitStatus: BulkRowCommitStatus;
  commitMessage?: string;
}

export interface BulkClassRowData {
  course: string;
  name: string;
  code: string;
  labInput: string;
  resolvedLabId: string | null;
  resolvedLabName: string | null;
  assistantInput: string;
  resolvedAssistantId: string | null;
  resolvedAssistantName: string | null;
  gracePeriodMinutes: string;
  fineAmount: string;
  timeZone: string;
}

export interface BulkStudentRowData {
  classInput: string;
  resolvedClassId: string | null;
  resolvedClassLabel: string | null;
  studentUid: string;
  studentNumber: string;
  studentEmail: string;
  resolvedStudentId: string | null;
  resolvedStudentName: string | null;
  resolvedStudentNumber: string | null;
}

export interface BulkAssistantRowData {
  classInput: string;
  resolvedClassId: string | null;
  resolvedClassLabel: string | null;
  assistantUid: string;
  assistantEmail: string;
  resolvedAssistantId: string | null;
  resolvedAssistantName: string | null;
  aslabInput: string;
  resolvedAslabId: string | null;
  resolvedAslabName: string | null;
}

export interface BulkCommitItemResult {
  rowKey: string;
  rowNumber: number;
  label: string;
  status: 'saved' | 'denied' | 'duplicate' | 'failed';
  message: string;
}

export interface BulkCommitSummary {
  totalRows: number;
  savedCount: number;
  deniedCount: number;
  duplicateCount: number;
  failedCount: number;
  details: BulkCommitItemResult[];
}

export interface TransferStudentSummary {
  fromClassId: string;
  toClassId: string;
  movedCount: number;
  skippedCount: number;
  failedCount: number;
  details: Array<{
    studentId: string;
    studentName: string;
    status: 'moved' | 'skipped' | 'failed';
    message: string;
  }>;
  error?: ServiceResultError;
}

export interface TransferStaffResult {
  roleScope: 'assistant' | 'aslab';
  mode: 'reassign' | 'swap';
  message: string;
}
