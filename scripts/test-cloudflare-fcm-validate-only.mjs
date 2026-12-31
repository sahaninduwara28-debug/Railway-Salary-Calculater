import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PROJECT_ID = 'railway-salary-calculato-1fd86';
const ADMIN_UID = '1X8eXTwV5Aa1JX8EzgOYdbF7Gpr2';
const TOPIC = 'salary-pro-salary-status';
const FCM_URL = `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`;

function makeKeyPair() {
  return generateKeyPairSync('rsa', { modulusLength: 2048 });
}

function makeServiceAccount(privateKey, email) {
  return JSON.stringify({
    project_id: PROJECT_ID,
    client_email: email,
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' })
  });
}

function makeAdminToken(privateKey, kid, uid = ADMIN_UID) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid })).toString('base64url');
  const claims = Buffer.from(JSON.stringify({
    aud: PROJECT_ID,
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    sub: uid,
    iat: now,
    exp: now + 3600,
    auth_time: now
  })).toString('base64url');
  const unsigned = header + '.' + claims;
  return unsigned + '.' + sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url');
}

async function main() {
  const workerPath = path.resolve(__dirname, '..', 'cloudflare', 'salarypro-admin-api', 'src', 'index.js');
  const { default: worker } = await import(pathToFileURL(workerPath).href);

  const adminKeys = makeKeyPair();
  const firestoreKeys = makeKeyPair();
  const fcmKeys = makeKeyPair();
  const kid = 'salary-live-admin-fcm-test-key';
  const jwk = { ...adminKeys.publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' };
  const adminToken = makeAdminToken(adminKeys.privateKey, kid);
  const nonAdminToken = makeAdminToken(adminKeys.privateKey, kid, 'not-the-authorised-admin');

  const env = {
    FIREBASE_PROJECT_ID: PROJECT_ID,
    ADMIN_ALLOWED_ORIGINS: 'https://salarypro-admin-1fd86.web.app',
    FIREBASE_SERVICE_ACCOUNT_JSON: makeServiceAccount(firestoreKeys.privateKey, 'firestore-admin-test@example.invalid'),
    FIREBASE_FCM_SERVICE_ACCOUNT_JSON: makeServiceAccount(fcmKeys.privateKey, 'fcm-sender-test@example.invalid')
  };

  const calls = { jwks: 0, oauthClaims: [], fcm: [], firestoreAudit: [] };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const method = String(init.method || 'GET').toUpperCase();

    if (url === 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com') {
      calls.jwks++;
      return new Response(JSON.stringify({ keys: [jwk] }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' }
      });
    }

    if (url === 'https://oauth2.googleapis.com/token' && method === 'POST') {
      const form = new URLSearchParams(init.body);
      const assertion = String(form.get('assertion') || '');
      const assertionParts = assertion.split('.');
      assert.equal(assertionParts.length, 3, 'OAuth exchange must contain a signed service-account assertion.');
      const claims = JSON.parse(Buffer.from(assertionParts[1], 'base64url').toString('utf8'));
      calls.oauthClaims.push({ issuer: claims.iss, scope: claims.scope });
      const isFcm = claims.iss === 'fcm-sender-test@example.invalid'
        && String(claims.scope || '').includes('firebase.messaging');
      const token = isFcm ? 'mock-fcm-access-token' : 'mock-firestore-access-token';
      return new Response(JSON.stringify({ access_token: token, token_type: 'Bearer', expires_in: 3600 }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }

    if (url === FCM_URL && method === 'POST') {
      calls.fcm.push({
        authorization: new Headers(init.headers).get('authorization'),
        body: JSON.parse(init.body)
      });
      // This is a local mock. It never contacts Firebase and cannot deliver a notification.
      return new Response(JSON.stringify({ name: `projects/${PROJECT_ID}/messages/validate-only-mock` }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }

    if (url.startsWith(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/adminVaultAudit`) && method === 'POST') {
      const body = JSON.parse(init.body);
      calls.firestoreAudit.push(body);
      return new Response(JSON.stringify({ name: 'projects/mock/databases/(default)/documents/adminVaultAudit/mock-audit' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }

    throw new Error('Unexpected network request in FCM no-send test: ' + method + ' ' + url);
  };

  try {
    const request = new Request('https://admin-api.test/admin/fcm-diagnostics', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + adminToken,
        origin: 'https://salarypro-admin-1fd86.web.app',
        'content-type': 'application/json'
      },
      body: '{}'
    });
    const response = await worker.fetch(request, env);
    const result = await response.json();

    assert.equal(response.status, 200, 'Authorised Admin validate-only diagnostic should succeed.');
    assert.equal(result.valid, true);
    assert.equal(result.validateOnly, true);
    assert.equal(result.notificationSent, false,
      'The diagnostic response must always state that no notification was sent.');
    assert.equal(result.topic, TOPIC);

    assert.equal(calls.fcm.length, 1, 'Exactly one FCM validate-only request should be made.');
    assert.equal(calls.fcm[0].authorization, 'Bearer mock-fcm-access-token',
      'The FCM request must use the dedicated FCM service-account credential.');
    assert.ok(calls.oauthClaims.some(claim =>
      claim.issuer === 'fcm-sender-test@example.invalid'
      && String(claim.scope || '').includes('firebase.messaging')
    ), 'The FCM OAuth assertion must be signed by the dedicated FCM service account.');
    assert.ok(calls.oauthClaims.some(claim =>
      claim.issuer === 'firestore-admin-test@example.invalid'
      && String(claim.scope || '').includes('datastore')
    ), 'Firestore audit must keep using the existing Firestore service account.');
    assert.equal(calls.fcm[0].body.validate_only, true,
      'The Firebase request must set validate_only=true.');
    assert.equal(calls.fcm[0].body.message.topic, TOPIC);
    assert.equal(calls.fcm[0].body.message.data.type, 'salary_status');
    assert.doesNotMatch(JSON.stringify(calls.fcm[0].body), /employeeId|accountNumber|salaryAmount|internalNote/i,
      'The validate-only payload must not contain personal or bank information.');
    assert.equal(calls.firestoreAudit.length, 1,
      'The Admin-only diagnostic should write one server-side audit entry.');
    assert.equal(
      calls.firestoreAudit[0].fields.action.stringValue,
      'validate_salary_status_fcm_configuration'
    );

    const callsBeforeUnauthorized = calls.fcm.length;
    const unauthorized = await worker.fetch(new Request('https://admin-api.test/admin/fcm-diagnostics', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + nonAdminToken, 'content-type': 'application/json' },
      body: '{}'
    }), env);
    assert.equal(unauthorized.status, 403, 'A non-admin identity must be rejected.');
    assert.equal(calls.fcm.length, callsBeforeUnauthorized,
      'A non-admin must not reach the FCM validate-only call.');

    const envWithoutFcmSecret = {
      ...env,
      FIREBASE_FCM_SERVICE_ACCOUNT_JSON: undefined
    };
    const missingFcmSecret = await worker.fetch(new Request('https://admin-api.test/admin/fcm-diagnostics', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + adminToken, 'content-type': 'application/json' },
      body: '{}'
    }), envWithoutFcmSecret);
    const missingResult = await missingFcmSecret.json();
    assert.equal(missingFcmSecret.status, 403);
    assert.equal(missingResult.errorCode, 'fcm_service_account_secret_missing',
      'Missing dedicated FCM credentials must fail clearly; do not fall back to the Firestore credential.');
    assert.equal(calls.fcm.length, callsBeforeUnauthorized,
      'Missing FCM credentials must not reach the FCM endpoint.');

    console.log('PASS authorised Admin FCM diagnostics use validate_only=true and report notificationSent=false.');
    console.log('PASS the FCM sender uses its dedicated service-account credential and records an audit entry.');
    console.log('PASS no real FCM network call, delivery, user/bank data, or publish operation occurs.');
    console.log('PASS non-admin requests are rejected before any FCM call.');
    console.log('PASS a missing dedicated FCM secret fails safely without falling back to the Firestore secret.');
  } finally {
    globalThis.fetch = originalFetch;
  }
}

main().catch(error => {
  console.error('FAIL FCM validate-only behavior test:', error);
  process.exitCode = 1;
});
