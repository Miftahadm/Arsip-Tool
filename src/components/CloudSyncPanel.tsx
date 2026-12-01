import React, { useState } from 'react';
import {
  CheckCircle2,
  CloudOff,
  Download,
  HardDrive,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { localDatabase } from '../db/localDatabase';
import {
  signInWithGoogleDrive,
  signOutGoogleDrive,
  syncWithGoogleDriveAppData,
  verifyDriveConnection,
  type SyncExecutionSummary,
} from '../lib/googleDriveSync';
import type {
  ArchiveDocument,
  LocalBackupSnapshot,
  OcrEngineMode,
  SystemSettings,
} from '../types/archive';
import { ConfirmDialog } from './ConfirmDialog';

interface CloudSyncPanelProps {
  driveUser: User | null;
  driveToken: string | null;
  ocrMode: OcrEngineMode;
  onChangeOcrMode: (mode: OcrEngineMode) => void;
  onAuthChange: (user: User | null, token: string | null) => void;
  documents: ArchiveDocument[];
  backups: LocalBackupSnapshot[];
  settings: SystemSettings;
  onSyncCompleted: (docs: ArchiveDocument[], nextSettings: SystemSettings) => Promise<void>;
  onBackupsChanged: () => Promise<void>;
}

export const CloudSyncPanel: React.FC<CloudSyncPanelProps> = ({
  driveUser,
  driveToken,
  ocrMode,
  onChangeOcrMode,
  onAuthChange,
  documents,
  backups,
  settings,
  onSyncCompleted,
  onBackupsChanged,
}) => {
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [lastSync, setLastSync] = useState<SyncExecutionSummary | null>(null);
  const [confirmSyncOpen, setConfirmSyncOpen] = useState(false);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setIsAuthBusy(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      const { user, accessToken } = await signInWithGoogleDrive();
      onAuthChange(user, accessToken);
      setStatusMessage(`Connected to Google Drive as ${user.email || user.displayName || 'User'}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOutGoogleDrive();
    onAuthChange(null, null);
    onChangeOcrMode('offline');
    setStatusMessage('Signed out. Offline-first local mode is active.');
  };

  const handleVerifyConnection = async () => {
    if (!driveToken) return;
    setErrorMessage('');
    const result = await verifyDriveConnection(driveToken);
    if (result.connected) {
      setStatusMessage(`Verified active Google Drive API session (${result.email || 'Connected'}).`);
    } else {
      setErrorMessage('Google Drive token expired or unreachable. Please sign in again.');
    }
  };

  const handleExecuteSync = async () => {
    setConfirmSyncOpen(false);
    if (!driveToken) return;
    setIsSyncing(true);
    setErrorMessage('');
    setStatusMessage('Creating local safety backup and verifying Drive AppData...');
    try {
      const { summary, mergedDocs, mergedSettings } = await syncWithGoogleDriveAppData(
        driveToken,
        settings
      );
      setLastSync(summary);
      await onSyncCompleted(mergedDocs, mergedSettings);
      await onBackupsChanged();
      setStatusMessage(
        `Sync complete. ${summary.totalDocuments} total documents (${summary.addedFromCloud} pulled, ${summary.preservedLocalOnly} local-only preserved).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Google Drive sync failed.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCreateManualSnapshot = async () => {
    await localDatabase.createBackupSnapshot('Manual local snapshot');
    await onBackupsChanged();
    setStatusMessage('Created local JSON backup snapshot.');
  };

  const handleDownloadBackup = (backup: LocalBackupSnapshot) => {
    const blob = new Blob([backup.snapshotJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${backup.backupId}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Dual-Mode &amp; Google Drive Sync
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Offline SQLite/IndexedDB storage stays active by default. Connect Google Drive to back up AppData JSON safely.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => onChangeOcrMode('offline')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              ocrMode === 'offline'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Offline Mode (Default)
          </button>
          <button
            type="button"
            onClick={() => onChangeOcrMode('cloud')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              ocrMode === 'cloud'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Online Cloud Mode
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {errorMessage}
        </div>
      )}

      {/* Two-Column Dual-DB Status & Drive Auth */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Google Drive OAuth & Safe Merge */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Google Drive AppData Sync
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Stores encrypted-in-transit JSON snapshots in your private Google Drive appDataFolder.
              </p>
            </div>
            {driveToken ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            ) : (
              <CloudOff className="h-5 w-5 shrink-0 text-slate-400" />
            )}
          </div>

          {!driveToken ? (
            <div className="space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Per offline-first policy, Google Drive remains disconnected until you explicitly sign in with your Google account. Access tokens stay strictly in memory.
              </p>
              <button
                type="button"
                disabled={isAuthBusy}
                onClick={handleGoogleSignIn}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-state" />
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isAuthBusy ? 'Connecting...' : 'Sign in with Google'}
                  </span>
                </div>
              </button>
            </div>
          ) : (
            <div className="space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between text-sm">
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {driveUser?.displayName || 'Google Drive Account'}
                  </p>
                  <p className="font-mono text-xs text-slate-500">{driveUser?.email}</p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Disconnect
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleVerifyConnection}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Verify Connection</span>
                </button>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => setConfirmSyncOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
                  style={{ backgroundColor: settings.accentColor }}
                >
                  <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing AppData...' : 'Backup & Sync Now'}</span>
                </button>
              </div>

              {lastSync && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-600 tabular-nums dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  Last Sync: {lastSync.syncedAt.slice(0, 19).replace('T', ' ')} · Total {lastSync.totalDocuments} docs · Safety Backup {lastSync.backupId}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Local Storage & Non-Destructive Backup Snapshots */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Local Database &amp; Safety Backups
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {localDatabase.isNativeCapacitor() ? 'Capacitor SQLite Native' : 'Web IndexedDB SQLite Mirror'} ·{' '}
                <span className="font-mono tabular-nums">{documents.length}</span> stored documents
              </p>
            </div>
            <HardDrive className="h-5 w-5 shrink-0 text-slate-400" />
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Snapshots are created automatically before any sync or delete.
            </span>
            <button
              type="button"
              onClick={handleCreateManualSnapshot}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Create Snapshot
            </button>
          </div>

          {backups.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400 dark:border-slate-800">
              No backup snapshots recorded yet. Create one manually or run a Drive sync.
            </p>
          ) : (
            <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {backups.map((bkp) => (
                <div
                  key={bkp.backupId}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {bkp.reason}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {bkp.createdAt.slice(0, 19).replace('T', ' ')} · {bkp.documentCount} docs
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownloadBackup(bkp)}
                      className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                      title="Download JSON backup"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestoreId(bkp.backupId)}
                      className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                      title="Restore this snapshot"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmSyncOpen}
        title="Verify & Sync With Google Drive AppData?"
        description="Cloud Local & OCR will verify your Drive connection, create a local backup snapshot first, and perform a non-destructive timestamp merge."
        confirmLabel="Run Safe Sync"
        details={[
          `Local documents to include: ${documents.length}`,
          'Automatic local snapshot created before any cloud merge',
          'Local-only scans are preserved and never deleted automatically',
        ]}
        onConfirm={handleExecuteSync}
        onCancel={() => setConfirmSyncOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmRestoreId)}
        title="Restore Local Snapshot?"
        description="This will restore the archived documents and system settings from the selected local backup snapshot."
        confirmLabel="Restore Snapshot"
        onConfirm={async () => {
          if (confirmRestoreId) {
            await localDatabase.restoreBackup(confirmRestoreId);
            const docs = await localDatabase.getAllDocuments();
            const nextSettings = await localDatabase.getSystemSettings();
            await onSyncCompleted(docs, nextSettings);
            setConfirmRestoreId(null);
            setStatusMessage('Restored documents and settings from local backup snapshot.');
          }
        }}
        onCancel={() => setConfirmRestoreId(null)}
      />
    </section>
  );
};
