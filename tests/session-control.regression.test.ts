import { Timestamp } from 'firebase/firestore';

import {
  getSessionControlState,
  type SessionListenerStatus,
} from '@/components/session/sessionControlState';
import type { SessionDoc } from '@/features/practicum';

function session(status: SessionDoc['status'] = 'not_open'): SessionDoc {
  return {
    id: 'session-27',
    classId: 'class-27',
    assistantId: 'assistant-owner',
    title: 'Sesi SRS27',
    room: 'Lab 27',
    startsAt: Timestamp.fromDate(new Date('2026-11-28T08:00:00.000Z')),
    endsAt: Timestamp.fromDate(new Date('2026-11-28T10:00:00.000Z')),
    timeZone: 'Asia/Jakarta',
    status,
    isArchived: false,
    openedAt: null,
    closedAt: null,
    createdAt: null,
    updatedAt: null,
  };
}

function state(listenerStatus: SessionListenerStatus, status: SessionDoc['status'] = 'not_open') {
  return getSessionControlState(
    session(status),
    listenerStatus,
    new Date('2026-11-28T09:00:00.000Z').getTime(),
  );
}

describe('SRS27 session control listener regression', () => {
  test.each(['loading', 'error'] as const)(
    'disables controls while listener is %s',
    (listenerStatus) => {
      const result = state(listenerStatus);

      expect(result.listenerReady).toBe(false);
      expect(result.openDisabled).toBe(true);
      expect(result.closeDisabled).toBe(true);
      expect(result.showRetry).toBe(listenerStatus === 'error');
    },
  );

  test('enables only the control allowed by the ready realtime status', () => {
    expect(state('ready', 'not_open')).toMatchObject({
      listenerReady: true,
      canOpen: true,
      openDisabled: false,
      closeDisabled: false,
    });
    expect(state('ready', 'open')).toMatchObject({
      listenerReady: true,
      canOpen: false,
      openDisabled: false,
      closeDisabled: false,
    });
    expect(state('ready', 'closed')).toMatchObject({
      listenerReady: true,
      canOpen: false,
      openDisabled: false,
      closeDisabled: false,
    });
  });

  test('keeps opening disabled until the session start time', () => {
    const beforeStart = getSessionControlState(
      session('not_open'),
      'ready',
      new Date('2026-11-28T07:59:59.000Z').getTime(),
    );

    expect(beforeStart.canOpen).toBe(false);
    expect(beforeStart.openDisabled).toBe(true);
    expect(beforeStart.closeDisabled).toBe(false);
  });

  test('does not expose controls without a session during loading/error recovery', () => {
    expect(getSessionControlState(null, 'loading')).toMatchObject({
      listenerReady: false,
      canOpen: false,
      openDisabled: true,
      closeDisabled: true,
      showRetry: false,
    });
    expect(getSessionControlState(null, 'error').showRetry).toBe(true);
  });
});
