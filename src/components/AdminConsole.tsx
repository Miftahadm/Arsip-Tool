import React, { useEffect, useState } from 'react';
import { Lock, LogOut, Save, ShieldAlert, Upload } from 'lucide-react';
import { localDatabase } from '../db/localDatabase';
import type { AdminStatus, OcrEngineMode, SystemSettings } from '../types/archive';

interface AdminConsoleProps {
  settings: SystemSettings;
  onSettingsUpdated: (next: SystemSettings) => Promise<void>;
}

const DEFAULT_LOGO_PATH = '/src/assets/images/arsiptool_logo_1796099567842.jpg';

export const AdminConsole: React.FC<AdminConsoleProps> = ({
  settings,
  onSettingsUpdated,
}) => {
  const [adminStatus, setAdminStatus] = useState<AdminStatus | null>(null);
  // Session token kept strictly in React state memory
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [passcode, setPasscode] = useState('');
  const [claimConfirm, setClaimConfirm] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [draft, setDraft] = useState<SystemSettings>(settings);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const fetchAdminStatus = async () => {
    try {
      const res = await fetch('/api/admin/status');
      if (res.ok) {
        setAdminStatus((await res.json()) as AdminStatus);
      }
    } catch {
      setAuthError('Unable to reach server admin status endpoint.');
    }
  };

  useEffect(() => {
    fetchAdminStatus();
  }, []);

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (passcode.trim().length < 4) {
      setAuthError('Passcode must be at least 4 characters.');
      return;
    }
    if (passcode !== claimConfirm) {
      setAuthError('Passcodes do not match.');
      return;
    }

    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Failed to configure admin passcode.');
      }
      setAdminToken(data.token);
      setPasscode('');
      setClaimConfirm('');
      await fetchAdminStatus();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Claim failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = (await res.json()) as {
        token?: string;
        error?: string;
        failedAttempts?: number;
        alertTriggered?: boolean;
      };
      if (!res.ok || !data.token) {
        await fetchAdminStatus();
        throw new Error(
          data.alertTriggered
            ? `${data.error} Security alert dispatched to Telegram admin webhook.`
            : data.error || 'Invalid passcode.'
        );
      }
      setAdminToken(data.token);
      setPasscode('');
      await fetchAdminStatus();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    setAdminToken(null);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraft((prev) => ({ ...prev, logoDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSaveMessage('');
    setSaveError('');

    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(draft),
      });
      const data = (await res.json()) as SystemSettings & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update settings.');
      }
      await localDatabase.saveSystemSettings(data);
      await onSettingsUpdated(data);
      setSaveMessage('System UI settings & logo distributed to server and local database.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  if (!adminToken) {
    const needsFirstRunClaim = adminStatus && !adminStatus.configured && !adminStatus.envOverride;

    return (
      <section className="mx-auto max-w-md py-8">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                {needsFirstRunClaim ? 'Initialize Admin Passcode' : 'Central Admin Console'}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {needsFirstRunClaim
                  ? 'First-run setup: define the server-verified admin passcode (for example 2011) to manage UI branding, logos, and update feeds.'
                  : 'Enter your server-verified admin passcode to edit branding, custom logo assets, and release distribution settings.'}
              </p>
            </div>
          </div>

          {adminStatus && adminStatus.failedAttempts > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Failed attempts: {adminStatus.failedAttempts}. Exceeding 3 invalid attempts triggers the Telegram security alert webhook.
              </span>
            </div>
          )}

          {authError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {authError}
            </p>
          )}

          <form onSubmit={needsFirstRunClaim ? handleClaimAdmin : handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="admin-passcode-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {needsFirstRunClaim ? 'New Admin Passcode' : 'Admin Passcode'}
              </label>
              <input
                id="admin-passcode-input"
                type="password"
                autoComplete="current-password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter passcode"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            {needsFirstRunClaim && (
              <div>
                <label
                  htmlFor="admin-passcode-confirm"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Confirm Passcode
                </label>
                <input
                  id="admin-passcode-confirm"
                  type="password"
                  value={claimConfirm}
                  onChange={(e) => setClaimConfirm(e.target.value)}
                  placeholder="Re-enter passcode"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-lg px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: settings.accentColor }}
            >
              {authBusy
                ? 'Verifying...'
                : needsFirstRunClaim
                ? 'Save & Unlock Admin Console'
                : 'Unlock Admin Console'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Admin UI &amp; Asset Management
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Changes saved to <span className="font-mono">system_settings</span> distribute across all connected clients and Google Drive AppData sync.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <LogOut className="h-4 w-4" />
          <span>Lock Console</span>
        </button>
      </div>

      {saveMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {saveMessage}
        </div>
      )}

      {saveError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {saveError}
        </div>
      )}

      <form
        onSubmit={handleSaveSettings}
        className="grid grid-cols-1 gap-6 lg:grid-cols-12"
      >
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Brand Identity &amp; Workspace Copy
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Application Name
              </label>
              <input
                type="text"
                value={draft.appName}
                onChange={(e) => setDraft({ ...draft, appName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Accent Color
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="color"
                  value={draft.accentColor}
                  onChange={(e) => setDraft({ ...draft, accentColor: e.target.value })}
                  className="h-9 w-12 cursor-pointer rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700"
                />
                <input
                  type="text"
                  value={draft.accentColor}
                  onChange={(e) => setDraft({ ...draft, accentColor: e.target.value })}
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Workspace Tagline
            </label>
            <input
              type="text"
              value={draft.tagline}
              onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Global Announcement Banner (Optional)
            </label>
            <input
              type="text"
              value={draft.announcementText}
              onChange={(e) => setDraft({ ...draft, announcementText: e.target.value })}
              placeholder="Leave empty to hide banner"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Default OCR Engine
              </label>
              <select
                value={draft.defaultOcrMode}
                onChange={(e) =>
                  setDraft({ ...draft, defaultOcrMode: e.target.value as OcrEngineMode })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="offline">Offline Tesseract (Recommended Default)</option>
                <option value="cloud">Online Cloud Vision</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                GitHub Releases Repository
              </label>
              <input
                type="text"
                value={draft.githubRepo}
                onChange={(e) => setDraft({ ...draft, githubRepo: e.target.value })}
                placeholder="owner/repo"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Custom APK Download URL Override (Optional)
            </label>
            <input
              type="url"
              value={draft.apkDownloadUrl}
              onChange={(e) => setDraft({ ...draft, apkDownloadUrl: e.target.value })}
              placeholder="https://github.com/owner/repo/releases/latest/download/app-release.apk"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Dynamic Logo Asset Manager */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Dynamic Brand Logo Asset
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upload a PNG, JPG, or SVG emblem. It is stored in <span className="font-mono">system_settings</span> and propagated dynamically across the header and connected devices.
          </p>

          <div className="flex items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <img
              src={draft.logoDataUrl || DEFAULT_LOGO_PATH}
              alt="Dynamic brand logo preview"
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-lg border border-slate-200 bg-white object-cover dark:border-slate-700"
            />
            <div className="space-y-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Custom Logo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setDraft({ ...draft, logoDataUrl: DEFAULT_LOGO_PATH })}
                className="block text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Reset to Default Brand Mark
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: draft.accentColor }}
          >
            <Save className="h-4 w-4" />
            <span>Save &amp; Distribute Settings</span>
          </button>
        </div>
      </form>
    </section>
  );
};
