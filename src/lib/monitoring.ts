import * as Sentry from '@sentry/react';

let sentryInitialized = false;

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

export function initClientMonitoring(): void {
  if (sentryInitialized) return;
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!isValidSentryDsn(dsn)) return;

  try {
    Sentry.init({
      dsn: dsn.trim(),
      tracesSampleRate: 0.2,
    });
    sentryInitialized = true;
  } catch {
    sentryInitialized = false;
  }
}

export async function reportMonitoringError(
  category: 'ocr_failure' | 'drive_sync_failure' | 'mass_sync_failure' | 'admin_security',
  message: string,
  details?: Record<string, unknown>
): Promise<void> {
  if (sentryInitialized) {
    Sentry.captureException(new Error(`[${category}] ${message}`), {
      extra: details,
    });
  }

  try {
    await fetch('/api/monitoring/alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category, message, details }),
    });
  } catch {
    // Offline or network unavailable — keep local workflow non-blocking
  }
}
