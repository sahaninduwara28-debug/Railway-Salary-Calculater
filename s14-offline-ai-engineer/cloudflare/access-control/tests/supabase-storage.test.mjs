import test from "node:test";
import assert from "node:assert/strict";
import {
  deleteEncryptedObject,
  downloadEncryptedObject,
  isSupabaseStorageConfigured,
  uploadEncryptedObject,
} from "../src/supabase-storage.mjs";

const env = {
  SUPABASE_URL: "https://ljqfeybrtxphcdgvtzjc.supabase.co",
  SUPABASE_BUCKET: "s14-private-documents",
  SUPABASE_SECRET_KEY: "sb_secret_test_value_that_is_not_real",
};
const objectPath = "org-uuid/document-uuid/document.s14";

test("configuration accepts HTTPS Supabase project URL and private bucket", () => {
  assert.equal(isSupabaseStorageConfigured(env), true);
  assert.equal(isSupabaseStorageConfigured({ ...env, SUPABASE_URL: "http://example.com" }), false);
  assert.equal(isSupabaseStorageConfigured({ ...env, SUPABASE_SECRET_KEY: "" }), false);
});

test("upload sends ciphertext only to the private bucket with server credentials", async () => {
  let called;
  await uploadEncryptedObject(env, objectPath, new Uint8Array([1, 2, 3]), async (url, init) => {
    called = { url: String(url), init };
    return new Response(null, { status: 200 });
  });

  assert.equal(called.init.method, "POST");
  assert.equal(called.url, "https://ljqfeybrtxphcdgvtzjc.supabase.co/storage/v1/object/s14-private-documents/org-uuid/document-uuid/document.s14");
  assert.equal(called.init.headers.apikey, env.SUPABASE_SECRET_KEY);
  assert.equal(called.init.headers.Authorization, `Bearer ${env.SUPABASE_SECRET_KEY}`);
  assert.equal(called.init.headers["Content-Type"], "application/octet-stream");
  assert.equal(called.init.headers["x-upsert"], "true");
  assert.deepEqual(Array.from(called.init.body), [1, 2, 3]);
  assert.equal(called.url.includes(env.SUPABASE_SECRET_KEY), false);
});

test("download uses an authenticated GET and returns the ciphertext response stream", async () => {
  let called;
  const expected = new Uint8Array([7, 8, 9]);
  const response = await downloadEncryptedObject(env, objectPath, async (url, init) => {
    called = { url: String(url), init };
    return new Response(expected, { status: 200, headers: { "Content-Type": "application/octet-stream" } });
  });

  assert.equal(called.init.method, "GET");
  assert.equal(called.init.headers.apikey, env.SUPABASE_SECRET_KEY);
  assert.equal(response.status, 200);
  assert.deepEqual(Array.from(new Uint8Array(await response.arrayBuffer())), [7, 8, 9]);
});

test("download returns null for a missing object", async () => {
  const response = await downloadEncryptedObject(env, objectPath, async () => new Response(null, { status: 404 }));
  assert.equal(response, null);
});

test("delete uses the bucket endpoint and sends only the stored object key", async () => {
  let called;
  await deleteEncryptedObject(env, objectPath, async (url, init) => {
    called = { url: String(url), init };
    return new Response(null, { status: 200 });
  });

  assert.equal(called.url, "https://ljqfeybrtxphcdgvtzjc.supabase.co/storage/v1/object/s14-private-documents");
  assert.equal(called.init.method, "DELETE");
  assert.equal(called.init.headers.apikey, env.SUPABASE_SECRET_KEY);
  assert.deepEqual(JSON.parse(called.init.body), { prefixes: [objectPath] });
});

test("object paths reject traversal and empty segments", async () => {
  await assert.rejects(() => downloadEncryptedObject(env, "../private.pdf", async () => new Response(null)));
  await assert.rejects(() => downloadEncryptedObject(env, "org//document.s14", async () => new Response(null)));
});
