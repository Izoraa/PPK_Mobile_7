#!/usr/bin/env node
/**
 * LabCheckIn Database Seeder (Firebase Auth + Cloud Firestore)
 *
 * Zero external dependencies — uses Node.js built-in crypto + fetch.
 * Idempotent: safe to run multiple times (uses deterministic IDs & upsert).
 *
 * Modes:
 *   1. Emulator mode (no credentials required):
 *      node scripts/seeder/seed.mjs --emulator
 *      (uses FIRESTORE_EMULATOR_HOST=127.0.0.1:8080, FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099)
 *
 *   2. Live / Staging Firebase Project mode:
 *      Set GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json
 *      (or FIREBASE_SERVICE_ACCOUNT_JSON='{"project_id":...}')
 *      then run:
 *      node scripts/seeder/seed.mjs
 *
 *   3. Dry-run mode (preview dataset without writing anywhere):
 *      node scripts/seeder/seed.mjs --dry-run
 */

import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { buildSeedDataset, DEMO_PASSWORD, DEMO_USERS } from './seed-data.mjs';

const args = new Set(process.argv.slice(2));
const isDryRun = args.has('--dry-run');
const isEmulator =
  args.has('--emulator') ||
  Boolean(process.env.FIRESTORE_EMULATOR_HOST) ||
  Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);

function loadDotEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function readServiceAccount() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  }
  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!credPath) {
    throw new Error(
      'Missing credentials. Set GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json ' +
      '(or FIREBASE_SERVICE_ACCOUNT_JSON), or run with --emulator for local Firebase Emulator.',
    );
  }
  const resolved = path.resolve(process.cwd(), credPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Service account file not found: ${resolved}`);
  }
  return JSON.parse(fs.readFileSync(resolved, 'utf8'));
}

async function fetchGoogleAccessToken(serviceAccount) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      sub: serviceAccount.client_email,
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
      scope: [
        'https://www.googleapis.com/auth/datastore',
        'https://www.googleapis.com/auth/identitytoolkit',
        'https://www.googleapis.com/auth/cloud-platform',
      ].join(' '),
    }),
  );

  const unsigned = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = signer
    .sign(serviceAccount.private_key, 'base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Failed to obtain Google OAuth access token (${response.status}): ${detail}`);
  }
  const json = await response.json();
  return json.access_token;
}

function toFirestoreValue(value) {
  if (value === null || value === undefined) {
    return { nullValue: null };
  }
  if (value instanceof Date) {
    return { timestampValue: value.toISOString() };
  }
  if (typeof value === 'object' && value.__geoPoint === true) {
    return {
      geoPointValue: {
        latitude: value.latitude,
        longitude: value.longitude,
      },
    };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof value === 'boolean') {
    return { booleanValue: value };
  }
  if (typeof value === 'number') {
    if (Number.isInteger(value)) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }
  if (typeof value === 'string') {
    return { stringValue: value };
  }
  if (typeof value === 'object') {
    const fields = {};
    for (const [key, nested] of Object.entries(value)) {
      if (nested !== undefined) {
        fields[key] = toFirestoreValue(nested);
      }
    }
    return { mapValue: { fields } };
  }
  throw new Error(`Unsupported Firestore value type: ${typeof value}`);
}

function toFirestoreFields(record) {
  const fields = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) {
      fields[key] = toFirestoreValue(value);
    }
  }
  return fields;
}

async function upsertAuthUser(config, user) {
  const authBase = config.authBaseUrl;
  const headers = {
    Authorization: `Bearer ${config.accessToken}`,
    'Content-Type': 'application/json',
  };

  // 1. Check if user already exists by UID or email
  const lookupRes = await fetch(
    `${authBase}/projects/${config.projectId}/accounts:lookup`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ localId: [user.uid] }),
    },
  );
  const lookupJson = lookupRes.ok ? await lookupRes.json() : {};
  const existing = Array.isArray(lookupJson.users) ? lookupJson.users[0] : null;

  if (existing) {
    // Update existing Auth account to ensure email/displayName/password stay in sync
    const updateRes = await fetch(
      `${authBase}/projects/${config.projectId}/accounts:update`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          localId: user.uid,
          email: user.email,
          password: user.password,
          displayName: user.name,
          emailVerified: true,
        }),
      },
    );
    if (!updateRes.ok) {
      const detail = await updateRes.text();
      throw new Error(`Failed to update Auth user ${user.email} (${updateRes.status}): ${detail}`);
    }
    return 'updated';
  }

  // 2. Create new Auth account with deterministic UID
  const createRes = await fetch(
    `${authBase}/projects/${config.projectId}/accounts`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        localId: user.uid,
        email: user.email,
        password: user.password,
        displayName: user.name,
        emailVerified: true,
      }),
    },
  );

  if (!createRes.ok) {
    const detail = await createRes.text();
    throw new Error(`Failed to create Auth user ${user.email} (${createRes.status}): ${detail}`);
  }
  return 'created';
}

