import test from "node:test";
import assert from "node:assert/strict";
import { isValidDocumentName } from "../src/index.mjs";

test("accepts normal S14 PDF filenames", () => {
  assert.equal(isValidDocumentName("S14 Faults cord .pdf"), true);
  assert.equal(isValidDocumentName("S14 Wiring Diagram.pdf"), true);
  assert.equal(isValidDocumentName("Manual-01 (Rev 2).pdf"), true);
});

test("rejects empty, whitespace-only, oversized and path-like names", () => {
  assert.equal(isValidDocumentName(""), false);
  assert.equal(isValidDocumentName("   "), false);
  assert.equal(isValidDocumentName("folder/manual.pdf"), false);
  assert.equal(isValidDocumentName("folder\\manual.pdf"), false);
  assert.equal(isValidDocumentName("x".repeat(161)), false);
});

test("rejects ASCII control characters without rejecting ordinary letters or digits", () => {
  assert.equal(isValidDocumentName("manual\u0000.pdf"), false);
  assert.equal(isValidDocumentName("manual\u001f.pdf"), false);
  assert.equal(isValidDocumentName("S14 Faults cord .pdf"), true);
});
