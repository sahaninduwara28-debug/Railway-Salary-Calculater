/**
 * Salary Pro Admin API — Cloudflare Workers
 * Firebase Authentication + Firestore REST; no Firebase Admin SDK.
 */
const ADMIN_UID = "1X8eXTwV5Aa1JX8EzgOYdbF7Gpr2";
const CONSENT_VERSION = "salarypro-cloud-consent-v1";
const FIRESTORE_SCOPE = "https://www.googleapis.com/auth/datastore";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}
function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const configured = (env.ADMIN_ALLOWED_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean);
  // Exact Capacitor origins for native Android/iOS WebViews; never use a wildcard.
  const allowed = new Set([...configured, "capacitor://localhost", "http://localhost", "https://localhost", "http://127.0.0.1"]);
  if (!origin || !allowed.has(origin)) return {};
  return { "access-control-allow-origin": origin, "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type", "vary": "Origin" };
}
function b64url(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromB64(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")), c => c.charCodeAt(0));
}
function fromBase64(value) {
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
}
function toBase64(value) {
  let binary = "";
  for (const b of new Uint8Array(value)) binary += String.fromCharCode(b);
  return btoa(binary);
}
function pemBytes(pem) {
  return fromBase64(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, ""));
}
// Firebase ID tokens are verified with Google's rotating public JWK set.
const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let firebaseJwksCache = null;
let firebaseJwksExpiresAt = 0;

function decodeJwtPart(value) {
  try {
    return JSON.parse(new TextDecoder().decode(fromB64(value)));
  } catch {
    throw new Error("unauthenticated");
  }
}

async function getFirebaseJwks(forceRefresh = false) {
  if (!forceRefresh && firebaseJwksCache && Date.now() < firebaseJwksExpiresAt) {
    return firebaseJwksCache;
  }
  const response = await fetch(FIREBASE_JWKS_URL, {
    headers: { accept: "application/json" },
    cf: { cacheTtl: 300, cacheEverything: true }
  });
  if (!response.ok) throw new Error("auth_verification_unavailable");
  const data = await response.json();
  if (!Array.isArray(data.keys) || data.keys.length === 0) {
    throw new Error("auth_verification_unavailable");
  }
  const cacheControl = response.headers.get("cache-control") || "";
  const maxAge = Number(/max-age=(\d+)/i.exec(cacheControl)?.[1] || 300);
  firebaseJwksCache = data.keys;
  firebaseJwksExpiresAt = Date.now() + Math.max(60, Math.min(maxAge, 3600)) * 1000;
  return firebaseJwksCache;
}

async function verifyFirebaseIdToken(idToken, projectId) {
  const parts = idToken.split(".");
  if (parts.length !== 3 || parts.some(part => !part)) throw new Error("unauthenticated");

  const header = decodeJwtPart(parts[0]);
  const claims = decodeJwtPart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    throw new Error("unauthenticated");
  }

  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== projectId ||
      claims.iss !== ("https://securetoken.google.com/" + projectId) ||
      typeof claims.sub !== "string" || !claims.sub ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      !Number.isFinite(claims.iat) || claims.iat > now + 60 ||
      !Number.isFinite(claims.auth_time) || claims.auth_time > now + 60) {
    throw new Error("unauthenticated");
  }

  let keys = await getFirebaseJwks();
  let jwk = keys.find(key => key.kid === header.kid && key.kty === "RSA" && key.alg === "RS256");
  if (!jwk) {
    keys = await getFirebaseJwks(true);
    jwk = keys.find(key => key.kid === header.kid && key.kty === "RSA" && key.alg === "RS256");
  }
  if (!jwk) throw new Error("unauthenticated");

  try {
    const publicKey = await crypto.subtle.importKey(
      "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
    );
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5", publicKey, fromB64(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1])
    );
    if (!valid) throw new Error("unauthenticated");
  } catch (error) {
    if (error?.message === "unauthenticated") throw error;
    throw new Error("unauthenticated");
  }
  return claims.sub;
}

