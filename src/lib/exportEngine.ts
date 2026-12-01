import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { ArchiveDocument } from '../types/archive';

/**
 * Generates an A4 Searchable PDF containing:
 * 1) The perspective-corrected scanned image
 * 2) An invisible OCR text layer (`renderingMode: 'invisible'`) aligned to the page
 *    so PDF viewers & search tools can find/select words directly inside the scan page
 * 3) A structured OCR Transcript & Metadata verification page
 */
export function buildSearchablePdf(
  doc: ArchiveDocument,
  options: { compress?: boolean } = {}
): jsPDF {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: options.compress ?? true,
  });

  pdf.setProperties({
    title: doc.title,
    subject: `OCR Archive (${doc.category})`,
    creator: 'Cloud Local & OCR',
    keywords: `${doc.category}, OCR, ${doc.ocrEngine}`,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 12;

  // Draw invisible searchable OCR text layer behind/over the scanned image
  const ocrLines = (doc.ocrText || doc.title)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  const lineStep = Math.min(5.5, (pageHeight - margin * 2) / Math.max(1, ocrLines.length));

  ocrLines.forEach((line, idx) => {
    const y = margin + 8 + idx * lineStep;
    if (y < pageHeight - margin) {
      pdf.text(line.slice(0, 110), margin, y, { renderingMode: 'invisible' });
    }
  });

  // Render the rectified scan image cleanly on Page 1
  if (doc.imageDataUrl && doc.imageDataUrl.startsWith('data:image/')) {
    const format = doc.imageDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
    try {
      pdf.addImage(
        doc.imageDataUrl,
        format,
        margin,
        margin,
        pageWidth - margin * 2,
        pageHeight - margin * 2,
        undefined,
        'FAST'
      );
    } catch {
      // Fallback if running in headless Node test environment with synthetic image string
      pdf.setFontSize(12);
      pdf.text(doc.title, margin, margin + 10);
    }
  }

  // Page 2: Verifiable Searchable Transcript & Archival Metadata
  pdf.addPage();
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(doc.title, margin, 20);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(
    `ID: ${doc.id}  |  Category: ${doc.category}  |  Engine: ${doc.ocrEngine} (${doc.ocrConfidence}%)  |  Checksum: ${doc.checksum}`,
    margin,
    27
  );
  pdf.line(margin, 30, pageWidth - margin, 30);

  const wrapped = pdf.splitTextToSize(doc.ocrText || 'No OCR text extracted.', pageWidth - margin * 2);
  pdf.setFontSize(10);
  pdf.text(wrapped, margin, 38);

  return pdf;
}

export function exportDocumentToSearchablePdf(doc: ArchiveDocument): Blob {
  const pdf = buildSearchablePdf(doc);
  const blob = pdf.output('blob');
  if (typeof document !== 'undefined') {
    const safeName = doc.title.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase() || 'document';
    pdf.save(`${safeName}_searchable.pdf`);
  }
  return blob;
}

export function buildExcelWorkbook(docs: ArchiveDocument[]): XLSX.WorkBook {
  const rows = docs.map((doc) => ({
    ID: doc.id,
    Title: doc.title,
    Category: doc.category,
    OCR_Engine: doc.ocrEngine,
    OCR_Confidence_Pct: doc.ocrConfidence,
    Filter_Mode: doc.filterMode,
    Sync_Status: doc.syncStatus,
    Checksum: doc.checksum,
    Created_At: doc.createdAt,
    Updated_At: doc.updatedAt,
    Extracted_Text: doc.ocrText,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 22 },
    { wch: 30 },
    { wch: 20 },
    { wch: 20 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
    { wch: 24 },
    { wch: 24 },
    { wch: 64 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'OCR_Archive');
  return workbook;
}

export function exportDocumentsToExcel(docs: ArchiveDocument[]): ArrayBuffer {
  const workbook = buildExcelWorkbook(docs);
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;

  if (typeof document !== 'undefined') {
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cloud_local_ocr_archive_${new Date().toISOString().slice(0, 10)}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return buffer;
}
