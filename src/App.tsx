import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArchiveBrowser } from './components/ArchiveBrowser';
import { AdminConsole } from './components/AdminConsole';
import { CloudSyncPanel } from './components/CloudSyncPanel';
import { DashboardOverview } from './components/DashboardOverview';
import { ReleasesAndSharePanel } from './components/ReleasesAndSharePanel';
import { ScannerWorkspace } from './components/ScannerWorkspace';
import { TopBar, type AppView } from './components/TopBar';
import { localDatabase } from './db/localDatabase';
import { DEFAULT_SYSTEM_SETTINGS } from './db/syncSchema';
import { initDriveAuth } from './lib/googleDriveSync';
import type {
  ArchiveDocument,
  LocalBackupSnapshot,
  OcrEngineMode,
  SystemSettings,
} from './types/archive';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [documents, setDocuments] = useState<ArchiveDocument[]>([]);
  const [backups, setBackups] = useState<LocalBackupSnapshot[]>([]);
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);

  // Offline-first default before Google OAuth authorization
  const [ocrMode, setOcrMode] = useState<OcrEngineMode>('offline');
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);

  const loadLocalState = useCallback(async () => {
    const [docs, localSettings, snapshotList] = await Promise.all([
      localDatabase.getAllDocuments(),
      localDatabase.getSystemSettings(),
      localDatabase.getBackups(),
    ]);
    setDocuments(docs);
    setBackups(snapshotList);

    let effectiveSettings = localSettings;
    try {
      const res = await fetch('/api/settings');
      if (res.ok) {
        const serverSettings = (await res.json()) as SystemSettings;
        const serverTs = Date.parse(serverSettings.updatedAt) || 0;
        const localTs = Date.parse(localSettings.updatedAt) || 0;
        if (serverTs >= localTs) {
          effectiveSettings = serverSettings;
          await localDatabase.saveSystemSettings(serverSettings);
        }
      }
    } catch {
      // Offline mode — continue cleanly with local system_settings
    }
    setSettings(effectiveSettings);
  }, []);

  useEffect(() => {
    loadLocalState();
    const unsubscribe = initDriveAuth(
      (user, token) => {
        setDriveUser(user);
        setDriveToken(token);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
      }
    );
    return () => unsubscribe();
  }, [loadLocalState]);

  const handleSaveDocument = async (doc: ArchiveDocument) => {
    await localDatabase.saveDocument(doc);
    const updated = await localDatabase.getAllDocuments();
    setDocuments(updated);
    setActiveView('archive');
  };

  const handleDeleteDocument = async (id: string) => {
    await localDatabase.deleteDocumentWithBackup(id);
    const [updatedDocs, updatedBackups] = await Promise.all([
      localDatabase.getAllDocuments(),
      localDatabase.getBackups(),
    ]);
    setDocuments(updatedDocs);
    setBackups(updatedBackups);
  };

  const handleSyncCompleted = async (
    mergedDocs: ArchiveDocument[],
    mergedSettings: SystemSettings
  ) => {
    setDocuments(mergedDocs);
    setSettings(mergedSettings);
  };

  const handleSettingsUpdated = async (next: SystemSettings) => {
    setSettings(next);
  };

  const refreshBackups = async () => {
    setBackups(await localDatabase.getBackups());
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <TopBar activeView={activeView} onNavigate={setActiveView} settings={settings} />

      {settings.announcementText && (
        <div
          className="border-b border-slate-200 px-4 py-2 text-center text-xs font-medium text-white"
          style={{ backgroundColor: settings.accentColor }}
        >
          {settings.announcementText}
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Quiet contextual summary bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{settings.tagline}</span>
          <span className="font-mono tabular-nums">
            {driveToken ? `Google Drive Connected (${driveUser?.email ?? 'Authorized'})` : 'Offline Local Mode'} ·{' '}
            {documents.length} archived document{documents.length === 1 ? '' : 's'}
          </span>
        </div>

        {activeView === 'dashboard' && (
          <DashboardOverview
            settings={settings}
            documents={documents}
            backups={backups}
            ocrMode={ocrMode}
            driveConnected={Boolean(driveToken)}
            onNavigate={setActiveView}
          />
        )}

        {activeView === 'archive' && (
          <ArchiveBrowser
            documents={documents}
            settings={settings}
            driveAccessToken={driveToken}
            onGoToScanner={() => setActiveView('scanner')}
            onDeleteDocument={handleDeleteDocument}
          />
        )}

        {activeView === 'scanner' && (
          <ScannerWorkspace
            ocrMode={ocrMode}
            onChangeOcrMode={setOcrMode}
            settings={settings}
            onSaveDocument={handleSaveDocument}
          />
        )}

        {activeView === 'sync' && (
          <CloudSyncPanel
            driveUser={driveUser}
            driveToken={driveToken}
            ocrMode={ocrMode}
            onChangeOcrMode={setOcrMode}
            onAuthChange={(user, token) => {
              setDriveUser(user);
              setDriveToken(token);
            }}
            documents={documents}
            backups={backups}
            settings={settings}
            onSyncCompleted={handleSyncCompleted}
            onBackupsChanged={refreshBackups}
          />
        )}

        {activeView === 'releases' && <ReleasesAndSharePanel settings={settings} />}

        {activeView === 'admin' && (
          <AdminConsole
            settings={settings}
            onSettingsUpdated={handleSettingsUpdated}
          />
        )}
      </main>
    </div>
  );
}
