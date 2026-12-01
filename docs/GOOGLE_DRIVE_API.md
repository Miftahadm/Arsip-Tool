# Google Drive API Integration & Safe Sync Architecture

## 1. OAuth Scopes (Least Privilege)
Cloud Local & OCR requests only the minimal Google Drive scopes required:
- `https://www.googleapis.com/auth/drive.appdata` — Private application configuration (`system_settings`) and archive JSON sync snapshot (`cloud_local_archive_sync.json`) stored in the hidden Google Drive `appDataFolder`.
- `https://www.googleapis.com/auth/drive.file` — Upload and manage only the searchable PDFs and exported archives explicitly created by the user through this app.

## 2. Offline-First & Memory-Only Token Policy
- **Offline Default**: Before the user signs in with Google, the application remains strictly in Offline Mode using local SQLite (Capacitor) / IndexedDB (Web).
- **In-Memory Access Token**: The Firebase GoogleAuthProvider OAuth access token is cached strictly in JS memory (`cachedAccessToken`) and cleared immediately upon sign-out (`onAuthStateChanged`). It is never written to `localStorage` or `sessionStorage`.

## 3. Pre-Sync Connection Verification & Non-Destructive Backup
Before any Google Drive sync executes:
1. `verifyDriveConnection(accessToken)` verifies connectivity against `https://www.googleapis.com/drive/v3/about?fields=user`.
2. `createBackupSnapshot()` writes a full local JSON snapshot of `documents` and `system_settings` into the `local_backups` store before downloading or merging remote data.
3. `mergeSnapshotsSafely(localDocs, remoteDocs)` merges records by `id` and `updatedAt` timestamp without ever deleting local-only documents.
4. Any mutating Drive upload (`PATCH` / `POST` / `DELETE`) requires an explicit confirmation dialog in the UI.

## 4. Drive v3 Endpoints Used
- **List AppData Files**: `GET https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,name,modifiedTime)`
- **Download AppData Snapshot**: `GET https://www.googleapis.com/drive/v3/files/{fileId}?alt=media`
- **Create/Update Multipart Upload**:
  - Create: `POST https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart` (`parents: ['appDataFolder']`)
  - Update: `PATCH https://www.googleapis.com/upload/drive/v3/files/{fileId}?uploadType=multipart`
- **Upload Searchable PDF (`drive.file`)**: `POST https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`
