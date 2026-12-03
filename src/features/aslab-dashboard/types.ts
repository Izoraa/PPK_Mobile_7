export type DashboardPeriod = 'day' | 'week' | 'month';
export type DashboardSource = 'laboratories' | 'classes' | 'sessions' | 'memberships';
export type DashboardSourceStatus = 'loading' | 'ready' | 'permission-denied' | 'error';

export interface DashboardLaboratory {
  id: string;
  name: string;
  description: string;
  /** Display-only legacy field; course is resolved from classes by labId. */
  course: string;
  latitude: number | null;
  longitude: number | null;
  radiusMeters?: number | null;
  geotagId?: string | null;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DashboardClass {
  id: string;
  name: string;
  course: string;
  labId: string | null;
  assistantId?: string;
  isArchived: boolean;
}

export interface DashboardSession {
  id: string;
  classId: string;
  labId: string | null;
  assistantId?: string;
  title: string;
  room: string;
  status: 'not_open' | 'open' | 'closed' | string;
  isArchived: boolean;
  startsAt: unknown;
  endsAt: unknown;
  closedAt?: unknown;
}

export interface DashboardMembership {
  id: string;
  studentId: string;
  isActive: boolean;
}

export interface DashboardSnapshot {
  laboratories: DashboardLaboratory[];
  classes: DashboardClass[];
  sessions: DashboardSession[];
  memberships: DashboardMembership[];
  sourceStatus: Record<DashboardSource, DashboardSourceStatus>;
  sourceErrors: Partial<Record<DashboardSource, string>>;
}

export type DashboardFinanceSource = 'fines' | 'paymentTransactions';
export type DashboardFinanceSourceStatus = 'loading' | 'ready' | 'permission-denied' | 'error';

export interface DashboardFine {
  id: string;
  studentName: string;
  sessionTitle: string;
  labName: string;
  sessionId: string;
  labId: string;
  amount: number;
  lateMinutes: number;
  status: 'unpaid' | 'pending' | 'paid' | 'failed' | string;
  latestOrderId: string | null;
  paymentReconciliationRequired?: boolean;
  createdAt: unknown;
  paidAt: unknown;
}

export interface DashboardPaymentTransaction {
  id: string;
  orderId: string;
  fineId: string;
  sessionId: string;
  sessionTitle: string;
  labId: string;
  amount: number;
  status: 'pending' | 'success' | 'failed' | string;
  duplicateSettlementOf?: string | null;
  reconciliationStatus?: 'manual_review' | 'retry_scheduled' | 'verified' | null;
  createdAt: unknown;
  paidAt: unknown;
}

export interface DashboardFinanceSnapshot {
  fines: DashboardFine[];
  paymentTransactions: DashboardPaymentTransaction[];
  sourceStatus: Record<DashboardFinanceSource, DashboardFinanceSourceStatus>;
  sourceErrors: Partial<Record<DashboardFinanceSource, string>>;
}

export interface JakartaPeriodBounds {
  start: Date;
  end: Date;
}
