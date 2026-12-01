-- Cloud Local & OCR — Layer 3 SQLite Schema (Capacitor Community SQLite)
-- Compatible with SQLite 3.x on Android/iOS and mirrored in Web IndexedDB.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  ocr_text TEXT NOT NULL DEFAULT '',
  ocr_engine TEXT NOT NULL DEFAULT 'tesseract-offline',
  ocr_confidence REAL NOT NULL DEFAULT 0,
  filter_mode TEXT NOT NULL DEFAULT 'bw_document',
  image_data_url TEXT NOT NULL,
  page_count INTEGER NOT NULL DEFAULT 1,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  sync_status TEXT NOT NULL DEFAULT 'local_only',
  drive_file_id TEXT,
  checksum TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_documents_updated_at ON documents(updated_at);
CREATE INDEX IF NOT EXISTS idx_documents_category ON documents(category);

CREATE TABLE IF NOT EXISTS system_settings (
  setting_key TEXT PRIMARY KEY NOT NULL,
  app_name TEXT NOT NULL DEFAULT 'ArsipTool',
  tagline TEXT NOT NULL DEFAULT 'Offline-First Archival & Document Intelligence',
  accent_color TEXT NOT NULL DEFAULT '#1d4ed8',
  logo_data_url TEXT NOT NULL DEFAULT '',
  announcement_text TEXT NOT NULL DEFAULT '',
  default_ocr_mode TEXT NOT NULL DEFAULT 'offline',
  github_repo TEXT NOT NULL DEFAULT 'owner/cloud-local-ocr',
  apk_download_url TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT 'system'
);

CREATE TABLE IF NOT EXISTS local_backups (
  backup_id TEXT PRIMARY KEY NOT NULL,
  reason TEXT NOT NULL,
  document_count INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_queue (
  queue_id TEXT PRIMARY KEY NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL
);
