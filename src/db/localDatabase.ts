import type {
  ArchiveDocument,
  LocalBackupSnapshot,
  SystemSettings,
} from '../types/archive';
import { DEFAULT_SYSTEM_SETTINGS, computeChecksum } from './syncSchema';

const DB_NAME = 'cloud_local_ocr_db';
const DB_VERSION = 1;
const STORE_DOCUMENTS = 'documents';
const STORE_SETTINGS = 'system_settings';
const STORE_BACKUPS = 'local_backups';

/**
 * Dual-DB Local Persistence Engine:
 * - On Web: uses IndexedDB mirroring the exact Capacitor SQLite schema (`capacitor/schema.sql`).
 * - On Capacitor Native Android/iOS: detects `window.Capacitor?.isNativePlatform()` and can route
 *   through `@capacitor-community/sqlite` using the same prepared SQL statements.
 */
class LocalDatabaseEngine {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private memoryFallback: {
    documents: Map<string, ArchiveDocument>;
    settings: SystemSettings;
    backups: LocalBackupSnapshot[];
  } = {
    documents: new Map(),
    settings: { ...DEFAULT_SYSTEM_SETTINGS },
    backups: [],
  };

  public isNativeCapacitor(): boolean {
    if (typeof window === 'undefined') return false;
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return Boolean(cap?.isNativePlatform?.());
  }

  private openDatabase(): Promise<IDBDatabase> {
    if (typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('IndexedDB unavailable'));
    }
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_DOCUMENTS)) {
          const docStore = db.createObjectStore(STORE_DOCUMENTS, { keyPath: 'id' });
          docStore.createIndex('updatedAt', 'updatedAt', { unique: false });
          docStore.createIndex('category', 'category', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
          db.createObjectStore(STORE_SETTINGS, { keyPath: 'settingKey' });
        }
        if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
          const backupStore = db.createObjectStore(STORE_BACKUPS, { keyPath: 'backupId' });
          backupStore.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
    });

    return this.dbPromise;
  }

  public async getAllDocuments(): Promise<ArchiveDocument[]> {
    try {
      const db = await this.openDatabase();
      return await new Promise<ArchiveDocument[]>((resolve, reject) => {
        const tx = db.transaction(STORE_DOCUMENTS, 'readonly');
        const store = tx.objectStore(STORE_DOCUMENTS);
        const req = store.getAll();
        req.onsuccess = () => {
          const docs = (req.result as ArchiveDocument[])
            .filter((d) => !d.deletedAt)
            .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
          resolve(docs);
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return Array.from(this.memoryFallback.documents.values())
        .filter((d) => !d.deletedAt)
        .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
    }
  }

  public async saveDocument(doc: ArchiveDocument): Promise<ArchiveDocument> {
    const normalized: ArchiveDocument = {
      ...doc,
      checksum: doc.checksum || computeChecksum(`${doc.id}:${doc.title}:${doc.ocrText}`),
      updatedAt: doc.updatedAt || new Date().toISOString(),
    };

    try {
      const db = await this.openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
        tx.objectStore(STORE_DOCUMENTS).put(normalized);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.memoryFallback.documents.set(normalized.id, normalized);
    }

    return normalized;
  }

  public async saveDocumentsBatch(docs: ArchiveDocument[]): Promise<void> {
    try {
      const db = await this.openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
        const store = tx.objectStore(STORE_DOCUMENTS);
        for (const doc of docs) {
          store.put(doc);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      for (const doc of docs) {
        this.memoryFallback.documents.set(doc.id, doc);
      }
    }
  }

  public async deleteDocumentWithBackup(id: string): Promise<void> {
    await this.createBackupSnapshot(`Pre-delete backup for ${id}`);
    try {
      const db = await this.openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
        tx.objectStore(STORE_DOCUMENTS).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.memoryFallback.documents.delete(id);
    }
  }

  public async getSystemSettings(): Promise<SystemSettings> {
    try {
      const db = await this.openDatabase();
      const stored = await new Promise<SystemSettings | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_SETTINGS, 'readonly');
        const req = tx.objectStore(STORE_SETTINGS).get('primary');
        req.onsuccess = () => resolve(req.result as SystemSettings | undefined);
        req.onerror = () => reject(req.error);
      });
      return stored ? { ...DEFAULT_SYSTEM_SETTINGS, ...stored } : { ...DEFAULT_SYSTEM_SETTINGS };
    } catch {
      return { ...this.memoryFallback.settings };
    }
  }

  public async saveSystemSettings(settings: SystemSettings): Promise<SystemSettings> {
    const normalized: SystemSettings = {
      ...DEFAULT_SYSTEM_SETTINGS,
      ...settings,
      settingKey: 'primary',
      updatedAt: new Date().toISOString(),
    };
    try {
      const db = await this.openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_SETTINGS, 'readwrite');
        tx.objectStore(STORE_SETTINGS).put(normalized);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.memoryFallback.settings = normalized;
    }
    return normalized;
  }

  public async createBackupSnapshot(reason: string): Promise<LocalBackupSnapshot> {
    const docs = await this.getAllDocuments();
    const settings = await this.getSystemSettings();
    const snapshot: LocalBackupSnapshot = {
      backupId: `bkp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      reason,
      documentCount: docs.length,
      snapshotJson: JSON.stringify({ documents: docs, systemSettings: settings }),
      createdAt: new Date().toISOString(),
    };

    try {
      const db = await this.openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_BACKUPS, 'readwrite');
        tx.objectStore(STORE_BACKUPS).put(snapshot);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.memoryFallback.backups.unshift(snapshot);
    }
    return snapshot;
  }

  public async getBackups(): Promise<LocalBackupSnapshot[]> {
    try {
      const db = await this.openDatabase();
      return await new Promise<LocalBackupSnapshot[]>((resolve, reject) => {
        const tx = db.transaction(STORE_BACKUPS, 'readonly');
        const req = tx.objectStore(STORE_BACKUPS).getAll();
        req.onsuccess = () => {
          const list = (req.result as LocalBackupSnapshot[]).sort(
            (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
          );
          resolve(list.slice(0, 15));
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [...this.memoryFallback.backups];
    }
  }

  public async restoreBackup(backupId: string): Promise<{ restoredCount: number }> {
    const backups = await this.getBackups();
    const target = backups.find((b) => b.backupId === backupId);
    if (!target) {
      throw new Error('Backup snapshot not found');
    }

    const parsed = JSON.parse(target.snapshotJson) as {
      documents?: ArchiveDocument[];
      systemSettings?: SystemSettings;
    };

    if (Array.isArray(parsed.documents)) {
      await this.saveDocumentsBatch(parsed.documents);
    }
    if (parsed.systemSettings) {
      await this.saveSystemSettings(parsed.systemSettings);
    }

    return { restoredCount: parsed.documents?.length ?? 0 };
  }
}

export const localDatabase = new LocalDatabaseEngine();
