import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { getRandomValues } from 'expo-crypto';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import type { User } from 'firebase/auth';
import { Platform } from 'react-native';

import { getFirebaseAuth } from '@/lib/firebase/client';
import { getLabCheckInApiBaseUrl, requestLabCheckInApi } from '@/lib/labCheckInApi';
import type { Result as ApiResult } from '@/types';

import {
  completeDeviceDetach,
  getOrCreateDeviceAttachment,
  listPendingDeviceDetaches,
  readPendingDeviceDetach,
  reconcileDeviceAttachment,
  retireDeviceAttachment,
} from './deviceTokenAttachments';
import type { Result } from './types';

const INSTALLATION_ID_KEY = '@labcheckin/notification-installation-id';
const LEASE_RENEWAL_MS = 6 * 24 * 60 * 60_000;
const DETACH_TIMEOUT_MS = 10_000;

type Registration = {
  paused: boolean;
  token?: string;
  detachKey?: string;
  renewAt?: number;
  pending?: Promise<Result<void>>;
  request?: Promise<ApiResult<unknown>>;
};

const registrations = new WeakMap<User, Registration>();
const registrationRequests = new Set<Promise<ApiResult<unknown>>>();
let installationIdPromise: Promise<string> | undefined;
let detachWork: Promise<void> | undefined;

function getRegistration(user: User): Registration {
  let registration = registrations.get(user);
  if (!registration) {
    registration = { paused: false };
    registrations.set(user, registration);
  }
  return registration;
}

function getOrCreateInstallationId(): Promise<string> {
  installationIdPromise ??= (async () => {
    const existingId = await AsyncStorage.getItem(INSTALLATION_ID_KEY);
    if (existingId) return existingId;

    const bytes = getRandomValues(new Uint8Array(16));
    const installationId = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    await AsyncStorage.setItem(INSTALLATION_ID_KEY, installationId);
    return installationId;
  })().catch((error: unknown) => {
    installationIdPromise = undefined;
    throw error;
  });
  return installationIdPromise;
}

export function supportsPushNotifications(): boolean {
  return (Platform.OS === 'android' || Platform.OS === 'ios') && Device.isDevice;
}

export function allowsPushNotifications(settings: Notifications.NotificationPermissionsStatus): boolean {
  return settings.granted || settings.ios?.status === IosAuthorizationStatus.PROVISIONAL;
}

async function flushDeviceDetaches(): Promise<void> {
  const baseUrl = getLabCheckInApiBaseUrl();
  if (!baseUrl) return;

  for (const id of await listPendingDeviceDetaches()) {
    const entry = await readPendingDeviceDetach(id);
    if (!entry) {
      await completeDeviceDetach(id);
      continue;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DETACH_TIMEOUT_MS);
    try {
      const response = await fetch(`${baseUrl}/api/device-tokens/detach`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installationId: entry.installationId, detachKey: entry.detachKey }),
        signal: controller.signal,
      });
      if (response.status !== 204) return;
    } finally {
      clearTimeout(timer);
    }
    await completeDeviceDetach(id);
  }
}

export function retryPendingDeviceDetaches(): Promise<void> {
  if (!supportsPushNotifications()) return Promise.resolve();
  detachWork ??= flushDeviceDetaches().catch(() => undefined).finally(() => { detachWork = undefined; });
  return detachWork;
}

export async function reconcilePushInstallation(user: User | null, isCurrent: () => boolean): Promise<void> {
  await Promise.allSettled(registrationRequests);
  await reconcileDeviceAttachment(user, isCurrent);
  await retryPendingDeviceDetaches();
}

export function isDeviceTokenRenewalDue(uid: string): boolean {
  const user = getFirebaseAuth().currentUser;
  const registration = user?.uid === uid ? registrations.get(user) : undefined;
  return registration?.renewAt !== undefined && Date.now() >= registration.renewAt;
}

async function requestNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Pemberitahuan Praktikum',
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#208AEF',
    });
  }

  const settings = await Notifications.getPermissionsAsync();
  return allowsPushNotifications(settings)
    || (settings.canAskAgain && allowsPushNotifications(await Notifications.requestPermissionsAsync()));
}

function inactiveRegistration(): Result<never> {
  return { ok: false, error: { code: 'UNAUTHENTICATED', retryable: false } };
}

