import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { useNavigationContainerRef, useRouter, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import { getFirebaseAuth } from '@/lib/firebase/client';
import { useAuthRestoration } from '@/providers/AuthProvider';
import { useApp } from '@/state/AppContext';
import {
  isDeviceTokenRenewalDue,
  reconcilePushInstallation,
  registerDeviceToken,
  retryPendingDeviceDetaches,
  supportsPushNotifications,
} from './tokenService';

// Configure foreground notification presentation (native mobile only)
if (Platform.OS !== 'web') {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
        priority: Notifications.AndroidNotificationPriority.MAX,
      }),
    });
  } catch {
    // Ignored in test / headless environments where native event emitters are unmocked
  }
}

type NotificationReference = {
  identifier: string;
  sessionId: string;
};

type PendingNotification = NotificationReference & (
  | { kind: 'payment'; fineId: string; path: '/(student)/payments' | '/(student)/payments/history' }
  | { kind: 'leave'; leaveId: string }
  | { kind: 'session'; eventType: 'SESSION_OPENED' | 'SCHEDULE_CHANGED'; timestamp: number; recipientKey: string }
);

type NotificationTap = PendingNotification | (NotificationReference & { kind: 'legacy-session' });

function readNotificationTap(response: Notifications.NotificationResponse | null): NotificationTap | null {
  if (response?.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return null;

  const { identifier, content } = response.notification.request;
  const { eventType, sessionId, leaveId, fineId, orderId, timestamp, recipientKey } = content.data ?? {};
  if (typeof sessionId !== 'string' || !sessionId.trim() || sessionId.includes('/')
    || sessionId === '.' || sessionId === '..') return null;

  if (eventType === 'SESSION_OPENED' || eventType === 'SCHEDULE_CHANGED') {
    if (recipientKey === undefined) return { kind: 'legacy-session', identifier, sessionId };
    if (typeof recipientKey !== 'string' || !/^[a-f0-9]{64}$/.test(recipientKey)
      || typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp) || timestamp <= 0) return null;
    return { kind: 'session', identifier, sessionId, eventType, timestamp, recipientKey };
  }
  if (eventType === 'LEAVE_APPROVED' || eventType === 'LEAVE_REJECTED') {
    return typeof leaveId === 'string' && /^[a-f0-9]{64}$/.test(leaveId)
      ? { kind: 'leave', identifier, sessionId, leaveId }
      : null;
  }

  if (typeof fineId !== 'string' || !fineId) return null;
  if (eventType === 'FINE_CREATED') {
    return { kind: 'payment', identifier, sessionId, fineId, path: '/(student)/payments' };
  }
  if ((eventType === 'PAYMENT_SUCCEEDED' || eventType === 'PAYMENT_FAILED')
    && typeof orderId === 'string' && orderId.trim()) {
    return { kind: 'payment', identifier, sessionId, fineId, path: '/(student)/payments/history' };
  }
  return null;
}