async function authenticateAdmin(request, env) {
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw new Error("unauthenticated");
  const uid = await verifyFirebaseIdToken(match[1], env.FIREBASE_PROJECT_ID);
  if (uid !== ADMIN_UID) throw new Error("forbidden");
  return uid;
}
async function authenticateUser(request, env) {
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw new Error("unauthenticated");
  return verifyFirebaseIdToken(match[1], env.FIREBASE_PROJECT_ID);
}
async function serviceAccessToken(env) {
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (sa.project_id !== env.FIREBASE_PROJECT_ID || !sa.client_email || !sa.private_key) throw new Error("server_configuration");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({
    iss: sa.client_email, sub: sa.client_email, aud: "https://oauth2.googleapis.com/token",
    iat: now, exp: now + 3600, scope: FIRESTORE_SCOPE
  }))}`;
  const key = await crypto.subtle.importKey("pkcs8", pemBytes(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const assertion = `${unsigned}.${b64url(signature)}`;
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
  });
  const tokenData = await tokenResponse.json();
  if (!tokenResponse.ok || !tokenData.access_token) throw new Error("server_auth_failed");
  return tokenData.access_token;
}
function decodeValue(v) {
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("stringValue" in v) return v.stringValue;
  if ("bytesValue" in v) return v.bytesValue;
  if ("referenceValue" in v) return v.referenceValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeValue);
  if ("mapValue" in v) return decodeFields(v.mapValue.fields || {});
  return null;
}
function decodeFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]));
}
function encodeValue(value) {
  if (value === null || value === undefined) return { nullValue: "NULL_VALUE" };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeValue(v)])) } };
}
function encodeFields(fields) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, encodeValue(value)]));
}
function hasVerifiedCloudConsent(record, uid) {
  const c = record?.privacyConsent || {};
  return c.accepted === true && c.version === CONSENT_VERSION &&
    c.userUid === uid && typeof c.acceptedAt === "string" && c.acceptedAt.length > 0;
}
function firestoreRoot(env) {
  return `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
}
function diagnosticsCollection(env, collection) {
  const prefix = String(env.DIAGNOSTICS_COLLECTION_PREFIX || "");
  if (!/^[A-Za-z0-9_-]{0,32}$/.test(prefix)) throw new Error("invalid_diagnostics_collection_prefix");
  return prefix + collection;
}
async function firestoreRequest(path, token, init = {}) {
  const response = await fetch(path, { ...init, headers: {
    authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers || {})
  }});
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`firestore_${response.status}:${body.slice(0, 300)}`);
  }
  if (response.status === 204) return null;
  return response.json();
}
async function writeAudit(env, token, fields) {
  const name = `${firestoreRoot(env)}/${diagnosticsCollection(env, "adminVaultAudit")}`;
  await firestoreRequest(`${name}?documentId=${crypto.randomUUID()}`, token, {
    method: "POST", body: JSON.stringify({ fields: encodeFields({ ...fields, createdAt: new Date().toISOString() }) })
  });
}
async function listConsentUsers(env, token, cursor) {
  const structuredQuery = {
    from: [{ collectionId: "users" }],
    where: { fieldFilter: { field: { fieldPath: "privacyConsent.accepted" }, op: "EQUAL", value: { booleanValue: true } } },
    orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
    limit: 100
  };
  if (cursor) structuredQuery.startAt = { values: [{ referenceValue: `${firestoreRoot(env)}/users/${cursor}` }], before: false };
  const rows = await firestoreRequest(`${firestoreRoot(env)}:runQuery`, token, {
    method: "POST", body: JSON.stringify({ structuredQuery })
  });
  const docs = rows.map(row => row.document).filter(Boolean);
  const users = [];
  for (const doc of docs) {
    const uid = doc.name.split("/").pop();
    const record = decodeFields(doc.fields);
    if (!hasVerifiedCloudConsent(record, uid)) continue;
    const profile = record.state?.mapValue ? decodeValue(record.state).profile || {} : record.state?.profile || {};
    users.push({
      __uid: uid,
      email: profile.email || record.email || null,
      displayName: profile.name || profile.fullName || profile.displayName || null,
      employeeId: profile.employeeId || null,
      updatedAt: record.updatedAt || record.lastUpdated || record.lastSync || record.syncedAt || null,
      privacyConsent: record.privacyConsent,
      encryptedBackup: !!record.encryptedBackup
    });
  }
  const nextCursor = docs.length === 100 ? docs[docs.length - 1].name.split("/").pop() : null;
  await writeAudit(env, token, { adminUid: ADMIN_UID, action: "list_consent_verified_users",
    resultCount: users.length, pageSize: 100, hasNextPage: !!nextCursor });
  return { users, nextCursor };
}

