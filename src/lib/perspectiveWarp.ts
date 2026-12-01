import type { Point2D, ScanFilterMode } from '../types/archive';

/**
 * Solves a 3x3 projective homography matrix H such that H * src = dst
 * given 4 pairs of 2D correspondence points.
 * Returns a 9-element row-major array [h0..h7, 1].
 */
export function solveHomographyMatrix(
  src: [Point2D, Point2D, Point2D, Point2D],
  dst: [Point2D, Point2D, Point2D, Point2D]
): number[] {
  const a: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i += 1) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];

    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);

    a.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const n = 8;
  // Gaussian elimination with partial pivoting
  for (let col = 0; col < n; col += 1) {
    let maxRow = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(a[row][col]) > Math.abs(a[maxRow][col])) {
        maxRow = row;
      }
    }

    [a[col], a[maxRow]] = [a[maxRow], a[col]];
    [b[col], b[maxRow]] = [b[maxRow], b[col]];

    const pivot = a[col][col];
    if (Math.abs(pivot) < 1e-10) {
      return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    }

    for (let j = col; j < n; j += 1) {
      a[col][j] /= pivot;
    }
    b[col] /= pivot;

    for (let row = 0; row < n; row += 1) {
      if (row !== col) {
        const factor = a[row][col];
        for (let j = col; j < n; j += 1) {
          a[row][j] -= factor * a[col][j];
        }
        b[row] -= factor * b[col];
      }
    }
  }

  return [...b, 1];
}

export function applyHomographyPoint(h: number[], x: number, y: number): Point2D {
  const denom = h[6] * x + h[7] * y + h[8];
  if (Math.abs(denom) < 1e-8) {
    return { x, y };
  }
  return {
    x: (h[0] * x + h[1] * y + h[2]) / denom,
    y: (h[3] * x + h[4] * y + h[5]) / denom,
  };
}

export function computeOutputDimensions(
  corners: [Point2D, Point2D, Point2D, Point2D],
  maxWidth = 1240
): { width: number; height: number } {
  const [tl, tr, br, bl] = corners;
  const topWidth = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const bottomWidth = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftHeight = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightHeight = Math.hypot(br.x - tr.x, br.y - tr.y);

  const avgW = Math.max(100, (topWidth + bottomWidth) / 2);
  const avgH = Math.max(100, (leftHeight + rightHeight) / 2);
  const scale = Math.min(1.5, maxWidth / avgW);

  return {
    width: Math.max(320, Math.round(avgW * scale)),
    height: Math.max(320, Math.round(avgH * scale)),
  };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Applies a full projective perspective warp + enhancement filter onto an offscreen canvas
 * and returns a clean JPEG/PNG data URL ready for OCR and PDF export.
 */
export function warpDocumentPerspective(
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  normalizedCorners: [Point2D, Point2D, Point2D, Point2D],
  filterMode: ScanFilterMode
): { dataUrl: string; width: number; height: number } {
  const srcWidth =
    sourceImage instanceof HTMLImageElement ? sourceImage.naturalWidth : sourceImage.width;
  const srcHeight =
    sourceImage instanceof HTMLImageElement ? sourceImage.naturalHeight : sourceImage.height;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcWidth;
  srcCanvas.height = srcHeight;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) {
    throw new Error('Canvas 2D context unavailable');
  }
  srcCtx.drawImage(sourceImage, 0, 0, srcWidth, srcHeight);
  const srcData = srcCtx.getImageData(0, 0, srcWidth, srcHeight);

  const absCorners: [Point2D, Point2D, Point2D, Point2D] = [
    { x: normalizedCorners[0].x * srcWidth, y: normalizedCorners[0].y * srcHeight },
    { x: normalizedCorners[1].x * srcWidth, y: normalizedCorners[1].y * srcHeight },
    { x: normalizedCorners[2].x * srcWidth, y: normalizedCorners[2].y * srcHeight },
    { x: normalizedCorners[3].x * srcWidth, y: normalizedCorners[3].y * srcHeight },
  ];

  const { width: outW, height: outH } = computeOutputDimensions(absCorners, 1200);
  const dstCorners: [Point2D, Point2D, Point2D, Point2D] = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];

  // Inverse homography maps destination (outW x outH) pixels back to source image pixels
  const invH = solveHomographyMatrix(dstCorners, absCorners);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Output Canvas 2D context unavailable');
  }

  const outImg = outCtx.createImageData(outW, outH);
  const sBuf = srcData.data;
  const dBuf = outImg.data;

  for (let y = 0; y < outH; y += 1) {
    for (let x = 0; x < outW; x += 1) {
      const denom = invH[6] * x + invH[7] * y + invH[8];
      const sx = (invH[0] * x + invH[1] * y + invH[2]) / denom;
      const sy = (invH[3] * x + invH[4] * y + invH[5]) / denom;

      const dstIdx = (y * outW + x) * 4;

      if (sx < 0 || sy < 0 || sx >= srcWidth - 1 || sy >= srcHeight - 1) {
        dBuf[dstIdx] = 255;
        dBuf[dstIdx + 1] = 255;
        dBuf[dstIdx + 2] = 255;
        dBuf[dstIdx + 3] = 255;
        continue;
      }

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dx = sx - x0;
      const dy = sy - y0;

      const idx00 = (y0 * srcWidth + x0) * 4;
      const idx10 = idx00 + 4;
      const idx01 = ((y0 + 1) * srcWidth + x0) * 4;
      const idx11 = idx01 + 4;

      const w00 = (1 - dx) * (1 - dy);
      const w10 = dx * (1 - dy);
      const w01 = (1 - dx) * dy;
      const w11 = dx * dy;

      let r = sBuf[idx00] * w00 + sBuf[idx10] * w10 + sBuf[idx01] * w01 + sBuf[idx11] * w11;
      let g = sBuf[idx00 + 1] * w00 + sBuf[idx10 + 1] * w10 + sBuf[idx01 + 1] * w01 + sBuf[idx11 + 1] * w11;
      let b = sBuf[idx00 + 2] * w00 + sBuf[idx10 + 2] * w10 + sBuf[idx01 + 2] * w01 + sBuf[idx11 + 2] * w11;

      if (filterMode === 'magic_color') {
        r = (r - 128) * 1.28 + 142;
        g = (g - 128) * 1.28 + 142;
        b = (b - 128) * 1.28 + 142;
      } else if (filterMode === 'bw_document') {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const boosted = lum > 168 ? 255 : lum < 92 ? 12 : (lum - 92) * (255 / 76);
        r = boosted;
        g = boosted;
        b = boosted;
      }

      dBuf[dstIdx] = clampByte(r);
      dBuf[dstIdx + 1] = clampByte(g);
      dBuf[dstIdx + 2] = clampByte(b);
      dBuf[dstIdx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return {
    dataUrl: outCanvas.toDataURL('image/jpeg', 0.9),
    width: outW,
    height: outH,
  };
}
