import { useEffect, useRef, useState } from 'react';
import { Camera, Download, FileText, Send, X } from 'lucide-react';
import { formatFileSize } from '../lib/uploadMedia';

interface PendingMediaPreviewProps {
  file: File;
  previewUrl: string;
  sending: boolean;
  error?: string | null;
  onCancel: () => void;
  onSend: (caption: string) => void;
}

export function PendingMediaPreviewModal({
  file,
  previewUrl,
  sending,
  error = null,
  onCancel,
  onSend,
}: PendingMediaPreviewProps) {
  const [caption, setCaption] = useState('');
  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');
  const isAudio = file.type.startsWith('audio/');

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-xl w-full bg-white dark:bg-[#202c33] rounded-2xl overflow-hidden shadow-2xl border border-neutral-200 dark:border-neutral-800 animate-wa-pop">
        <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef] truncate">
              {file.name}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-[#8696a0] tabular-nums">
              {formatFileSize(file.size)}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-full hover:bg-neutral-100 dark:hover:bg-[#2a3942] text-neutral-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 bg-neutral-100 dark:bg-[#0b141a] flex items-center justify-center min-h-[240px] max-h-[60vh]">
          {isImage ? (
            <img src={previewUrl} alt={file.name} className="max-h-[52vh] rounded-xl object-contain" />
          ) : isVideo ? (
            <video src={previewUrl} controls className="max-h-[52vh] rounded-xl w-full" />
          ) : isAudio ? (
            <audio src={previewUrl} controls className="w-full max-w-md" />
          ) : (
            <div className="flex flex-col items-center gap-3 text-neutral-700 dark:text-[#e9edef]">
              <div className="w-16 h-16 rounded-2xl bg-[#00a884]/15 text-[#00a884] flex items-center justify-center">
                <FileText className="w-8 h-8" />
              </div>
              <span className="text-sm font-medium">{file.name}</span>
              <span className="text-xs text-neutral-500">{file.type || 'Document'} · {formatFileSize(file.size)}</span>
            </div>
          )}
        </div>

        {error && (
          <div className="px-4 py-2 bg-red-50 dark:bg-red-950/40 border-t border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSend(caption);
          }}
          className="p-4 flex items-center gap-3 border-t border-neutral-200 dark:border-neutral-800"
        >
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Add a caption..."
            className="flex-1 px-4 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending}
            className="px-5 py-2.5 rounded-xl bg-[#00a884] hover:bg-[#008f72] disabled:opacity-60 text-white font-medium text-sm inline-flex items-center gap-2 transition-colors"
          >
            <Send className="w-4 h-4" />
            {sending ? 'Sending...' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  );
}

interface CameraCaptureModalProps {
  onClose: () => void;
  onCapture: (file: File) => void;
}

export function CameraCaptureModal({ onClose, onCapture }: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let active = true;
    navigator.mediaDevices
      .getUserMedia({ video: true, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        setError('Camera access was denied or no camera was detected.');
      });

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera_${Date.now()}.jpg`, { type: 'image/jpeg' });
        streamRef.current?.getTracks().forEach((t) => t.stop());
        onCapture(file);
      },
      'image/jpeg',
      0.9
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-[#111b21] rounded-2xl overflow-hidden border border-neutral-800 shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 text-white border-b border-neutral-800">
          <span className="text-sm font-semibold">Take Photo</span>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="relative bg-black aspect-video flex items-center justify-center">
          {error ? (
            <p className="text-sm text-neutral-300 px-6 text-center">{error}</p>
          ) : (
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
          )}
        </div>
        <div className="p-4 flex items-center justify-center">
          <button
            type="button"
            disabled={!!error}
            onClick={handleSnap}
            className="w-14 h-14 rounded-full bg-[#00a884] hover:bg-[#008f72] disabled:opacity-40 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
            aria-label="Capture photo"
          >
            <Camera className="w-6 h-6" />
          </button>
        </div>
      </div>
    </div>
  );
}

interface MediaLightboxProps {
  url: string;
  type: 'image' | 'video';
  caption?: string;
  fileName?: string;
  onClose: () => void;
}

export function MediaLightbox({ url, type, caption, fileName, onClose }: MediaLightboxProps) {
  const downloadHref = url.startsWith('/uploads/')
    ? `${url}?download=1&name=${encodeURIComponent(fileName || 'media')}`
    : url;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between px-5 py-3.5 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-sm font-medium truncate">{fileName || 'Shared Media'}</span>
        <div className="flex items-center gap-2">
          <a
            href={downloadHref}
            download={fileName || 'media'}
            className="p-2 rounded-full hover:bg-white/10 text-white inline-flex items-center gap-1.5 text-xs"
          >
            <Download className="w-4 h-4" />
            Download
          </a>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/10 text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>
      <div
        className="flex-1 flex flex-col items-center justify-center p-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {type === 'video' ? (
          <video src={url} controls autoPlay className="max-h-[78vh] max-w-full rounded-xl" />
        ) : (
          <img
            src={url}
            alt={caption || 'Media preview'}
            referrerPolicy="no-referrer"
            className="max-h-[78vh] max-w-full rounded-xl object-contain"
          />
        )}
        {caption && <p className="mt-3 text-sm text-neutral-200 max-w-xl text-center">{caption}</p>}
      </div>
    </div>
  );
}