const DIAGNOSTICS_CONSENT_VERSION = "salarypro-diagnostics-consent-v1";
const DIAGNOSTICS_BATCH_LIMIT = 20;
const DIAGNOSTICS_QUERY_LIMIT = 100;
const DIAGNOSTICS_RETENTION_PER_USER = 300;

function sanitizeDiagnosticText(value, maxLength = 220) {
  let text = String(value ?? "");
  text = text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]");
  text = text.replace(/\b\d{9}[VX]\b|\b\d{12}\b/gi, "[redacted-id]");
  text = text.replace(/\b(?:Rs\.?|LKR)\s?\d[\d,]*(?:\.\d{1,2})?/gi, "[redacted-amount]");
  text = text.replace(/(?:\+?94)?[\s().-]*\d[\d\s().-]{7,}\d/g, "[redacted-number]");
  text = text.replace(/\b(password|passwd|token|authorization|api[-_]?key|secret|cookie)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]");
  text = text.replace(/https?:\/\/[^\s"'<>]+/gi, value => value.split(/[?#]/, 1)[0]);
  text = text.replace(/\b\d{4,}\b/g, "[number]");
  text = text.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
  return text.slice(0, maxLength);
}

function safeDiagnosticToken(value, fallback, maxLength = 64) {
  const text = String(value ?? "");
  return /^[A-Za-z0-9_.:-]{1,64}$/.test(text) ? text.slice(0, maxLength) : fallback;
}

function diagnosticConsentDocUrl(env, uid) {
  return firestoreRoot(env) + "/" + diagnosticsCollection(env, "diagnosticConsents") + "/" + encodeURIComponent(uid);
}

async function getDiagnosticConsent(env, token, uid) {
  try {
    const doc = await firestoreRequest(diagnosticConsentDocUrl(env, uid), token);
    return decodeFields(doc.fields || {});
  } catch (error) {
    if (String(error.message || "").startsWith("firestore_404")) return null;
    throw error;
  }
}

async function upsertFirestoreDocument(env, token, collection, documentId, fields) {
  const docUrl = firestoreRoot(env) + "/" + collection + "/" + encodeURIComponent(documentId);
  const payload = JSON.stringify({ fields: encodeFields(fields) });
  try {
    return await firestoreRequest(docUrl, token, { method: "PATCH", body: payload });
  } catch (error) {
    if (!String(error.message || "").startsWith("firestore_404")) throw error;
    return firestoreRequest(firestoreRoot(env) + "/" + collection + "?documentId=" + encodeURIComponent(documentId), token, {
      method: "POST", body: payload
    });
  }
}

async function setDiagnosticConsent(env, token, uid, accepted) {
  if (typeof accepted !== "boolean") throw new Error("invalid_consent");
  const existing = await getDiagnosticConsent(env, token, uid);
  const now = new Date().toISOString();
  const acceptedAt = accepted
    ? (existing?.accepted === true && existing?.version === DIAGNOSTICS_CONSENT_VERSION
      ? existing.acceptedAt || now : now)
    : existing?.acceptedAt || null;
  await upsertFirestoreDocument(env, token, diagnosticsCollection(env, "diagnosticConsents"), uid, {
    uid,
    accepted,
    version: DIAGNOSTICS_CONSENT_VERSION,
    acceptedAt,
    updatedAt: now
  });
  return { accepted, version: DIAGNOSTICS_CONSENT_VERSION };
}

function isDiagnosticConsentAccepted(consent, uid) {
  return consent?.accepted === true &&
    consent.version === DIAGNOSTICS_CONSENT_VERSION &&
    consent.uid === uid &&
    typeof consent.acceptedAt === "string" &&
    consent.acceptedAt.length > 0;
}

async function pruneDiagnosticEvents(env, token, uid) {
  const rows = await firestoreRequest(firestoreRoot(env) + ":runQuery", token, {
    method: "POST",
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: diagnosticsCollection(env, "diagnosticEvents") }],
        where: { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } } },
        limit: DIAGNOSTICS_RETENTION_PER_USER + DIAGNOSTICS_BATCH_LIMIT
      }
    })
  });
  const docs = rows.map(row => row.document).filter(Boolean);
  if (docs.length <= DIAGNOSTICS_RETENTION_PER_USER) return 0;
  docs.sort((a, b) => {
    const aTime = Date.parse(decodeFields(a.fields || {}).occurredAt || 0) || 0;
    const bTime = Date.parse(decodeFields(b.fields || {}).occurredAt || 0) || 0;
    return bTime - aTime;
  });
  const remove = docs.slice(DIAGNOSTICS_RETENTION_PER_USER);
  for (const doc of remove) {
    const documentId = String(doc.name || "").split("/").pop();
    if (!/^[A-Za-z0-9_-]{1,220}$/.test(documentId)) continue;
    const deleteUrl = firestoreRoot(env) + "/" + diagnosticsCollection(env, "diagnosticEvents") + "/" + encodeURIComponent(documentId);
    await firestoreRequest(deleteUrl, token, { method: "DELETE" });
  }
  return remove.length;
}

