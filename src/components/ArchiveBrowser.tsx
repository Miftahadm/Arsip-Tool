import React, { useMemo, useState } from 'react';
import {
  CloudUpload,
  FileDown,
  FileSpreadsheet,
  FolderOpen,
  Search,
  Trash2,
} from 'lucide-react';
import {
  buildSearchablePdf,
  exportDocumentToSearchablePdf,
  exportDocumentsToExcel,
} from '../lib/exportEngine';
import { uploadPdfToGoogleDrive } from '../lib/googleDriveSync';
import {
  countTermMatches,
  filterArchiveDocuments,
  findTextMatches,
} from '../lib/ocrEngine';
import type { ArchiveDocument, SystemSettings } from '../types/archive';
import { ConfirmDialog } from './ConfirmDialog';

interface ArchiveBrowserProps {
  documents: ArchiveDocument[];
  settings: SystemSettings;
  driveAccessToken: string | null;
  onGoToScanner: () => void;
  onDeleteDocument: (id: string) => Promise<void>;
}

const CATEGORIES = [
  'All',
  'Finance & Invoices',
  'Legal & Contracts',
  'Identity & Records',
  'Operations',
  'General Archive',
];

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark
        key={`${idx}-${part}`}
        className="rounded bg-amber-200 px-0.5 text-slate-950"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={`${idx}-${part}`}>{part}</React.Fragment>
    )
  );
}

