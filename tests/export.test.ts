/// <reference types="jest" />
import * as XLSX from 'xlsx';
import { buildExcelWorkbook, buildSearchablePdf } from '../src/lib/exportEngine';
import type { ArchiveDocument } from '../src/types/archive';

const sampleDoc: ArchiveDocument = {
  id: 'doc-export-1',
  title: 'Archival Receipt GS-2023',
  category: 'Finance & Invoices',
  ocrText: 'GLOBAL SOLUTIONS INC.\nINVOICE NO: GS-2023-10-0452\nTOTAL DUE: $4,518.31',
  ocrEngine: 'tesseract-offline',
  ocrConfidence: 95,
  filterMode: 'bw_document',
  imageDataUrl: '',
  pageCount: 1,
  fileSizeBytes: 2048,
  syncStatus: 'local_only',
  checksum: '99aabbcc',
  createdAt: '2026-11-30T12:00:00Z',
  updatedAt: '2026-11-30T12:00:00Z',
};

describe('PDF & Excel Export Integration Tests', () => {
  it('generates a multi-page Searchable PDF containing the extracted OCR text', () => {
    const pdf = buildSearchablePdf(sampleDoc, { compress: false });
    const pdfRaw = pdf.output('datauristring');
    expect(pdfRaw.startsWith('data:application/pdf')).toBe(true);
    expect(pdf.getNumberOfPages()).toBe(2);

    const arrayBuffer = pdf.output('arraybuffer');
    const pdfText = Buffer.from(arrayBuffer).toString('latin1');
    expect(pdfText).toContain('3 Tr');
    expect(pdfText).toContain('GS-2023-10-0452');
    expect(pdfText).toContain('GLOBAL SOLUTIONS INC.');
  });

  it('builds a valid Excel (.xlsx) workbook with OCR_Archive sheet and structured rows', () => {
    const wb = buildExcelWorkbook([sampleDoc]);
    expect(wb.SheetNames).toContain('OCR_Archive');

    const sheet = wb.Sheets['OCR_Archive'];
    const parsedRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    expect(parsedRows).toHaveLength(1);
    expect(parsedRows[0].Title).toBe('Archival Receipt GS-2023');
    expect(parsedRows[0].OCR_Confidence_Pct).toBe(95);
    expect(String(parsedRows[0].Extracted_Text)).toContain('$4,518.31');
  });
});
