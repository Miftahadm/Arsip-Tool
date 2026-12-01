import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as Sentry from '@sentry/node';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const SETTINGS_FILE = path.resolve(DATA_DIR, 'system_settings.json');
const ADMIN_AUTH_FILE = path.resolve(DATA_DIR, 'admin_auth.json');
const VERSION_LOG_FILE = path.resolve(ROOT_DIR, 'VERSION_LOG.json');

function isValidSentryDsn(dsn: string | undefined): dsn is string {
  if (!dsn) return false;
  const trimmed = dsn.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      Boolean(parsed.username) &&
      parsed.pathname.length > 1
    );
  } catch {
    return false;
  }
}

const sentryEnabled = isValidSentryDsn(process.env.SENTRY_DSN);
if (sentryEnabled) {
  try {
    Sentry.init({
      dsn: process.env.SENTRY_DSN!.trim(),
      tracesSampleRate: 0.2,
    });
  } catch {
    // Ignore malformed Sentry DSN so server startup remains resilient
  }
}

interface ServerSystemSettings {
  settingKey: string;
  appName: string;
  tagline: string;
  accentColor: string;
  logoDataUrl: string;
  announcementText: string;
  defaultOcrMode: 'offline' | 'cloud';
  githubRepo: string;
  apkDownloadUrl: string;
  updatedAt: string;
  updatedBy: string;
}

const DEFAULT_SETTINGS: ServerSystemSettings = {
  settingKey: 'primary',
  appName: 'ArsipTool',
  tagline: 'Offline-First Archival & Document Intelligence',
  accentColor: '#1d4ed8',
  logoDataUrl: '/src/assets/images/arsiptool_logo_1796099567842.jpg',
  announcementText: '',
  defaultOcrMode: 'offline',
  githubRepo: process.env.GITHUB_REPO || 'owner/cloud-local-ocr',
  apkDownloadUrl: '',
  updatedAt: new Date().toISOString(),
  updatedBy: 'system',
};

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readServerSettings(): ServerSystemSettings {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8')) as Partial<ServerSystemSettings>;
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch {
    // Fallback to defaults if file is unreadable
  }
  return { ...DEFAULT_SETTINGS };
}

function writeServerSettings(next: ServerSystemSettings): ServerSystemSettings {
  ensureDataDir();
  const payload: ServerSystemSettings = {
    ...DEFAULT_SETTINGS,
    ...next,
    settingKey: 'primary',
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(payload, null, 2), 'utf-8');
  return payload;
}

interface StoredAdminHash {
  salt: string;
  hash: string;
  claimedAt: string;
}

function readClaimedAdminHash(): StoredAdminHash | null {
  try {
    if (fs.existsSync(ADMIN_AUTH_FILE)) {
      return JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf-8')) as StoredAdminHash;
    }
  } catch {
    return null;
  }
  return null;
}

function hashPasscodeScrypt(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function verifyPasscode(candidate: string): boolean {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode && envPasscode.length > 0) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envPasscode).digest();
    return crypto.timingSafeEqual(a, b);
  }

  const stored = readClaimedAdminHash();
  if (!stored) return false;
  const candidateHash = Buffer.from(hashPasscodeScrypt(candidate, stored.salt), 'hex');
  const storedHash = Buffer.from(stored.hash, 'hex');
  if (candidateHash.length !== storedHash.length) return false;
  return crypto.timingSafeEqual(candidateHash, storedHash);
}

const adminSessions = new Map<string, number>();
const failedLoginTracker = new Map<string, { count: number; lastAttemptAt: number }>();

function getClientKey(req: Request): string {
  return (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const expiresAt = adminSessions.get(token);
  if (!expiresAt || Date.now() > expiresAt) {
    adminSessions.delete(token);
    res.status(401).json({ error: 'Admin session expired or invalid.' });
    return;
  }
  next();
}

async function sendTelegramAdminAlert(title: string, detail: string): Promise<boolean> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!botToken || !chatId) {
    return false;
  }

  try {
    const text = `[Cloud Local & OCR Alert]\n${title}\n\n${detail}\nTime: ${new Date().toISOString()}`;
    const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
      }),
    });
    return response.ok;
  } catch (err) {
    Sentry.captureException(err);
    return false;
  }
}

function isSafeAssetUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/src/assets/')) return true;
  if (url.startsWith('data:image/png;base64,') || url.startsWith('data:image/jpeg;base64,') || url.startsWith('data:image/webp;base64,') || url.startsWith('data:image/svg+xml;base64,')) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function createAppServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      sentryConfigured: sentryEnabled,
      telegramConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get('/api/settings', (_req, res) => {
    res.json(readServerSettings());
  });

  app.get('/api/admin/status', (req, res) => {
    const envOverride = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const claimed = Boolean(readClaimedAdminHash());
    const clientKey = getClientKey(req);
    const failed = failedLoginTracker.get(clientKey)?.count ?? 0;
    res.json({
      configured: envOverride || claimed,
      envOverride,
      locked: failed >= 5,
      failedAttempts: failed,
    });
  });

  app.post('/api/admin/claim', (req, res) => {
    const envOverride = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    if (envOverride || readClaimedAdminHash()) {
      res.status(409).json({ error: 'Admin passcode is already configured.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 4 || passcode.length > 64) {
      res.status(400).json({ error: 'Passcode must be between 4 and 64 characters.' });
      return;
    }

    ensureDataDir();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscodeScrypt(passcode, salt);
    fs.writeFileSync(
      ADMIN_AUTH_FILE,
      JSON.stringify({ salt, hash, claimedAt: new Date().toISOString() }, null, 2),
      'utf-8'
    );

    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, Date.now() + 1000 * 60 * 60 * 8);
    res.json({ token, configured: true });
  });

  app.post('/api/admin/login', async (req, res) => {
    const clientKey = getClientKey(req);
    const tracker = failedLoginTracker.get(clientKey) ?? { count: 0, lastAttemptAt: 0 };

    if (tracker.count >= 5 && Date.now() - tracker.lastAttemptAt < 5 * 60 * 1000) {
      res.status(429).json({
        error: 'Too many failed admin attempts. Temporarily locked for 5 minutes.',
        failedAttempts: tracker.count,
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }

    if (!verifyPasscode(passcode)) {
      const nextCount = tracker.count + 1;
      failedLoginTracker.set(clientKey, { count: nextCount, lastAttemptAt: Date.now() });

      if (nextCount > 3) {
        const msg = `Failed admin login threshold exceeded (${nextCount} attempts) from ${clientKey}.`;
        Sentry.captureMessage(msg, 'warning');
        await sendTelegramAdminAlert('Unauthorized Admin Access Attempt', msg);
      }

      res.status(401).json({
        error: 'Invalid admin passcode.',
        failedAttempts: nextCount,
        alertTriggered: nextCount > 3,
      });
      return;
    }

    failedLoginTracker.delete(clientKey);
    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, Date.now() + 1000 * 60 * 60 * 8);
    res.json({ token });
  });

  app.post('/api/admin/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      adminSessions.delete(authHeader.slice(7).trim());
    }
    res.json({ ok: true });
  });

  app.put('/api/settings', requireAdmin, (req, res) => {
    const body = req.body as Partial<ServerSystemSettings>;
    const current = readServerSettings();

    if (body.logoDataUrl !== undefined && !isSafeAssetUrl(body.logoDataUrl)) {
      res.status(400).json({ error: 'Invalid logo image format or URL scheme.' });
      return;
    }

    if (body.apkDownloadUrl !== undefined && body.apkDownloadUrl !== '' && !isSafeAssetUrl(body.apkDownloadUrl)) {
      res.status(400).json({ error: 'Invalid APK download URL scheme.' });
      return;
    }

    const updated = writeServerSettings({
      ...current,
      appName: typeof body.appName === 'string' && body.appName.trim() ? body.appName.trim().slice(0, 60) : current.appName,
      tagline: typeof body.tagline === 'string' ? body.tagline.trim().slice(0, 120) : current.tagline,
      accentColor:
        typeof body.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)
          ? body.accentColor
          : current.accentColor,
      logoDataUrl: typeof body.logoDataUrl === 'string' ? body.logoDataUrl : current.logoDataUrl,
      announcementText:
        typeof body.announcementText === 'string' ? body.announcementText.trim().slice(0, 220) : current.announcementText,
      defaultOcrMode: body.defaultOcrMode === 'cloud' ? 'cloud' : 'offline',
      githubRepo:
        typeof body.githubRepo === 'string' && /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(body.githubRepo.trim())
          ? body.githubRepo.trim()
          : current.githubRepo,
      apkDownloadUrl: typeof body.apkDownloadUrl === 'string' ? body.apkDownloadUrl.trim() : current.apkDownloadUrl,
      updatedBy: 'admin',
    });

    res.json(updated);
  });

  app.post('/api/ocr/cloud', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'Cloud Vision OCR requires GEMINI_API_KEY in server secrets. Switch to Offline Tesseract OCR or configure GEMINI_API_KEY.',
      });
      return;
    }

    const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
    const match = imageDataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Invalid base64 image payload for OCR.' });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
      const base64Data = match[2];

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: 'Perform high-precision OCR on this scanned document. Transcribe ALL visible text accurately preserving line breaks and table rows, suggest a concise document title, classify its category (one of: Finance & Invoices, Legal & Contracts, Identity & Records, Operations, General Archive), and estimate OCR confidence from 0 to 100.',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING, description: 'Full verbatim OCR transcription.' },
              suggestedTitle: { type: Type.STRING, description: 'Short descriptive document title.' },
              suggestedCategory: { type: Type.STRING, description: 'Document category.' },
              confidence: { type: Type.NUMBER, description: 'Estimated OCR accuracy percentage 0-100.' },
            },
            required: ['text', 'suggestedTitle', 'suggestedCategory', 'confidence'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        text?: string;
        suggestedTitle?: string;
        suggestedCategory?: string;
        confidence?: number;
      };

      res.json({
        text: parsed.text ?? '',
        suggestedTitle: parsed.suggestedTitle ?? 'Scanned Document',
        suggestedCategory: parsed.suggestedCategory ?? 'General Archive',
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 96,
      });
    } catch (err) {
      Sentry.captureException(err);
      const message = err instanceof Error ? err.message : 'Cloud Vision OCR processing failed.';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/github/releases', async (req, res) => {
    const settings = readServerSettings();
    const repoParam = typeof req.query.repo === 'string' ? req.query.repo.trim() : settings.githubRepo;
    const isValidRepo = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(repoParam);
    const repo = isValidRepo ? repoParam : 'owner/cloud-local-ocr';

    // Read local VERSION_LOG.json as deterministic fallback
    let localReleases: Array<{
      version: string;
      name: string;
      publishedAt: string;
      notes: string;
      apkUrl: string;
      releaseUrl: string;
      source: 'github_api' | 'local_version_log';
    }> = [];

    try {
      if (fs.existsSync(VERSION_LOG_FILE)) {
        const logJson = JSON.parse(fs.readFileSync(VERSION_LOG_FILE, 'utf-8')) as {
          history?: Array<{ version: string; date: string; summary: string; changes?: string[] }>;
        };
        localReleases = (logJson.history ?? []).map((entry) => ({
          version: `v${entry.version}`,
          name: `Cloud Local & OCR v${entry.version}`,
          publishedAt: entry.date,
          notes: [entry.summary, ...(entry.changes ?? []).map((c) => `• ${c}`)].join('\n'),
          apkUrl: settings.apkDownloadUrl || `https://github.com/${repo}/releases/latest`,
          releaseUrl: `https://github.com/${repo}/releases`,
          source: 'local_version_log',
        }));
      }
    } catch {
      localReleases = [];
    }

    if (repo === 'owner/cloud-local-ocr') {
      res.json({ repo, releases: localReleases });
      return;
    }

    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'cloud-local-ocr-updater',
      };
      if (process.env.GITHUB_PERSONAL_ACCESS_TOKEN?.trim()) {
        headers.Authorization = `Bearer ${process.env.GITHUB_PERSONAL_ACCESS_TOKEN.trim()}`;
      }

      const ghRes = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=5`, {
        headers,
      });

      if (!ghRes.ok) {
        res.json({ repo, releases: localReleases });
        return;
      }

      const ghData = (await ghRes.json()) as Array<{
        tag_name: string;
        name: string;
        published_at: string;
        body: string;
        html_url: string;
        assets?: Array<{ name: string; browser_download_url: string }>;
      }>;

      if (!Array.isArray(ghData) || ghData.length === 0) {
        res.json({ repo, releases: localReleases });
        return;
      }

      const mapped = ghData.map((r) => {
        const apkAsset = r.assets?.find((a) => a.name.toLowerCase().endsWith('.apk'));
        return {
          version: r.tag_name,
          name: r.name || r.tag_name,
          publishedAt: r.published_at?.slice(0, 10) || '',
          notes: r.body || 'Release build.',
          apkUrl: apkAsset?.browser_download_url || settings.apkDownloadUrl || r.html_url,
          releaseUrl: r.html_url,
          source: 'github_api' as const,
        };
      });

      res.json({ repo, releases: mapped });
    } catch (err) {
      Sentry.captureException(err);
      res.json({ repo, releases: localReleases });
    }
  });

  app.post('/api/monitoring/alert', async (req, res) => {
    const category = typeof req.body?.category === 'string' ? req.body.category : 'system';
    const message = typeof req.body?.message === 'string' ? req.body.message.slice(0, 500) : 'Unknown alert';
    const details = req.body?.details && typeof req.body.details === 'object' ? req.body.details : undefined;

    Sentry.captureMessage(`[${category}] ${message}`, {
      level: 'error',
      extra: details as Record<string, unknown> | undefined,
    });

    let telegramSent = false;
    if (category === 'mass_sync_failure' || category === 'admin_security') {
      telegramSent = await sendTelegramAdminAlert(
        `Critical Event: ${category}`,
        `${message}${details ? `\nDetails: ${JSON.stringify(details)}` : ''}`
      );
    }

    res.json({ ok: true, telegramSent });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cloud Local & OCR server listening on http://localhost:${PORT}`);
  });
}

createAppServer().catch((err) => {
  Sentry.captureException(err);
  console.error('Failed to start server:', err);
  process.exit(1);
});
