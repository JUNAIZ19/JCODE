export const AVATAR_COMPRESS_OPTIONS = {
  maxDimension: 200,
  quality: 0.74,
  maxChars: 24_000,
} as const;

export const WALLPAPER_COMPRESS_OPTIONS = {
  maxDimension: 1024,
  quality: 0.72,
  maxChars: 280_000,
} as const;

/**
 * Strictly validate image URLs/data-URIs used for avatars and custom chat wallpapers.
 * Rejects javascript:, SVG data URIs, and arbitrary non-image schemes.
 */
export function isSafeImageSrc(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/uploads/')) return true;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return true;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) return true;
  return false;
}

/**
 * Returns true when wallpaper holds a custom photo URL/data-URI instead of a preset name.
 */
export function isCustomWallpaperUrl(wallpaper?: string | null): boolean {
  if (!wallpaper) return false;
  const trimmed = wallpaper.trim();
  if (!isSafeImageSrc(trimmed)) return false;
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  );
}

/**
 * Compress an uploaded image File into a compact JPEG data URL using Canvas
 * so profile photos and chat wallpapers persist directly in Firestore and
 * remain visible to all users across devices and deployments.
 */
export async function compressImageToDataUrl(
  file: File,
  options: { maxDimension: number; quality: number; maxChars: number }
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, options.maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    let width = Math.max(1, Math.round((img.naturalWidth || options.maxDimension) * scale));
    let height = Math.max(1, Math.round((img.naturalHeight || options.maxDimension) * scale));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image compression is not supported in this browser.');
    }

    let quality = options.quality;
    let dataUrl = '';

    for (let attempt = 0; attempt < 5; attempt++) {
      canvas.width = width;
      canvas.height = height;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= options.maxChars) {
        return dataUrl;
      }
      quality = Math.max(0.35, quality - 0.12);
      width = Math.max(64, Math.round(width * 0.8));
      height = Math.max(64, Math.round(height * 0.8));
    }

    throw new Error('Image is too large even after compression. Please pick a smaller photo.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Determine whether a peer's profile photo should be shown to the viewer.
 */
export function canViewProfilePhoto(params: {
  privacyPhoto?: 'everyone' | 'contacts' | 'nobody';
  isSelf?: boolean;
  isContact?: boolean;
}): boolean {
  const { privacyPhoto, isSelf = false, isContact = false } = params;
  if (isSelf) return true;
  if (privacyPhoto === 'nobody') return false;
  if (privacyPhoto === 'contacts') return isContact;
  return true;
}
