/* Salary Pro V3.5 · local-first, opt-in remote diagnostics */
(() => {
  "use strict";

  const WORKER = "https://feature-centralized-diagnostics-v1-refresh-salarypro-admin-api.sahaninduwara28.workers.dev";
  const QUEUE_KEY = "salaryProPreviewDiagnosticEventsV1";
  const CONSENT_VERSION = "salarypro-diagnostics-consent-v1";
  const MAX_LOCAL = 300;
  const BATCH_SIZE = 20;
  const APP_VERSION = "3.5.0";

  let auth = null;
  let authListenerFor = null;
  let busy = false;
  let statusMessage = "Remote diagnostics sharing is off.";

  const $ = id => document.getElementById(id);
  const uidPrefKey = uid => "salaryProPreviewDiagnosticsSharing:" + uid;
  const revokeKey = uid => "salaryProPreviewDiagnosticsPendingRevoke:" + uid;

  function readQueue() {
    try {
      const value = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]");
      return Array.isArray(value) ? value.filter(x => x && typeof x === "object").slice(-MAX_LOCAL) : [];
    } catch (_) {
      return [];
    }
  }

  function writeQueue(queue) {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_LOCAL)));
      return true;
    } catch (_) {
      setStatus("Local diagnostics storage is full. Export or clear older error events.");
      return false;
    }
  }

  function sanitizeText(value, max = 220) {
    let text = String(value ?? "");
    text = text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]");
    text = text.replace(/\b\d{9}[VX]\b|\b\d{12}\b/gi, "[redacted-id]");
    text = text.replace(/\b(?:Rs\.?|LKR)\s?\d[\d,]*(?:\.\d{1,2})?/gi, "[redacted-amount]");
    text = text.replace(/(?:\+?94)?[\s().-]*\d[\d\s().-]{7,}\d/g, "[redacted-number]");
    text = text.replace(/\b(password|passwd|token|authorization|api[-_]?key|secret|cookie)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]");
    text = text.replace(/https?:\/\/[^\s"'<>]+/gi, "[redacted-url]");
    text = text.replace(/\b\d{4,}\b/g, "[number]");
    text = text.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
    return text.slice(0, max);
  }

  function shortToken(value, fallback = "") {
    const text = String(value || "");
    return /^[A-Za-z0-9_.:-]{1,64}$/.test(text) ? text.slice(0, 64) : fallback;
  }

  function platform() {
    try {
      const p = window.Capacitor?.getPlatform?.();
      if (p === "android" || p === "ios") return p;
    } catch (_) {}
    return "web";
  }

  function language() {
    const candidate = document.documentElement.lang || localStorage.getItem("salaryProLang") || "unknown";
    return /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/i.test(candidate) ? candidate.slice(0, 16) : "unknown";
  }

  function addLocalEvent(eventType, errorName, message, errorCode = "") {
    const queue = readQueue();
    const now = new Date().toISOString();
    const id = "err_" + (window.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2, 14)));
    queue.push({
      id: id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80),
      localOwnerUid: currentUser()?.uid || null,
      eventType: ["window_error", "unhandled_rejection", "manual_error"].includes(eventType) ? eventType : "window_error",
      errorName: shortToken(errorName, "Error"),
      errorCode: shortToken(errorCode, ""),
      message: sanitizeText(message),
      appVersion: APP_VERSION,
      platform: platform(),
      language: language(),
      online: navigator.onLine === true,
      occurredAt: now
    });
    writeQueue(queue);
    updateUI();
    if (isSharingEnabled() && navigator.onLine) uploadNow();
  }

  function currentUser() {
    return auth?.currentUser || window._fbAuth?.currentUser || null;
  }

  function isSharingEnabled(uid = currentUser()?.uid) {
    if (!uid) return false;
    try { return localStorage.getItem(uidPrefKey(uid)) === "1"; } catch (_) { return false; }
  }

  function setStatus(message) {
    statusMessage = String(message || "");
    const el = $("diagnosticsSharingStatus");
    if (el) el.textContent = statusMessage;
  }

  function updateUI() {
    const uid = currentUser()?.uid || "";
    const toggle = $("diagnosticsShareToggle");
    if (toggle) {
      toggle.checked = !!uid && isSharingEnabled(uid);
      toggle.disabled = !uid;
    }
    const count = $("diagnosticsLocalCount");
    if (count) count.textContent = readQueue().length + " local error events · up to " + MAX_LOCAL + " kept on this device";
    if (!uid && toggle) setStatus("Sign in to your Salary Pro account to enable optional remote diagnostics. Local errors remain on this device.");
    else if (uid && isSharingEnabled(uid) && !busy) setStatus(statusMessage || "Remote diagnostics sharing is enabled for this account.");
    else if (uid && !isSharingEnabled(uid)) setStatus("Remote sharing is off for this account. Local error collection remains on this device.");
  }

  async function api(path, body) {
    const user = currentUser();
    if (!user) throw new Error("Sign in to Salary Pro first.");
    const token = await user.getIdToken();
    const response = await fetch(WORKER + path, {
      method: "POST",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    let result = {};
    try { result = await response.json(); } catch (_) {}
    if (!response.ok) throw new Error(result.error || ("HTTP " + response.status));
    return result;
  }

  async function setSharing(enabled) {
    const user = currentUser();
    if (!user) {
      setStatus("Sign in to Salary Pro before changing diagnostics sharing.");
      updateUI();
      return false;
    }
    const uid = user.uid;
    if (enabled) {
      const accepted = confirm(
        "Share sanitized error diagnostics with the Salary Pro developer?\n\n" +
        "The report is linked to your account UID and includes error type, a short redacted message, app version, platform, language and time.\n\n" +
        "It does NOT include salary, attendance, leave, OT, paysheets, profile details, NIC, phone, passwords, tokens or stack traces. This is separate from Cloud Sync and can be turned off later."
      );
      if (!accepted) { updateUI(); return false; }
      try {
        await api("/diagnostics/consent", { accepted: true });
        localStorage.removeItem(revokeKey(uid));
        localStorage.setItem(uidPrefKey(uid), "1");
        setStatus("Diagnostics sharing enabled. Sending only sanitized error events.");
        updateUI();
        await uploadNow();
        return true;
      } catch (error) {
        localStorage.removeItem(uidPrefKey(uid));
        setStatus("Could not enable diagnostics sharing: " + error.message);
        updateUI();
        return false;
      }
    }

    if (!confirm("Turn off remote diagnostics sharing for this account? New uploads will stop. Reports already received by the developer will not be deleted automatically.")) {
      updateUI();
      return false;
    }

    localStorage.removeItem(uidPrefKey(uid));
    localStorage.setItem(revokeKey(uid), "1");
    updateUI();
    try {
      await api("/diagnostics/consent", { accepted: false });
      localStorage.removeItem(revokeKey(uid));
      setStatus("Remote diagnostics sharing is off. Future uploads are blocked.");
    } catch (error) {
      setStatus("Sharing is off on this device. Server revocation will retry when this account is online: " + error.message);
    }
    updateUI();
    return true;
  }

  async function flushPendingRevoke() {
    const user = currentUser();
    if (!user) return;
    const uid = user.uid;
    if (localStorage.getItem(revokeKey(uid)) !== "1") return;
    try {
      await api("/diagnostics/consent", { accepted: false });
      localStorage.removeItem(revokeKey(uid));
      setStatus("Remote diagnostics revocation confirmed.");
    } catch (error) {
      setStatus("Remote sharing remains off on this device; server revocation is still pending.");
    }
  }

  async function uploadNow() {
    const user = currentUser();
    if (!user || !isSharingEnabled(user.uid) || !navigator.onLine || busy) return false;
    const queue = readQueue();
    const eligible = queue.filter(event => !event.localOwnerUid || event.localOwnerUid === user.uid);
    if (!eligible.length) {
      setStatus(queue.length ? "No pending errors for this signed-in account. Other local account events remain on this device." : "Diagnostics sharing is enabled. No pending error events.");
      updateUI();
      return true;
    }

    busy = true;
    setStatus("Uploading sanitized diagnostics…");
    try {
      await flushPendingRevoke();
      if (!isSharingEnabled(user.uid)) return false;
      const batch = eligible.slice(0, BATCH_SIZE).map(event => ({
        id: event.id,
        eventType: event.eventType,
        errorName: event.errorName,
        errorCode: event.errorCode,
        message: event.message,
        appVersion: event.appVersion,
        platform: event.platform,
        language: event.language,
        online: event.online,
        occurredAt: event.occurredAt
      }));
      const result = await api("/diagnostics/events", { events: batch });
      const ids = new Set((result.ids || []).map(item => item.id));
      const remaining = readQueue().filter(event => !ids.has(event.id));
      writeQueue(remaining);
      setStatus((result.accepted || 0) + " sanitized error events uploaded. " + remaining.length + " remain on this device.");
      return true;
    } catch (error) {
      setStatus("Diagnostics upload not completed: " + error.message + ". Events remain stored locally.");
      return false;
    } finally {
      busy = false;
      updateUI();
    }
  }

  function runPreviewSmokeTest() {
    const user = currentUser();
    if (!user) {
      setStatus("Sign in to your Salary Pro account before sending the preview test event.");
      updateUI();
      return false;
    }
    if (!isSharingEnabled(user.uid)) {
      setStatus("Enable optional remote diagnostics sharing first. A confirmation notice will explain the test upload.");
      updateUI();
      return false;
    }
    addLocalEvent(
      "manual_error",
      "PreviewSmokeTest",
      "Preview-only dummy diagnostic event. No salary, attendance or personal record data.",
      "PREVIEW_SMOKE_TEST"
    );
    setStatus("Preview test event created locally. Uploading to the isolated Preview Worker…");
    return true;
  }

  function exportLocal() {
    const data = JSON.stringify({
      schema: "salary-pro-local-diagnostics-v1",
      exportedAt: new Date().toISOString(),
      events: readQueue()
    }, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "salary-pro-local-diagnostics.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function clearLocal() {
    if (!confirm("Delete all diagnostic error events stored on this device? This does not delete reports already uploaded to the developer diagnostics store.")) return;
    writeQueue([]);
    setStatus("Local diagnostics cleared from this device.");
    updateUI();
  }

  function bindAuth() {
    const nextAuth = window._fbAuth;
    const authMod = window._authMod;
    if (!nextAuth || !authMod?.onAuthStateChanged || authListenerFor === nextAuth) return;
    auth = nextAuth;
    authListenerFor = nextAuth;
    authMod.onAuthStateChanged(auth, async () => {
      updateUI();
      if (currentUser()) {
        await flushPendingRevoke();
        if (isSharingEnabled()) await uploadNow();
      }
    });
  }

  window.addEventListener("error", event => {
    const error = event?.error;
    addLocalEvent("window_error", error?.name || "Error", event?.message || error?.message || "Unhandled application error", "WINDOW_ERROR");
  });

  window.addEventListener("unhandledrejection", event => {
    const reason = event?.reason;
    const message = reason instanceof Error ? reason.message : (typeof reason === "string" ? reason : "Unhandled promise rejection");
    addLocalEvent("unhandled_rejection", reason?.name || "UnhandledRejection", message, "UNHANDLED_REJECTION");
  });

  window.addEventListener("salarypro-firebase-ready", bindAuth);
  window.addEventListener("online", async () => { await flushPendingRevoke(); await uploadNow(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") uploadNow();
  });

  window.SalaryProDiagnosticsCloud = Object.freeze({
    setSharing,
    uploadNow,
    runPreviewSmokeTest,
    exportLocal,
    clearLocal,
    updateUI,
    getLocalCount: () => readQueue().length
  });

  bindAuth();
  updateUI();
})();