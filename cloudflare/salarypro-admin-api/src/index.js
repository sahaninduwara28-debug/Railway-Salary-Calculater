var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.js
var ADMIN_UID = "1X8eXTwV5Aa1JX8EzgOYdbF7Gpr2";
var CONSENT_VERSION = "salarypro-cloud-consent-v1";
var FIRESTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}
__name(json, "json");
function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  // Capacitor Android uses https://localhost for the isolated Admin WebView.
  // The Admin UID check still protects every API route; do not use a wildcard origin.
  const allowed = new Set(
    (env.ADMIN_ALLOWED_ORIGINS || "").split(",").map((x) => x.trim()).filter(Boolean)
  );
  allowed.add("https://localhost");
  if (!origin || !allowed.has(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type",
    "vary": "Origin"
  };
}
__name(corsHeaders, "corsHeaders");
function b64url(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
__name(b64url, "b64url");
function fromB64(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
}
__name(fromB64, "fromB64");
function fromBase64(value) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}
__name(fromBase64, "fromBase64");
function pemBytes(pem) {
  return fromBase64(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, ""));
}
__name(pemBytes, "pemBytes");
var FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
var firebaseJwksCache = null;
var firebaseJwksExpiresAt = 0;
function decodeJwtPart(value) {
  try {
    return JSON.parse(new TextDecoder().decode(fromB64(value)));
  } catch {
    throw new Error("unauthenticated");
  }
}
__name(decodeJwtPart, "decodeJwtPart");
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
  firebaseJwksExpiresAt = Date.now() + Math.max(60, Math.min(maxAge, 3600)) * 1e3;
  return firebaseJwksCache;
}
__name(getFirebaseJwks, "getFirebaseJwks");
async function verifyFirebaseIdToken(idToken, projectId) {
  const parts = idToken.split(".");
  if (parts.length !== 3 || parts.some((part) => !part)) throw new Error("unauthenticated");
  const header = decodeJwtPart(parts[0]);
  const claims = decodeJwtPart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    throw new Error("unauthenticated");
  }
  const now = Math.floor(Date.now() / 1e3);
  if (claims.aud !== projectId || claims.iss !== "https://securetoken.google.com/" + projectId || typeof claims.sub !== "string" || !claims.sub || !Number.isFinite(claims.exp) || claims.exp <= now || !Number.isFinite(claims.iat) || claims.iat > now + 60 || !Number.isFinite(claims.auth_time) || claims.auth_time > now + 60) {
    throw new Error("unauthenticated");
  }
  let keys = await getFirebaseJwks();
  let jwk = keys.find((key) => key.kid === header.kid && key.kty === "RSA" && key.alg === "RS256");
  if (!jwk) {
    keys = await getFirebaseJwks(true);
    jwk = keys.find((key) => key.kid === header.kid && key.kty === "RSA" && key.alg === "RS256");
  }
  if (!jwk) throw new Error("unauthenticated");
  try {
    const publicKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      fromB64(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1])
    );
    if (!valid) throw new Error("unauthenticated");
  } catch (error) {
    if (error?.message === "unauthenticated") throw error;
    throw new Error("unauthenticated");
  }
  return claims.sub;
}
__name(verifyFirebaseIdToken, "verifyFirebaseIdToken");
async function authenticateAdmin(request, env) {
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw new Error("unauthenticated");
  const uid = await verifyFirebaseIdToken(match[1], env.FIREBASE_PROJECT_ID);
  if (uid !== ADMIN_UID) throw new Error("forbidden");
  return uid;
}
__name(authenticateAdmin, "authenticateAdmin");
async function serviceAccessToken(env, scopes = FIRESTORE_SCOPE, secretName = "FIREBASE_SERVICE_ACCOUNT_JSON") {
  if (typeof env[secretName] !== "string" || !env[secretName].trim()) {
    throw new Error("service_account_secret_missing");
  }
  let sa;
  try {
    sa = JSON.parse(env[secretName]);
  } catch {
    throw new Error("service_account_json_invalid");
  }
  if (!sa || sa.project_id !== env.FIREBASE_PROJECT_ID || !sa.client_email || !sa.private_key) {
    throw new Error("service_account_config_invalid");
  }
  const now = Math.floor(Date.now() / 1e3);
  const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({
    iss: sa.client_email,
    sub: sa.client_email,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
    scope: scopes
  }))}`;
  let key;
  try {
    key = await crypto.subtle.importKey(
      "pkcs8",
      pemBytes(sa.private_key),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"]
    );
  } catch {
    throw new Error("service_account_private_key_invalid");
  }
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const assertion = `${unsigned}.${b64url(signature)}`;
  let tokenResponse;
  try {
    tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
    });
  } catch {
    throw new Error("service_account_oauth_unavailable");
  }
  let tokenData = {};
  try {
    tokenData = await tokenResponse.json();
  } catch {
  }
  if (!tokenResponse.ok || !tokenData.access_token) {
    throw new Error(`service_account_oauth_http_${tokenResponse.status}`);
  }
  return tokenData.access_token;
}
__name(serviceAccessToken, "serviceAccessToken");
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
__name(decodeValue, "decodeValue");
function decodeFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]));
}
__name(decodeFields, "decodeFields");
function encodeValue(value) {
  if (value === null || value === void 0) return { nullValue: "NULL_VALUE" };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeValue(v)])) } };
}
__name(encodeValue, "encodeValue");
function encodeFields(fields) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, encodeValue(value)]));
}
__name(encodeFields, "encodeFields");
function hasVerifiedCloudConsent(record, uid) {
  const c = record?.privacyConsent || {};
  return c.accepted === true && c.version === CONSENT_VERSION && c.userUid === uid && typeof c.acceptedAt === "string" && c.acceptedAt.length > 0;
}
__name(hasVerifiedCloudConsent, "hasVerifiedCloudConsent");
function firestoreRoot(env) {
  return `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
}
__name(firestoreRoot, "firestoreRoot");
async function firestoreRequest(path, token, init = {}) {
  const response = await fetch(path, { ...init, headers: {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
    ...init.headers || {}
  } });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`firestore_${response.status}:${body.slice(0, 300)}`);
  }
  if (response.status === 204) return null;
  return response.json();
}
__name(firestoreRequest, "firestoreRequest");
async function writeAudit(env, token, fields) {
  const name = `${firestoreRoot(env)}/adminVaultAudit`;
  await firestoreRequest(`${name}?documentId=${crypto.randomUUID()}`, token, {
    method: "POST",
    body: JSON.stringify({ fields: encodeFields({ ...fields, createdAt: (/* @__PURE__ */ new Date()).toISOString() }) })
  });
}
__name(writeAudit, "writeAudit");
async function listConsentUsers(env, token, cursor) {
  const structuredQuery = {
    from: [{ collectionId: "users" }],
    where: { fieldFilter: { field: { fieldPath: "privacyConsent.accepted" }, op: "EQUAL", value: { booleanValue: true } } },
    orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
    limit: 100
  };
  if (cursor) structuredQuery.startAt = { values: [{ referenceValue: `${firestoreRoot(env)}/users/${cursor}` }], before: false };
  let rows;
  try {
    rows = await firestoreRequest(`${firestoreRoot(env)}:runQuery`, token, {
      method: "POST",
      body: JSON.stringify({ structuredQuery })
    });
  } catch (error) {
    const match = /^firestore_(\d{3}):/.exec(String(error?.message || ""));
    throw new Error(`users_query_failed_${match?.[1] || "unknown"}`);
  }
  const docs = rows.map((row) => row.document).filter(Boolean);
  const users = [];
  for (const doc of docs) {
    const uid = doc.name.split("/").pop();
    const record = decodeFields(doc.fields);
    if (!hasVerifiedCloudConsent(record, uid)) continue;
    const state = record.state && typeof record.state === "object" ? record.state : null;
    const profile = state?.profile && typeof state.profile === "object" ? state.profile : {};
    const summaryState = state ? {
      profile: profile,
      settings: state.settings || {},
      entries: state.entries ?? state.records ?? state.attendanceEntries ?? state.attendance?.entries ?? state.calendar?.entries ?? [],
      history: state.history ?? state.salaryHistory ?? state.salarySnapshots ?? [],
      paysheets: state.paysheets ?? state.payslips ?? state.salarySlips ?? []
    } : null;
    users.push({
      __uid: uid,
      email: profile.email || record.email || null,
      displayName: profile.name || profile.fullName || profile.displayName || null,
      employeeId: profile.employeeId || null,
      updatedAt: record.updatedAt || record.lastUpdated || record.lastSync || record.syncedAt || null,
      privacyConsent: record.privacyConsent,
      encryptedBackup: !!record.encryptedBackup,
      backupAvailable: !!record.encryptedBackup || !!record.state,
      state: summaryState
    });
  }
  const nextCursor = docs.length === 100 ? docs[docs.length - 1].name.split("/").pop() : null;
  try {
    await writeAudit(env, token, {
      adminUid: ADMIN_UID,
      action: "list_consent_verified_users",
      resultCount: users.length,
      pageSize: 100,
      hasNextPage: !!nextCursor
    });
  } catch (error) {
    const match = /^firestore_(\d{3}):/.exec(String(error?.message || ""));
    throw new Error(`audit_write_failed_${match?.[1] || "unknown"}`);
  }
  return { users, nextCursor };
}
__name(listConsentUsers, "listConsentUsers");
async function decryptBackup(envelope, env) {
  if (!envelope || envelope.format !== "salarypro-vault-v1" || !envelope.recovery?.wrappedKey || !envelope.dataIv || !envelope.ciphertext) throw new Error("invalid_encrypted_backup");
  const pem = env.VAULT_RECOVERY_PRIVATE_KEY;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemBytes(pem),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["decrypt"]
  );
  const rawKey = await crypto.subtle.decrypt({ name: "RSA-OAEP" }, key, fromBase64(envelope.recovery.wrappedKey));
  if (rawKey.byteLength !== 32) throw new Error("invalid_data_key");
  const aesKey = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(envelope.dataIv), tagLength: 128 },
    aesKey,
    fromBase64(envelope.ciphertext)
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
__name(decryptBackup, "decryptBackup");
async function readUser(env, token, uid) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new Error("invalid_uid");
  const doc = await firestoreRequest(firestoreRoot(env) + "/users/" + encodeURIComponent(uid), token);
  const record = decodeFields(doc.fields);
  if (!hasVerifiedCloudConsent(record, uid)) throw new Error("consent_not_verified");
  const state = record.encryptedBackup ? await decryptBackup(record.encryptedBackup, env) : record.state || null;
  await writeAudit(env, token, { adminUid: ADMIN_UID, targetUid: uid, action: "read_user_backup" });
  return { uid, email: record.email || null, state, encrypted: !!record.encryptedBackup, updatedAt: record.updatedAt || null };
}
__name(readUser, "readUser");
async function readUserSummary(env, token, uid) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new Error("invalid_uid");
  const doc = await firestoreRequest(firestoreRoot(env) + "/users/" + encodeURIComponent(uid), token);
  const record = decodeFields(doc.fields);
  if (!hasVerifiedCloudConsent(record, uid)) throw new Error("consent_not_verified");
  const backup = record.encryptedBackup ? await decryptBackup(record.encryptedBackup, env) : record.state || {};
  const root = backup && typeof backup === "object" ? backup : {};
  const asObject = /* @__PURE__ */ __name((value) => value && typeof value === "object" && !Array.isArray(value) ? value : {}, "asObject");
  const candidates = [root, asObject(root.state), asObject(root.appState), asObject(root.payload), asObject(root.data?.state)];
  const relevantKeys = ["entries", "records", "attendanceEntries", "attendanceRecords", "calendarEntries", "history", "salaryHistory", "salarySnapshots", "paysheets", "payslips", "salarySlips", "profile", "settings"];
  const state = candidates.find((value) => relevantKeys.some((key) => value[key] !== void 0)) || root;
  const profile = asObject(state.profile || root.profile || root.state?.profile || root.appState?.profile || root.payload?.profile);
  const displayName = profile.name || profile.fullName || profile.displayName || null;
  const employeeId = profile.employeeId || null;
  const asArray = /* @__PURE__ */ __name((value) => Array.isArray(value) ? value : value && typeof value === "object" ? Object.values(value) : [], "asArray");
  const directEntries = state.entries ?? state.records ?? state.attendanceEntries ?? state.attendanceRecords ?? state.calendarEntries;
  const attendance = state.attendance ?? state.calendar;
  const entries = asArray(directEntries !== void 0 ? directEntries : attendance?.entries ?? attendance?.records ?? attendance);
  const history = asArray(state.history ?? state.salaryHistory ?? state.salarySnapshots);
  const payslips = asArray(state.paysheets ?? state.payslips ?? state.salarySlips);
  const otHours = entries.filter((entry) => entry && entry.type === "ot").reduce((sum, entry) => {
    const hours = Number(entry.hours);
    return sum + (Number.isFinite(hours) ? hours : 0);
  }, 0);
  await writeAudit(env, token, { adminUid: ADMIN_UID, targetUid: uid, action: "read_user_dashboard_summary" });
  return {
    uid,
    displayName,
    employeeId,
    attendanceCount: entries.length,
    otHours,
    salaryHistoryCount: history.length,
    payslipCount: payslips.length
  };
}
__name(readUserSummary, "readUserSummary");

