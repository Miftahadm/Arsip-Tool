export interface Point2D {
  x: number;
  y: number;
}

export type ScanFilterMode = 'original' | 'magic_color' | 'bw_document';
export type OcrEngineMode = 'offline' | 'cloud';
export type SyncStatus = 'local_only' | 'synced' | 'pending_upload' | 'sync_error';

export interface ArchiveDocument {
  id: string;
  title: string;
  category: string;
  ocrText: string;
  ocrEngine: string;
  ocrConfidence: number;
  filterMode: ScanFilterMode;
  imageDataUrl: string;
  pageCount: number;
  fileSizeBytes: number;
  syncStatus: SyncStatus;
  driveFileId?: string;
  checksum: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface SystemSettings {
  settingKey: string;
  appName: string;
  tagline: string;
  accentColor: string;
  logoDataUrl: string;
  announcementText: string;
  defaultOcrMode: OcrEngineMode;
  githubRepo: string;
  apkDownloadUrl: string;
  updatedAt: string;
  updatedBy: string;
}

export interface LocalBackupSnapshot {
  backupId: string;
  reason: string;
  documentCount: number;
  snapshotJson: string;
  createdAt: string;
}

export interface CloudSyncPayload {
  schemaVersion: string;
  exportedAt: string;
  deviceLabel: string;
  documents: ArchiveDocument[];
  systemSettings: SystemSettings;
}

export interface GitHubReleaseInfo {
  version: string;
  name: string;
  publishedAt: string;
  notes: string;
  apkUrl: string;
  releaseUrl: string;
  source: 'github_api' | 'local_version_log';
}

export interface AdminStatus {
  configured: boolean;
  envOverride: boolean;
  locked: boolean;
  failedAttempts: number;
}
