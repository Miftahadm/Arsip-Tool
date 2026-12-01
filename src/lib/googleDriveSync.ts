import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { localDatabase } from '../db/localDatabase';
import {
  buildCloudSyncPayload,
  isValidCloudSyncPayload,
  mergeDocumentsSafely,
} from '../db/syncSchema';
import type { ArchiveDocument, CloudSyncPayload, SystemSettings } from '../types/archive';
import { reportMonitoringError } from './monitoring';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.file',
];

const SYNC_FILENAME = 'cloud_local_archive_sync.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  provider.addScope(scope);
}

// Access token held strictly in memory (never localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInWithGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Drive access token was not returned.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleDrive(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export function getInMemoryDriveToken(): string | null {
  return cachedAccessToken;
}

/**
 * Mandatory pre-sync connection verification per .cursorrules #1
 */
export async function verifyDriveConnection(accessToken: string): Promise<{
  connected: boolean;
  email?: string;
  displayName?: string;
}> {
  const res = await fetch(
    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    return { connected: false };
  }
  const json = (await res.json()) as {
    user?: { displayName?: string; emailAddress?: string };
  };
  return {
    connected: true,
    email: json.user?.emailAddress,
    displayName: json.user?.displayName,
  };
}

async function findAppDataSyncFile(accessToken: string): Promise<{ id: string; modifiedTime?: string } | null> {
  const query = encodeURIComponent(`name='${SYNC_FILENAME}' and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Failed to query Drive AppData folder (${res.status})`);
  }
  const data = (await res.json()) as {
    files?: Array<{ id: string; name: string; modifiedTime?: string }>;
  };
  return data.files?.[0] ?? null;
}

async function downloadDriveFileJson(accessToken: string, fileId: string): Promise<unknown> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to download Drive sync snapshot (${res.status})`);
  }
  return res.json();
}

async function uploadMultipartJson(
  accessToken: string,
  metadata: Record<string, unknown>,
  payload: CloudSyncPayload,
  existingFileId?: string
): Promise<string> {
  const boundary = `cloud_local_sync_${Date.now()}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload)}\r\n` +
    `--${boundary}--`;

  const url = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  const res = await fetch(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Drive upload failed (${res.status}): ${errText}`);
  }

  const saved = (await res.json()) as { id: string };
  return saved.id;
}

export interface SyncExecutionSummary {
  backupId: string;
  driveFileId: string;
  totalDocuments: number;
  addedFromCloud: number;
  updatedFromCloud: number;
  preservedLocalOnly: number;
  syncedAt: string;
}

/**
 * Full Safe Bi-Directional Sync with Google Drive AppData Folder:
 * 1. Verifies Drive connection
 * 2. Creates mandatory local backup snapshot before any merge
 * 3. Downloads remote snapshot (if present) and merges non-destructively
 * 4. Uploads merged snapshot back to Drive AppData Folder
 */
export async function syncWithGoogleDriveAppData(
  accessToken: string,
  localSettings: SystemSettings
): Promise<{
  summary: SyncExecutionSummary;
  mergedDocs: ArchiveDocument[];
  mergedSettings: SystemSettings;
}> {
  const connection = await verifyDriveConnection(accessToken);
  if (!connection.connected) {
    const errorMsg = 'Google Drive connection verification failed. Re-authenticate before syncing.';
    await reportMonitoringError('drive_sync_failure', errorMsg);
    throw new Error(errorMsg);
  }

  // Mandatory local backup before touching local or remote data
  const backup = await localDatabase.createBackupSnapshot('Pre-Google-Drive-Sync Safety Snapshot');
  const localDocs = await localDatabase.getAllDocuments();

  try {
    const existingFile = await findAppDataSyncFile(accessToken);
    let remoteDocs: ArchiveDocument[] = [];
    let remoteSettings: SystemSettings | null = null;

    if (existingFile) {
      const raw = await downloadDriveFileJson(accessToken, existingFile.id);
      if (isValidCloudSyncPayload(raw)) {
        remoteDocs = raw.documents;
        remoteSettings = raw.systemSettings;
      }
    }

    const mergeResult = mergeDocumentsSafely(localDocs, remoteDocs);
    const localSettingsTs = Date.parse(localSettings.updatedAt) || 0;
    const remoteSettingsTs = remoteSettings ? Date.parse(remoteSettings.updatedAt) || 0 : 0;
    const mergedSettings =
      remoteSettings && remoteSettingsTs > localSettingsTs ? remoteSettings : localSettings;

    await localDatabase.saveDocumentsBatch(mergeResult.merged);
    await localDatabase.saveSystemSettings(mergedSettings);

    const payload = buildCloudSyncPayload(
      mergeResult.merged,
      mergedSettings,
      connection.email || 'authorized-device'
    );

    const driveFileId = await uploadMultipartJson(
      accessToken,
      existingFile
        ? { name: SYNC_FILENAME }
        : { name: SYNC_FILENAME, parents: ['appDataFolder'] },
      payload,
      existingFile?.id
    );

    return {
      summary: {
        backupId: backup.backupId,
        driveFileId,
        totalDocuments: mergeResult.merged.length,
        addedFromCloud: mergeResult.addedFromCloud,
        updatedFromCloud: mergeResult.updatedFromCloud,
        preservedLocalOnly: mergeResult.preservedLocalOnly,
        syncedAt: new Date().toISOString(),
      },
      mergedDocs: mergeResult.merged,
      mergedSettings,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Mass sync failure';
    await reportMonitoringError('mass_sync_failure', message, {
      localCount: localDocs.length,
      backupId: backup.backupId,
    });
    throw err;
  }
}

export async function uploadPdfToGoogleDrive(
  accessToken: string,
  pdfBlob: Blob,
  fileName: string
): Promise<{ id: string; name: string }> {
  const connection = await verifyDriveConnection(accessToken);
  if (!connection.connected) {
    throw new Error('Google Drive connection check failed.');
  }

  const metadata = {
    name: fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`,
    mimeType: 'application/pdf',
  };

  const formData = new FormData();
  formData.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  formData.append('file', pdfBlob, metadata.name);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: formData,
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to upload PDF to Drive (${res.status}): ${errText}`);
  }

  return (await res.json()) as { id: string; name: string };
}
