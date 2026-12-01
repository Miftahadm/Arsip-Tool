import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FileDown,
  FileText,
  RotateCcw,
  ScanText,
  Sparkles,
  Upload,
} from 'lucide-react';
import { computeChecksum } from '../db/syncSchema';
import { exportDocumentToSearchablePdf } from '../lib/exportEngine';
import { inferDocumentCategory, runDocumentOcr } from '../lib/ocrEngine';
import { warpDocumentPerspective } from '../lib/perspectiveWarp';
import type {
  ArchiveDocument,
  OcrEngineMode,
  Point2D,
  ScanFilterMode,
  SystemSettings,
} from '../types/archive';

const SAMPLE_SCAN_URL = '/src/assets/images/sample_invoice_scan_1796075924265.jpg';

const DEFAULT_SAMPLE_CORNERS: [Point2D, Point2D, Point2D, Point2D] = [
  { x: 0.24, y: 0.09 },
  { x: 0.94, y: 0.17 },
  { x: 0.78, y: 0.92 },
  { x: 0.06, y: 0.83 },
];

const FULL_CORNERS: [Point2D, Point2D, Point2D, Point2D] = [
  { x: 0.06, y: 0.06 },
  { x: 0.94, y: 0.06 },
  { x: 0.94, y: 0.94 },
  { x: 0.06, y: 0.94 },
];

interface ScannerWorkspaceProps {
  ocrMode: OcrEngineMode;
  onChangeOcrMode: (mode: OcrEngineMode) => void;
  settings: SystemSettings;
  onSaveDocument: (doc: ArchiveDocument) => Promise<void>;
}