export const ArchiveBrowser: React.FC<ArchiveBrowserProps> = ({
  documents,
  settings,
  driveAccessToken,
  onGoToScanner,
  onDeleteDocument,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(documents[0]?.id ?? null);
  const [inDocQuery, setInDocQuery] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [confirmUploadOpen, setConfirmUploadOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredDocs = useMemo(
    () => filterArchiveDocuments(documents, searchQuery, selectedCategory),
    [documents, searchQuery, selectedCategory]
  );

  const activeDoc = useMemo(
    () => filteredDocs.find((d) => d.id === selectedDocId) ?? filteredDocs[0] ?? null,
    [filteredDocs, selectedDocId]
  );

  const activeInDocSearch = inDocQuery.trim() || searchQuery.trim();
  const inDocMatches = useMemo(
    () => (activeDoc ? findTextMatches(activeDoc.ocrText, activeInDocSearch) : []),
    [activeDoc, activeInDocSearch]
  );

  const handleConfirmDrivePdfUpload = async () => {
    setConfirmUploadOpen(false);
    if (!activeDoc || !driveAccessToken) return;
    setUploadStatus('Uploading searchable PDF to Google Drive...');
    try {
      const pdf = buildSearchablePdf(activeDoc);
      const blob = pdf.output('blob');
      const uploaded = await uploadPdfToGoogleDrive(
        driveAccessToken,
        blob,
        `${activeDoc.title.replace(/[^a-z0-9-_]+/gi, '_')}_searchable.pdf`
      );
      setUploadStatus(`Uploaded "${uploaded.name}" to your Google Drive.`);
    } catch (err) {
      setUploadStatus(err instanceof Error ? err.message : 'Drive upload failed.');
    }
  };

  return (
    <section className="space-y-6">
      {/* Header & Batch Export */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Document Archive &amp; OCR Search
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Search across offline scans, inspect PDF text layers, and export spreadsheets or searchable PDFs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={filteredDocs.length === 0}
            onClick={() => exportDocumentsToExcel(filteredDocs)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Export Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search document titles or extracted OCR text..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State vs Split Workspace */}
      {filteredDocs.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900">
          <FolderOpen className="h-10 w-10 text-slate-400" />
          <h2 className="mt-4 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            {documents.length === 0 ? 'No archived documents yet' : 'No matching documents found'}
          </h2>
          <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
            {documents.length === 0
              ? 'Scan a document with perspective correction and OCR extraction to store it in your offline-first archive.'
              : 'Try clearing your search filter or switching archive categories.'}
          </p>
          {documents.length === 0 && (
            <button
              type="button"
              onClick={onGoToScanner}
              className="mt-5 rounded-lg px-4 py-2 text-sm font-medium text-white"
              style={{ backgroundColor: settings.accentColor }}
            >
              Scan First Document
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Left Document List */}
          <div className="lg:col-span-5 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {filteredDocs.map((doc) => {
              const isSelected = activeDoc?.id === doc.id;
              const matchCount = searchQuery.trim()
                ? countTermMatches(doc.ocrText, searchQuery)
                : 0;

              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setSelectedDocId(doc.id)}
                  className={`flex w-full items-start gap-3 p-4 text-left transition-colors ${
                    isSelected
                      ? 'bg-slate-50 dark:bg-slate-800/70'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <img
                    src={doc.imageDataUrl}
                    alt={doc.title}
                    className="h-14 w-11 shrink-0 rounded border border-slate-200 object-cover dark:border-slate-700"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {doc.title}
                      </h3>
                      <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                        {doc.ocrConfidence}%
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                      {doc.category} · {doc.createdAt.slice(0, 10)} ·{' '}
                      {doc.syncStatus === 'synced' ? 'Synced' : 'Local Only'}
                      {matchCount > 0 ? ` · ${matchCount} match${matchCount === 1 ? '' : 'es'}` : ''}
                    </p>
                    <p className="mt-1.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                      {doc.ocrText || 'No OCR transcript recorded.'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Inspector & In-PDF Text Search Viewer */}
          {activeDoc && (
            <div className="lg:col-span-7 space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {activeDoc.title}
                  </h2>
                  <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                    {activeDoc.category} · {activeDoc.ocrEngine} · Checksum {activeDoc.checksum}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => exportDocumentToSearchablePdf(activeDoc)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    <span>Export Searchable PDF</span>
                  </button>

                  {driveAccessToken && (
                    <button
                      type="button"
                      onClick={() => setConfirmUploadOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
                      style={{ backgroundColor: settings.accentColor }}
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      <span>Upload PDF to Drive</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(activeDoc.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 whitespace-nowrap shrink-0 dark:border-red-900/50 dark:bg-slate-800 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              {uploadStatus && (
                <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-300">
                  {uploadStatus}
                </p>
              )}

              {/* In-Document & PDF Searchable Layer Finder */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={inDocQuery}
                    onChange={(e) => setInDocQuery(e.target.value)}
                    placeholder="Find text inside this document & PDF layer..."
                    className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {activeInDocSearch
                    ? `${inDocMatches.length} match${inDocMatches.length === 1 ? '' : 'es'} in PDF text`
                    : 'Searchable PDF layer ready'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                  <img
                    src={activeDoc.imageDataUrl}
                    alt={activeDoc.title}
                    className="max-h-96 w-auto object-contain"
                  />
                </div>

                <div className="max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                  {activeDoc.ocrText
                    ? renderHighlightedText(activeDoc.ocrText, activeInDocSearch)
                    : 'No extracted text stored for this document.'}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmUploadOpen}
        title="Upload Searchable PDF to Google Drive?"
        description={`This will create "${activeDoc?.title ?? 'Document'}_searchable.pdf" inside your Google Drive using your authorized session.`}
        confirmLabel="Upload PDF"
        details={[
          'Includes rectified scan image and invisible searchable OCR text layer',
          'Only writes files created by Cloud Local & OCR (drive.file scope)',
        ]}
        onConfirm={handleConfirmDrivePdfUpload}
        onCancel={() => setConfirmUploadOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title="Delete Document From Local Archive?"
        description="A safety backup snapshot will be created automatically in local storage before removing this document."
        confirmLabel="Backup & Delete"
        tone="danger"
        onConfirm={async () => {
          if (confirmDeleteId) {
            await onDeleteDocument(confirmDeleteId);
            setConfirmDeleteId(null);
          }
        }}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </section>
  );
};