var FIREBASE_MESSAGING_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
var SALARY_STATUS_FCM_TOPIC = "salary-pro-salary-status";
var SALARY_STATUS_FCM_CHANNEL = "salary_pro_salary_status_v1";
var SALARY_STATUS_LABELS = {
  preparing: "Payroll preparation reported. | වැටුප් සකස් කිරීම සිදුවන බව වාර්තා වේ.",
  sent_to_bank: "Payment instructions sent to the bank (reported). | ගෙවීම් උපදෙස් බැංකුවට යොමු කළ බව වාර්තා වේ.",
  bank_processing: "Bank processing reported. | බැංකු සැකසීම සිදුවෙමින් පවතින බව වාර්තා වේ.",
  completed: "Payment process marked complete; check your bank account. | ගෙවීම් ක්‍රියාවලිය අවසන් බව දන්වා ඇත; ඔබගේ බැංකු ගිණුම පරීක්ෂා කරන්න.",
  delayed: "Salary payment delay reported. | වැටුප් ගෙවීම ප්‍රමාද බව වාර්තා වේ."
};
var SALARY_MONTHS_SI = [
  "ජනවාරි", "පෙබරවාරි", "මාර්තු", "අප්‍රේල්", "මැයි", "ජූනි",
  "ජූලි", "අගෝස්තු", "සැප්තැම්බර්", "ඔක්තෝබර්", "නොවැම්බර්", "දෙසැම්බර්"
];
function isValidSalaryMonth(monthKey) {
  return typeof monthKey === "string" && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(monthKey);
}
async function getSalaryAdminStatus(env, token, monthKey) {
  if (!isValidSalaryMonth(monthKey)) throw new Error("invalid_month_key");
  try {
    const document = await firestoreRequest(firestoreRoot(env) + "/salaryLiveAdminStatus/" + encodeURIComponent(monthKey), token);
    const data = decodeFields(document.fields || {});
    return { exists: true, monthKey, status: data.status || null, note: data.note || "", updatedBy: data.updatedBy || null, updatedAt: data.updatedAt || null, schemaVersion: data.schemaVersion || 1 };
  } catch (error) {
    if (String(error?.message || "").startsWith("firestore_404:")) return { exists: false, monthKey, status: null, note: "", updatedAt: null };
    throw error;
  }
}
async function putSalaryAdminStatus(env, token, monthKey, status, note, adminUid) {
  if (!isValidSalaryMonth(monthKey)) throw new Error("invalid_month_key");
  if (!Object.prototype.hasOwnProperty.call(SALARY_STATUS_LABELS, status)) throw new Error("invalid_salary_status");
  const query = new URLSearchParams();
  for (const key of ["monthKey", "status", "note", "updatedBy", "updatedAt", "schemaVersion"]) query.append("updateMask.fieldPaths", key);
  const savedNote = String(note || "").slice(0, 240);
  const fields = {
    ...encodeFields({ monthKey, status, note: savedNote, updatedBy: adminUid, schemaVersion: 1 }),
    updatedAt: { timestampValue: new Date().toISOString() }
  };
  await firestoreRequest(firestoreRoot(env) + "/salaryLiveAdminStatus/" + encodeURIComponent(monthKey) + "?" + query.toString(), token, {
    method: "PATCH",
    body: JSON.stringify({ fields })
  });
  return { exists: true, monthKey, status, note: savedNote, updatedBy: adminUid, updatedAt: new Date().toISOString(), schemaVersion: 1 };
}


