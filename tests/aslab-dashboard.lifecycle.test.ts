import { collection, onSnapshot } from 'firebase/firestore';

jest.mock('firebase/firestore', () => ({
  collection: jest.fn((...args: unknown[]) => args),
  onSnapshot: jest.fn(),
}));

jest.mock('@/features/attendance/service', () => ({
  getAttendanceFirestore: jest.fn(() => ({ name: 'mock-firestore' })),
}));

import { subscribeSessionParticipationSummaries } from '@/features/attendance/subscriptions';

const mockedOnSnapshot = onSnapshot as jest.MockedFunction<typeof onSnapshot>;

describe('S4-SRS-24/27 participation listener lifecycle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedOnSnapshot.mockImplementation(() => jest.fn());
  });

  test('cleans every listener when the visible session set is released', () => {
    const unsubscribers = [jest.fn(), jest.fn()];
    mockedOnSnapshot
      .mockImplementationOnce(() => unsubscribers[0])
      .mockImplementationOnce(() => unsubscribers[1]);

    const unsubscribe = subscribeSessionParticipationSummaries(
      ['closed-session-1', 'closed-session-2'],
      jest.fn(),
      jest.fn(),
    );

    unsubscribe();

    expect(mockedOnSnapshot).toHaveBeenCalledTimes(2);
    expect(unsubscribers[0]).toHaveBeenCalledTimes(1);
    expect(unsubscribers[1]).toHaveBeenCalledTimes(1);
  });

  test('releases the old session listener before subscribing to a changed session ID', () => {
    const oldUnsubscribe = jest.fn();
    const nextUnsubscribe = jest.fn();
    mockedOnSnapshot
      .mockImplementationOnce(() => oldUnsubscribe)
      .mockImplementationOnce(() => nextUnsubscribe);

    const releaseOld = subscribeSessionParticipationSummaries(
      ['closed-session-old'],
      jest.fn(),
      jest.fn(),
    );
    releaseOld();
    const releaseNext = subscribeSessionParticipationSummaries(
      ['closed-session-new'],
      jest.fn(),
      jest.fn(),
    );

    expect(oldUnsubscribe).toHaveBeenCalledTimes(1);
    expect(mockedOnSnapshot).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ includeMetadataChanges: true }),
      expect.any(Function),
      expect.any(Function),
    );

    releaseNext();
    expect(nextUnsubscribe).toHaveBeenCalledTimes(1);
  });

  test('retry-style resubscription does not retain the failed listener', () => {
    const failedAttemptUnsubscribe = jest.fn();
    const retryAttemptUnsubscribe = jest.fn();
    mockedOnSnapshot
      .mockImplementationOnce(() => failedAttemptUnsubscribe)
      .mockImplementationOnce(() => retryAttemptUnsubscribe);

    const releaseFailedAttempt = subscribeSessionParticipationSummaries(
      ['closed-session-retry'],
      jest.fn(),
      jest.fn(),
    );
    releaseFailedAttempt();
    const releaseRetryAttempt = subscribeSessionParticipationSummaries(
      ['closed-session-retry'],
      jest.fn(),
      jest.fn(),
    );

    expect(failedAttemptUnsubscribe).toHaveBeenCalledTimes(1);
    expect(mockedOnSnapshot).toHaveBeenCalledTimes(2);

    releaseRetryAttempt();
    expect(retryAttemptUnsubscribe).toHaveBeenCalledTimes(1);
  });
});
