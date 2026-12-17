#!/usr/bin/env node
// Synthetic-only tests for safe export, byte-for-byte verification and explicit raw recovery cleanup.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const { TextEncoder } = require('node:util');
const source = fs.readFileSync(path.join(__dirname, '..', 'www', 'raw-recovery-protection.js'), 'utf8');
const window = { crypto: webcrypto };
vm.runInNewContext(source, { window, TextEncoder, Uint8Array, Object, WeakSet, TypeError, Error, JSON, Promise, Array, String });
const create = window.SalaryProRawRecovery?.create;
assert.equal(typeof create, 'function', 'Raw recovery protection module must expose its factory');
function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
    snapshot: () => new Map(values)
  };
}
async function run() {
  let passed = 0;
  async function check(name, fn) { await fn(); passed++; process.stdout.write('PASS ' + name + '\n'); }
  const damaged = '{"salary":"synthetic-canary","broken":';

  await check('matching export verifies exact contents and SHA-256 without changing local storage', async () => {
    const storage = memoryStorage({ salaryProRecoveryRaw: damaged, salaryProUltimate: damaged });
    const before = storage.snapshot(), manager = create(storage), verified = await manager.verifyExport(damaged);
    assert.equal(verified.verified, true); assert.equal(verified.sha256.length, 64);
    assert.equal(verified.bytes, new TextEncoder().encode(damaged).length);
    assert.deepEqual([...storage.snapshot()], [...before]);
  });
  await check('modified export, extra newline and different file are rejected', async () => {
    const storage = memoryStorage({ salaryProRecoveryRaw: damaged }), manager = create(storage);
    await assert.rejects(manager.verifyExport(damaged + '\n'), /does not exactly match/);
    await assert.rejects(manager.verifyExport('different file'), /does not exactly match/);
    assert.equal(storage.getItem('salaryProRecoveryRaw'), damaged);
  });
  await check('verified cleanup removes the matching damaged source and recovery copy', async () => {
    const storage = memoryStorage({ salaryProRecoveryRaw: damaged, salaryProUltimate: damaged });
    const manager = create(storage), proof = await manager.verifyExport(damaged), result = await manager.clearVerified(proof);
    assert.equal(result.recoveryCopyCleared, true); assert.equal(result.originalCorruptSourceCleared, true);
    assert.equal(storage.getItem('salaryProRecoveryRaw'), null); assert.equal(storage.getItem('salaryProUltimate'), null);
  });
  await check('newer valid app state is preserved while the old recovery copy is cleared', async () => {
    const validState = JSON.stringify({ entries: [], profile: { name: 'Synthetic Test' } });
    const storage = memoryStorage({ salaryProRecoveryRaw: damaged, salaryProUltimate: validState });
    const manager = create(storage), proof = await manager.verifyExport(damaged), result = await manager.clearVerified(proof);
    assert.equal(result.originalCorruptSourceCleared, false); assert.equal(result.validCurrentStatePreserved, true);
    assert.equal(storage.getItem('salaryProRecoveryRaw'), null); assert.equal(storage.getItem('salaryProUltimate'), validState);
  });
  await check('changed unreadable source prevents cleanup and preserves both local copies', async () => {
    const changed = '{"another":"broken', storage = memoryStorage({ salaryProRecoveryRaw: damaged, salaryProUltimate: changed });
    const manager = create(storage), proof = await manager.verifyExport(damaged);
    await assert.rejects(manager.clearVerified(proof), /original saved data changed/);
    assert.equal(storage.getItem('salaryProRecoveryRaw'), damaged); assert.equal(storage.getItem('salaryProUltimate'), changed);
  });
  await check('changed local recovery copy after verification is retained', async () => {
    const storage = memoryStorage({ salaryProRecoveryRaw: damaged, salaryProUltimate: damaged });
    const manager = create(storage), proof = await manager.verifyExport(damaged);
    storage.setItem('salaryProRecoveryRaw', damaged + 'changed');
    await assert.rejects(manager.clearVerified(proof), /changed after verification/);
    assert.equal(storage.getItem('salaryProRecoveryRaw'), damaged + 'changed'); assert.equal(storage.getItem('salaryProUltimate'), damaged);
  });
  await check('unverified or fabricated proof cannot clear local recovery data', async () => {
    const storage = memoryStorage({ salaryProRecoveryRaw: damaged, salaryProUltimate: damaged }), manager = create(storage);
    await assert.rejects(manager.clearVerified({ verified: true, sha256: '0'.repeat(64), bytes: 1 }), /verified in this session/);
    assert.equal(storage.getItem('salaryProRecoveryRaw'), damaged); assert.equal(storage.getItem('salaryProUltimate'), damaged);
  });
  await check('no local recovery data cannot be verified', async () => {
    const storage = memoryStorage(), manager = create(storage);
    await assert.rejects(manager.verifyExport(damaged), /No local raw recovery copy/);
  });
  process.stdout.write('\n' + passed + ' raw recovery protection tests passed.\n');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