async function sendSalaryStatusFcm(env, monthKey, status, validateOnly = false) {
  try {
    const scopes = FIRESTORE_SCOPE + " " + FIREBASE_MESSAGING_SCOPE;
    const token = await serviceAccessToken(env, scopes, "FIREBASE_FCM_SERVICE_ACCOUNT_JSON");
    const monthDate = new Date(monthKey + "-01T00:00:00Z");
    const yearLabel = monthKey.slice(0, 4);
    const monthNumber = Number(monthKey.slice(5, 7));
    const englishMonth = new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(monthDate);
    const sinhalaMonth = SALARY_MONTHS_SI[monthNumber - 1];
    const monthLabel = englishMonth + " " + yearLabel + " / " + yearLabel + " " + sinhalaMonth;
    const response = await fetch(
      "https://fcm.googleapis.com/v1/projects/" + encodeURIComponent(env.FIREBASE_PROJECT_ID) + "/messages:send",
      {
        method: "POST",
        headers: { authorization: "Bearer " + token, "content-type": "application/json" },
        body: JSON.stringify({
          ...(validateOnly ? { validate_only: true } : {}),
          message: {
            topic: SALARY_STATUS_FCM_TOPIC,
            notification: {
              title: "Railway Salary Update | දුම්රිය වැටුප් යාවත්කාලීන කිරීම",
              body: monthLabel + ": " + SALARY_STATUS_LABELS[status]
            },
            data: { type: "salary_status", monthKey, status },
            android: {
              priority: "HIGH",
              notification: {
                channelId: SALARY_STATUS_FCM_CHANNEL,
                sound: "default",
                tag: "salary-status-" + monthKey
              }
            }
          }
        })
      }
    );
    if (!response.ok) {
      const providerBody = await response.json().catch(() => ({}));
      const providerStatus = String(providerBody?.error?.status || "");
      return {
        sent: false,
        errorCode: response.status === 403 ? "fcm_permission_denied" :
          response.status === 404 ? "fcm_api_or_project_unavailable" : "fcm_http_" + response.status,
        providerStatus: providerStatus.slice(0, 64)
      };
    }
    const result = await response.json().catch(() => ({}));
    return { sent: true, validateOnly: validateOnly, messageId: typeof result.name === "string" ? result.name : null };
  } catch (error) {
    const message = String(error?.message || "fcm_send_failed");
    const oauth = /^service_account_oauth_http_(\d{3})$/.exec(message);
    return {
      sent: false,
      errorCode: oauth ? "service_account_oauth_http_" + oauth[1] :
        message === "service_account_secret_missing" ? "fcm_service_account_secret_missing" :
        ["service_account_json_invalid", "service_account_config_invalid", "service_account_private_key_invalid"].includes(message)
          ? message : "fcm_send_unavailable"
    };
  }
}


