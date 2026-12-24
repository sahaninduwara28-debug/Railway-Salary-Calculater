-- S14 migration 0002: encrypted document distribution. Applied to D1 on 2026-12-24.
ALTER TABLE devices ADD COLUMN encryption_public_jwk TEXT;
CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY,org_id TEXT NOT NULL REFERENCES organizations(id),name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',mime_type TEXT NOT NULL DEFAULT 'application/pdf',plaintext_size INTEGER NOT NULL,ciphertext_size INTEGER NOT NULL,ciphertext_sha256 TEXT NOT NULL,storage_key TEXT NOT NULL UNIQUE,version INTEGER NOT NULL DEFAULT 1,status TEXT NOT NULL CHECK(status IN ('UPLOADING','PUBLISHED','REVOKED','DELETED')),created_by TEXT NOT NULL REFERENCES users(id),created_at INTEGER NOT NULL,published_at INTEGER,revoked_at INTEGER);
CREATE TABLE IF NOT EXISTS document_device_grants (id TEXT PRIMARY KEY,org_id TEXT NOT NULL REFERENCES organizations(id),document_id TEXT NOT NULL REFERENCES documents(id),user_id TEXT NOT NULL REFERENCES users(id),device_id TEXT NOT NULL REFERENCES devices(id),envelope_json TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('ACTIVE','REVOKED')),created_at INTEGER NOT NULL,revoked_at INTEGER,UNIQUE(document_id,device_id));
CREATE TABLE IF NOT EXISTS document_audit_logs (id TEXT PRIMARY KEY,org_id TEXT NOT NULL REFERENCES organizations(id),document_id TEXT NOT NULL REFERENCES documents(id),device_id TEXT,actor_user_id TEXT,action TEXT NOT NULL,created_at INTEGER NOT NULL,details_json TEXT NOT NULL DEFAULT '{}');
CREATE INDEX IF NOT EXISTS idx_documents_org_status ON documents(org_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_document_grants_device_status ON document_device_grants(device_id,status);
CREATE INDEX IF NOT EXISTS idx_document_grants_user_status ON document_device_grants(user_id,status);
CREATE INDEX IF NOT EXISTS idx_document_grants_doc_status ON document_device_grants(document_id,status);
CREATE INDEX IF NOT EXISTS idx_document_audit_org_created ON document_audit_logs(org_id,created_at DESC);
