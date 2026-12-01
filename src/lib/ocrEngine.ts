import { createWorker } from 'tesseract.js';
import type { ArchiveDocument, OcrEngineMode } from '../types/archive';
import { reportMonitoringError } from './monitoring';

export interface OcrResult {
  text: string;
  confidence: number;
  engineLabel: string;
  suggestedTitle?: string;
  suggestedCategory?: string;
}

export interface TextMatchSpan {
  index: number;
  length: number;
  lineNumber: number;
  preview: string;
}

export async function runDocumentOcr(
  imageDataUrl: string,
  mode: OcrEngineMode,
  onProgress?: (progress: number, status: string) => void
): Promise<OcrResult> {
  if (mode === 'cloud') {
    onProgress?.(25, 'Sending scan to Cloud Vision OCR...');
    try {
      const res = await fetch('/api/ocr/cloud', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `Cloud OCR failed (${res.status})`);
      }

      const data = (await res.json()) as {
        text: string;
        confidence: number;
        suggestedTitle?: string;
        suggestedCategory?: string;
      };
      onProgress?.(100, 'Cloud Vision OCR complete');

      return {
        text: data.text?.trim() || '',
        confidence: typeof data.confidence === 'number' ? data.confidence : 96,
        engineLabel: 'cloud-gemini-vision',
        suggestedTitle: data.suggestedTitle,
        suggestedCategory: data.suggestedCategory,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown Cloud OCR error';
      await reportMonitoringError('ocr_failure', msg, { mode: 'cloud' });
      throw err;
    }
  }

  // Offline-first Client-Side OCR via Tesseract.js
  onProgress?.(10, 'Initializing offline Tesseract worker...');
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    worker = await createWorker('eng', 1, {
      logger: (m: { status?: string; progress?: number }) => {
        if (typeof m.progress === 'number') {
          onProgress?.(Math.min(95, Math.round(15 + m.progress * 80)), m.status || 'Recognizing text...');
        }
      },
    });

    const result = await worker.recognize(imageDataUrl);
    onProgress?.(100, 'Offline OCR complete');

    const extracted = (result.data?.text ?? '').trim();
    const confidence = Math.round(result.data?.confidence ?? 0);
    const firstNonEmptyLine =
      extracted
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length >= 4) || 'Scanned Document';

    return {
      text: extracted,
      confidence,
      engineLabel: 'tesseract-offline',
      suggestedTitle: firstNonEmptyLine.slice(0, 64),
      suggestedCategory: inferDocumentCategory(extracted),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Offline Tesseract OCR error';
    await reportMonitoringError('ocr_failure', msg, { mode: 'offline' });
    throw err;
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }
}

export function inferDocumentCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/(invoice|receipt|subtotal|total due|tax|payment|qty|unit price)/.test(lower)) {
    return 'Finance & Invoices';
  }
  if (/(contract|agreement|hereby|signature|terms|clause)/.test(lower)) {
    return 'Legal & Contracts';
  }
  if (/(identity|passport|license|id no|date of birth|nik|ktp)/.test(lower)) {
    return 'Identity & Records';
  }
  if (/(report|summary|memo|minutes|agenda)/.test(lower)) {
    return 'Operations';
  }
  return 'General Archive';
}

export function countTermMatches(text: string, query: string): number {
  const q = query.trim();
  if (!q || !text) return 0;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = text.match(new RegExp(escaped, 'gi'));
  return matches ? matches.length : 0;
}

export function findTextMatches(text: string, query: string): TextMatchSpan[] {
  const q = query.trim().toLowerCase();
  if (!q || !text) return [];

  const lines = text.split(/\r?\n/);
  const spans: TextMatchSpan[] = [];
  let runningOffset = 0;

  lines.forEach((line, idx) => {
    const lowerLine = line.toLowerCase();
    let searchPos = 0;
    while (searchPos < lowerLine.length) {
      const found = lowerLine.indexOf(q, searchPos);
      if (found === -1) break;
      spans.push({
        index: runningOffset + found,
        length: q.length,
        lineNumber: idx + 1,
        preview: line.trim(),
      });
      searchPos = found + q.length;
    }
    runningOffset += line.length + 1;
  });

  return spans;
}

export function filterArchiveDocuments(
  docs: ArchiveDocument[],
  searchQuery: string,
  category: string
): ArchiveDocument[] {
  const q = searchQuery.trim().toLowerCase();
  return docs.filter((doc) => {
    if (category !== 'All' && doc.category !== category) {
      return false;
    }
    if (!q) return true;
    return (
      doc.title.toLowerCase().includes(q) ||
      doc.category.toLowerCase().includes(q) ||
      doc.ocrText.toLowerCase().includes(q)
    );
  });
}