async function validateSalaryStatusFcm(env) {
  const monthKey = new Date().toISOString().slice(0, 7);
  const result = await sendSalaryStatusFcm(env, monthKey, "preparing", true);
  return {
    valid: result.sent === true,
    validateOnly: true,
    notificationSent: false,
    errorCode: result.errorCode || null,
    providerStatus: result.providerStatus || null,
    topic: SALARY_STATUS_FCM_TOPIC
  };
}
async function readSallyAiAnalytics(env, token, days = 30) {
  const boundedDays = Math.max(1, Math.min(30, Number(days) || 30));
  const since = new Date(Date.now() - boundedDays * 86400000).toISOString();
  const structuredQuery = {
    from: [{ collectionId: "daily", allDescendants: true }],
    where: {
      fieldFilter: {
        field: { fieldPath: "updatedAt" },
        op: "GREATER_THAN_OR_EQUAL",
        value: { timestampValue: since }
      }
    },
    limit: 5000
  };
  const rows = await firestoreRequest(firestoreRoot(env) + ":runQuery", token, {
    method: "POST",
    body: JSON.stringify({ structuredQuery })
  });
  const documents = rows.map((row) => row.document).filter(Boolean);
  const activeUsers = new Set();
  const daily = new Map();
  let totalRequests = 0, successCount = 0, errorCount = 0, totalLatencyMs = 0;
  for (const document of documents) {
    const data = decodeFields(document.fields || {});
    const requests = Math.max(0, Number(data.totalRequests || 0));
    const successes = Math.max(0, Number(data.successCount || 0));
    const errors = Math.max(0, Number(data.errorCount || 0));
    const latency = Math.max(0, Number(data.totalLatencyMs || 0));
    const dayKey = String(data.dayKey || document.name.split("/").pop());
    totalRequests += requests;
    successCount += successes;
    errorCount += errors;
    totalLatencyMs += latency;
    if (requests > 0) {
      const parts = document.name.split("/");
      const userIndex = parts.indexOf("users");
      if (userIndex >= 0 && parts[userIndex + 1]) activeUsers.add(parts[userIndex + 1]);
    }
    daily.set(dayKey, (daily.get(dayKey) || 0) + requests);
  }
  await writeAudit(env, token, {
    adminUid: ADMIN_UID,
    action: "read_sally_ai_aggregate_analytics",
    days: boundedDays,
    documentCount: documents.length,
    createdAt: new Date().toISOString()
  });
  return {
    totalRequests,
    successCount,
    errorCount,
    activeUsers: activeUsers.size,
    averageResponseMs: successCount ? Math.round(totalLatencyMs / successCount) : null,
    daily: Array.from(daily.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([dayKey, requests]) => ({ dayKey, requests }))
  };
}

