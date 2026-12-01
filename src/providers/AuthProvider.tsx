import { onIdTokenChanged, type User as FirebaseUser } from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { restoreIdentity } from '@/features/auth/authService';
import { getProfileNotice, subscribeActiveProfileAccount, type ProfileNotice } from '@/features/auth/profileService';
import { getFirebaseAuth } from '@/lib/firebase/client';
import { useApp } from '@/state/AppContext';
import type { AppErrorCode } from '@/types';

type RestorationState =
  | { status: 'initializing' }
  | { status: 'complete' }
  | { status: 'profileIncomplete'; notice: ProfileNotice }
  | { status: 'error'; code: AppErrorCode };

interface AuthRestoration {
  state: RestorationState;
  retry: () => void;
  continueToLogin: () => void;
}

const AuthRestorationContext = createContext<AuthRestoration | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { currentUser, setAuthenticatedUser, clearAuthenticatedUser } = useApp();
  const activeUid = currentUser?.id;
  const [state, setState] = useState<RestorationState>({ status: 'initializing' });
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setState({ status: 'initializing' });
    setAttempt((previous) => previous + 1);
  }, []);

  useEffect(() => {
    let active = true;
    void restoreIdentity().then((result) => {
      if (!active) return;

      if (!result.ok) {
        setState({ status: 'error', code: result.error.code });
        return;
      }

      const identity = result.data;
      if (identity.status === 'ready') {
        setAuthenticatedUser(identity.user);
        setState({ status: 'complete' });
      } else if (identity.status === 'signedOut') {
        setState({ status: 'complete' });
      } else {
        setState({ status: 'profileIncomplete', notice: identity.status });
      }
    });

    return () => {
      active = false;
    };
  }, [attempt, setAuthenticatedUser]);

  useEffect(() => {
    // A registration can temporarily sign in before its profile has been saved.
    // Observe changes to activated sessions without turning that flow into a login.
    if (!activeUid) return;

    const auth = getFirebaseAuth();
    let active = true;
    let observedUser: FirebaseUser | null = null;
    let stopProfile: (() => void) | undefined;

    function failProfile(code: AppErrorCode) {
      clearAuthenticatedUser();
      setState({ status: 'error', code });
    }

    const stopAuth = onIdTokenChanged(auth, (user) => {
      if (!active || auth.currentUser !== user) return;
      if (!user || user.uid !== activeUid) {
        stopProfile?.();
        clearAuthenticatedUser();
        if (user) retry();
        else setState({ status: 'complete' });
        return;
      }

      if (user === observedUser) return;
      observedUser = user;
      stopProfile?.();
      try {
        stopProfile = subscribeActiveProfileAccount(user, (result) => {
          if (!active || auth.currentUser !== user) return;
          if (!result.ok) {
            failProfile(result.error.code);
            return;
          }
          if (result.data.applicationUser) {
            setAuthenticatedUser(result.data.applicationUser);
          } else {
            clearAuthenticatedUser();
            setState({ status: 'profileIncomplete', notice: getProfileNotice(result.data) });
          }
        });
      } catch {
        failProfile('SERVICE_UNAVAILABLE');
      }
    });

    return () => {
      active = false;
      stopAuth();
      stopProfile?.();
    };
  }, [activeUid, clearAuthenticatedUser, retry, setAuthenticatedUser]);

  function continueToLogin() {
    setState({ status: 'complete' });
  }

  return (
    <AuthRestorationContext.Provider value={{ state, retry, continueToLogin }}>
      {children}
    </AuthRestorationContext.Provider>
  );
}

export function useAuthRestoration(): AuthRestoration {
  const restoration = useContext(AuthRestorationContext);
  if (!restoration) throw new Error('useAuthRestoration must be used inside AuthProvider');
  return restoration;
}