async function uploadDiagnosticEvents(env, token, uid, body) {
  const consent = await getDiagnosticConsent(env, token, uid);
  if (!isDiagnosticConsentAccepted(consent, uid)) throw new Error("diagnostics_consent_required");
  const events = Array.isArray(body?.events) ? body.events : [];
  if (!events.length || events.length > DIAGNOSTICS_BATCH_LIMIT) throw new Error("invalid_diagnostics_batch");

  const now = Date.now();
  const saved = [];
  for (const event of events) {
    if (!event || typeof event !== "object" || Array.isArray(event)) throw new Error("invalid_diagnostic_event");
    const id = String(event.id || "");
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) throw new Error("invalid_diagnostic_event_id");

    const occurred = Date.parse(String(event.occurredAt || ""));
    const occurredAt = Number.isFinite(occurred) && occurred <= now + 5 * 60 * 1000 && occurred >= now - 90 * 86400000
      ? new Date(occurred).toISOString() : new Date(now).toISOString();

    const eventType = ["window_error", "unhandled_rejection", "manual_error"].includes(event.eventType)
      ? event.eventType : "window_error";
    const platform = ["android", "ios", "web"].includes(event.platform) ? event.platform : "unknown";
    const language = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(String(event.language || ""))
      ? String(event.language).slice(0, 16) : "unknown";
    const appVersion = safeDiagnosticToken(event.appVersion, "unknown", 32);
    const errorName = safeDiagnosticToken(event.errorName, "Error", 64);
    const errorCode = safeDiagnosticToken(event.errorCode, "", 64);
    const message = sanitizeDiagnosticText(event.message, 220);

    const record = {
      uid,
      eventId: id,
      eventType,
      severity: "error",
      errorName,
      errorCode,
      message,
      appVersion,
      platform,
      language,
      online: event.online === true,
      occurredAt,
      receivedAt: new Date(now).toISOString()
    };
    await upsertFirestoreDocument(env, token, diagnosticsCollection(env, "diagnosticEvents"), uid + "_" + id, record);
    saved.push({ id });
  }

  const pruned = await pruneDiagnosticEvents(env, token, uid);
  await upsertFirestoreDocument(env, token, diagnosticsCollection(env, "diagnosticUsers"), uid, {
    uid,
    lastEventAt: new Date(now).toISOString(),
    lastAppVersion: safeDiagnosticToken(events[events.length - 1]?.appVersion, "unknown", 32),
    lastPlatform: ["android", "ios", "web"].includes(events[events.length - 1]?.platform)
      ? events[events.length - 1].platform : "unknown",
    lastEventCount: saved.length,
    lastPrunedCount: pruned
  });
  return { accepted: saved.length, pruned, ids: saved.map(item => item.id) };
}

