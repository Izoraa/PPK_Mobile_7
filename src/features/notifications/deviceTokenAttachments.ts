import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRandomBytesAsync, randomUUID } from 'expo-crypto';
import type { User } from 'firebase/auth';
import { Bytes } from 'firebase/firestore';

const INDEX_KEY = '@labcheckin/push-attachment-index/v1';
const SECURE_KEY_PREFIX = 'labcheckin.push.attachment.';

type Attachment = { uid: string; installationId: string; detachKey: string };
type AttachmentIndex = { active: string | null; pending: string[] };

let attachmentUser: User | null = null;
let indexWork: Promise<void> = Promise.resolve();

function withIndex<T>(operation: (index: AttachmentIndex) => Promise<T>): Promise<T> {
  const work = indexWork.then(async () => {
    const stored = await AsyncStorage.getItem(INDEX_KEY);
    const index: AttachmentIndex = stored ? JSON.parse(stored) : { active: null, pending: [] };
    return operation(index);
  });
  indexWork = work.then(() => undefined, () => undefined);
  return work;
}

function saveIndex(index: AttachmentIndex) {
  return AsyncStorage.setItem(INDEX_KEY, JSON.stringify(index));
}

async function readAttachment(id: string | null): Promise<Attachment | null> {
  if (!id) return null;
  const SecureStore = await import('expo-secure-store');
  const value = await SecureStore.getItemAsync(SECURE_KEY_PREFIX + id);
  return value ? JSON.parse(value) : null;
}

function moveActiveToPending(index: AttachmentIndex) {
  if (index.active) index.pending.push(index.active);
  index.active = null;
}

export function getOrCreateDeviceAttachment(user: User, installationId: string): Promise<Attachment> {
  return withIndex(async (index) => {
    const current = await readAttachment(index.active);
    if (current?.uid === user.uid && current.installationId === installationId
      && (!attachmentUser || attachmentUser === user)) {
      attachmentUser = user;
      return current;
    }

    const id = randomUUID();
    const detachKey = Bytes.fromUint8Array(await getRandomBytesAsync(32)).toBase64()
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const attachment = { uid: user.uid, installationId, detachKey };
    const SecureStore = await import('expo-secure-store');
    const secureKey = SECURE_KEY_PREFIX + id;
    await SecureStore.setItemAsync(secureKey, JSON.stringify(attachment), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    moveActiveToPending(index);
    index.active = id;
    try {
      await saveIndex(index);
    } catch (error) {
      await SecureStore.deleteItemAsync(secureKey).catch(() => undefined);
      throw error;
    }
    attachmentUser = user;
    return attachment;
  });
}

export function retireDeviceAttachment(user: User): Promise<boolean> {
  return withIndex(async (index) => {
    const current = await readAttachment(index.active);
    if (current?.uid !== user.uid || (attachmentUser && attachmentUser !== user)) return false;
    moveActiveToPending(index);
    await saveIndex(index);
    attachmentUser = null;
    return true;
  });
}

export function reconcileDeviceAttachment(user: User | null, isCurrent: () => boolean): Promise<void> {
  return withIndex(async (index) => {
    if (!index.active || !isCurrent()) return;
    const current = await readAttachment(index.active);
    if (!isCurrent()) return;
    if (user && current?.uid === user.uid && (!attachmentUser || attachmentUser === user)) {
      attachmentUser = user;
      return;
    }

    moveActiveToPending(index);
    await saveIndex(index);
    attachmentUser = null;
  });
}

export function listPendingDeviceDetaches(): Promise<string[]> {
  return withIndex(async (index) => index.pending);
}

export function readPendingDeviceDetach(id: string): Promise<Attachment | null> {
  return withIndex(async (index) => index.pending.includes(id) ? readAttachment(id) : null);
}

export function completeDeviceDetach(id: string): Promise<void> {
  return withIndex(async (index) => {
    if (!index.pending.includes(id)) return;
    const SecureStore = await import('expo-secure-store');
    await SecureStore.deleteItemAsync(SECURE_KEY_PREFIX + id);
    index.pending = index.pending.filter((entry) => entry !== id);
    await saveIndex(index);
  });
}