export async function registerDeviceToken(
  uid: string,
  devicePushToken?: Notifications.DevicePushToken,
): Promise<Result<void>> {
  if (!supportsPushNotifications()) {
    return { ok: false, error: { code: 'DEVICE_NOT_SUPPORTED', retryable: false } };
  }

  const auth = getFirebaseAuth();
  const user = auth.currentUser;
  if (!user || user.uid !== uid) return inactiveRegistration();
  const authenticatedUser = user;

  const registration = getRegistration(authenticatedUser);
  if (registration.paused) return inactiveRegistration();

  async function register(): Promise<Result<void>> {
    if (registration.paused || auth.currentUser !== authenticatedUser) return inactiveRegistration();
    try {
      if (!await requestNotificationPermissions()) {
        return { ok: false, error: { code: 'PERMISSION_DENIED', retryable: false } };
      }
      if (registration.paused || auth.currentUser !== authenticatedUser) return inactiveRegistration();

      const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      if (!projectId) {
        return { ok: false, error: { code: 'TOKEN_FETCH_FAILED', retryable: false } };
      }

      // Supplying the rotated native token avoids triggering the native listener again.
      const { data: expoPushToken } = await Notifications.getExpoPushTokenAsync({
        projectId,
        devicePushToken,
      });
      if (!expoPushToken) {
        return { ok: false, error: { code: 'TOKEN_FETCH_FAILED', retryable: true } };
      }
      if (registration.paused || auth.currentUser !== authenticatedUser) return inactiveRegistration();
      const installationId = await getOrCreateInstallationId();
      if (registration.paused || auth.currentUser !== authenticatedUser) return inactiveRegistration();
      const { detachKey } = await getOrCreateDeviceAttachment(authenticatedUser, installationId);
      if (registration.paused || auth.currentUser !== authenticatedUser) return inactiveRegistration();
      if (registration.token === expoPushToken && registration.detachKey === detachKey
        && registration.renewAt !== undefined && Date.now() < registration.renewAt) {
        return { ok: true, data: undefined };
      }

      registration.token = undefined;
      const requestedAt = Date.now();
      const request = requestLabCheckInApi('/api/device-tokens', {
        method: 'POST',
        body: { installationId, expoPushToken, detachKey },
        successStatus: 204,
        user: authenticatedUser,
      });
      registration.request = request;
      registrationRequests.add(request);
      const result = await request.finally(() => { registrationRequests.delete(request); });
      if (!result.ok) return result;
      registration.detachKey = detachKey;
      if (!registration.paused) {
        registration.token = expoPushToken;
        registration.renewAt = requestedAt + LEASE_RENEWAL_MS;
      }
      return { ok: true, data: undefined };
    } catch {
      return { ok: false, error: { code: 'TOKEN_FETCH_FAILED', retryable: true } };
    } finally {
      registration.request = undefined;
    }
  }

  // Register tokens in discovery order so an older result cannot overwrite a rotation.
  const pending = (registration.pending ?? Promise.resolve()).then(register);
  registration.pending = pending;
  try {
    return await pending;
  } finally {
    if (registration.pending === pending) registration.pending = undefined;
  }
}

export function pauseDeviceTokenRegistration(user: User): () => void {
  const registration = getRegistration(user);
  registration.paused = true;
  return () => {
    registration.paused = false;
    void registerDeviceToken(user.uid);
  };
}

export async function unregisterDeviceToken(
  user: User,
): Promise<Result<'unregistered' | 'queued' | 'no-installation'>> {
  if (!supportsPushNotifications()) return { ok: true, data: 'no-installation' };

  const registration = getRegistration(user);
  try {
    // Logout pauses new registrations. Only an API request already in flight needs to finish.
    await registration.request;
    const hadConfirmedLease = Boolean(registration.detachKey);
    registration.token = undefined;
    registration.detachKey = undefined;
    registration.renewAt = undefined;
    const queued = await retireDeviceAttachment(user);
    if (queued) {
      void retryPendingDeviceDetaches();
      if (hadConfirmedLease) return { ok: true, data: 'queued' };
    }

    // Older registrations can only be deleted while Firebase still has this user.
    const installationId = await (installationIdPromise ?? AsyncStorage.getItem(INSTALLATION_ID_KEY));
    if (!installationId) return { ok: true, data: 'no-installation' };

    const result = await requestLabCheckInApi('/api/device-tokens', {
      method: 'DELETE',
      body: { installationId },
      successStatus: 204,
      user,
    });
    if (!result.ok) return result;
    return { ok: true, data: queued ? 'queued' : 'unregistered' };
  } catch {
    return { ok: false, error: { code: 'SERVICE_UNAVAILABLE', retryable: true } };
  }
}
