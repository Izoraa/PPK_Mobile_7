import { timestampToDate } from './service';
import type {
  DashboardClass,
  DashboardLaboratory,
  DashboardMembership,
  DashboardSession,
  JakartaPeriodBounds,
} from './types';

export type LaboratoryStatus = 'live' | 'scheduled' | 'idle';

export function getActiveLaboratories(laboratories: DashboardLaboratory[]) {
  return laboratories.filter((laboratory) => laboratory.isActive);
}

export function countCurrentOpenSessions(sessions: DashboardSession[]) {
  return sessions.filter((session) => !session.isArchived && session.status === 'open').length;
}

export function countActiveStudents(memberships: DashboardMembership[]) {
  return new Set(
    memberships
      .filter((membership) => membership.isActive && membership.studentId)
      .map((membership) => membership.studentId),
  ).size;
}

export function getPeriodSessions(
  sessions: DashboardSession[],
  bounds: JakartaPeriodBounds,
) {
  return sessions.filter((session) => {
    const startsAt = timestampToDate(session.startsAt);
    return Boolean(
      !session.isArchived
      && startsAt
      && startsAt >= bounds.start
      && startsAt < bounds.end
      && (session.status === 'open' || session.status === 'not_open'),
    );
  });
}

function resolvedLabId(session: DashboardSession, classesById: Map<string, DashboardClass>) {
  return session.labId || classesById.get(session.classId)?.labId || null;
}

export function getLaboratorySessions(
  laboratoryId: string,
  sessions: DashboardSession[],
  classes: DashboardClass[],
) {
  const classesById = new Map(classes.map((item) => [item.id, item]));
  return sessions
    .filter((session) => (
      !session.isArchived
      && (session.status === 'open' || session.status === 'not_open')
      && resolvedLabId(session, classesById) === laboratoryId
    ))
    .sort((a, b) => (
      (timestampToDate(a.startsAt)?.getTime() ?? 0) - (timestampToDate(b.startsAt)?.getTime() ?? 0)
    ));
}

export function getLaboratoryStatus(
  laboratoryId: string,
  sessions: DashboardSession[],
  classes: DashboardClass[],
  now = new Date(),
): LaboratoryStatus {
  const laboratorySessions = getLaboratorySessions(laboratoryId, sessions, classes);
  if (laboratorySessions.some((session) => session.status === 'open')) return 'live';
  if (laboratorySessions.some((session) => (
    session.status === 'not_open'
    && (timestampToDate(session.startsAt)?.getTime() ?? 0) >= now.getTime()
  ))) return 'scheduled';
  return 'idle';
}
