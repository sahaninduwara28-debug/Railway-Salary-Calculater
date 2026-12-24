import test from "node:test";
import assert from "node:assert/strict";
import { isDocumentAdminRoute } from "../src/index.mjs";

test("document target endpoint is routed to the document admin handler", () => {
  assert.equal(isDocumentAdminRoute("/v1/admin/document-targets"), true);
});

test("document collection and ciphertext endpoints are routed to the document admin handler", () => {
  assert.equal(isDocumentAdminRoute("/v1/admin/documents"), true);
  assert.equal(
    isDocumentAdminRoute("/v1/admin/documents/123e4567-e89b-12d3-a456-426614174000/ciphertext"),
    true,
  );
});

test("unrelated admin endpoints stay in the general admin handler", () => {
  assert.equal(isDocumentAdminRoute("/v1/admin/users"), false);
  assert.equal(isDocumentAdminRoute("/v1/admin/users/123/disable"), false);
  assert.equal(isDocumentAdminRoute("/v1/admin/document-targets-extra"), false);
});
