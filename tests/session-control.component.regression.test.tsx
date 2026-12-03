import React from 'react';
import { Timestamp } from 'firebase/firestore';
import { SessionControl } from '@/components/session/SessionControl';
import { closeSession, openSession } from '@/features/practicum';
import type { SessionDoc } from '@/features/practicum';

const { renderToStaticMarkup } = jest.requireActual<{
  renderToStaticMarkup: (element: React.ReactElement) => string;
}>('react-dom/server');

const mockTouchableProps: Record<string, any>[] = [];
const mockConfirmProps: Record<string, any>[] = [];

jest.mock('react-native', () => {
  const ReactRuntime = jest.requireActual<typeof React>('react');
  const host = (tag: string) => (props: Record<string, any>) => {
    const {
      children,
      style: _style,
      activeOpacity: _activeOpacity,
      ...rest
    } = props;
    if (tag === 'button') mockTouchableProps.push(props);
    return ReactRuntime.createElement(tag, rest, children as React.ReactNode);
  };

  return {
    ActivityIndicator: host('span'),
    StyleSheet: { create: (styles: unknown) => styles },
    Text: host('span'),
    TouchableOpacity: host('button'),
    View: host('div'),
  };
});

jest.mock('@/components/common/ConfirmModal', () => ({
  ConfirmModal: (props: Record<string, any>) => {
    mockConfirmProps.push(props);
    return null;
  },
}));

jest.mock('@/features/practicum', () => ({
  closeSession: jest.fn(),
  openSession: jest.fn(),
}));

const mockedOpenSession = openSession as jest.MockedFunction<typeof openSession>;
const mockedCloseSession = closeSession as jest.MockedFunction<typeof closeSession>;

function session(status: SessionDoc['status']): SessionDoc {
  return {
    id: 'session-27',
    classId: 'class-27',
    assistantId: 'assistant-owner',
    title: 'Sesi SRS27',
    room: 'Lab 27',
    startsAt: Timestamp.fromDate(new Date('2020-01-01T08:00:00.000Z')),
    endsAt: Timestamp.fromDate(new Date('2030-01-01T10:00:00.000Z')),
    timeZone: 'Asia/Jakarta',
    status,
    isArchived: false,
    openedAt: status === 'open' ? Timestamp.fromDate(new Date('2020-01-01T08:05:00.000Z')) : null,
    closedAt: null,
    createdAt: null,
    updatedAt: null,
  };
}

function renderControl(
  currentSession: SessionDoc | null,
  listenerStatus: 'loading' | 'ready' | 'error',
  listenerError?: string,
  onRetry = jest.fn(),
) {
  mockTouchableProps.length = 0;
  mockConfirmProps.length = 0;
  const markup = renderToStaticMarkup(React.createElement(SessionControl, {
    sessionId: 'session-27',
    session: currentSession,
    listenerStatus,
    listenerError,
    onRetry,
  }));
  return { markup, onRetry };
}

describe('S4-SRS-27 SessionControl component regression', () => {
  beforeEach(() => {
    mockedOpenSession.mockReset();
    mockedCloseSession.mockReset();
  });

  test('renders an enabled open button for a ready not-open session', () => {
    const { markup } = renderControl(session('not_open'), 'ready');

    expect(markup).toContain('Buka Sesi');
    expect(mockTouchableProps.some((props) => props.disabled === false)).toBe(true);
  });

  test('renders an enabled close button for a ready open session', () => {
    const { markup } = renderControl(session('open'), 'ready');

    expect(markup).toContain('Tutup Sesi Praktikum');
    expect(mockTouchableProps.some((props) => props.disabled === false)).toBe(true);
  });

  test.each([
    ['loading', undefined, 'Tutup Sesi Praktikum'],
    ['error', 'Listener gagal.', 'Listener gagal.'],
  ] as const)('disables or blocks controls when listener is %s', (listenerStatus, listenerError, expectedText) => {
    const { markup } = renderControl(session('open'), listenerStatus, listenerError);

    expect(markup).toContain(expectedText);
    if (listenerStatus === 'loading') {
      expect(mockTouchableProps.some((props) => props.disabled === true)).toBe(true);
    } else {
      expect(mockTouchableProps.some((props) => props.disabled === true)).toBe(true);
    }
  });

  test('retry button calls the callback supplied by the parent', () => {
    const onRetry = jest.fn();
    renderControl(null, 'error', 'Listener gagal.', onRetry);

    const retryButton = mockTouchableProps.find((props) => typeof props.onPress === 'function');
    retryButton?.onPress();

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test('renders mutation failure feedback through the ConfirmModal callback', async () => {
    mockedOpenSession.mockResolvedValue({
      ok: false,
      error: { code: 'NETWORK_ERROR', message: 'Gagal membuka sesi.', retryable: true },
    });

    const setPendingAction = jest.fn();
    const setSubmitting = jest.fn();
    const setErrorMsg = jest.fn();
    const useStateSpy = jest.spyOn(React, 'useState')
      .mockImplementationOnce(() => ['open', setPendingAction] as never)
      .mockImplementationOnce(() => [false, setSubmitting] as never)
      .mockImplementationOnce(() => [null, setErrorMsg] as never);

    try {
      renderControl(session('not_open'), 'ready');
      expect(mockConfirmProps[0]?.visible).toBe(true);

      await mockConfirmProps[0].onConfirm();

      expect(mockedOpenSession).toHaveBeenCalledWith('session-27');
      expect(setErrorMsg).toHaveBeenCalledWith('Gagal membuka sesi.');
    } finally {
      useStateSpy.mockRestore();
    }
  });

  test('updates visible status when the realtime session prop changes', () => {
    expect(renderControl(session('open'), 'ready').markup).toContain('Sesi sedang berlangsung');
    expect(renderControl(session('closed'), 'ready').markup).toContain('Sesi Telah Ditutup');
    expect(renderControl(session('closed'), 'ready').markup).not.toContain('Tutup Sesi Praktikum');
  });
});
