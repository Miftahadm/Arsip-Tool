import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Share2,
  Smartphone,
} from 'lucide-react';
import type { GitHubReleaseInfo, SystemSettings } from '../types/archive';

interface ReleasesAndSharePanelProps {
  settings: SystemSettings;
}

export const ReleasesAndSharePanel: React.FC<ReleasesAndSharePanelProps> = ({ settings }) => {
  const [releases, setReleases] = useState<GitHubReleaseInfo[]>([]);
  const [repo, setRepo] = useState(settings.githubRepo);
  const [isLoading, setIsLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const loadReleases = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(
        `/api/github/releases?repo=${encodeURIComponent(settings.githubRepo)}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          repo: string;
          releases: GitHubReleaseInfo[];
        };
        setRepo(data.repo);
        setReleases(data.releases ?? []);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReleases();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.githubRepo, settings.apkDownloadUrl]);

  const latestRelease = releases[0];
  const apkUrl =
    settings.apkDownloadUrl ||
    latestRelease?.apkUrl ||
    `${window.location.origin}/releases/cloud-local-ocr-latest.apk`;

  const shareText = `${settings.appName} (${latestRelease?.version || 'v1.2.0'}) — Offline-first document scanner, perspective correction & Google Drive OCR archive.\nDownload Android APK: ${apkUrl}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  const handleCopyShareText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            GitHub Releases &amp; Android APK Distribution
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Automated release tracking from <span className="font-mono">{repo}</span> with direct WhatsApp APK sharing.
          </p>
        </div>

        <button
          type="button"
          onClick={loadReleases}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Check Updates</span>
        </button>
      </div>

      {/* Primary APK Share Card */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Share Android APK via WhatsApp
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Distribute the latest Capacitor-built APK directly to field staff or client devices.
              </p>
            </div>
            <Smartphone className="h-5 w-5 shrink-0 text-slate-400" />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs break-all text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
            {apkUrl}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
            >
              <Share2 className="h-4 w-4" />
              <span>Share via WhatsApp</span>
            </a>

            <a
              href={apkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-4 w-4" />
              <span>Download APK</span>
            </a>

            <button
              type="button"
              onClick={handleCopyShareText}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>
        </div>

        {/* Version History / GitHub Releases Feed */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Release Changelog &amp; Auto-Update Feed
          </h2>

          {isLoading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
                />
              ))}
            </div>
          ) : releases.length === 0 ? (
            <p className="text-sm text-slate-500">No release metadata found.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {releases.map((rel) => (
                <article key={rel.version} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {rel.name}
                    </h3>
                    <div className="flex items-center gap-3 text-xs text-slate-500 font-mono tabular-nums">
                      <span>{rel.version}</span>
                      <span aria-hidden="true">·</span>
                      <span>{rel.publishedAt}</span>
                      <span aria-hidden="true">·</span>
                      <span>{rel.source === 'github_api' ? 'GitHub API' : 'Local Log'}</span>
                    </div>
                  </div>
                  <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {rel.notes}
                  </p>
                  <div className="mt-2.5 flex items-center gap-4 text-xs">
                    <a
                      href={rel.releaseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
                    >
                      <span>View Release</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