export const ScannerWorkspace: React.FC<ScannerWorkspaceProps> = ({
  ocrMode,
  onChangeOcrMode,
  settings,
  onSaveDocument,
}) => {
  const [sourceUrl, setSourceUrl] = useState<string>(SAMPLE_SCAN_URL);
  const [corners, setCorners] = useState<[Point2D, Point2D, Point2D, Point2D]>(DEFAULT_SAMPLE_CORNERS);
  const [activeCornerIdx, setActiveCornerIdx] = useState<number | null>(null);
  const [filterMode, setFilterMode] = useState<ScanFilterMode>('magic_color');
  const [warpedUrl, setWarpedUrl] = useState<string>('');
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [ocrStatus, setOcrStatus] = useState<string>('');
  const [isProcessingOcr, setIsProcessingOcr] = useState<boolean>(false);
  const [ocrError, setOcrError] = useState<string>('');

  const [title, setTitle] = useState<string>('Archival Receipt & Invoice GS-2023-10-0452');
  const [category, setCategory] = useState<string>('Finance & Invoices');
  const [ocrText, setOcrText] = useState<string>('');
  const [ocrConfidence, setOcrConfidence] = useState<number>(0);
  const [usedEngine, setUsedEngine] = useState<string>('tesseract-offline');
  const [saveMessage, setSaveMessage] = useState<string>('');

  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Load image into memory and draw corner overlay
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImageRef.current = img;
      drawInteractiveCanvas();
      applyPerspectiveWarp();
    };
    img.src = sourceUrl;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceUrl]);

  useEffect(() => {
    drawInteractiveCanvas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [corners, activeCornerIdx]);

  useEffect(() => {
    if (loadedImageRef.current) {
      applyPerspectiveWarp();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterMode]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  function drawInteractiveCanvas() {
    const canvas = canvasRef.current;
    const img = loadedImageRef.current;
    if (!canvas || !img) return;

    const maxDisplayW = 680;
    const ratio = img.naturalHeight / Math.max(1, img.naturalWidth);
    const w = Math.min(maxDisplayW, img.naturalWidth);
    const h = Math.round(w * ratio);

    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(img, 0, 0, w, h);

    // Subtle dark vignette outside crop polygon
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.moveTo(corners[0].x * w, corners[0].y * h);
    ctx.lineTo(corners[3].x * w, corners[3].y * h);
    ctx.lineTo(corners[2].x * w, corners[2].y * h);
    ctx.lineTo(corners[1].x * w, corners[1].y * h);
    ctx.closePath();
    ctx.fill('evenodd');
    ctx.restore();

    // Polygon boundary lines
    ctx.strokeStyle = settings.accentColor || '#1d4ed8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    corners.forEach((pt, idx) => {
      const px = pt.x * w;
      const py = pt.y * h;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();

    // Corner handles
    const labels = ['TL', 'TR', 'BR', 'BL'];
    corners.forEach((pt, idx) => {
      const px = pt.x * w;
      const py = pt.y * h;
      const isSelected = activeCornerIdx === idx;
      ctx.beginPath();
      ctx.arc(px, py, isSelected ? 11 : 9, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? '#ffffff' : settings.accentColor || '#1d4ed8';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = isSelected ? settings.accentColor || '#1d4ed8' : '#ffffff';
      ctx.stroke();

      ctx.fillStyle = isSelected ? '#0f172a' : '#ffffff';
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labels[idx], px, py + 0.5);
    });
  }

  function applyPerspectiveWarp() {
    const img = loadedImageRef.current;
    if (!img) return;
    try {
      const result = warpDocumentPerspective(img, corners, filterMode);
      setWarpedUrl(result.dataUrl);
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Perspective warp failed.');
    }
  }

  function getPointerNormalized(e: React.PointerEvent<HTMLCanvasElement>): Point2D {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0.5, y: 0.5 };
    const rect = canvas.getBoundingClientRect();
    const x = Math.min(0.99, Math.max(0.01, (e.clientX - rect.left) / rect.width));
    const y = Math.min(0.99, Math.max(0.01, (e.clientY - rect.top) / rect.height));
    return { x, y };
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getPointerNormalized(e);
    let nearestIdx = 0;
    let nearestDist = Infinity;
    corners.forEach((c, idx) => {
      const d = Math.hypot(c.x - pt.x, c.y - pt.y);
      if (d < nearestDist) {
        nearestDist = d;
        nearestIdx = idx;
      }
    });
    if (nearestDist < 0.12) {
      setActiveCornerIdx(nearestIdx);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeCornerIdx === null) return;
    const pt = getPointerNormalized(e);
    setCorners((prev) => {
      const next = [...prev] as [Point2D, Point2D, Point2D, Point2D];
      next[activeCornerIdx] = pt;
      return next;
    });
  };

  const handlePointerUp = () => {
    if (activeCornerIdx !== null) {
      setActiveCornerIdx(null);
      applyPerspectiveWarp();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSourceUrl(reader.result);
        setCorners(FULL_CORNERS);
        setTitle(file.name.replace(/\.[^.]+$/, ''));
        setOcrText('');
        setSaveMessage('');
        setOcrError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const startCamera = async () => {
    setOcrError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setOcrError('Camera permission denied or unavailable. Please upload a document photo instead.');
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video) return;
    const temp = document.createElement('canvas');
    temp.width = video.videoWidth || 1280;
    temp.height = video.videoHeight || 720;
    const ctx = temp.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, temp.width, temp.height);
      const dataUrl = temp.toDataURL('image/jpeg', 0.92);
      setSourceUrl(dataUrl);
      setCorners(FULL_CORNERS);
      setTitle(`Camera Scan ${new Date().toLocaleTimeString()}`);
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const handleRunOcr = async () => {
    const targetImg = warpedUrl || sourceUrl;
    if (!targetImg) return;
    setIsProcessingOcr(true);
    setOcrError('');
    setOcrProgress(5);
    setOcrStatus('Preparing rectified scan...');

    try {
      const result = await runDocumentOcr(targetImg, ocrMode, (progress, status) => {
        setOcrProgress(progress);
        setOcrStatus(status);
      });
      setOcrText(result.text);
      setOcrConfidence(result.confidence);
      setUsedEngine(result.engineLabel);
      if (result.suggestedTitle) setTitle(result.suggestedTitle);
      if (result.suggestedCategory) setCategory(result.suggestedCategory);
      else setCategory(inferDocumentCategory(result.text));
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'OCR extraction failed.');
    } finally {
      setIsProcessingOcr(false);
    }
  };

  const buildArchiveRecord = (): ArchiveDocument => {
    const finalImage = warpedUrl || sourceUrl;
    const now = new Date().toISOString();
    const id = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    return {
      id,
      title: title.trim() || 'Untitled Scan',
      category,
      ocrText: ocrText.trim(),
      ocrEngine: usedEngine,
      ocrConfidence: ocrConfidence || 0,
      filterMode,
      imageDataUrl: finalImage,
      pageCount: 1,
      fileSizeBytes: Math.round((finalImage.length * 3) / 4),
      syncStatus: 'local_only',
      checksum: computeChecksum(`${id}:${title}:${ocrText}`),
      createdAt: now,
      updatedAt: now,
    };
  };

  const handleSave = async () => {
    const record = buildArchiveRecord();
    await onSaveDocument(record);
    setSaveMessage('Saved to offline local database.');
    setTimeout(() => setSaveMessage(''), 4000);
  };

  const handleQuickPdfExport = () => {
    const record = buildArchiveRecord();
    exportDocumentToSearchablePdf(record);
  };

  return (
    <section className="space-y-6">
      {/* Toolbar Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Perspective Scanner &amp; OCR Studio
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Drag the four corner handles to dewarp angled pages, apply scan enhancement, and extract searchable text.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Upload className="h-4 w-4" />
            <span>Upload Photo</span>
          </button>
          <button
            type="button"
            onClick={cameraActive ? captureFromCamera : startCamera}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Camera className="h-4 w-4" />
            <span>{cameraActive ? 'Capture Frame' : 'Use Camera'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceUrl(SAMPLE_SCAN_URL);
              setCorners(DEFAULT_SAMPLE_CORNERS);
              setTitle('Archival Receipt & Invoice GS-2023-10-0452');
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Sample Invoice</span>
          </button>
        </div>
      </div>

      {/* Main Two-Column Workstation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Perspective Corner Editor */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Source Viewport · Drag TL / TR / BR / BL Handles
            </span>
            <button
              type="button"
              onClick={() => {
                setCorners(sourceUrl === SAMPLE_SCAN_URL ? DEFAULT_SAMPLE_CORNERS : FULL_CORNERS);
                setTimeout(applyPerspectiveWarp, 20);
              }}
              className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              Reset Handles
            </button>
          </div>

          {cameraActive ? (
            <div className="relative overflow-hidden rounded-lg bg-slate-950">
              <video ref={videoRef} className="w-full rounded-lg" playsInline muted />
              <div className="mt-3 flex justify-end gap-2 p-2">
                <button
                  type="button"
                  onClick={captureFromCamera}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white"
                >
                  Capture Document
                </button>
              </div>
            </div>
          ) : (
            <div className="flex justify-center overflow-hidden rounded-lg bg-slate-950 p-2">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                className="max-h-[540px] w-auto cursor-crosshair touch-none rounded"
              />
            </div>
          )}

          {/* Filter Mode Controls */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Rectified Filter
            </span>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: 'original', label: 'Original' },
                  { id: 'magic_color', label: 'Magic Color' },
                  { id: 'bw_document', label: 'Crisp B&W' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilterMode(item.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    filterMode === item.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Rectified Preview + Dual-Mode OCR + Save/Export */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Perspective Corrected Output
              </span>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => onChangeOcrMode('offline')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    ocrMode === 'offline'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Offline OCR
                </button>
                <button
                  type="button"
                  onClick={() => onChangeOcrMode('cloud')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    ocrMode === 'cloud'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Cloud Vision
                </button>
              </div>
            </div>

            {warpedUrl ? (
              <div className="flex max-h-60 justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                <img
                  src={warpedUrl}
                  alt="Perspective-corrected document preview"
                  className="max-h-56 w-auto object-contain"
                />
              </div>
            ) : (
              <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400">
                Adjusting perspective preview...
              </div>
            )}

            <div className="mt-4">
              <button
                type="button"
                disabled={isProcessingOcr}
                onClick={handleRunOcr}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                style={{ backgroundColor: settings.accentColor }}
              >
                {ocrMode === 'cloud' ? <Sparkles className="h-4 w-4" /> : <ScanText className="h-4 w-4" />}
                <span>
                  {isProcessingOcr
                    ? `${ocrStatus} (${ocrProgress}%)`
                    : ocrMode === 'cloud'
                    ? 'Extract Text with Cloud Vision'
                    : 'Extract Text Offline (Tesseract)'}
                </span>
              </button>

              {isProcessingOcr && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full transition-all duration-200"
                    style={{ width: `${ocrProgress}%`, backgroundColor: settings.accentColor }}
                  />
                </div>
              )}

              {ocrError && (
                <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {ocrError}
                </p>
              )}
            </div>
          </div>

          {/* Metadata & Extracted OCR Editor */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Document Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Archive Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="Finance & Invoices">Finance &amp; Invoices</option>
                  <option value="Legal & Contracts">Legal &amp; Contracts</option>
                  <option value="Identity & Records">Identity &amp; Records</option>
                  <option value="Operations">Operations</option>
                  <option value="General Archive">General Archive</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Extracted OCR Text
                </label>
                {ocrConfidence > 0 && (
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {usedEngine} · {ocrConfidence}% confidence
                  </span>
                )}
              </div>
              <textarea
                rows={7}
                value={ocrText}
                onChange={(e) => setOcrText(e.target.value)}
                placeholder="Run Offline Tesseract or Cloud Vision OCR above, or paste/edit searchable text here..."
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleQuickPdfExport}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <FileDown className="h-4 w-4" />
                <span>Searchable PDF</span>
              </button>

              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-white dark:text-slate-900"
              >
                {saveMessage ? <Check className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                <span>{saveMessage ? 'Saved Locally' : 'Save to Archive'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
