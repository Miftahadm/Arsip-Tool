/// <reference types="jest" />
import {
  countTermMatches,
  filterArchiveDocuments,
  findTextMatches,
  inferDocumentCategory,
} from '../src/lib/ocrEngine';
import {
  applyHomographyPoint,
  computeOutputDimensions,
  solveHomographyMatrix,
} from '../src/lib/perspectiveWarp';
import { mergeDocumentsSafely } from '../src/db/syncSchema';
import type { ArchiveDocument } from '../src/types/archive';

const makeDoc = (overrides: Partial<ArchiveDocument>): ArchiveDocument => ({
  id: 'doc-1',
  title: 'Test Document',
  category: 'General Archive',
  ocrText: 'Sample text',
  ocrEngine: 'tesseract-offline',
  ocrConfidence: 92,
  filterMode: 'bw_document',
  imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
  pageCount: 1,
  fileSizeBytes: 1024,
  syncStatus: 'local_only',
  checksum: 'abcd1234',
  createdAt: '2026-11-30T10:00:00Z',
  updatedAt: '2026-11-30T10:00:00Z',
  ...overrides,
});

describe('OCR Text Extraction Search & Classification Unit Tests', () => {
  it('infers document category from OCR keywords', () => {
    expect(inferDocumentCategory('INVOICE NO: GS-2023-10-0452 TOTAL DUE $4,518.31')).toBe(
      'Finance & Invoices'
    );
    expect(inferDocumentCategory('Employment Contract Agreement Signature Clause')).toBe(
      'Legal & Contracts'
    );
  });

  it('counts and locates OCR text matches across lines', () => {
    const sample = 'Line 1: Invoice GS-2023\nLine 2: Total Invoice Amount $450\nLine 3: End';
    expect(countTermMatches(sample, 'invoice')).toBe(2);
    const spans = findTextMatches(sample, 'invoice');
    expect(spans).toHaveLength(2);
    expect(spans[0].lineNumber).toBe(1);
    expect(spans[1].lineNumber).toBe(2);
  });

  it('filters archived documents by category and OCR text query', () => {
    const docs = [
      makeDoc({ id: '1', title: 'Alpha Invoice', category: 'Finance & Invoices', ocrText: 'Total $500' }),
      makeDoc({ id: '2', title: 'NDA Contract', category: 'Legal & Contracts', ocrText: 'Confidential clause' }),
    ];
    expect(filterArchiveDocuments(docs, 'confidential', 'All')).toHaveLength(1);
    expect(filterArchiveDocuments(docs, '', 'Finance & Invoices')).toHaveLength(1);
  });
});

describe('Perspective Homography & Safe Sync Unit Tests', () => {
  it('solves 2D projective homography accurately for quadrangle mapping', () => {
    const src: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
      { x: 10, y: 20 },
      { x: 110, y: 30 },
      { x: 120, y: 220 },
      { x: 5, y: 210 },
    ];
    const dst: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 200 },
      { x: 0, y: 200 },
    ];
    const h = solveHomographyMatrix(src, dst);
    const mappedTL = applyHomographyPoint(h, 10, 20);
    const mappedBR = applyHomographyPoint(h, 120, 220);

    expect(mappedTL.x).toBeCloseTo(0, 3);
    expect(mappedTL.y).toBeCloseTo(0, 3);
    expect(mappedBR.x).toBeCloseTo(100, 3);
    expect(mappedBR.y).toBeCloseTo(200, 3);
  });

  it('computes bounded output dimensions from corner polygon', () => {
    const dims = computeOutputDimensions(
      [
        { x: 0, y: 0 },
        { x: 800, y: 0 },
        { x: 800, y: 1000 },
        { x: 0, y: 1000 },
      ],
      1200
    );
    expect(dims.width).toBeGreaterThanOrEqual(320);
    expect(dims.height).toBeGreaterThanOrEqual(320);
  });

  it('merges remote and local documents non-destructively without deleting local-only scans', () => {
    const localDocs = [
      makeDoc({ id: 'local-only', title: 'Offline Scan', updatedAt: '2026-11-30T11:00:00Z' }),
      makeDoc({ id: 'shared', title: 'Local Older', updatedAt: '2026-11-30T09:00:00Z' }),
    ];
    const remoteDocs = [
      makeDoc({ id: 'shared', title: 'Cloud Newer', updatedAt: '2026-11-30T12:00:00Z' }),
      makeDoc({ id: 'cloud-only', title: 'From Phone', updatedAt: '2026-11-30T10:30:00Z' }),
    ];

    const res = mergeDocumentsSafely(localDocs, remoteDocs);
    expect(res.merged).toHaveLength(3);
    expect(res.preservedLocalOnly).toBe(1);
    expect(res.addedFromCloud).toBe(1);
    expect(res.updatedFromCloud).toBe(1);
    expect(res.merged.find((d) => d.id === 'shared')?.title).toBe('Cloud Newer');
  });
});