async function listDiagnosticEvents(env, token, uidFilter, requestedLimit) {
  const limit = Math.max(1, Math.min(Number(requestedLimit) || 50, DIAGNOSTICS_QUERY_LIMIT));
  const structuredQuery = {
    from: [{ collectionId: "diagnosticEvents" }],
    limit: uidFilter ? DIAGNOSTICS_RETENTION_PER_USER : limit
  };
  if (uidFilter) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(uidFilter)) throw new Error("invalid_uid");
    // Equality-only query uses Firestore's single-field index; sort this user's page in the Worker.
    structuredQuery.where = {
      fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uidFilter } }
    };
  } else {
    structuredQuery.orderBy = [{ field: { fieldPath: "occurredAt" }, direction: "DESCENDING" }];
  }
  const rows = await firestoreRequest(firestoreRoot(env) + ":runQuery", token, {
    method: "POST", body: JSON.stringify({ structuredQuery })
  });
  const events = rows.map(row => row.document).filter(Boolean).map(doc => decodeFields(doc.fields || {}));
  events.sort((a, b) => Date.parse(b.occurredAt || 0) - Date.parse(a.occurredAt || 0));
  const safeEvents = events.slice(0, limit).map(event => ({
    uid: event.uid || "",
    eventId: event.eventId || "",
    eventType: event.eventType || "window_error",
    severity: "error",
    errorName: event.errorName || "Error",
    errorCode: event.errorCode || "",
    message: sanitizeDiagnosticText(event.message, 220),
    appVersion: event.appVersion || "unknown",
    platform: event.platform || "unknown",
    language: event.language || "unknown",
    online: event.online === true,
    occurredAt: event.occurredAt || null,
    receivedAt: event.receivedAt || null
  }));
  await writeAudit(env, token, {
    adminUid: ADMIN_UID,
    action: "list_developer_diagnostics",
    targetUid: uidFilter || null,
    resultCount: safeEvents.length,
    limit
  });
  return { events: safeEvents, count: safeEvents.length };
}