var index_default = {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "POST") return json({ error: "method_not_allowed" }, 405, cors);
    try {
      await authenticateAdmin(request, env);
      const token = await serviceAccessToken(env);
      if (url.pathname === "/admin/users" && request.method === "GET") {
        const cursor = url.searchParams.get("cursor") || "";
        if (cursor.length > 128) return json({ error: "invalid_cursor" }, 400, cors);
        return json(await listConsentUsers(env, token, cursor), 200, cors);
      }
      if (url.pathname === "/admin/user" && request.method === "POST") {
        const body = await request.json();
        return json(await readUser(env, token, String(body.uid || "")), 200, cors);
      }
      if (url.pathname === "/admin/user-summary" && request.method === "POST") {
        const body = await request.json();
        return json(await readUserSummary(env, token, String(body.uid || "")), 200, cors);
      }
      if (url.pathname === "/admin/fcm-diagnostics" && request.method === "POST") {
        const result = await validateSalaryStatusFcm(env);
        try {
          await writeAudit(env, token, {
            adminUid: ADMIN_UID,
            action: "validate_salary_status_fcm_configuration",
            fcmTopic: SALARY_STATUS_FCM_TOPIC,
            permissionValid: result.valid,
            validateOnly: true,
            createdAt: new Date().toISOString()
          });
        } catch (auditError) {
          console.error("[salarypro-admin-worker] fcm_diagnostics_audit_failed", {
            diagnosticCode: String(auditError?.message || "audit_write_failed").slice(0, 80)
          });
        }
        return json(result, result.valid ? 200 : 403, cors);
      }
      if (url.pathname === "/admin/ai-analytics" && request.method === "GET") {
        const days = Number(url.searchParams.get("days") || "30");
        return json(await readSallyAiAnalytics(env, token, days), 200, cors);
      }
      if (url.pathname === "/admin/salary-status" && request.method === "GET") {
        const monthKey = url.searchParams.get("monthKey") || "";
        return json(await getSalaryAdminStatus(env, token, monthKey), 200, cors);
      }
      if (url.pathname === "/admin/salary-status" && request.method === "POST") {
        const body = await request.json();
        const monthKey = String(body.monthKey || "");
        const status = String(body.status || "");
        const note = String(body.note || "").slice(0, 240);
        const saved = await putSalaryAdminStatus(env, token, monthKey, status, note, ADMIN_UID);
        const notification = await sendSalaryStatusFcm(env, monthKey, status);
        let auditRecorded = true;
        try {
          await writeAudit(env, token, {
            adminUid: ADMIN_UID,
            action: "publish_salary_status_and_send_fcm",
            monthKey,
            status,
            fcmTopic: SALARY_STATUS_FCM_TOPIC,
            notificationSent: notification.sent,
            notificationError: notification.errorCode || null,
            createdAt: new Date().toISOString()
          });
        } catch (auditError) {
          auditRecorded = false;
          console.error("[salarypro-admin-worker] salary_status_audit_failed", {
            diagnosticCode: String(auditError?.message || "audit_write_failed").slice(0, 80)
          });
        }
        return json({
          statusPublished: true,
          monthKey: saved.monthKey,
          status: saved.status,
          updatedAt: saved.updatedAt,
          notificationSent: notification.sent,
          notificationTopic: SALARY_STATUS_FCM_TOPIC,
          notificationError: notification.errorCode || null,
          auditRecorded
        }, 200, cors);
      }
      return json({ error: "not_found" }, 404, cors);
    } catch (error) {
      const message = String(error?.message || "internal_error");
      const status = message === "unauthenticated" ? 401 : message === "auth_verification_unavailable" ? 503 : message === "forbidden" || message === "consent_not_verified" ? 403 : message === "invalid_uid" || message === "invalid_encrypted_backup" || message === "invalid_month_key" || message === "invalid_salary_status" ? 400 : 500;
      const safeDiagnosticCodes = [
        "service_account_json_invalid",
        "service_account_config_invalid",
        "service_account_private_key_invalid",
        "service_account_oauth_unavailable",
        /^service_account_oauth_http_\d{3}$/,
        /^users_query_failed_(?:\d{3}|unknown)$/,
        /^audit_write_failed_(?:\d{3}|unknown)$/
      ];
      const diagnosticCode = safeDiagnosticCodes.some(
        (code) => code instanceof RegExp ? code.test(message) : code === message
      ) ? message : status === 500 ? "worker_runtime_error" : message;
      if (status >= 500) {
        console.error("[salarypro-admin-worker] request_failed", {
          route: url.pathname,
          method: request.method,
          diagnosticCode
        });
      }
      return json({ error: status === 500 ? diagnosticCode : message }, status, cors);
    }
  }
};
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
