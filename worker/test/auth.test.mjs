import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const projectId = "railway-salary-calculato-1fd86";
const adminUid = "1X8eXTwV5Aa1JX8EzgOYdbF7Gpr2";
const userUid = "diagnostic-test-user-001";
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
const servicePrivatePem = "-----" + "BEGIN PRIVATE KEY" + "-----\n" +
  btoa(binary).match(/.{1,64}/g).join("\n") +
  "\n-----" + "END PRIVATE KEY" + "-----";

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

function encodeFsValue(value) {
  if (value === null || value === undefined) return { nullValue: "NULL_VALUE" };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeFsValue) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeFsValue(v)])) } };
}
function encodeFsFields(value) {
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeFsValue(v)]));
}

let consents;
let events;
let auditCount;
function mockGoogleAndFirestore() {
  consents = new Map();
  events = new Map();
  auditCount = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = (init.method || "GET").toUpperCase();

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

    const path = new URL(url).pathname;
    if (path.includes("diagnosticConsents/")) {
      const uid = decodeURIComponent(path.split("/").pop());
      if (method === "GET") {
        const value = consents.get(uid);
        if (!value) return new Response("not found", { status: 404 });
        return new Response(JSON.stringify({ name: path, fields: encodeFsFields(value) }), {
          status: 200, headers: { "content-type": "application/json" }
        });
      }
      if (method === "PATCH" || method === "POST") {
        const body = JSON.parse(init.body || "{}");
        consents.set(uid, Object.fromEntries(Object.entries(body.fields || {}).map(([k, v]) => [k, decodeTestValue(v)])));
        return new Response(JSON.stringify({ name: path }), {
          status: 200, headers: { "content-type": "application/json" }
        });
      }
    }

    if (path.includes("diagnosticEvents/") && method === "DELETE") {
      const id = decodeURIComponent(path.split("/").pop());
      events.delete(id);
      return new Response(null, { status: 204 });
    }

    if (path.includes("/diagnosticEvents/") && (method === "PATCH" || method === "POST")) {
      const id = decodeURIComponent(path.split("/").pop());
      const body = JSON.parse(init.body || "{}");
      events.set(id, Object.fromEntries(Object.entries(body.fields || {}).map(([k, v]) => [k, decodeTestValue(v)])));
      return new Response(JSON.stringify({ name: path }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }

    if (path.endsWith("diagnosticConsents") && method === "POST") {
      const body = JSON.parse(init.body || "{}");
      const uid = new URL(url).searchParams.get("documentId");
      consents.set(uid, Object.fromEntries(Object.entries(body.fields || {}).map(([k, v]) => [k, decodeTestValue(v)])));
      return new Response(JSON.stringify({ name: path + "/" + uid }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }

    if (path.includes("diagnosticUsers/") && method === "PATCH") {
      return new Response(JSON.stringify({ name: path }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }

    if (path.endsWith("diagnosticEvents") && method === "POST") {
      const body = JSON.parse(init.body || "{}");
      const id = new URL(url).searchParams.get("documentId");
      events.set(id, Object.fromEntries(Object.entries(body.fields || {}).map(([k, v]) => [k, decodeTestValue(v)])));
      return new Response(JSON.stringify({ name: path + "/" + id }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }

    if (path.endsWith("diagnosticUsers") && method === "POST") {
      return new Response(JSON.stringify({ name: path }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }

    if (path.endsWith(":runQuery")) {
      const body = JSON.parse(init.body || "{}");
      const query = body.structuredQuery || {};
      const collection = query.from?.[0]?.collectionId;
      if (String(collection || "").endsWith("diagnosticEvents")) {
        let rows = [...events.entries()].map(([id, value]) => ({
          document: { name: path.replace(":runQuery", "") + "/diagnosticEvents/" + id, fields: encodeFsFields(value) }
        }));
        const uidFilter = query.where?.fieldFilter?.value?.stringValue;
        if (uidFilter) rows = rows.filter(row => decodeTestValue(row.document.fields.uid) === uidFilter);
        rows.sort((a, b) => String(decodeTestValue(b.document.fields.occurredAt)).localeCompare(String(decodeTestValue(a.document.fields.occurredAt))));
        return new Response(JSON.stringify(rows.slice(0, query.limit || 100)), {
          status: 200, headers: { "content-type": "application/json" }
        });
      }
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    }

    if (path.includes("adminVaultAudit")) {
      auditCount += 1;
      return new Response(JSON.stringify({ name: "test-audit-record" }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    throw new Error("Unexpected test fetch URL: " + method + " " + url);
  };
}
function decodeTestValue(value) {
  if (!value || typeof value !== "object") return value;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("nullValue" in value) return null;
  if ("mapValue" in value) return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k, v]) => [k, decodeTestValue(v)]));
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(decodeTestValue);
  return null;
}

function makeRequest(path, token, method = "GET", body = null) {
  return new Request("https://salarypro-admin-api.test" + path, {
    method,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      Origin: origin,
      ...(body ? { "content-type": "application/json" } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
}

test("rejects admin requests without a Firebase ID token", async () => {
  mockGoogleAndFirestore();
  const response = await worker.fetch(makeRequest("/admin/users", ""), env);
  assert.equal(response.status, 401);
});

test("rejects a signed-in non-admin user from Admin endpoints", async () => {
  mockGoogleAndFirestore();
  const token = await makeIdToken(userUid);
  const response = await worker.fetch(makeRequest("/admin/users", token), env);
  assert.equal(response.status, 403);
});

test("rejects a token with an invalid signature", async () => {
  mockGoogleAndFirestore();
  const otherPair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const token = await makeIdToken(adminUid, { signer: otherPair.privateKey });
  const response = await worker.fetch(makeRequest("/admin/users", token), env);
  assert.equal(response.status, 401);
});

test("accepts a valid Admin token for the existing user-list endpoint", async () => {
  mockGoogleAndFirestore();
  const token = await makeIdToken(adminUid);
  const response = await worker.fetch(makeRequest("/admin/users", token), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.deepEqual(await response.json(), { users: [], nextCursor: null });
});

test("allows a signed-in user to save their separate diagnostics consent", async () => {
  mockGoogleAndFirestore();
  const token = await makeIdToken(userUid);
  const response = await worker.fetch(makeRequest("/diagnostics/consent", token, "POST", { accepted: true }), env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).accepted, true);
  assert.equal(consents.get(userUid).accepted, true);
});

test("blocks diagnostics uploads until that user explicitly consents", async () => {
  mockGoogleAndFirestore();
  const token = await makeIdToken(userUid);
  const response = await worker.fetch(makeRequest("/diagnostics/events", token, "POST", {
    events: [{ id: "event-test-001", eventType: "window_error", message: "test error" }]
  }), env);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "diagnostics_consent_required");
});

test("stores only sanitized, allow-listed diagnostic fields after consent", async () => {
  mockGoogleAndFirestore();
  const token = await makeIdToken(userUid);
  await worker.fetch(makeRequest("/diagnostics/consent", token, "POST", { accepted: true }), env);
  const response = await worker.fetch(makeRequest("/diagnostics/events", token, "POST", {
    events: [{
      id: "event-test-002",
      eventType: "window_error",
      errorName: "TypeError",
      errorCode: "SYNC_FAILED",
      message: "Failed for test@example.com NIC 123456789V phone +94771234567 salary Rs. 45,000 token=abcXYZsecret",
      appVersion: "3.5.0",
      platform: "android",
      language: "si-LK",
      online: true,
      occurredAt: new Date(now * 1000).toISOString(),
      stack: "DO NOT STORE THIS STACK"
    }]
  }), env);
  assert.equal(response.status, 200);
  const stored = events.get(userUid + "_event-test-002");
  assert.ok(stored);
  assert.equal(stored.uid, userUid);
  assert.equal(stored.appVersion, "3.5.0");
  assert.ok(!JSON.stringify(stored).includes("test@example.com"));
  assert.ok(!JSON.stringify(stored).includes("123456789V"));
  assert.ok(!JSON.stringify(stored).includes("94771234567"));
  assert.ok(!JSON.stringify(stored).includes("45,000"));
  assert.ok(!JSON.stringify(stored).includes("DO NOT STORE"));
  assert.ok(!JSON.stringify(stored).includes("abcXYZsecret"));
  assert.equal(Object.hasOwn(stored, "stack"), false);
});

test("allows only the Admin to read the diagnostics feed", async () => {
  mockGoogleAndFirestore();
  const userToken = await makeIdToken(userUid);
  await worker.fetch(makeRequest("/diagnostics/consent", userToken, "POST", { accepted: true }), env);
  await worker.fetch(makeRequest("/diagnostics/events", userToken, "POST", {
    events: [{ id: "event-test-003", eventType: "unhandled_rejection", message: "Async failure", appVersion: "3.5.0", platform: "web", language: "en", occurredAt: new Date(now * 1000).toISOString() }]
  }), env);
  const denied = await worker.fetch(makeRequest("/admin/diagnostics", userToken), env);
  assert.equal(denied.status, 403);

  const adminToken = await makeIdToken(adminUid);
  const allowed = await worker.fetch(makeRequest("/admin/diagnostics?limit=20", adminToken), env);
  assert.equal(allowed.status, 200);
  const result = await allowed.json();
  assert.equal(result.count, 1);
  assert.equal(result.events[0].uid, userUid);
  assert.ok(auditCount > 0);
});

test("revoked diagnostics consent blocks later uploads", async () => {
  mockGoogleAndFirestore();
  const token = await makeIdToken(userUid);
  await worker.fetch(makeRequest("/diagnostics/consent", token, "POST", { accepted: true }), env);
  await worker.fetch(makeRequest("/diagnostics/consent", token, "POST", { accepted: false }), env);
  const response = await worker.fetch(makeRequest("/diagnostics/events", token, "POST", {
    events: [{ id: "event-test-004", eventType: "window_error", message: "blocked" }]
  }), env);
  assert.equal(response.status, 403);
});

test("Preview diagnostics use isolated prefixed Firestore collections", async () => {
  mockGoogleAndFirestore();
  const previewEnv = { ...env, DIAGNOSTICS_COLLECTION_PREFIX: "preview_" };
  const token = await makeIdToken(userUid);
  const consent = await worker.fetch(
    makeRequest("/diagnostics/consent", token, "POST", { accepted: true }),
    previewEnv
  );
  assert.equal(consent.status, 200);

  const upload = await worker.fetch(makeRequest("/diagnostics/events", token, "POST", {
    events: [{
      id: "preview-smoke-001",
      eventType: "manual_error",
      errorName: "PreviewSmokeTest",
      errorCode: "PREVIEW_SMOKE_TEST",
      message: "Preview-only dummy test event",
      appVersion: "3.5.0",
      platform: "android",
      language: "en",
      online: true,
      occurredAt: new Date(now * 1000).toISOString()
    }]
  }), previewEnv);
  assert.equal(upload.status, 200);
  const result = await upload.json();
  assert.equal(result.accepted, 1);

  const adminToken = await makeIdToken(adminUid);
  const feed = await worker.fetch(makeRequest("/admin/diagnostics?limit=10", adminToken), previewEnv);
  assert.equal(feed.status, 200);
  const feedResult = await feed.json();
  assert.equal(feedResult.count, 1);
  assert.equal(feedResult.events[0].errorCode, "PREVIEW_SMOKE_TEST");

  const blockedUsers = await worker.fetch(makeRequest("/admin/users", adminToken), previewEnv);
  assert.equal(blockedUsers.status, 404);
});

test("keeps at most 300 remote diagnostics events per account", async () => {
  mockGoogleAndFirestore();
  const token = await makeIdToken(userUid);
  await worker.fetch(makeRequest("/diagnostics/consent", token, "POST", { accepted: true }), env);
  let lastResult = null;
  for (let batchNo = 0; batchNo < 16; batchNo += 1) {
    const batch = Array.from({ length: 20 }, (_, index) => {
      const sequence = batchNo * 20 + index;
      return {
        id: "retention-event-" + String(sequence).padStart(3, "0"),
        eventType: "window_error",
        message: "Test error " + sequence,
        appVersion: "3.5.0",
        platform: "android",
        language: "en",
        occurredAt: new Date((now - 400 + sequence) * 1000).toISOString()
      };
    });
    const response = await worker.fetch(makeRequest("/diagnostics/events", token, "POST", { events: batch }), env);
    assert.equal(response.status, 200);
    lastResult = await response.json();
  }
  assert.equal(events.size, 300);
  assert.equal(lastResult.pruned, 20);
  assert.ok(events.has(userUid + "_retention-event-319"));
});
