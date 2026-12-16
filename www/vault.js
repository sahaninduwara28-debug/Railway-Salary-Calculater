/* Salary Pro secure vault. AES-256-GCM data encryption; PBKDF2 master-password key wrapping. */
(function () {
  'use strict';
  const DB_NAME = 'salary-pro-secure-vault';
  const STORE = 'vault';
  const RECORD_KEY = 'main';
  const ITERATIONS = 310000;
  const DB_OPEN_TIMEOUT_MS = 6000;
  const DB_READ_TIMEOUT_MS = 6000;
  const DB_WRITE_TIMEOUT_MS = 10000;
  let dataKey = null;
  let envelopeCache = null;

  const utf8 = new TextEncoder();
  const decoder = new TextDecoder();
  const toB64 = bytes => {
    let binary = '';
    const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < view.length; i += 0x8000) {
      binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  };
  const fromB64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
  const randomBytes = length => crypto.getRandomValues(new Uint8Array(length));

  function openDb() {
    return new Promise((resolve, reject) => {
      let settled = false;
      let blocked = false;
      const request = indexedDB.open(DB_NAME, 1);
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        callback(value);
      };
      const timer = setTimeout(() => {
        const message = blocked
          ? 'Secure storage is blocked by another open session. Close other Salary Pro tabs and retry.'
          : 'Secure storage did not respond in time. Your saved data is unchanged; retry app startup.';
        finish(reject, new Error(message));
      }, DB_OPEN_TIMEOUT_MS);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onblocked = () => { blocked = true; };
      request.onsuccess = () => {
        const db = request.result;
        if (settled) {
          db.close();
          return;
        }
        db.onversionchange = () => db.close();
        finish(resolve, db);
      };
      request.onerror = () => finish(reject, request.error || new Error('Secure storage could not be opened'));
    });
  }
  async function idbGet() {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        let settled = false;
        let timer = null;
        const finish = (callback, value) => {
          if (settled) return;
          settled = true;
          if (timer !== null) clearTimeout(timer);
          callback(value);
        };
        let tx;
        let req;
        try {
          tx = db.transaction(STORE, 'readonly');
          req = tx.objectStore(STORE).get(RECORD_KEY);
        } catch (error) {
          finish(reject, error);
          return;
        }
        timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          if (timer !== null) clearTimeout(timer);
          try { tx.abort(); } catch (_) {}
          reject(new Error('Secure storage read did not finish in time. Your saved data is unchanged; retry app startup.'));
        }, DB_READ_TIMEOUT_MS);
        req.onsuccess = () => finish(resolve, req.result || null);
        req.onerror = () => finish(reject, req.error || new Error('Secure storage read failed'));
        tx.onerror = () => finish(reject, tx.error || req.error || new Error('Secure storage transaction failed'));
        tx.onabort = () => finish(reject, tx.error || new Error('Secure storage transaction was aborted'));
      });
    } finally { db.close(); }
  }
  async function idbPut(value) {
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        let settled = false;
        let timer = null;
        let tx;
        const finish = (callback, result) => {
          if (settled) return;
          settled = true;
          if (timer !== null) clearTimeout(timer);
          callback(result);
        };
        try {
          tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(value, RECORD_KEY);
        } catch (error) {
          finish(reject, error);
          return;
        }
        timer = setTimeout(() => {
          if (settled) return;
          try { tx.abort(); } catch (_) {}
          finish(reject, new Error('Secure storage write did not finish in time. The previous saved vault record was kept; retry the save.'));
        }, DB_WRITE_TIMEOUT_MS);
        tx.oncomplete = () => finish(resolve, true);
        tx.onerror = () => finish(reject, tx.error || new Error('Secure storage write failed'));
        tx.onabort = () => finish(reject, tx.error || new Error('Secure storage write was aborted'));
      });
    } finally { db.close(); }
  }

  async function deriveWrappingKey(password, salt, iterations = ITERATIONS) {
    const material = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function importRecoveryPublicKey() {
    try {
      const response = await fetch('./vault-public-key.pem', { cache: 'no-store' });
      if (!response.ok) return null;
      const pem = await response.text();
      if (!pem.includes('BEGIN PUBLIC KEY')) return null;
      const der = fromB64(pem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g, ''));
      return await crypto.subtle.importKey('spki', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
    } catch (error) {
      console.warn('Vault recovery public key is not configured:', error);
      return null;
    }
  }

  async function wrapDataKey(rawDataKey, password) {
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const wrappingKey = await deriveWrappingKey(password, salt);
    const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrappingKey, rawDataKey);
    return { salt: toB64(salt), wrapIv: toB64(iv), wrappedKey: toB64(wrapped), kdfIterations: ITERATIONS };
  }

  async function buildEnvelope(rawDataKey, data, password, previous = {}) {
    const wrap = await wrapDataKey(rawDataKey, password);
    const dataIv = randomBytes(12);
    const importedKey = await crypto.subtle.importKey('raw', rawDataKey, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: dataIv }, importedKey, utf8.encode(JSON.stringify(data)));
    let recovery = previous.recovery || null;
    if (!recovery) {
      const publicKey = await importRecoveryPublicKey();
      if (publicKey) {
        const wrappedRecoveryKey = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, rawDataKey);
        recovery = { algorithm: 'RSA-OAEP-SHA256', wrappedKey: toB64(wrappedRecoveryKey) };
      }
    }
    return {
      format: 'salarypro-vault-v1',
      algorithm: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      ...wrap,
      dataIv: toB64(dataIv),
      ciphertext: toB64(cipher),
      recovery,
      updatedAt: new Date().toISOString()
    };
  }

  async function decryptEnvelope(envelope, password) {
    validateEnvelope(envelope);
    const salt = fromB64(envelope.salt);
    const iv = fromB64(envelope.wrapIv);
    const iterations = Number(envelope.kdfIterations) || ITERATIONS;
    if (iterations < 100000 || iterations > 1000000) throw new Error('Vault key-derivation settings are invalid');
    const wrappingKey = await deriveWrappingKey(password, salt, iterations);
    let rawDataKey;
    try {
      rawDataKey = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, wrappingKey, fromB64(envelope.wrappedKey));
    } catch (_) {
      throw new Error('Incorrect Master Password. Please try again.');
    }
    const key = await crypto.subtle.importKey('raw', rawDataKey, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
    let plain;
    try {
      plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(envelope.dataIv) }, key, fromB64(envelope.ciphertext));
    } catch (_) {
      throw new Error('The encrypted data could not be opened. The backup may be damaged.');
    }
    return { state: JSON.parse(decoder.decode(plain)), rawDataKey: new Uint8Array(rawDataKey), key };
  }

  function validateEnvelope(value) {
    if (!value || value.format !== 'salarypro-vault-v1' || value.algorithm !== 'AES-256-GCM' ||
        !value.salt || !value.wrapIv || !value.wrappedKey || !value.dataIv || !value.ciphertext) {
      throw new Error('This is not a valid Salary Pro encrypted backup.');
    }
  }

  async function create(password, state) {
    if (!password || password.length < 12) throw new Error('Use a Master Password with at least 12 characters.');
    const raw = randomBytes(32);
    const envelope = await buildEnvelope(raw, state, password);
    if (!envelope.recovery) throw new Error('Vault recovery public key is missing. Install vault-public-key.pem before enabling the Master Password.');
    const importedKey = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
    // Commit the encrypted record before marking the in-memory vault as active.
    await idbPut(envelope);
    dataKey = importedKey;
    envelopeCache = envelope;
    localStorage.setItem('salaryProVaultEnabled', '1');
    localStorage.setItem('salaryProVaultVersion', '1');
    return { recoveryAvailable: !!envelope.recovery, envelope };
  }

  async function previewEnvelope(password, envelope) {
    // Decrypt and validate imported data without changing IndexedDB or vault state.
    const result = await decryptEnvelope(envelope, password);
    return result.state;
  }

  async function unlock(password, envelopeOverride = null) {
    const envelope = envelopeOverride || await idbGet();
    if (!envelope) throw new Error('No encrypted Salary Pro vault was found on this device.');
    const result = await decryptEnvelope(envelope, password);
    // A cloud/imported envelope must be persisted before this device treats it as unlocked.
    if (envelopeOverride) await idbPut(envelope);
    dataKey = result.key;
    envelopeCache = envelope;
    localStorage.setItem('salaryProVaultEnabled', '1');
    return result.state;
  }

  async function unlockWithRawKey(envelope, rawKeyBase64) {
    validateEnvelope(envelope);
    const raw = fromB64(rawKeyBase64);
    if (raw.length !== 32) throw new Error('Recovered encryption key is not valid.');
    const key = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
    let plain;
    try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(envelope.dataIv) }, key, fromB64(envelope.ciphertext)); }
    catch (_) { throw new Error('The recovered key does not match this backup.'); }
    const state = JSON.parse(decoder.decode(plain));
    // Persist the recovered envelope first; do not leave a half-unlocked vault on failure.
    await idbPut(envelope);
    dataKey = key;
    envelopeCache = envelope;
    localStorage.setItem('salaryProVaultEnabled', '1');
    return state;
  }

  async function updateState(state) {
    if (!dataKey) throw new Error('Vault is locked.');
    const iv = randomBytes(12);
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, dataKey, utf8.encode(JSON.stringify(state)));
    const currentEnvelope = envelopeCache || await idbGet();
    if (!currentEnvelope) throw new Error('Encrypted vault metadata is missing.');
    const nextEnvelope = { ...currentEnvelope, dataIv: toB64(iv), ciphertext: toB64(cipher), updatedAt: new Date().toISOString() };
    // Update the cache only after IndexedDB confirms the transaction. If storage
    // fails, the cache continues to represent the last known durable envelope.
    await idbPut(nextEnvelope);
    envelopeCache = nextEnvelope;
    return true;
  }

  async function rewrapMasterPassword(newPassword) {
    if (!dataKey) throw new Error('Unlock the vault first.');
    if (!newPassword || newPassword.length < 12) throw new Error('Use a Master Password with at least 12 characters.');
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', dataKey));
    const wrap = await wrapDataKey(raw, newPassword);
    const currentEnvelope = envelopeCache || await idbGet();
    if (!currentEnvelope) throw new Error('Encrypted vault metadata is missing.');
    const nextEnvelope = { ...currentEnvelope, ...wrap, updatedAt: new Date().toISOString() };
    await idbPut(nextEnvelope);
    envelopeCache = nextEnvelope;
    return true;
  }

  async function importEnvelope(envelope, password) {
    const state = await unlock(password, envelope);
    return state;
  }

  async function getEnvelope() {
    if (envelopeCache) return structuredClone(envelopeCache);
    envelopeCache = await idbGet();
    return envelopeCache ? structuredClone(envelopeCache) : null;
  }

  async function isEnabled() {
    // Treat an IndexedDB envelope as authoritative even if the marker was cleared.
    // Keep a marker-only state enabled too, so a missing local record fails closed and can be recovered.
    const envelope = await idbGet();
    if (envelope) {
      localStorage.setItem('salaryProVaultEnabled', '1');
      return true;
    }
    return localStorage.getItem('salaryProVaultEnabled') === '1';
  }

  function isUnlocked() { return !!dataKey; }
  async function clear() {
    lock();
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).clear();
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error('Secure vault deletion failed'));
        tx.onabort = () => reject(tx.error || new Error('Secure vault deletion was aborted'));
      });
    } finally { db.close(); }
    return true;
  }

  function lock() { dataKey = null; envelopeCache = null; }

  window.SalaryProVault = {
    create,
    unlock,
    previewEnvelope,
    unlockWithRawKey,
    updateState,
    save: updateState,
    rewrapMasterPassword,
    importEnvelope,
    getEnvelope,
    isEnabled,
    isUnlocked,
    lock,
    clear,
    validateEnvelope,
    toBase64: toB64,
    fromBase64: fromB64
  };
})();
