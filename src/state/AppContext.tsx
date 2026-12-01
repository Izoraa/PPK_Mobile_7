import React, { createContext, useCallback, useContext, useReducer, useMemo, ReactNode } from 'react';
import { Attendance, Session, CheckInResult, User } from '../types';

interface State {
  sessions: Session[];
  attendances: Attendance[];
  currentUser: User | null;
}

type Action =
  | { type: 'SET_AUTHENTICATED_USER'; user: User }
  | { type: 'CLEAR_AUTHENTICATED_USER' }
  | { type: 'OPEN_SESSION'; sessionId: string; at: string }
  | { type: 'CLOSE_SESSION'; sessionId: string; at: string }
  | { type: 'ADD_ATTENDANCE'; attendance: Attendance };

const initialState: State = {
  sessions: [],
  attendances: [],
  currentUser: null,
};

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'SET_AUTHENTICATED_USER': {
      const { currentUser } = state;
      const sameScope = currentUser?.id === action.user.id && currentUser.role === action.user.role;
      return { ...(sameScope ? state : initialState), currentUser: action.user };
    }
    case 'CLEAR_AUTHENTICATED_USER':
      return initialState;
    case 'OPEN_SESSION':
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === action.sessionId && s.status === 'not_open'
            ? { ...s, status: 'open', openedAt: action.at }
            : s
        ),
      };
    case 'CLOSE_SESSION':
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === action.sessionId && s.status === 'open'
            ? { ...s, status: 'closed', closedAt: action.at }
            : s
        ),
      };
    case 'ADD_ATTENDANCE':
      return { ...state, attendances: [...state.attendances, action.attendance] };
    default:
      return state;
  }
}

export interface AppContextValue {
  // data
  currentUser: User | null;
  sessions: Session[];
  // actions
  setAuthenticatedUser: (user: User) => void;
  clearAuthenticatedUser: () => void;
  openSession: (sessionId: string) => boolean; // true jika berhasil
  closeSession: (sessionId: string) => boolean; // true jika berhasil
  checkIn: (sessionId: string) => CheckInResult; // memakai currentUser
  // helpers (selectors)
  getSession: (sessionId: string) => Session | undefined;
  getAttendancesBySession: (sessionId: string) => Attendance[]; // urut waktu naik
  getAttendancesByStudent: (studentId: string) => Attendance[];
  hasCheckedIn: (sessionId: string, studentId: string) => boolean;
  getUserById: (userId: string) => User | undefined;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const setAuthenticatedUser = useCallback((user: User) => {
    dispatch({ type: 'SET_AUTHENTICATED_USER', user });
  }, []);
  const clearAuthenticatedUser = useCallback(() => {
    dispatch({ type: 'CLEAR_AUTHENTICATED_USER' });
  }, []);

  const value = useMemo<AppContextValue>(() => {
    const getSession = (id: string) => state.sessions.find((s) => s.id === id);
    const { currentUser } = state;
    const getUserById = (id: string) => currentUser?.id === id ? currentUser : undefined;
    const hasCheckedIn = (sessionId: string, studentId: string) =>
      state.attendances.some((a) => a.sessionId === sessionId && a.studentId === studentId);

    return {
      currentUser,
      sessions: state.sessions,

      setAuthenticatedUser,
      clearAuthenticatedUser,

      openSession: (sessionId) => {
        const s = getSession(sessionId);
        if (!s || s.status !== 'not_open') return false;
        dispatch({ type: 'OPEN_SESSION', sessionId, at: new Date().toISOString() });
        return true;
      },
      closeSession: (sessionId) => {
        const s = getSession(sessionId);
        if (!s || s.status !== 'open') return false;
        dispatch({ type: 'CLOSE_SESSION', sessionId, at: new Date().toISOString() });
        return true;
      },

      checkIn: (sessionId): CheckInResult => {
        const s = getSession(sessionId);
        if (!currentUser || currentUser.role !== 'student' || !s) {
          return { ok: false, reason: 'NOT_A_STUDENT' };
        }
        if (s.status === 'not_open') return { ok: false, reason: 'SESSION_NOT_OPEN' };
        if (s.status === 'closed') return { ok: false, reason: 'SESSION_CLOSED' };
        if (hasCheckedIn(sessionId, currentUser.id)) return { ok: false, reason: 'ALREADY_CHECKED_IN' };

        const attendance: Attendance = {
          id: `att${Date.now()}`,
          sessionId,
          studentId: currentUser.id,
          checkedInAt: new Date().toISOString(),
        };
        dispatch({ type: 'ADD_ATTENDANCE', attendance });
        return { ok: true, attendance };
      },

      getSession,
      getUserById,
      hasCheckedIn,
      getAttendancesBySession: (sessionId) =>
        state.attendances
          .filter((a) => a.sessionId === sessionId)
          .sort((a, b) => a.checkedInAt.localeCompare(b.checkedInAt)),
      getAttendancesByStudent: (studentId) =>
        state.attendances.filter((a) => a.studentId === studentId),
    };
  }, [state, setAuthenticatedUser, clearAuthenticatedUser]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
