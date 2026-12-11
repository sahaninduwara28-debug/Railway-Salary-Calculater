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
const recoveryPair = await crypto.subtle.generateKey(
  { name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["encrypt", "decrypt"]
);
const recoveryPrivateDer = new Uint8Array(await crypto.subtle.exportKey("pkcs8", recoveryPair.privateKey));
let recoveryBinary = "";
for (const byte of recoveryPrivateDer) recoveryBinary += String.fromCharCode(byte);
const recoveryPrivatePem = "-----" + "BEGIN PRIVATE KEY" + "-----\n" +
  btoa(recoveryBinary).match(/.{1,64}/g).join("\n") +
  "\n-----" + "END PRIVATE KEY" + "-----";
env.VAULT_RECOVERY_PRIVATE_KEY = recoveryPrivatePem;

function firestoreValue(value) {
  if (value === null || value === undefined) return { nullValue: "NULL_VALUE" };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(firestoreValue) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, child]) => [key, firestoreValue(child)])) } };
}
function firestoreFields(value) {
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, firestoreValue(child)]));
}
async function makeEncryptedBackup(state) {
  const dataKey = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await crypto.subtle.importKey("raw", dataKey, "AES-GCM", false, ["encrypt"]);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, tagLength: 128 }, aesKey, new TextEncoder().encode(JSON.stringify(state)));
  const wrappedKey = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, recoveryPair.publicKey, dataKey);
  const b64 = value => Buffer.from(value).toString("base64");
  return { format: "salarypro-vault-v1", algorithm: "AES-256-GCM", recovery: { wrappedKey: b64(wrappedKey) }, dataIv: b64(iv), ciphertext: b64(ciphertext) };
}
function makeUserDocument(uid, fields) {
  return {
    name: "projects/" + projectId + "/databases/(default)/documents/users/" + uid,
    fields: firestoreFields({
      privacyConsent: { accepted: true, version: "salarypro-cloud-consent-v1", userUid: uid, acceptedAt: "2026-12-11T00:00:00.000Z" },
      ...fields
    })
  };
}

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
    if (url.includes("/documents/users/")) {
      if (!options.userDocument) throw new Error("Missing mocked Firestore user document.");
      return new Response(JSON.stringify(options.userDocument), {
        status: options.userStatus || 200,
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
function makePostRequest(token, path, body) {
  return new Request("https://salarypro-admin-api.test" + path, {
    method: "POST",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      Origin: origin,
      "content-type": "application/json"
    },
    body: JSON.stringify(body)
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

test("returns only a consented encrypted user profile summary", async () => {
  const uid = "consented-user-encrypted";
  const envelope = await makeEncryptedBackup({
    profile: { name: "Encrypted Example User", employeeId: "E-204" },
    entries: [
      { type: "attendance", date: "2026-12-01" },
      { type: "ot", date: "2026-12-02", hours: 18 }
    ],
    history: [{ month: "2026-11", netPay: 123456 }],
    paysheets: [{ id: "private-slip" }]
  });
  const userDocument = makeUserDocument(uid, { encryptedBackup: envelope, dataEncrypted: true });
  mockGoogleAndFirestore([], { userDocument });
  const token = await makeIdToken(adminUid);
  const response = await worker.fetch(makePostRequest(token, "/admin/user-summary", { uid }), env);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.deepEqual(payload, { uid, displayName: "Encrypted Example User", employeeId: "E-204", attendanceCount: 2, otHours: 18, salaryHistoryCount: 1, payslipCount: 1 });
  assert.equal(JSON.stringify(payload).includes("123456"), false);
  assert.equal(JSON.stringify(payload).includes("private-slip"), false);
  assert.equal(JSON.stringify(payload).includes("entries"), false);
});

test("returns a legacy plaintext user profile summary without exposing state", async () => {
  const uid = "consented-user-legacy-summary";
  const userDocument = makeUserDocument(uid, {
    state: {
      profile: { fullName: "Legacy Summary User", employeeId: "E-305" },
      attendanceRecords: { day1: { type: "attendance" }, day2: { type: "ot", hours: 3.5 } },
      salarySnapshots: [{ month: "2026-10" }],
      payslips: [{ id: "legacy-slip" }, { id: "legacy-slip-2" }]
    }
  });
  mockGoogleAndFirestore([], { userDocument });
  const token = await makeIdToken(adminUid);
  const response = await worker.fetch(makePostRequest(token, "/admin/user-summary", { uid }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { uid, displayName: "Legacy Summary User", employeeId: "E-305", attendanceCount: 2, otHours: 3.5, salaryHistoryCount: 1, payslipCount: 2 });
});

test("does not return a profile summary without verified cloud consent", async () => {
  const uid = "unconsented-user";
  const userDocument = makeUserDocument(uid, {
    state: { profile: { name: "Must Not Be Returned" } },
    privacyConsent: { accepted: false, version: "salarypro-cloud-consent-v1", userUid: uid, acceptedAt: "2026-12-11T00:00:00.000Z" }
  });
  mockGoogleAndFirestore([], { userDocument });
  const token = await makeIdToken(adminUid);
  const response = await worker.fetch(makePostRequest(token, "/admin/user-summary", { uid }), env);
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "consent_not_verified" });
});