async function upsertDocument(config, docPath, data) {
  const url = `${config.firestoreBaseUrl}/projects/${config.projectId}/databases/(default)/documents/${docPath}`;
  const response = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: toFirestoreFields(data) }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Failed to write ${docPath} (${response.status}): ${detail}`);
  }
}

function printDemoAccounts() {
  console.log('\nDemo Accounts (password for all accounts: ' + DEMO_PASSWORD + ')');
  console.log('--------------------------------------------------------------------------');
  for (const user of DEMO_USERS) {
    const status = user.role !== user.requestedRole ? `pending ${user.requestedRole}` : user.role;
    console.log(`- [${status.padEnd(17)}] ${user.email.padEnd(32)} | NIM: ${user.studentNumber} | ${user.name}`);
  }
  console.log('--------------------------------------------------------------------------');
}

async function main() {
  loadDotEnvLocal();
  const dataset = buildSeedDataset(new Date());

  if (isDryRun) {
    console.log('[DRY RUN] Seed dataset summary:');
    console.log(`  users:               ${dataset.users.length}`);
    console.log(`  laboratories:        ${dataset.laboratories.length}`);
    console.log(`  classes:             ${dataset.classes.length}`);
    console.log(`  memberships:         ${dataset.memberships.length}`);
    console.log(`  sessions:            ${dataset.sessions.length}`);
    console.log(`  participations:      ${dataset.participations.length}`);
    console.log(`  fines:               ${dataset.fines.length}`);
    console.log(`  paymentTransactions: ${dataset.paymentTransactions.length}`);
    printDemoAccounts();
    return;
  }

  let config;
  if (isEmulator) {
    const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
    const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
    const projectId =
      process.env.FIREBASE_PROJECT_ID ||
      process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ||
      'demo-labcheckin-test';

    config = {
      projectId,
      accessToken: 'owner',
      firestoreBaseUrl: `http://${firestoreHost}/v1`,
      authBaseUrl: `http://${authHost}/identitytoolkit.googleapis.com/v1`,
    };
    console.log(`Seeding Firebase EMULATOR (project: ${projectId})...`);
  } else {
    const serviceAccount = readServiceAccount();
    const projectId = process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id;
    if (!projectId) {
      throw new Error('Could not determine Firebase project_id from service account or FIREBASE_PROJECT_ID.');
    }
    const accessToken = await fetchGoogleAccessToken(serviceAccount);
    config = {
      projectId,
      accessToken,
      firestoreBaseUrl: 'https://firestore.googleapis.com/v1',
      authBaseUrl: 'https://identitytoolkit.googleapis.com/v1',
    };
    console.log(`Seeding Firebase PROJECT (${projectId})...`);
  }

  // 1. Firebase Auth accounts
  let createdAuth = 0;
  let updatedAuth = 0;
  for (const user of DEMO_USERS) {
    const status = await upsertAuthUser(config, user);
    if (status === 'created') createdAuth += 1;
    else updatedAuth += 1;
  }
  console.log(`  Auth users:          ${createdAuth} created, ${updatedAuth} updated`);

  // 2. Firestore collections
  for (const item of dataset.users) {
    await upsertDocument(config, `users/${item.id}`, item.data);
  }
  console.log(`  users:               ${dataset.users.length} upserted`);

  for (const item of dataset.laboratories) {
    await upsertDocument(config, `laboratories/${item.id}`, item.data);
  }
  console.log(`  laboratories:        ${dataset.laboratories.length} upserted`);

  for (const item of dataset.classes) {
    await upsertDocument(config, `classes/${item.id}`, item.data);
  }
  console.log(`  classes:             ${dataset.classes.length} upserted`);

  for (const item of dataset.memberships) {
    await upsertDocument(config, `memberships/${item.id}`, item.data);
  }
  console.log(`  memberships:         ${dataset.memberships.length} upserted`);

  for (const item of dataset.sessions) {
    await upsertDocument(config, `sessions/${item.id}`, item.data);
  }
  console.log(`  sessions:            ${dataset.sessions.length} upserted`);

  for (const item of dataset.participations) {
    await upsertDocument(config, `sessions/${item.sessionId}/participations/${item.studentId}`, item.data);
  }
  console.log(`  participations:      ${dataset.participations.length} upserted`);

  for (const item of dataset.fines) {
    await upsertDocument(config, `fines/${item.id}`, item.data);
  }
  console.log(`  fines:               ${dataset.fines.length} upserted`);

  for (const item of dataset.paymentTransactions) {
    await upsertDocument(config, `paymentTransactions/${item.id}`, item.data);
  }
  console.log(`  paymentTransactions: ${dataset.paymentTransactions.length} upserted`);

  console.log('\nSeed completed successfully!');
  printDemoAccounts();
}

main().catch((error) => {
  console.error('\n[SEED ERROR]', error instanceof Error ? error.message : error);
  process.exit(1);
});
