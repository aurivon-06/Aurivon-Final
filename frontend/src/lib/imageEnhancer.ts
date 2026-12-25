export interface ImageQualityReport {
  width: number;
  height: number;
  sharpnessScore: number;
  avgBrightness: number;
  qualityLabel: 'Good' | 'Fair' | 'Needs Attention';
  warnings: string[];
}

export interface EnhancedImageResult {
  file: File;
  previewUrl: string;
  originalPreviewUrl: string;
  report: ImageQualityReport;
}

function loadImageFromFile(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image file.'));
    };
    img.src = objectUrl;
  });
}

function computeSharpnessAndBrightness(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): { sharpnessScore: number; avgBrightness: number } {
  const { data } = ctx.getImageData(0, 0, w, h);
  const gray = new Float32Array(w * h);
  let sumLum = 0;

  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    gray[i] = lum;
    sumLum += lum;
  }

  const avgBrightness = sumLum / (w * h);

  // Discrete 4-neighbor Laplacian variance for edge sharpness
  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const lap =
        gray[idx - w] + gray[idx + w] + gray[idx - 1] + gray[idx + 1] - 4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      count++;
    }
  }

  const mean = count > 0 ? lapSum / count : 0;
  const variance = count > 0 ? lapSqSum / count - mean * mean : 0;
  return {
    sharpnessScore: Math.round(Math.max(0, variance)),
    avgBrightness: Math.round(avgBrightness),
  };
}

export function buildQualityReport(
  width: number,
  height: number,
  sharpnessScore: number,
  avgBrightness: number
): ImageQualityReport {
  const warnings: string[] = [];
  if (Math.min(width, height) < 600) {
    warnings.push(`Low resolution (${width}×${height}px). Recommend at least 600px.`);
  }
  if (sharpnessScore < 80) {
    warnings.push('Photo appears slightly soft or blurry. Auto-Enhance will sharpen details.');
  }
  if (avgBrightness < 55) {
    warnings.push('Lighting is quite dark. Auto-Enhance will brighten the piece.');
  } else if (avgBrightness > 225) {
    warnings.push('Photo looks overexposed; highlights may be washed out.');
  }

  const qualityLabel: ImageQualityReport['qualityLabel'] =
    warnings.length === 0 ? 'Good' : warnings.length === 1 ? 'Fair' : 'Needs Attention';

  return {
    width,
    height,
    sharpnessScore,
    avgBrightness,
    qualityLabel,
    warnings,
  };
}

function applyAutoContrastAndSharpen(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const imageData = ctx.getImageData(0, 0, w, h);
  const src = imageData.data;

  // 1. Percentile histogram stretch per channel (2% - 98%) blended 60% with original
  const histR = new Uint32Array(256);
  const histG = new Uint32Array(256);
  const histB = new Uint32Array(256);
  const totalPixels = w * h;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    histR[src[idx]]++;
    histG[src[idx + 1]]++;
    histB[src[idx + 2]]++;
  }

  const findBounds = (hist: Uint32Array) => {
    const lowTarget = totalPixels * 0.02;
    const highTarget = totalPixels * 0.98;
    let cum = 0;
    let minV = 0;
    let maxV = 255;
    for (let v = 0; v < 256; v++) {
      cum += hist[v];
      if (cum >= lowTarget) {
        minV = v;
        break;
      }
    }
    cum = 0;
    for (let v = 255; v >= 0; v--) {
      cum += hist[v];
      if (cum >= totalPixels - highTarget) {
        maxV = v;
        break;
      }
    }
    return { minV, maxV: Math.max(minV + 16, maxV) };
  };

  const bR = findBounds(histR);
  const bG = findBounds(histG);
  const bB = findBounds(histB);

  const contrasted = new Uint8ClampedArray(src.length);
  const blend = 0.6;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const rNorm = ((src[idx] - bR.minV) * 255) / (bR.maxV - bR.minV);
    const gNorm = ((src[idx + 1] - bG.minV) * 255) / (bG.maxV - bG.minV);
    const bNorm = ((src[idx + 2] - bB.minV) * 255) / (bB.maxV - bB.minV);

    contrasted[idx] = src[idx] * (1 - blend) + rNorm * blend;
    contrasted[idx + 1] = src[idx + 1] * (1 - blend) + gNorm * blend;
    contrasted[idx + 2] = src[idx + 2] * (1 - blend) + bNorm * blend;
    contrasted[idx + 3] = src[idx + 3];
  }

  // 2. Mild unsharp mask (amount = 0.45) to crisp jewellery facets without haloing
  const amount = 0.45;
  const out = imageData.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        out[idx] = contrasted[idx];
        out[idx + 1] = contrasted[idx + 1];
        out[idx + 2] = contrasted[idx + 2];
        continue;
      }
      const up = ((y - 1) * w + x) * 4;
      const dn = ((y + 1) * w + x) * 4;
      const lf = (y * w + (x - 1)) * 4;
      const rt = (y * w + (x + 1)) * 4;

      for (let c = 0; c < 3; c++) {
        const blur =
          (contrasted[idx + c] * 4 +
            contrasted[up + c] +
            contrasted[dn + c] +
            contrasted[lf + c] +
            contrasted[rt + c]) /
          8;
        out[idx + c] = contrasted[idx + c] + amount * (contrasted[idx + c] - blur);
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

export async function analyzeAndEnhanceProductImage(file: File): Promise<EnhancedImageResult> {
  const { img, objectUrl } = await loadImageFromFile(file);
  try {
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;

    // 1. Analyze on a 320px proxy canvas
    const analysisScale = Math.min(1, 320 / Math.max(origW, origH));
    const aW = Math.max(16, Math.round(origW * analysisScale));
    const aH = Math.max(16, Math.round(origH * analysisScale));
    const analysisCanvas = document.createElement('canvas');
    analysisCanvas.width = aW;
    analysisCanvas.height = aH;
    const aCtx = analysisCanvas.getContext('2d')!;
    aCtx.drawImage(img, 0, 0, aW, aH);
    const { sharpnessScore, avgBrightness } = computeSharpnessAndBrightness(aCtx, aW, aH);
    const report = buildQualityReport(origW, origH, sharpnessScore, avgBrightness);

    // 2. Render enhanced output (capped at 1400px max dimension)
    const outScale = Math.min(1, 1400 / Math.max(origW, origH));
    const outW = Math.max(1, Math.round(origW * outScale));
    const outH = Math.max(1, Math.round(origH * outScale));
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d')!;
    outCtx.drawImage(img, 0, 0, outW, outH);
    applyAutoContrastAndSharpen(outCtx, outW, outH);

    const previewUrl = outCanvas.toDataURL('image/webp', 0.9);
    const blob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode enhanced image.'))),
        'image/webp',
        0.9
      );
    });

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'product';
    const enhancedFile = new File([blob], `${baseName}-enhanced.webp`, { type: 'image/webp' });

    return {
      file: enhancedFile,
      previewUrl,
      originalPreviewUrl: objectUrl,
      report,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}
