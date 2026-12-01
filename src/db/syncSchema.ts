import type { ArchiveDocument, CloudSyncPayload, SystemSettings } from '../types/archive';

export const SYNC_SCHEMA_VERSION = '1.2.0';

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  settingKey: 'primary',
  appName: 'ArsipTool',
  tagline: 'Offline-First Archival & Document Intelligence',
  accentColor: '#1d4ed8',
  logoDataUrl: '/src/assets/images/arsiptool_logo_1796099567842.jpg',
  announcementText: '',
  defaultOcrMode: 'offline',
  githubRepo: 'owner/cloud-local-ocr',
  apkDownloadUrl: '',
  updatedAt: new Date().toISOString(),
  updatedBy: 'system',
};

export function computeChecksum(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildCloudSyncPayload(
  documents: ArchiveDocument[],
  systemSettings: SystemSettings,
  deviceLabel = 'web-capacitor-client'
): CloudSyncPayload {
  return {
    schemaVersion: SYNC_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    deviceLabel,
    documents,
    systemSettings,
  };
}

export function isValidCloudSyncPayload(data: unknown): data is CloudSyncPayload {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<CloudSyncPayload>;
  return (
    typeof candidate.schemaVersion === 'string' &&
    typeof candidate.exportedAt === 'string' &&
    Array.isArray(candidate.documents) &&
    Boolean(candidate.systemSettings && typeof candidate.systemSettings === 'object')
  );
}

/**
 * Non-destructive conflict-safe merge:
 * Preserves ALL local documents and ALL remote documents, picking the newest
 * version per document ID by `updatedAt`. Never drops a local document.
 */
export function mergeDocumentsSafely(
  localDocs: ArchiveDocument[],
  remoteDocs: ArchiveDocument[]
): {
  merged: ArchiveDocument[];
  addedFromCloud: number;
  updatedFromCloud: number;
  preservedLocalOnly: number;
} {
  const byId = new Map<string, ArchiveDocument>();
  let addedFromCloud = 0;
  let updatedFromCloud = 0;

  for (const doc of localDocs) {
    byId.set(doc.id, { ...doc });
  }

  for (const remote of remoteDocs) {
    const existing = byId.get(remote.id);
    if (!existing) {
      byId.set(remote.id, { ...remote, syncStatus: 'synced' });
      addedFromCloud += 1;
    } else {
      const localTs = Date.parse(existing.updatedAt) || 0;
      const remoteTs = Date.parse(remote.updatedAt) || 0;
      if (remoteTs > localTs) {
        byId.set(remote.id, { ...remote, syncStatus: 'synced' });
        updatedFromCloud += 1;
      } else {
        byId.set(remote.id, { ...existing, syncStatus: 'synced' });
      }
    }
  }

  const remoteIds = new Set(remoteDocs.map((d) => d.id));
  const preservedLocalOnly = localDocs.filter((d) => !remoteIds.has(d.id)).length;

  const merged = Array.from(byId.values()).sort(
    (a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)
  );

  return {
    merged,
    addedFromCloud,
    updatedFromCloud,
    preservedLocalOnly,
  };
}