async function decryptBackup(envelope, env) {
  if (!envelope || envelope.format !== "salarypro-vault-v1" || !envelope.recovery?.wrappedKey ||
      !envelope.dataIv || !envelope.ciphertext) throw new Error("invalid_encrypted_backup");
  const pem = env.VAULT_RECOVERY_PRIVATE_KEY;
  const key = await crypto.subtle.importKey("pkcs8", pemBytes(pem),
    { name: "RSA-OAEP", hash: "SHA-256" }, false, ["decrypt"]);
  const rawKey = await crypto.subtle.decrypt({ name: "RSA-OAEP" }, key, fromBase64(envelope.recovery.wrappedKey));
  if (rawKey.byteLength !== 32) throw new Error("invalid_data_key");
  const aesKey = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(envelope.dataIv), tagLength: 128 },
    aesKey, fromBase64(envelope.ciphertext));
  return JSON.parse(new TextDecoder().decode(plain));
}
async function readUser(env, token, uid) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new Error("invalid_uid");
  const doc = await firestoreRequest(`${firestoreRoot(env)}/users/${encodeURIComponent(uid)}`, token);
  const record = decodeFields(doc.fields);
  if (!hasVerifiedCloudConsent(record, uid)) throw new Error("consent_not_verified");
  const state = record.encryptedBackup ? await decryptBackup(record.encryptedBackup, env) : (record.state || null);
  await writeAudit(env, token, { adminUid: ADMIN_UID, targetUid: uid, action: "read_user_backup" });
  return { uid, email: record.email || null, state, encrypted: !!record.encryptedBackup, updatedAt: record.updatedAt || null };
}
export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "POST") return json({ error: "method_not_allowed" }, 405, cors);
    try {
      // Read-only configuration check exposed only on the named diagnostics branch preview.
      // Never expose secret values and never make this route available on production hosts.
      if (request.method === "GET" && url.pathname === "/__preview/status" &&
          url.hostname === "feature-centralized-diagnostics-v1-refresh-salarypro-admin-api.sahaninduwara28.workers.dev") {
        return json({
          previewOnly: true,
          firebaseProjectConfigured: !!env.FIREBASE_PROJECT_ID,
          serviceAccountConfigured: !!env.FIREBASE_SERVICE_ACCOUNT_JSON,
          adminOriginsConfigured: !!env.ADMIN_ALLOWED_ORIGINS
        }, 200, cors);
      }
      if (request.method === "GET" && url.pathname === "/__preview/firestore-check" &&
          url.hostname === "feature-centralized-diagnostics-v1-refresh-salarypro-admin-api.sahaninduwara28.workers.dev") {
        const token = await serviceAccessToken(env);
        await firestoreRequest(`${firestoreRoot(env)}/${diagnosticsCollection(env, "diagnosticEvents")}?pageSize=1`, token);
        return json({ previewOnly: true, serviceAccountConfigured: true, firestoreReadOk: true }, 200, cors);
      }
      if (request.method === "GET" && url.pathname === "/__preview/test-event-check" &&
          url.hostname === "feature-centralized-diagnostics-v1-refresh-salarypro-admin-api.sahaninduwara28.workers.dev") {
        const token = await serviceAccessToken(env);
        const rows = await firestoreRequest(`${firestoreRoot(env)}:runQuery`, token, {
          method: "POST",
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: diagnosticsCollection(env, "diagnosticEvents") }],
              where: { fieldFilter: { field: { fieldPath: "errorCode" }, op: "EQUAL", value: { stringValue: "PREVIEW_SMOKE_TEST" } } },
              limit: 1
            }
          })
        });
        const found = Array.isArray(rows) && rows.some(row => !!row.document);
        return json({ previewOnly: true, testEventStored: found }, 200, cors);
      }
      if (request.method === "POST" && ["/diagnostics/consent", "/diagnostics/events"].includes(url.pathname)) {
        const uid = await authenticateUser(request, env);
        const token = await serviceAccessToken(env);
        const rawBody = await request.text();
        if (rawBody.length > 32000) throw new Error("invalid_diagnostics_batch");
        const body = JSON.parse(rawBody || "{}");
        if (url.pathname === "/diagnostics/consent") {
          return json(await setDiagnosticConsent(env, token, uid, body.accepted), 200, cors);
        }
        return json(await uploadDiagnosticEvents(env, token, uid, body), 200, cors);
      }

      // Preview diagnostics must never expose production salary/attendance backup reads.
      if (env.DIAGNOSTICS_COLLECTION_PREFIX && ["/admin/users", "/admin/user"].includes(url.pathname)) {
        return json({ error: "not_available_in_preview" }, 404, cors);
      }
      await authenticateAdmin(request, env);
      const token = await serviceAccessToken(env);
      if (url.pathname === "/admin/diagnostics" && request.method === "GET") {
        const uid = url.searchParams.get("uid") || "";
        const limit = url.searchParams.get("limit") || "50";
        return json(await listDiagnosticEvents(env, token, uid, limit), 200, cors);
      }
      if (url.pathname === "/admin/users" && request.method === "GET") {
        const cursor = url.searchParams.get("cursor") || "";
        if (cursor.length > 128) return json({ error: "invalid_cursor" }, 400, cors);
        return json(await listConsentUsers(env, token, cursor), 200, cors);
      }
      if (url.pathname === "/admin/user" && request.method === "POST") {
        const body = await request.json();
        return json(await readUser(env, token, String(body.uid || "")), 200, cors);
      }
      return json({ error: "not_found" }, 404, cors);
    } catch (error) {
      const message = error.message || "internal_error";
      const status = message === "unauthenticated" ? 401 :
        (message === "auth_verification_unavailable" ? 503 :
        (message === "forbidden" || message === "consent_not_verified" || message === "diagnostics_consent_required" ? 403 :
        (message === "invalid_uid" || message === "invalid_consent" || message === "invalid_diagnostics_batch" || message === "invalid_diagnostic_event" || message === "invalid_diagnostic_event_id" || message === "invalid_encrypted_backup" ? 400 : 500)));
      return json({ error: status === 500 ? "internal_error" : message }, status, cors);
    }
  }
};
