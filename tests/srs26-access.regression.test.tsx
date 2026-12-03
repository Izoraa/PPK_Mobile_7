import { requestLabCheckInApi as requestLabCheckInApiModule } from '@/lib/labCheckInApi';
import React from 'react';
import ClassMembersScreen from '@/app/(assistant)/classes/[classId]/members';
import CreateClassScreen from '@/app/(assistant)/classes/new';
import { isAssistantOwner } from '@/features/practicum/assistantAccess';
import { archiveSession, closeSession, createSession, updateSession, upsertMembership } from '@/features/practicum/practicumService';
import { getFirebaseAuth, getFirebaseFirestore } from '@/lib/firebase/client';
import { useApp } from '@/state/AppContext';

const { renderToStaticMarkup } = jest.requireActual<{
  renderToStaticMarkup: (element: React.ReactElement) => string;
}>('react-dom/server');

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ classId: 'class-1' }),
  Redirect: ({ href }: { href: string }) => {
    const ReactRuntime = jest.requireActual<typeof React>('react');
    return ReactRuntime.createElement('redirect', { href });
  },
}));

jest.mock('@/state/AppContext', () => ({ useApp: jest.fn() }));

jest.mock('@/features/practicum/screens/AssistantClassMembersScreen', () => ({
  __esModule: true,
  default: ({ classId, assistantId }: { classId: string; assistantId: string }) => {
    const ReactRuntime = jest.requireActual<typeof React>('react');
    return ReactRuntime.createElement('class-roster', { 'data-class': classId, 'data-assistant': assistantId });
  },
}));

jest.mock('@/lib/firebase/client', () => ({
  getFirebaseAuth: jest.fn(),
  getFirebaseFirestore: jest.fn(),
}));

jest.mock('@/lib/labCheckInApi', () => ({
  requestLabCheckInApi: jest.fn(),
}));

jest.mock('firebase/firestore', () => ({
  addDoc: jest.fn(),
  collection: jest.fn(),
  doc: jest.fn((...args: unknown[]) => ({ args })),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  onSnapshot: jest.fn(),
  query: jest.fn(),
  runTransaction: jest.fn(),
  serverTimestamp: jest.fn(),
  setDoc: jest.fn(),
  Timestamp: class Timestamp {},
  updateDoc: jest.fn(),
  where: jest.fn(),
}));

const mockedAuth = getFirebaseAuth as jest.MockedFunction<typeof getFirebaseAuth>;
const mockedFirestore = getFirebaseFirestore as jest.MockedFunction<typeof getFirebaseFirestore>;
type SnapshotStub = {
  exists: () => boolean;
  data: () => { assistantId: string; status?: string; isArchived?: boolean };
};

type TransactionStub = {
  get: () => Promise<SnapshotStub>;
  update: jest.Mock;
};

const firestore = jest.requireMock<{
  getDoc: jest.Mock<Promise<SnapshotStub>>;
  runTransaction: jest.Mock<Promise<unknown>, [unknown, (transaction: TransactionStub) => Promise<unknown>]>;
}>('firebase/firestore');
const requestLabCheckInApi = jest.mocked(requestLabCheckInApiModule);

describe('S4-SRS-26 local route restrictions', () => {
  test('redirects roster access for roles other than Asprak', () => {
    jest.mocked(useApp).mockReturnValueOnce({ currentUser: { id: 'student-1', name: 'Praktikan', role: 'student' } } as ReturnType<typeof useApp>);
    const markup = renderToStaticMarkup(React.createElement(ClassMembersScreen));

    expect(markup).toContain('href="/"');
    expect(markup).not.toContain('class-roster');
  });

  test('opens the read-only roster with the class and current Asprak', () => {
    jest.mocked(useApp).mockReturnValueOnce({ currentUser: { id: 'assistant-1', name: 'Asprak', role: 'assistant' } } as ReturnType<typeof useApp>);
    const markup = renderToStaticMarkup(React.createElement(ClassMembersScreen));

    expect(markup).toContain('data-class="class-1"');
    expect(markup).toContain('data-assistant="assistant-1"');
  });

  test('redirects the create-class route instead of rendering a class form', () => {
    const markup = renderToStaticMarkup(React.createElement(CreateClassScreen));

    expect(markup).toContain('href="/"');
    expect(markup).not.toContain('Buat Kelas');
    expect(markup).not.toContain('Nama Kelas');
  });

  test('uses the same ownership guard for assistant direct routes', () => {
    expect(isAssistantOwner('assistant', 'assistant-1', 'assistant-1')).toBe(true);
    expect(isAssistantOwner('assistant', 'assistant-1', 'assistant-2')).toBe(false);
    expect(isAssistantOwner('coordinator', 'assistant-1', 'assistant-1')).toBe(false);
  });
});

describe('S4-SRS-26 local session ownership guards', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedAuth.mockReturnValue({ currentUser: { uid: 'assistant-1' } } as ReturnType<typeof getFirebaseAuth>);
    mockedFirestore.mockReturnValue({} as ReturnType<typeof getFirebaseFirestore>);
  });

  test('rejects archiving a session owned by another assistant', async () => {
    firestore.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ assistantId: 'assistant-2', status: 'closed' }),
    });

    await expect(archiveSession('foreign-session')).resolves.toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
  });

  test('rejects closing a session owned by another assistant', async () => {
    firestore.runTransaction.mockImplementation(async (_db, callback) => callback({
      get: async () => ({
        exists: () => true,
        data: () => ({ assistantId: 'assistant-2', status: 'open', isArchived: false }),
      }),
      update: jest.fn(),
    }));

    await expect(closeSession('foreign-session')).resolves.toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
  });

  test('keeps update ownership rejection from the production mutation service', async () => {
    requestLabCheckInApi.mockResolvedValue({
      ok: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Hanya pemilik sesi yang dapat mengubah sesi.',
        retryable: false,
        outcomeUnknown: false,
      },
    });

    await expect(updateSession('foreign-session', { title: 'Perubahan ditolak' })).resolves.toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
  });

  test('rejects creating a session for a class owned by another assistant', async () => {
    firestore.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ assistantId: 'assistant-2', isArchived: false }),
    });

    await expect(createSession({
      classId: 'foreign-class',
      title: 'Sesi asing',
      room: 'Lab A',
      startsAt: new Date(Date.now() + 60 * 60 * 1000),
      endsAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
    })).resolves.toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
  });

  test('rejects participant management by an assistant', async () => {
    const update = jest.fn();
    firestore.runTransaction.mockImplementation(async (_db, callback) => callback({
      get: async () => ({ exists: () => true, data: () => ({ assistantId: 'assistant-1', role: 'assistant' }) }),
      update,
    }));

    await expect(upsertMembership({ classId: 'foreign-class', studentId: 'student-1' })).resolves.toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    expect(update).not.toHaveBeenCalled();
  });
});
