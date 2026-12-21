import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import { auth, storage } from './firebase';

export type StorageProvider = 'firebase' | 'server';
export type FileCategory = 'image' | 'video' | 'audio' | 'document';

export interface UploadedMediaResult {
  url: string;
  name: string;
  size: number;
  mimeType: string;
  provider: StorageProvider;
  storagePath?: string;
}

export interface UploadMediaOptions {
  filename?: string;
  maxSizeMb?: number;
  onProgress?: (percent: number) => void;
}

function sanitizeStorageFileName(rawName: string): string {
  const safe = rawName
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 120);
  return safe || 'file';
}

export function getFileCategory(mimeType?: string, fileName?: string): FileCategory {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  const name = (fileName || '').toLowerCase();
  if (/\.(jpg|jpeg|png|gif|webp|avif|bmp|heic)$/.test(name)) return 'image';
  if (/\.(mp4|webm|mov|mkv|avi|m4v)$/.test(name)) return 'video';
  if (/\.(mp3|wav|ogg|m4a|flac|aac|opus)$/.test(name)) return 'audio';
  return 'document';
}

function shouldFallbackToServer(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  return (
    code === 'storage/unauthorized' ||
    code === 'storage/unauthenticated' ||
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    code === 'storage/unknown' ||
    code === 'storage/retry-limit-exceeded' ||
    code === 'storage/quota-exceeded' ||
    code === 'storage/cors-error' ||
    code === 'storage/cannot-slice-blob' ||
    code === 'storage/invalid-argument'
  );
}

function uploadViaServer(
  file: File | Blob,
  displayName: string,
  onProgress?: (percent: number) => void
): Promise<UploadedMediaResult> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    if (file instanceof File) {
      formData.append('file', file);
    } else {
      formData.append('file', file, displayName);
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as Omit<UploadedMediaResult, 'provider'> & {
            provider?: StorageProvider;
          };
          onProgress?.(100);
          resolve({
            ...parsed,
            provider: 'server',
          });
        } catch {
          reject(new Error('Invalid upload response from server.'));
        }
        return;
      }
      try {
        const errJson = JSON.parse(xhr.responseText) as { error?: string };
        reject(new Error(errJson.error || `Upload failed (${xhr.status}).`));
      } catch {
        reject(new Error(xhr.responseText || `Upload failed (${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading file.'));
    xhr.send(formData);
  });
}

function uploadViaFirebaseStorage(
  file: File | Blob,
  uid: string,
  displayName: string,
  onProgress?: (percent: number) => void
): Promise<UploadedMediaResult> {
  return new Promise((resolve, reject) => {
    const uniquePrefix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const storagePath = `users/${uid}/media/${uniquePrefix}_${sanitizeStorageFileName(displayName)}`;
    const storageRef = ref(storage, storagePath);
    const mimeType = file.type || 'application/octet-stream';

    const task = uploadBytesResumable(storageRef, file, {
      contentType: mimeType,
    });

    // Fail fast to server fallback if Storage bucket is unreachable or unprovisioned
    let settled = false;
    let lastBytes = 0;
    const stallTimer = window.setTimeout(() => {
      if (!settled && lastBytes === 0) {
        settled = true;
        task.cancel();
        reject(Object.assign(new Error('Firebase Storage unavailable.'), { code: 'storage/unknown' }));
      }
    }, 6000);

    task.on(
      'state_changed',
      (snapshot) => {
        lastBytes = snapshot.bytesTransferred;
        if (snapshot.totalBytes > 0 && onProgress) {
          onProgress(Math.min(100, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)));
        }
      },
      (err) => {
        window.clearTimeout(stallTimer);
        if (!settled) {
          settled = true;
          reject(err);
        }
      },
      async () => {
        window.clearTimeout(stallTimer);
        if (settled) return;
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          settled = true;
          onProgress?.(100);
          resolve({
            url,
            name: displayName,
            size: file.size,
            mimeType,
            provider: 'firebase',
            storagePath,
          });
        } catch (err) {
          settled = true;
          reject(err);
        }
      }
    );
  });
}

export async function uploadMediaFile(
  file: File | Blob,
  filenameOrOptions?: string | UploadMediaOptions
): Promise<UploadedMediaResult> {
  const options: UploadMediaOptions =
    typeof filenameOrOptions === 'string'
      ? { filename: filenameOrOptions }
      : filenameOrOptions || {};

  const displayName =
    options.filename || (file instanceof File ? file.name : `recording_${Date.now()}.webm`);

  if (options.maxSizeMb && options.maxSizeMb > 0) {
    const maxBytes = options.maxSizeMb * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new Error(
        `File exceeds the maximum allowed size of ${options.maxSizeMb} MB (${formatFileSize(file.size)} selected).`
      );
    }
  }

  const uid = auth.currentUser?.uid;
  if (uid) {
    try {
      return await uploadViaFirebaseStorage(file, uid, displayName, options.onProgress);
    } catch (err) {
      if (!shouldFallbackToServer(err)) {
        throw err;
      }
      // Fall back cleanly to server disk storage when Firebase Storage bucket/rules are not yet active
      options.onProgress?.(0);
    }
  }

  return uploadViaServer(file, displayName, options.onProgress);
}

export async function deleteUploadedMedia(params: {
  provider?: StorageProvider;
  storagePath?: string;
  url?: string;
}): Promise<void> {
  if (params.provider === 'firebase' && params.storagePath) {
    try {
      await deleteObject(ref(storage, params.storagePath));
    } catch {
      // File may already have been deleted in Firebase Storage
    }
    return;
  }

  const serverFile =
    params.storagePath ||
    (params.url?.startsWith('/uploads/')
      ? decodeURIComponent(params.url.replace(/^\/uploads\//, '').split('?')[0])
      : '');

  if (serverFile) {
    await fetch(`/api/upload/${encodeURIComponent(serverFile)}`, {
      method: 'DELETE',
    }).catch(() => {});
  }
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  if (gb < 1024) return `${gb.toFixed(2)} GB`;
  return `${(gb / 1024).toFixed(2)} TB`;
}

export function formatDuration(seconds?: number): string {
  const sec = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