export function useNotifications() {
  const { currentUser } = useApp();
  const { state } = useAuthRestoration();
  const router = useRouter();
  const navigation = useNavigationContainerRef();
  const restoring = state.status === 'initializing' || state.status === 'error';
  const profileIncomplete = state.status === 'profileIncomplete';
  const uid = currentUser?.id;
  const pendingNotification = useRef<PendingNotification | null>(null);
  const handledNotificationId = useRef<string | null>(null);

  useEffect(() => {
    if (!supportsPushNotifications()) return;
    const retryDetaches = () => { void retryPendingDeviceDetaches(); };
    retryDetaches();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') retryDetaches();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') retryDetaches();
    }, 60_000);
    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (restoring || !supportsPushNotifications()) return;
    const auth = getFirebaseAuth();
    let active = true;
    function reconcile() {
      const user = auth.currentUser;
      if (uid && user?.uid !== uid) return;
      if (!uid && user && !profileIncomplete) return;

      void reconcilePushInstallation(uid ? user : null, () => active && auth.currentUser === user)
        .catch(() => undefined);
    }

    reconcile();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') reconcile();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [uid, restoring, profileIncomplete]);

  useEffect(() => {
    if (!uid || restoring || !supportsPushNotifications()) return;

    let active = true;
    let shouldRetry = true;
    let pending = 0;
    const register = (devicePushToken?: Notifications.DevicePushToken) => {
      pending++;
      void registerDeviceToken(uid, devicePushToken).then((result) => {
        pending--;
        if (!active) return;

        shouldRetry = !result.ok && (result.error.retryable || result.error.code === 'PERMISSION_DENIED');
        if (!result.ok && result.error.code !== 'PERMISSION_DENIED' && result.error.code !== 'UNAUTHENTICATED') {
          console.warn('Failed to register device token:', result.error.code);
        }
      });
    };

    const tokenListener = Notifications.addPushTokenListener(register);
    const appStateListener = AppState.addEventListener('change', (state) => {
      if (state === 'active' && pending === 0 && (shouldRetry || isDeviceTokenRenewalDue(uid))) register();
    });
    const renewalTimer = setInterval(() => {
      if (AppState.currentState === 'active' && pending === 0 && (shouldRetry || isDeviceTokenRenewalDue(uid))) register();
    }, 60 * 60_000);
    register();

    return () => {
      active = false;
      clearInterval(renewalTimer);
      tokenListener.remove();
      appStateListener.remove();
    };
  }, [uid, restoring]);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    let active = true;
    let processing: PendingNotification | null = null;

    function routeIsReady() {
      const root = navigation.isReady() ? navigation.getRootState() : undefined;
      // The auth screen can still be redirecting after identity restoration.
      const routeName = root?.routes[root.index]?.name;
      return Boolean(routeName && routeName !== '(auth)' && !routeName.startsWith('(auth)/'));
    }

    function consumeNotification(identifier: string) {
      handledNotificationId.current = identifier;
      if (pendingNotification.current?.identifier === identifier) pendingNotification.current = null;
      const lastResponse = Notifications.getLastNotificationResponse();
      if (lastResponse?.notification.request.identifier === identifier) Notifications.clearLastNotificationResponse();
    }

    async function openPendingNotification() {
      const tap = pendingNotification.current;
      if (!tap || processing === tap || !currentUser || restoring || !routeIsReady()) return;

      processing = tap;
      try {
        const auth = getFirebaseAuth();
        const firebaseUser = auth.currentUser;
        if (firebaseUser?.uid !== currentUser.id) return;

        let path: Href | null = null;
        if (currentUser.role === 'student') {
          if (tap.kind === 'payment' && tap.fineId === `${tap.sessionId}_${currentUser.id}`) {
            path = tap.path;
          } else if (tap.kind === 'leave') {
            // Express uses the hash of the canonical participation path as the opaque leave ID.
            const leaveId = await digestStringAsync(
              CryptoDigestAlgorithm.SHA256,
              `sessions/${tap.sessionId}/participations/${currentUser.id}`,
            );
            if (tap.leaveId === leaveId) {
              path = { pathname: '/(student)/leaves/[sessionId]', params: { sessionId: tap.sessionId } };
            }
          } else if (tap.kind === 'session') {
            const recipientKey = await digestStringAsync(
              CryptoDigestAlgorithm.SHA256,
              JSON.stringify([tap.eventType, tap.sessionId, tap.timestamp, currentUser.id]),
            );
            if (tap.recipientKey === recipientKey) {
              path = { pathname: '/(student)/sessions/[sessionId]', params: { sessionId: tap.sessionId } };
            }
          }
        }

        if (!active || auth.currentUser !== firebaseUser || pendingNotification.current !== tap || !routeIsReady()) return;
        if (path) router.push(path);
        consumeNotification(tap.identifier);
      } catch (err) {
        console.error('Error handling pending notification tap:', err);
      } finally {
        if (processing === tap) processing = null;
      }
    }

    function rememberNotification(tap: PendingNotification) {
      if (handledNotificationId.current === tap.identifier) return;
      if (pendingNotification.current?.identifier !== tap.identifier) pendingNotification.current = tap;
      void openPendingNotification();
    }

    const responseListener = Notifications.addNotificationResponseReceivedListener((response) => {
      const tap = readNotificationTap(response);
      if (!tap || handledNotificationId.current === tap.identifier) return;
      if (tap.kind !== 'legacy-session') {
        rememberNotification(tap);
        return;
      }

      try {
        if (!currentUser || restoring || !routeIsReady() || getFirebaseAuth().currentUser?.uid !== currentUser.id) return;
        if (currentUser.role !== 'assistant' && currentUser.role !== 'student') return;

        // Session pushes sent before recipient keys were added still support live taps.
        router.push({
          pathname: currentUser.role === 'assistant'
            ? '/(assistant)/assistant/sessions/[sessionId]'
            : '/(student)/sessions/[sessionId]',
          params: { sessionId: tap.sessionId },
        });
        consumeNotification(tap.identifier);
      } catch (err) {
        console.error('Error handling session notification tap:', err);
      }
    });

    const removeNavigationListener = navigation.addListener('state', () => { void openPendingNotification(); });

    try {
      const tap = readNotificationTap(Notifications.getLastNotificationResponse());
      if (tap && tap.kind !== 'legacy-session') rememberNotification(tap);
      else void openPendingNotification();
    } catch (err) {
      console.error('Error reading the initial notification response:', err);
    }

    return () => {
      active = false;
      responseListener.remove();
      removeNavigationListener();
    };
  }, [currentUser, navigation, restoring, router]);
}
