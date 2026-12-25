export interface CompressImageOptions {
  maxDimension: number;
  quality: number;
  maxDataUrlLength: number;
}

export interface CompressedImageResult {
  dataUrl: string;
  approxBytes: number;
  width: number;
  height: number;
}

export const STORE_LOGO_UPLOAD_OPTIONS: CompressImageOptions = {
  maxDimension: 220,
  quality: 0.82,
  maxDataUrlLength: 60000,
};

export const PRODUCT_PHOTO_UPLOAD_OPTIONS: CompressImageOptions = {
  maxDimension: 420,
  quality: 0.78,
  maxDataUrlLength: 140000,
};

export const CATEGORY_PHOTO_UPLOAD_OPTIONS: CompressImageOptions = {
  maxDimension: 220,
  quality: 0.8,
  maxDataUrlLength: 60000,
};

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
const MAX_INPUT_BYTES = 10 * 1024 * 1024; // 10 MB

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('File gambar tidak dapat dibaca. Pilih file JPG, PNG, atau WebP lain.'));
    };
    img.src = objectUrl;
  });
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const b64Len = dataUrl.length - commaIdx - 1;
  return Math.max(0, Math.round((b64Len * 3) / 4));
}

function renderCanvasDataUrl(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  mime: 'image/webp' | 'image/jpeg',
  quality: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Perangkat tidak mendukung pemrosesan gambar.');
  }
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
  } else {
    ctx.clearRect(0, 0, targetW, targetH);
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas.toDataURL(mime, quality);
}

/**
 * Compresses a user-selected image file into a compact base64 data URL
 * suitable for storing safely inside Firestore documents.
 */
export async function compressImageFile(
  file: File,
  options: CompressImageOptions
): Promise<CompressedImageResult> {
  if (!ALLOWED_TYPES.includes(file.type.toLowerCase())) {
    throw new Error('Format gambar harus JPG, PNG, WebP, atau GIF.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Ukuran file terlalu besar. Maksimal 10 MB.');
  }

  const img = await loadImageElement(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    throw new Error('Dimensi gambar tidak valid.');
  }

  const preferWebp = file.type === 'image/png' || file.type === 'image/webp';
  const mimes: ('image/webp' | 'image/jpeg')[] = preferWebp
    ? ['image/webp', 'image/jpeg']
    : ['image/jpeg', 'image/webp'];

  const scales = [1, 0.82, 0.65, 0.5];
  const qualities = [options.quality, 0.66, 0.52, 0.4];

  for (const scale of scales) {
    const maxDim = Math.max(96, Math.round(options.maxDimension * scale));
    const ratio = Math.min(1, maxDim / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * ratio));
    const targetH = Math.max(1, Math.round(srcH * ratio));

    for (const quality of qualities) {
      for (const mime of mimes) {
        const dataUrl = renderCanvasDataUrl(img, targetW, targetH, mime, quality);
        const validPrefix =
          dataUrl.startsWith('data:image/webp;base64,') ||
          dataUrl.startsWith('data:image/jpeg;base64,');
        if (validPrefix && dataUrl.length <= options.maxDataUrlLength) {
          return {
            dataUrl,
            approxBytes: estimateBase64Bytes(dataUrl),
            width: targetW,
            height: targetH,
          };
        }
      }
    }
  }

  throw new Error('Gambar masih terlalu besar setelah dikompresi. Coba gambar yang lebih sederhana.');
}

export function formatFileSizeKb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
