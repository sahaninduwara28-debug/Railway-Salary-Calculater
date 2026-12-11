import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const projectId = "railway-salary-calculato-1fd86";
const adminUid = "1X8eXTwV5Aa1JX8EzgOYdbF7Gpr2";
const origin = "https://sahaninduwara28-debug.github.io";
const now = Math.floor(Date.now() / 1000);

const firebasePair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"]
);
const firebasePublicJwk = await crypto.subtle.exportKey("jwk", firebasePair.publicKey);
const firebaseKid = "test-firebase-key-1";
const firebaseJwk = { ...firebasePublicJwk, kid: firebaseKid, alg: "RS256", use: "sig" };

const servicePair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"]
);
const servicePrivateDer = new Uint8Array(await crypto.subtle.exportKey("pkcs8", servicePair.privateKey));
let binary = "";
for (const byte of servicePrivateDer) binary += String.fromCharCode(byte);
const servicePemStart = "-----" + "BEGIN PRIVATE KEY" + "-----\n";
const servicePemEnd = "\n-----" + "END PRIVATE KEY" + "-----";
const servicePrivatePem = servicePemStart +
  btoa(binary).match(/.{1,64}/g).join("\n") +
  servicePemEnd;

const env = {
  FIREBASE_PROJECT_ID: projectId,
  ADMIN_ALLOWED_ORIGINS: origin,
  FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
    project_id: projectId,
    client_email: "salarypro-worker-test@example.iam.gserviceaccount.com",
    private_key: servicePrivatePem
  })
};

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

async function makeIdToken(sub, options = {}) {
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: firebaseKid }));
  const claims = {
    iss: `https://securetoken.google.com/${projectId}`,
    aud: projectId,
    sub,
    iat: now - 10,
    exp: now + 3500,
    auth_time: now - 60,
    ...(options.claims || {})
  };
  const payload = base64url(JSON.stringify(claims));
  const signingInput = header + "." + payload;
  const signer = options.signer || firebasePair.privateKey;
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", signer, new TextEncoder().encode(signingInput)
  );
  return signingInput + "." + Buffer.from(signature).toString("base64url");
}

function mockGoogleAndFirestore(queryRows = [], options = {}) {
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url === "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com") {
      return new Response(JSON.stringify({ keys: [firebaseJwk] }), {
        status: 200,
        headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" }
      });
    }
    if (url === "https://oauth2.googleapis.com/token") {
      return new Response(JSON.stringify({ access_token: "test-firestore-access-token" }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    if (url.includes(":runQuery")) {
      return new Response(JSON.stringify(queryRows), {
        status: options.queryStatus || 200,
        headers: { "content-type": "application/json" }
      });
    }
    if (url.includes("/adminVaultAudit")) {
      return new Response(JSON.stringify({ name: "test-audit-record" }), {
        status: options.auditStatus || 200, headers: { "content-type": "application/json" }
      });
    }
    throw new Error("Unexpected test fetch URL: " + url);
  };
}

function makeRequest(token) {
  return new Request("https://salarypro-admin-api.test/admin/users", {
    method: "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      Origin: origin
    }
  });
}

test("rejects requests without a Firebase ID token", async () => {
  mockGoogleAndFirestore();
  const response = await worker.fetch(makeRequest(""), env);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthenticated" });
});

test("rejects a correctly signed token for a non-admin UID", async () => {
  mockGoogleAndFirestore();
  const token = await makeIdToken("not-the-admin-uid");
  const response = await worker.fetch(makeRequest(token), env);
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "forbidden" });
});

test("rejects a token with an invalid signature", async () => {
  mockGoogleAndFirestore();
  const otherPair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const token = await makeIdToken(adminUid, { signer: otherPair.privateKey });
  const response = await worker.fetch(makeRequest(token), env);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthenticated" });
});

test("accepts a valid Admin Firebase ID token and reaches the Firestore API", async () => {
  mockGoogleAndFirestore();
  const token = await makeIdToken(adminUid);
  const response = await worker.fetch(makeRequest(token), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.deepEqual(await response.json(), { users: [], nextCursor: null });
});


test("marks legacy plaintext cloud state as an available backup", async () => {
  const uid = "consented-user-legacy";
  const rows = [{
    document: {
      name: `projects/${projectId}/databases/(default)/documents/users/${uid}`,
      fields: {
        privacyConsent: { mapValue: { fields: {
          accepted: { booleanValue: true },
          version: { stringValue: "salarypro-cloud-consent-v1" },
          userUid: { stringValue: uid },
          acceptedAt: { stringValue: "2026-12-11T00:00:00.000Z" }
        } } },
        state: { mapValue: { fields: {
          profile: { mapValue: { fields: { name: { stringValue: "Legacy Cloud User" } } } },
          entries: { arrayValue: { values: [] } }
        } } }
      }
    }
  }];
  mockGoogleAndFirestore(rows);
  const token = await makeIdToken(adminUid);
  const response = await worker.fetch(makeRequest(token), env);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.users.length, 1);
  assert.equal(payload.users[0].__uid, uid);
  assert.equal(payload.users[0].encryptedBackup, false);
  assert.equal(payload.users[0].backupAvailable, true);
  assert.equal(payload.users[0].displayName, "Legacy Cloud User");
});

test("reports invalid Worker service-account JSON without exposing secret contents", async () => {
  mockGoogleAndFirestore();
  const token = await makeIdToken(adminUid);
  const response = await worker.fetch(makeRequest(token), {
    ...env, FIREBASE_SERVICE_ACCOUNT_JSON: "{not-json-secret}"
  });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "service_account_json_invalid" });
});

test("reports an invalid Worker service-account private key", async () => {
  mockGoogleAndFirestore();
  const token = await makeIdToken(adminUid);
  const response = await worker.fetch(makeRequest(token), {
    ...env,
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      project_id: projectId,
      client_email: "salarypro-worker-test@example.iam.gserviceaccount.com",
      private_key: "not-a-pkcs8-private-key"
    })
  });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "service_account_private_key_invalid" });
});

test("identifies Firestore permission errors while listing users", async () => {
  mockGoogleAndFirestore([], { queryStatus: 403 });
  const token = await makeIdToken(adminUid);
  const response = await worker.fetch(makeRequest(token), env);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "users_query_failed_403" });
});

test("identifies Firestore audit-log write permission errors", async () => {
  mockGoogleAndFirestore([], { auditStatus: 403 });
  const token = await makeIdToken(adminUid);
  const response = await worker.fetch(makeRequest(token), env);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "audit_write_failed_403" });
});
