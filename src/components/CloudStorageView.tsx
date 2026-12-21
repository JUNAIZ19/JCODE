import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Music,
  Search,
  Send,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import { CloudFile } from '../types/chat';
import {
  FileCategory,
  formatFileSize,
  getFileCategory,
  uploadMediaFile,
} from '../lib/uploadMedia';
import { formatShortDate } from '../lib/adminConsole';
import { isSafeImageSrc } from '../lib/imageDataUrl';

interface CloudStorageViewProps {
  files: CloudFile[];
  chatMediaBytes: number;
  chatMediaCount: number;
  chatCount: number;
  totalMessages: number;
  maxUploadSizeMb: number;
  onAddCloudFile: (file: Omit<CloudFile, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  onDeleteCloudFile: (file: CloudFile) => Promise<void>;
  onSendFileToChat?: (file: CloudFile) => Promise<void>;
  canSendToChat?: boolean;
}

interface UploadingItem {
  id: string;
  name: string;
  size: number;
  progress: number;
  error?: string;
}

const CATEGORY_META: Record<
  FileCategory,
  { label: string; colorClass: string; bgClass: string; icon: React.ReactNode }
> = {
  image: {
    label: 'Images',
    colorClass: 'bg-emerald-500',
    bgClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    icon: <ImageIcon className="w-4 h-4" />,
  },
  video: {
    label: 'Videos',
    colorClass: 'bg-sky-500',
    bgClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    icon: <Film className="w-4 h-4" />,
  },
  audio: {
    label: 'Audio',
    colorClass: 'bg-amber-500',
    bgClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    icon: <Music className="w-4 h-4" />,
  },
  document: {
    label: 'Documents',
    colorClass: 'bg-purple-500',
    bgClass: 'bg-purple-500/15 text-purple-600 dark:text-purple-400',
    icon: <FileText className="w-4 h-4" />,
  },
};

export function CloudStorageView({
  files,
  chatMediaBytes,
  chatMediaCount,
  chatCount,
  totalMessages,
  maxUploadSizeMb,
  onAddCloudFile,
  onDeleteCloudFile,
  onSendFileToChat,
  canSendToChat = false,
}: CloudStorageViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FileCategory>('all');
  const [uploading, setUploading] = useState<UploadingItem[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CloudFile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState(false);

  const stats = useMemo(() => {
    const byCat: Record<FileCategory, { bytes: number; count: number }> = {
      image: { bytes: 0, count: 0 },
      video: { bytes: 0, count: 0 },
      audio: { bytes: 0, count: 0 },
      document: { bytes: 0, count: 0 },
    };
    let vaultBytes = 0;
    let firebaseCount = 0;
    let serverCount = 0;

    files.forEach((f) => {
      const cat = f.category || getFileCategory(f.mimeType, f.name);
      byCat[cat].bytes += f.size || 0;
      byCat[cat].count += 1;
      vaultBytes += f.size || 0;
      if (f.provider === 'firebase') firebaseCount += 1;
      else serverCount += 1;
    });

    return {
      byCat,
      vaultBytes,
      totalBytes: vaultBytes + chatMediaBytes,
      firebaseCount,
      serverCount,
    };
  }, [files, chatMediaBytes]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter((f) => {
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.mimeType.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [files, search, categoryFilter]);

  const handleUploadFiles = async (list: FileList | File[]) => {
    const selected = Array.from(list);
    if (selected.length === 0) return;

    for (const file of selected) {
      const itemId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setUploading((prev) => [
        { id: itemId, name: file.name, size: file.size, progress: 0 },
        ...prev,
      ]);

      try {
        const result = await uploadMediaFile(file, {
          maxSizeMb: maxUploadSizeMb,
          onProgress: (percent) => {
            setUploading((prev) =>
              prev.map((u) => (u.id === itemId ? { ...u, progress: percent } : u))
            );
          },
        });

        if (result.provider === 'server') {
          setFallbackNotice(true);
        }

        await onAddCloudFile({
          name: result.name.slice(0, 200),
          url: result.url,
          storagePath: result.storagePath,
          size: result.size,
          mimeType: result.mimeType.slice(0, 120) || 'application/octet-stream',
          category: getFileCategory(result.mimeType, result.name),
          provider: result.provider,
        });

        setUploading((prev) => prev.filter((u) => u.id !== itemId));
      } catch (err) {
        setUploading((prev) =>
          prev.map((u) =>
            u.id === itemId
              ? {
                  ...u,
                  error: err instanceof Error ? err.message : 'Upload failed.',
                }
              : u
          )
        );
      }
    }
  };

  return (
    <div className="space-y-4 text-sm">
      {/* Real Cloud Usage Card */}
      <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#202c33] border border-neutral-200/70 dark:border-neutral-800 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-[#8696a0]">
              <Cloud className="w-3.5 h-3.5 text-[#00a884]" />
              <span>Cloud Storage Used</span>
            </div>
            <div className="text-2xl font-bold font-display text-neutral-900 dark:text-[#e9edef] tabular-nums mt-0.5">
              {formatFileSize(stats.totalBytes)}
            </div>
          </div>
          <span className="px-2 py-1 rounded-lg bg-[#00a884]/12 text-[#008069] dark:text-[#25d366] text-[10px] font-semibold tabular-nums">
            Max {maxUploadSizeMb} MB / file
          </span>
        </div>

        <div className="text-[11px] text-neutral-600 dark:text-[#aebac1] tabular-nums">
          Vault: {files.length} files ({formatFileSize(stats.vaultBytes)}) · Chats: {chatCount} · {totalMessages} msgs · {chatMediaCount} media ({formatFileSize(chatMediaBytes)})
        </div>

        {/* Stacked breakdown bar */}
        {stats.vaultBytes > 0 && (
          <div className="space-y-2 pt-1">
            <div className="h-2 rounded-full overflow-hidden flex bg-neutral-200 dark:bg-[#111b21]">
              {(['image', 'video', 'audio', 'document'] as FileCategory[]).map((cat) => {
                const pct = (stats.byCat[cat].bytes / stats.vaultBytes) * 100;
                if (pct <= 0) return null;
                return (
                  <div
                    key={cat}
                    className={`${CATEGORY_META[cat].colorClass} h-full transition-all`}
                    style={{ width: `${Math.max(2, pct)}%` }}
                    title={`${CATEGORY_META[cat].label}: ${formatFileSize(stats.byCat[cat].bytes)}`}
                  />
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px] text-neutral-600 dark:text-[#aebac1]">
              {(['image', 'video', 'audio', 'document'] as FileCategory[]).map((cat) => (
                <div key={cat} className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 truncate">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${CATEGORY_META[cat].colorClass}`} />
                    {CATEGORY_META[cat].label}
                  </span>
                  <span className="tabular-nums font-medium">
                    {formatFileSize(stats.byCat[cat].bytes)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="text-[10px] text-neutral-500 dark:text-[#8696a0] leading-relaxed">
          Total cloud capacity follows your Firebase Storage plan. Uploads use Firebase Cloud Storage when active.
        </div>
      </div>

      {fallbackNotice && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-200 flex items-start justify-between gap-2">
          <span>
            Saved via server fallback storage (up to 500 MB) because Firebase Cloud Storage rules are not yet enabled in your Firebase Console.
          </span>
          <button
            type="button"
            onClick={() => setFallbackNotice(false)}
            className="shrink-0 opacity-70 hover:opacity-100"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files?.length) {
            void handleUploadFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-2xl border border-dashed p-4 text-center transition-colors ${
          dragging
            ? 'border-[#00a884] bg-[#00a884]/10'
            : 'border-neutral-300 dark:border-neutral-700 bg-neutral-50/70 dark:bg-[#1a252b]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleUploadFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
        <CloudUpload className="w-6 h-6 mx-auto text-[#00a884] mb-1.5" />
        <p className="text-xs font-medium text-neutral-800 dark:text-[#e9edef]">
          Upload files to your Cloud Vault
        </p>
        <p className="text-[11px] text-neutral-500 dark:text-[#8696a0] mt-0.5 mb-3">
          Photos, videos, audio, ZIPs, PDFs &amp; docs up to {maxUploadSizeMb} MB each
        </p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
        >
          <CloudUpload className="w-3.5 h-3.5" />
          Choose files
        </button>
      </div>

      {/* Active Uploads Progress */}
      {uploading.length > 0 && (
        <div className="space-y-2">
          {uploading.map((item) => (
            <div
              key={item.id}
              className="p-2.5 rounded-xl bg-neutral-50 dark:bg-[#202c33] border border-neutral-200 dark:border-neutral-800 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium text-neutral-800 dark:text-[#e9edef]">
                  {item.name}
                </span>
                {item.error ? (
                  <button
                    type="button"
                    onClick={() => setUploading((prev) => prev.filter((u) => u.id !== item.id))}
                    className="text-neutral-400 hover:text-neutral-600"
                    aria-label="Dismiss failed upload"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="text-[11px] text-[#00a884] font-semibold tabular-nums">
                    {item.progress}%
                  </span>
                )}
              </div>
              {item.error ? (
                <p className="text-[11px] text-red-600 dark:text-red-400">{item.error}</p>
              ) : (
                <div className="h-1.5 rounded-full bg-neutral-200 dark:bg-[#111b21] overflow-hidden">
                  <div
                    className="h-full bg-[#00a884] transition-all"
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Search & Category Filter */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search cloud files..."
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-neutral-100 dark:bg-[#202c33] text-xs text-neutral-900 dark:text-[#e9edef] focus:outline-none focus:ring-2 focus:ring-[#00a884]/40"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'image', 'video', 'audio', 'document'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                categoryFilter === cat
                  ? 'bg-[#00a884] text-white'
                  : 'bg-neutral-100 dark:bg-[#202c33] text-neutral-600 dark:text-[#aebac1] hover:bg-neutral-200 dark:hover:bg-[#2a3942]'
              }`}
            >
              {cat === 'all' ? `All (${files.length})` : CATEGORY_META[cat].label}
            </button>
          ))}
        </div>
      </div>

      {/* File List */}
      <div className="space-y-2">
        {filteredFiles.length === 0 ? (
          <div className="py-6 text-center text-xs text-neutral-500 dark:text-[#8696a0]">
            {files.length === 0
              ? 'Your Cloud Vault is empty. Upload files above to store them.'
              : 'No files match your filter.'}
          </div>
        ) : (
          filteredFiles.map((file) => {
            const cat = file.category || getFileCategory(file.mimeType, file.name);
            const meta = CATEGORY_META[cat];
            const showThumb = cat === 'image' && isSafeImageSrc(file.url);
            const downloadUrl =
              file.provider === 'server'
                ? `${file.url}?download=1&name=${encodeURIComponent(file.name)}`
                : file.url;

            return (
              <div
                key={file.id}
                className="p-2.5 rounded-xl bg-neutral-50 dark:bg-[#202c33] border border-neutral-200/80 dark:border-neutral-800 space-y-2"
              >
                <div className="flex items-center gap-2.5">
                  {showThumb ? (
                    <img
                      src={file.url}
                      alt={file.name}
                      className="w-10 h-10 rounded-lg object-cover border border-black/5 shrink-0"
                    />
                  ) : (
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${meta.bgClass}`}
                    >
                      {meta.icon}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-neutral-900 dark:text-[#e9edef] truncate">
                      {file.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-neutral-500 dark:text-[#8696a0] mt-0.5">
                      <span className="tabular-nums">{formatFileSize(file.size)}</span>
                      <span>·</span>
                      <span>{formatShortDate(file.createdAt)}</span>
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-neutral-200/70 dark:bg-[#111b21] font-medium">
                        {file.provider === 'firebase' ? (
                          <Cloud className="w-2.5 h-2.5 text-[#00a884]" />
                        ) : (
                          <Server className="w-2.5 h-2.5 text-amber-500" />
                        )}
                        {file.provider === 'firebase' ? 'Cloud' : 'Server'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href={downloadUrl}
                    download={file.name}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-medium text-neutral-700 dark:text-[#e9edef] hover:bg-neutral-100 dark:hover:bg-[#2a3942] inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    Download
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      const fullUrl = file.url.startsWith('http')
                        ? file.url
                        : `${window.location.origin}${file.url}`;
                      await navigator.clipboard.writeText(fullUrl).catch(() => {});
                      setCopiedId(file.id);
                      setTimeout(() => setCopiedId(null), 1800);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-medium text-neutral-700 dark:text-[#e9edef] hover:bg-neutral-100 dark:hover:bg-[#2a3942] inline-flex items-center gap-1"
                  >
                    {copiedId === file.id ? (
                      <Check className="w-3 h-3 text-[#00a884]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedId === file.id ? 'Copied' : 'Copy link'}
                  </button>
                  {canSendToChat && onSendFileToChat && (
                    <button
                      type="button"
                      disabled={sendingId === file.id}
                      onClick={async () => {
                        setSendingId(file.id);
                        try {
                          await onSendFileToChat(file);
                        } finally {
                          setSendingId(null);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#00a884]/15 text-[#008069] dark:text-[#25d366] hover:bg-[#00a884]/25 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-60"
                    >
                      <Send className="w-3 h-3" />
                      {sendingId === file.id ? 'Sending...' : 'Send to chat'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPendingDelete(file)}
                    aria-label={`Delete ${file.name}`}
                    className="ml-auto px-2 py-1 rounded-lg text-[11px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-4">
            <div className="space-y-1">
              <h4 className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
                Delete cloud file?
              </h4>
              <p className="text-xs text-neutral-600 dark:text-[#aebac1]">
                Permanently remove <span className="font-semibold">{pendingDelete.name}</span> (
                {formatFileSize(pendingDelete.size)}) from your Cloud Vault?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await onDeleteCloudFile(pendingDelete);
                    setPendingDelete(null);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-red-600 hover:bg-red-700 text-white disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
