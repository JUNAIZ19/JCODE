import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  Copy,
  Download,
  Edit3,
  Eraser,
  ExternalLink,
  FileText,
  Forward,
  Image as ImageIcon,
  Info,
  Mic,
  MoreVertical,
  Music,
  Paperclip,
  Phone,
  PhoneCall,
  Reply,
  Search,
  Send,
  ShieldAlert,
  Smile,
  Star,
  Timer,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { Chat, ChatMessage, MessageType, UserPrivate, UserPublic } from '../types/chat';
import { Avatar } from './Avatar';
import { EmojiGifPicker } from './EmojiGifPicker';
import { CameraCaptureModal, MediaLightbox, PendingMediaPreviewModal } from './MediaPreviewModal';
import { VoiceNotePlayer } from './VoiceNotePlayer';
import { TypingUser } from '../hooks/useSocket';
import { SAMPLE_PROFILES } from '../lib/seedData';
import { formatDuration, formatFileSize, uploadMediaFile } from '../lib/uploadMedia';
import { isUserOnline } from '../lib/presence';
import { buildWhatsAppChatUrl, resolveContactWhatsAppPhone } from '../lib/whatsappBridge';
import { canViewProfilePhoto, isCustomWallpaperUrl } from '../lib/imageDataUrl';

interface ChatWindowProps {
  currentUser: UserPublic;
  userPrivate: UserPrivate | null;
  chat: Chat;
  allChats: Chat[];
  messages: ChatMessage[];
  userDirectory: Record<string, UserPublic>;
  peerPhone?: string;
  isPeerContact?: boolean;
  onlineIds: Set<string>;
  typingUsers: TypingUser[];
  wallpaper: string;
  onBackMobile: () => void;
  onToggleInfo: () => void;
  onSendMessage: (payload: {
    type: MessageType;
    text?: string;
    mediaUrl?: string;
    fileName?: string;
    fileSize?: number;
    mimeType?: string;
    durationSec?: number;
    replyTo?: { id: string; text: string; sender: string };
    mentions?: string[];
  }) => Promise<void>;
  onEditMessage: (messageId: string, newText: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onToggleStar: (message: ChatMessage) => Promise<void>;
  onReactMessage: (message: ChatMessage, emoji: string) => Promise<void>;
  onForwardMessage: (message: ChatMessage, targetChatId: string) => Promise<void>;
  onStartCall: (callType: 'voice' | 'video') => void;
  onTypingChange: (isTyping: boolean) => void;
  onUnblockPeer: (peerUid: string) => Promise<void>;
  onClearChat: () => Promise<void>;
  maxUploadSizeMb?: number;
  featureVideoCalls?: boolean;
  featureVoiceNotes?: boolean;
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

function formatMsgTime(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '';
  return ts.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateLabel(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Today';
  const d = ts.toDate();
  const now = new Date();
  if (
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear()
  ) {
    return 'Today';
  }
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.getDate() === y.getDate() && d.getMonth() === y.getMonth() && d.getFullYear() === y.getFullYear()) {
    return 'Yesterday';
  }
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

export function ChatWindow({
  currentUser,
  userPrivate,
  chat,
  allChats,
  messages,
  userDirectory,
  peerPhone,
  isPeerContact = false,
  onlineIds,
  typingUsers,
  wallpaper,
  onBackMobile,
  onToggleInfo,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onToggleStar,
  onReactMessage,
  onForwardMessage,
  onStartCall,
  onTypingChange,
  onUnblockPeer,
  onClearChat,
  maxUploadSizeMb = 250,
  featureVideoCalls = true,
  featureVoiceNotes = true,
}: ChatWindowProps) {
  const [text, setText] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<ChatMessage | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);

  const [pendingMedia, setPendingMedia] = useState<{ file: File; previewUrl: string } | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [lightbox, setLightbox] = useState<{
    url: string;
    type: 'image' | 'video';
    caption?: string;
    fileName?: string;
  } | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const typingTimerRef = useRef<number | null>(null);

  const peerUid =
    chat.type === 'direct' ? chat.participantIds.find((id) => id !== currentUser.uid) : undefined;
  const peer = peerUid ? userDirectory[peerUid] || SAMPLE_PROFILES[peerUid] : undefined;
  const isBlocked = peerUid ? (userPrivate?.blockedUserIds || []).includes(peerUid) : false;

  const chatTitle =
    chat.type === 'direct' ? peer?.displayName || chat.title || 'Contact' : chat.title || 'Group';
  const showPeerPhoto = canViewProfilePhoto({
    privacyPhoto: peer && 'privacyPhoto' in peer ? peer.privacyPhoto : undefined,
    isSelf: peerUid === currentUser.uid,
    isContact: isPeerContact,
  });
  const chatAvatar =
    chat.type === 'direct'
      ? showPeerPhoto
        ? peer?.avatarUrl || chat.avatarUrl
        : undefined
      : chat.avatarUrl;
  const customWallpaper = isCustomWallpaperUrl(wallpaper);

  const peerOnline = useMemo(() => {
    if (!peerUid) return false;
    return isUserOnline({ uid: peerUid, onlineIds, user: peer });
  }, [peerUid, peer, onlineIds]);

  const effectivePeerPhone =
    chat.type === 'direct' ? resolveContactWhatsAppPhone(peerPhone) : '';
  const peerWhatsAppUrl = effectivePeerPhone ? buildWhatsAppChatUrl(effectivePeerPhone) : null;

  const subtitle = useMemo(() => {
    if (typingUsers.length > 0) {
      return chat.type === 'direct' ? 'typing...' : `${typingUsers.map((u) => u.name).join(', ')} typing...`;
    }
    if (chat.type !== 'direct') {
      return `${chat.participantIds.length} participants`;
    }
    if (isBlocked) return 'Blocked contact';
    if (peerOnline) return 'online';
    if (peer && 'privacyLastSeen' in peer && peer.privacyLastSeen === 'nobody') {
      return 'End-to-end encrypted';
    }
    if (peer && 'lastSeen' in peer && peer.lastSeen?.toDate) {
      return `last seen ${peer.lastSeen.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    }
    return 'last seen recently';
  }, [typingUsers, chat, isBlocked, peerOnline, peer]);

  // Mention suggestions inside groups
  const mentionSuggestions = useMemo(() => {
    if (chat.type === 'direct') return [];
    const match = text.match(/@([a-zA-Z0-9_]*)$/);
    if (!match) return [];
    const q = match[1].toLowerCase();
    return chat.participantIds
      .filter((id) => id !== currentUser.uid)
      .map((id) => userDirectory[id] || SAMPLE_PROFILES[id])
      .filter(Boolean)
      .filter((u) => u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q))
      .slice(0, 5);
  }, [text, chat, currentUser.uid, userDirectory]);

  // Keyboard shortcuts (Ctrl/Cmd+K for search, Escape to close overlays)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearchBar((s) => !s);
      } else if (e.key === 'Escape') {
        setShowEmojiPicker(false);
        setShowAttachMenu(false);
        setShowHeaderMenu(false);
        setActiveMenuId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    setShowHeaderMenu(false);
    setShowClearConfirm(false);
    setActiveMenuId(null);
    setShowSearchBar(false);
    setSearchQuery('');
  }, [chat.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.id, messages.length]);

  const handleTextChange = (val: string) => {
    setText(val);
    onTypingChange(val.trim().length > 0);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => onTypingChange(false), 2500);
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    if (editingMsg) {
      await onEditMessage(editingMsg.id, trimmed);
      setEditingMsg(null);
      setText('');
      return;
    }

    setComposerError(null);
    const mentionMatches = Array.from(trimmed.matchAll(/@([a-zA-Z0-9_]+)/g)).map((m) => m[1]);
    const prevText = text;
    setText('');
    onTypingChange(false);
    const replyRef = replyingTo;
    setReplyingTo(null);

    try {
      await onSendMessage({
        type: 'text',
        text: trimmed,
        mentions: mentionMatches.slice(0, 20),
        replyTo: replyRef
          ? {
              id: replyRef.id,
              text: replyRef.text || replyRef.fileName || `[${replyRef.type}]`,
              sender: replyRef.senderName || 'User',
            }
          : undefined,
      });
    } catch (err) {
      setText(prevText);
      if (replyRef) setReplyingTo(replyRef);
      setComposerError(err instanceof Error ? err.message : 'Could not send message.');
    }
  };

  const handleFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setShowAttachMenu(false);
    setMediaError(null);
    const previewUrl = URL.createObjectURL(file);
    setPendingMedia({ file, previewUrl });
  };

  const handleSendPendingMedia = async (caption: string) => {
    if (!pendingMedia) return;
    setUploadingMedia(true);
    setMediaError(null);
    try {
      const uploaded = await uploadMediaFile(pendingMedia.file, { maxSizeMb: maxUploadSizeMb });
      let msgType: MessageType = 'file';
      if (uploaded.mimeType.startsWith('image/')) msgType = 'image';
      else if (uploaded.mimeType.startsWith('video/')) msgType = 'video';
      else if (uploaded.mimeType.startsWith('audio/')) msgType = 'audio';

      await onSendMessage({
        type: msgType,
        text: caption.trim() || undefined,
        mediaUrl: uploaded.url,
        fileName: uploaded.name,
        fileSize: uploaded.size,
        mimeType: uploaded.mimeType,
      });
      URL.revokeObjectURL(pendingMedia.previewUrl);
      setPendingMedia(null);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Could not upload or send file.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const startVoiceRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      // Microphone permission denied
    }
  };

  const stopVoiceRecording = (send: boolean) => {
    const recorder = mediaRecorderRef.current;
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const duration = recordSeconds;
    setRecording(false);
    setRecordSeconds(0);

    if (!recorder) return;
    recorder.onstop = async () => {
      recorder.stream.getTracks().forEach((t) => t.stop());
      if (!send || recordChunksRef.current.length === 0) return;
      const blob = new Blob(recordChunksRef.current, { type: 'audio/webm' });
      try {
        setComposerError(null);
        const uploaded = await uploadMediaFile(blob, {
          filename: `voice_${Date.now()}.webm`,
          maxSizeMb: maxUploadSizeMb,
        });
        await onSendMessage({
          type: 'voice',
          mediaUrl: uploaded.url,
          fileName: uploaded.name,
          fileSize: uploaded.size,
          mimeType: uploaded.mimeType,
          durationSec: Math.max(1, duration),
        });
      } catch (err) {
        setComposerError(err instanceof Error ? err.message : 'Could not upload voice note.');
      }
    };
    recorder.stop();
  };

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        (m.text || '').toLowerCase().includes(q) ||
        (m.fileName || '').toLowerCase().includes(q)
    );
  }, [messages, searchQuery]);

  const renderMessageText = (raw: string) => {
    const parts = raw.split(/(@[a-zA-Z0-9_]+)/g);
    return parts.map((part, idx) =>
      part.startsWith('@') ? (
        <span key={idx} className="font-semibold text-[#008069] dark:text-[#53bdeb]">
          {part}
        </span>
      ) : (
        <React.Fragment key={idx}>{part}</React.Fragment>
      )
    );
  };

  const groupedByDate = useMemo(() => {
    const out: { dateLabel: string; items: ChatMessage[] }[] = [];
    for (const msg of filteredMessages) {
      const label = formatDateLabel(msg.createdAt);
      const last = out[out.length - 1];
      if (!last || last.dateLabel !== label) {
        out.push({ dateLabel: label, items: [msg] });
      } else {
        last.items.push(msg);
      }
    }
    return out;
  }, [filteredMessages]);

  return (
    <div className="flex flex-col h-full relative overflow-hidden">
      {/* Header */}
      <div className="px-3 sm:px-4 py-2.5 bg-white dark:bg-[#202c33] border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBackMobile}
            className="md:hidden p-2 -ml-1 rounded-full hover:bg-neutral-100 dark:hover:bg-[#2a3942] text-neutral-700 dark:text-[#e9edef]"
            aria-label="Back to chats"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onToggleInfo}
            className="flex items-center gap-3 min-w-0 text-left group"
          >
            <Avatar
              src={chatAvatar}
              name={chatTitle}
              size="md"
              isGroup={chat.type !== 'direct'}
              isOnline={peerOnline}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-semibold font-display text-neutral-900 dark:text-[#e9edef] truncate group-hover:underline">
                  {chatTitle}
                </h2>
                {!!chat.disappearingSeconds && chat.disappearingSeconds > 0 && (
                  <Timer className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
                )}
              </div>
              <p
                className={`text-xs truncate ${
                  typingUsers.length > 0
                    ? 'text-[#00a884] font-medium'
                    : 'text-neutral-500 dark:text-[#8696a0]'
                }`}
              >
                {subtitle}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {chat.type === 'direct' && !isBlocked && (
            <>
              {featureVideoCalls && (
                <button
                  type="button"
                  onClick={() => onStartCall('video')}
                  aria-label="Video call"
                  title="Video call"
                  className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-full hover:bg-neutral-100 dark:hover:bg-[#2a3942] text-neutral-600 dark:text-[#aebac1] flex items-center justify-center transition-colors"
                >
                  <Video className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onStartCall('voice')}
                aria-label="Voice call"
                title="Voice call"
                className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-full hover:bg-neutral-100 dark:hover:bg-[#2a3942] text-neutral-600 dark:text-[#aebac1] flex items-center justify-center transition-colors"
              >
                <Phone className="w-4 h-4" />
              </button>
            </>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowHeaderMenu((s) => !s)}
              aria-label="Chat menu"
              title="More options"
              className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-full hover:bg-neutral-100 dark:hover:bg-[#2a3942] text-neutral-600 dark:text-[#aebac1] flex items-center justify-center transition-colors"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {showHeaderMenu && (
              <div className="absolute right-0 top-11 z-40 w-48 bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-xl py-1.5 text-xs text-neutral-800 dark:text-[#e9edef] animate-wa-pop">
                <button
                  type="button"
                  onClick={() => {
                    setShowHeaderMenu(false);
                    onToggleInfo();
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5"
                >
                  <Info className="w-3.5 h-3.5" />
                  {chat.type === 'direct' ? 'Contact info' : 'Group info'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowHeaderMenu(false);
                    setShowSearchBar(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5"
                >
                  <Search className="w-3.5 h-3.5" />
                  Search messages
                </button>
                {peerWhatsAppUrl && (
                  <a
                    href={peerWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowHeaderMenu(false)}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] text-[#008069] dark:text-[#25d366] flex items-center gap-2.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open in WhatsApp
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowHeaderMenu(false);
                    setShowClearConfirm(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5 border-t border-neutral-100 dark:border-neutral-700/70 mt-1 pt-2"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Clear chat
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* In-chat Search Bar */}
      {showSearchBar && (
        <div className="px-4 py-2 bg-neutral-50 dark:bg-[#111b21] border-b border-neutral-200 dark:border-neutral-800 flex items-center gap-2 z-10">
          <Search className="w-4 h-4 text-neutral-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search messages in this conversation..."
            className="flex-1 bg-transparent text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none"
          />
          {searchQuery && (
            <span className="text-xs text-neutral-500 tabular-nums">
              {filteredMessages.length} matches
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setShowSearchBar(false);
              setSearchQuery('');
            }}
            className="p-1 text-neutral-500 hover:text-neutral-800 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Messages Viewport */}
      <div
        className={`flex-1 relative min-h-0 flex flex-col ${
          customWallpaper ? 'bg-cover bg-center' : `wa-wallpaper-${wallpaper || 'default'}`
        }`}
        style={customWallpaper ? { backgroundImage: `url("${wallpaper}")` } : undefined}
      >
        {customWallpaper && (
          <div className="pointer-events-none absolute inset-0 bg-white/35 dark:bg-black/45" />
        )}
        <div className="relative z-10 flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-4">
        {!!chat.disappearingSeconds && chat.disappearingSeconds > 0 && (
          <div className="max-w-md mx-auto bg-white/90 dark:bg-[#182229]/90 backdrop-blur-sm border border-neutral-200/70 dark:border-neutral-700/60 rounded-xl px-4 py-2 text-center text-xs text-neutral-600 dark:text-[#8696a0]">
            Disappearing messages are on. New messages disappear after{' '}
            {Math.round(chat.disappearingSeconds / 86400)} day(s).
          </div>
        )}

        {groupedByDate.length === 0 && (
          <div className="max-w-sm mx-auto my-6 bg-white/90 dark:bg-[#182229]/90 backdrop-blur-sm border border-neutral-200/70 dark:border-neutral-700/60 rounded-xl px-4 py-2.5 text-center text-xs text-neutral-600 dark:text-[#8696a0]">
            {searchQuery.trim()
              ? 'No messages match your search.'
              : 'No messages yet. Start the conversation below.'}
          </div>
        )}

        {groupedByDate.map((group) => (
          <div key={group.dateLabel} className="space-y-2">
            <div className="flex justify-center my-2">
              <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229]/90 text-[11px] font-medium text-neutral-600 dark:text-[#8696a0] shadow-xs">
                {group.dateLabel}
              </span>
            </div>

            {group.items.map((msg) => {
              const isOwn = msg.senderId === currentUser.uid;
              const isStarred = (msg.starredBy || []).includes(currentUser.uid);
              const isRead = chat.participantIds.some(
                (id) => id !== currentUser.uid && (msg.readBy || []).includes(id)
              );
              const isDelivered = chat.participantIds.some(
                (id) => id !== currentUser.uid && (msg.deliveredTo || []).includes(id)
              );
              const reactionEntries = Object.entries(msg.reactions || {});
              const downloadHref =
                msg.mediaUrl && msg.mediaUrl.startsWith('/uploads/')
                  ? `${msg.mediaUrl}?download=1&name=${encodeURIComponent(msg.fileName || 'file')}`
                  : msg.mediaUrl;

              return (
                <div
                  key={msg.id}
                  className={`flex ${isOwn ? 'justify-end' : 'justify-start'} group relative`}
                >
                  <div
                    className={`relative max-w-[82%] sm:max-w-[68%] rounded-2xl px-3 py-2 shadow-xs transition-transform ${
                      msg.type === 'sticker'
                        ? 'bg-transparent shadow-none px-0 py-0'
                        : isOwn
                        ? 'bg-[#d9fdd3] dark:bg-[#005c4b] text-neutral-900 dark:text-[#e9edef] rounded-tr-sm'
                        : 'bg-white dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef] rounded-tl-sm'
                    }`}
                  >
                    {/* Group sender label */}
                    {!isOwn && chat.type !== 'direct' && msg.type !== 'sticker' && (
                      <div className="text-xs font-semibold text-[#008069] dark:text-[#25d366] mb-0.5">
                        {msg.senderName || 'Member'}
                      </div>
                    )}

                    {/* Forwarded label */}
                    {msg.forwarded && !msg.deleted && (
                      <div className="flex items-center gap-1 text-[11px] italic text-neutral-500 dark:text-[#8696a0] mb-1">
                        <Forward className="w-3 h-3" />
                        Forwarded
                      </div>
                    )}

                    {/* Quoted reply */}
                    {msg.replyToId && !msg.deleted && (
                      <div className="mb-1.5 px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-black/25 border border-black/5 dark:border-white/5 text-xs">
                        <div className="font-semibold text-[#008069] dark:text-[#25d366] truncate">
                          {msg.replyToSender}
                        </div>
                        <div className="text-neutral-600 dark:text-[#aebac1] truncate">
                          {msg.replyToText}
                        </div>
                      </div>
                    )}

                    {/* Message Content */}
                    {msg.deleted ? (
                      <p className="text-xs italic text-neutral-500 dark:text-[#8696a0]">
                        This message was deleted
                      </p>
                    ) : msg.type === 'image' && msg.mediaUrl ? (
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setLightbox({
                              url: msg.mediaUrl!,
                              type: 'image',
                              caption: msg.text,
                              fileName: msg.fileName,
                            })
                          }
                          className="block rounded-xl overflow-hidden max-w-xs sm:max-w-sm"
                        >
                          <img
                            src={msg.mediaUrl}
                            alt={msg.text || 'Shared photo'}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-72 object-cover hover:opacity-95 transition-opacity"
                          />
                        </button>
                        {msg.text && (
                          <p className="text-[14px] leading-snug whitespace-pre-wrap break-words">
                            {renderMessageText(msg.text)}
                          </p>
                        )}
                      </div>
                    ) : msg.type === 'video' && msg.mediaUrl ? (
                      <div className="space-y-1.5">
                        <video
                          src={msg.mediaUrl}
                          controls
                          className="rounded-xl max-h-72 w-full max-w-xs sm:max-w-sm bg-black"
                        />
                        {msg.text && (
                          <p className="text-[14px] leading-snug whitespace-pre-wrap break-words">
                            {renderMessageText(msg.text)}
                          </p>
                        )}
                      </div>
                    ) : (msg.type === 'voice' || msg.type === 'audio') && msg.mediaUrl ? (
                      <VoiceNotePlayer
                        src={msg.mediaUrl}
                        durationSec={msg.durationSec}
                        isOwn={isOwn}
                      />
                    ) : msg.type === 'file' ? (
                      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-black/5 dark:bg-black/20 min-w-[220px]">
                        <div className="w-10 h-10 rounded-lg bg-[#00a884]/15 text-[#008069] dark:text-[#25d366] flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {msg.fileName || 'Attachment'}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-[#8696a0] tabular-nums">
                            {formatFileSize(msg.fileSize)}
                          </div>
                        </div>
                        {downloadHref && (
                          <a
                            href={downloadHref}
                            download={msg.fileName || 'file'}
                            className="p-2 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-neutral-700 dark:text-[#e9edef] shrink-0"
                            title="Download file"
                          >
                            <Download className="w-4 h-4" />
                          </a>
                        )}
                      </div>
                    ) : (msg.type === 'gif' || msg.type === 'sticker') && msg.mediaUrl ? (
                      <img
                        src={msg.mediaUrl}
                        alt={msg.text || msg.type}
                        className={
                          msg.type === 'sticker'
                            ? 'w-32 h-32 object-contain'
                            : 'w-56 rounded-xl object-cover'
                        }
                      />
                    ) : msg.type === 'call' ? (
                      <div className="flex items-center gap-2 text-xs font-medium py-0.5">
                        <PhoneCall className="w-4 h-4 text-[#00a884]" />
                        <span>{msg.text || 'Call ended'}</span>
                      </div>
                    ) : (
                      <p className="text-[14.5px] leading-snug whitespace-pre-wrap break-words">
                        {renderMessageText(msg.text || '')}
                      </p>
                    )}

                    {/* Meta row: Edited, Starred, Time, Ticks */}
                    <div
                      className={`mt-1 flex items-center justify-end gap-1.5 text-[10.5px] text-neutral-500 dark:text-[#8696a0] tabular-nums ${
                        msg.type === 'sticker' ? 'bg-black/40 text-white px-2 py-0.5 rounded-md inline-flex float-right' : ''
                      }`}
                    >
                      {msg.edited && <span>Edited</span>}
                      {isStarred && <Star className="w-3 h-3 fill-amber-400 text-amber-400" />}
                      <span>{formatMsgTime(msg.createdAt)}</span>
                      {isOwn && (
                        <span>
                          {isRead ? (
                            <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />
                          ) : isDelivered ? (
                            <CheckCheck className="w-3.5 h-3.5" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                        </span>
                      )}
                    </div>

                    {/* Reactions */}
                    {reactionEntries.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {Array.from(new Set(reactionEntries.map(([, em]) => em))).map((emoji) => {
                          const count = reactionEntries.filter(([, em]) => em === emoji).length;
                          const reactedByMe = msg.reactions?.[currentUser.uid] === emoji;
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => onReactMessage(msg, emoji)}
                              className={`px-1.5 py-0.5 rounded-full text-xs border transition-colors ${
                                reactedByMe
                                  ? 'bg-[#00a884]/20 border-[#00a884]/40'
                                  : 'bg-white/90 dark:bg-[#233138] border-neutral-200 dark:border-neutral-700'
                              }`}
                            >
                              {emoji} {count > 1 ? count : ''}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Message Action Trigger */}
                    {!msg.deleted && (
                      <button
                        type="button"
                        onClick={() => setActiveMenuId(activeMenuId === msg.id ? null : msg.id)}
                        className={`opacity-80 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 absolute top-1 ${
                          isOwn ? '-left-8 sm:-left-9' : '-right-8 sm:-right-9'
                        } min-h-[28px] min-w-[28px] flex items-center justify-center rounded-full bg-white dark:bg-[#233138] shadow-sm border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-opacity`}
                        aria-label="Message actions"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* Message Context Popover */}
                    {activeMenuId === msg.id && (
                      <div
                        className={`absolute z-30 top-8 ${
                          isOwn ? 'right-0' : 'left-0'
                        } w-52 bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-xl py-1.5 text-xs text-neutral-800 dark:text-[#e9edef] animate-wa-pop`}
                      >
                        <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-neutral-100 dark:border-neutral-700">
                          {QUICK_REACTIONS.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => {
                                void onReactMessage(msg, em);
                                setActiveMenuId(null);
                              }}
                              className="text-base hover:scale-125 transition-transform"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingTo(msg);
                            setActiveMenuId(null);
                            inputRef.current?.focus();
                          }}
                          className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5"
                        >
                          <Reply className="w-3.5 h-3.5" />
                          Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setForwardingMsg(msg);
                            setActiveMenuId(null);
                          }}
                          className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5"
                        >
                          <Forward className="w-3.5 h-3.5" />
                          Forward
                        </button>
                        {msg.text && (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(msg.text || '');
                              setActiveMenuId(null);
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Copy text
                          </button>
                        )}
                        {msg.text && effectivePeerPhone && (
                          <a
                            href={buildWhatsAppChatUrl(effectivePeerPhone, msg.text) || undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setActiveMenuId(null)}
                            className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] text-[#008069] dark:text-[#25d366] flex items-center gap-2.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Send on WhatsApp
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            void onToggleStar(msg);
                            setActiveMenuId(null);
                          }}
                          className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5"
                        >
                          <Star className="w-3.5 h-3.5" />
                          {isStarred ? 'Unstar message' : 'Star message'}
                        </button>
                        {isOwn && msg.type === 'text' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsg(msg);
                              setText(msg.text || '');
                              setActiveMenuId(null);
                              inputRef.current?.focus();
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit message
                          </button>
                        )}
                        {isOwn && (
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteMessage(msg.id);
                              setActiveMenuId(null);
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 dark:text-red-400 flex items-center gap-2.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete message
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        <div ref={bottomRef} />
        </div>
      </div>

      {/* Mention Autocomplete */}
      {mentionSuggestions.length > 0 && (
        <div className="mx-4 mb-1 bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg overflow-hidden z-20">
          {mentionSuggestions.map((u) => (
            <button
              key={u.uid}
              type="button"
              onClick={() => {
                setText((prev) => prev.replace(/@([a-zA-Z0-9_]*)$/, `@${u.username} `));
                inputRef.current?.focus();
              }}
              className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#2a3942] flex items-center gap-2.5 text-sm"
            >
              <Avatar
                src={u.avatarUrl}
                name={u.displayName}
                size="xs"
                isOnline={isUserOnline({ uid: u.uid, onlineIds, user: u })}
              />
              <span className="font-medium text-neutral-900 dark:text-[#e9edef]">{u.displayName}</span>
              <span className="text-xs text-neutral-500">@{u.username}</span>
            </button>
          ))}
        </div>
      )}

      {/* Reply / Edit Banner */}
      {(replyingTo || editingMsg) && (
        <div className="px-4 py-2 bg-neutral-100 dark:bg-[#1f2c34] border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[#00a884]">
              {editingMsg ? 'Editing message' : `Replying to ${replyingTo?.senderName || 'User'}`}
            </div>
            <div className="text-xs text-neutral-600 dark:text-[#8696a0] truncate">
              {editingMsg ? editingMsg.text : replyingTo?.text || replyingTo?.fileName || `[${replyingTo?.type}]`}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyingTo(null);
              setEditingMsg(null);
              if (editingMsg) setText('');
            }}
            className="p-1.5 rounded-full hover:bg-neutral-200 dark:hover:bg-[#2a3942] text-neutral-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {composerError && (
        <div className="px-4 py-2 bg-red-50 dark:bg-red-950/35 border-t border-red-200 dark:border-red-900 flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300">
          <span>{composerError}</span>
          <button type="button" onClick={() => setComposerError(null)} aria-label="Dismiss error">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Frozen group, blocked contact banner, or Composer */}
      {chat.isFrozen ? (
        <div className="p-4 bg-sky-50 dark:bg-sky-950/35 border-t border-sky-200 dark:border-sky-900/60 flex items-center gap-2.5 text-sm text-sky-800 dark:text-sky-200">
          <ShieldAlert className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
          <span>This group has been frozen by an administrator. Messaging is temporarily disabled.</span>
        </div>
      ) : isBlocked && peerUid ? (
        <div className="p-4 bg-white dark:bg-[#202c33] border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-neutral-600 dark:text-[#8696a0]">
            <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0" />
            <span>You blocked this contact. Unblock to send messages.</span>
          </div>
          <button
            type="button"
            onClick={() => onUnblockPeer(peerUid)}
            className="px-4 py-2 rounded-xl bg-[#00a884] text-white text-xs font-medium hover:bg-[#008f72]"
          >
            Unblock
          </button>
        </div>
      ) : (
        <div className="relative px-2.5 sm:px-4 py-2.5 pb-safe bg-[#f0f2f5] dark:bg-[#202c33] border-t border-neutral-200 dark:border-neutral-800 flex items-end gap-1.5 sm:gap-2">
          {/* Emoji / GIF / Sticker Popover */}
          {showEmojiPicker && (
            <div className="absolute bottom-16 left-2 right-2 sm:right-auto sm:left-3 z-30">
              <EmojiGifPicker
                onSelectEmoji={(em) => {
                  setText((prev) => prev + em);
                  inputRef.current?.focus();
                }}
                onSelectGif={(gif) => {
                  setShowEmojiPicker(false);
                  void onSendMessage({ type: 'gif', mediaUrl: gif.svgDataUrl, text: gif.title });
                }}
                onSelectSticker={(st) => {
                  setShowEmojiPicker(false);
                  void onSendMessage({ type: 'sticker', mediaUrl: st.svgDataUrl, text: st.title });
                }}
              />
            </div>
          )}

          {/* Attachment Menu Popover */}
          {showAttachMenu && (
            <div className="absolute bottom-16 left-3 sm:left-12 z-30 w-52 bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-xl py-2 text-sm text-neutral-800 dark:text-[#e9edef] animate-wa-pop">
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="w-full px-4 py-2.5 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-3"
              >
                <ImageIcon className="w-4 h-4 text-blue-500" />
                Photos &amp; Videos
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAttachMenu(false);
                  setShowCameraModal(true);
                }}
                className="w-full px-4 py-2.5 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-3"
              >
                <Camera className="w-4 h-4 text-rose-500" />
                Camera
              </button>
              <button
                type="button"
                onClick={() => docInputRef.current?.click()}
                className="w-full px-4 py-2.5 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-3"
              >
                <FileText className="w-4 h-4 text-indigo-500" />
                Document (PDF, DOCX)
              </button>
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="w-full px-4 py-2.5 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-3"
              >
                <Music className="w-4 h-4 text-amber-500" />
                Audio File
              </button>
            </div>
          )}

          {/* Hidden File Inputs */}
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={handleFileChosen}
          />
          <input
            ref={docInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.txt,.zip,.csv,.xlsx,.pptx"
            className="hidden"
            onChange={handleFileChosen}
          />
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={handleFileChosen}
          />

          {recording ? (
            <div className="flex-1 flex items-center justify-between bg-white dark:bg-[#2a3942] rounded-2xl px-4 py-2.5">
              <div className="flex items-center gap-3">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                <span className="text-sm font-mono tabular-nums text-neutral-900 dark:text-[#e9edef]">
                  Recording {formatDuration(recordSeconds)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => stopVoiceRecording(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => stopVoiceRecording(true)}
                  className="px-4 py-1.5 rounded-lg bg-[#00a884] text-white text-xs font-medium hover:bg-[#008f72]"
                >
                  Send Voice Note
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowEmojiPicker((s) => !s);
                  setShowAttachMenu(false);
                }}
                className="min-h-[42px] min-w-[42px] rounded-full hover:bg-black/5 dark:hover:bg-white/5 text-neutral-600 dark:text-[#aebac1] flex items-center justify-center shrink-0"
                aria-label="Emoji and GIFs"
              >
                <Smile className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowAttachMenu((s) => !s);
                  setShowEmojiPicker(false);
                }}
                className="min-h-[42px] min-w-[42px] rounded-full hover:bg-black/5 dark:hover:bg-white/5 text-neutral-600 dark:text-[#aebac1] flex items-center justify-center shrink-0"
                aria-label="Attach media"
              >
                <Paperclip className="w-5 h-5" />
              </button>

              <form onSubmit={handleSend} className="flex-1 flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={text}
                  onChange={(e) => handleTextChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={chat.type === 'group' ? 'Type a message (use @ to mention)...' : 'Type a message'}
                  className="flex-1 max-h-28 resize-none px-4 py-2.5 rounded-2xl bg-white dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef] placeholder:text-neutral-500 dark:placeholder:text-[#8696a0] focus:outline-none"
                />
                {text.trim() || !featureVoiceNotes ? (
                  <button
                    type="submit"
                    disabled={!text.trim()}
                    className="min-h-[42px] min-w-[42px] rounded-full bg-[#00a884] hover:bg-[#008f72] disabled:opacity-50 text-white flex items-center justify-center shrink-0 transition-colors"
                    aria-label="Send message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startVoiceRecording}
                    className="min-h-[42px] min-w-[42px] rounded-full bg-[#00a884] hover:bg-[#008f72] text-white flex items-center justify-center shrink-0 transition-colors"
                    aria-label="Record voice message"
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                )}
              </form>
            </>
          )}
        </div>
      )}

      {/* Forward Message Modal */}
      {forwardingMsg && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-[#202c33] rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden animate-wa-pop">
            <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
                Forward message to...
              </h3>
              <button
                type="button"
                onClick={() => setForwardingMsg(null)}
                className="p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-[#2a3942]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
              {allChats
                .filter((c) => c.id !== chat.id)
                .map((target) => {
                  const pId = target.participantIds.find((id) => id !== currentUser.uid);
                  const p = pId ? userDirectory[pId] || SAMPLE_PROFILES[pId] : undefined;
                  const title =
                    target.type === 'direct' ? p?.displayName || target.title || 'Contact' : target.title || 'Group';
                  return (
                    <button
                      key={target.id}
                      type="button"
                      onClick={async () => {
                        await onForwardMessage(forwardingMsg, target.id);
                        setForwardingMsg(null);
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-neutral-50 dark:hover:bg-[#2a3942] flex items-center gap-3"
                    >
                      <Avatar src={p?.avatarUrl || target.avatarUrl} name={title} size="sm" />
                      <span className="text-sm font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                        {title}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Pending Media Preview */}
      {pendingMedia && (
        <PendingMediaPreviewModal
          file={pendingMedia.file}
          previewUrl={pendingMedia.previewUrl}
          sending={uploadingMedia}
          error={mediaError}
          onCancel={() => {
            URL.revokeObjectURL(pendingMedia.previewUrl);
            setMediaError(null);
            setPendingMedia(null);
          }}
          onSend={handleSendPendingMedia}
        />
      )}

      {/* Camera Modal */}
      {showCameraModal && (
        <CameraCaptureModal
          onClose={() => setShowCameraModal(false)}
          onCapture={(file) => {
            setShowCameraModal(false);
            setPendingMedia({ file, previewUrl: URL.createObjectURL(file) });
          }}
        />
      )}

      {/* Media Lightbox */}
      {lightbox && (
        <MediaLightbox
          url={lightbox.url}
          type={lightbox.type}
          caption={lightbox.caption}
          fileName={lightbox.fileName}
          onClose={() => setLightbox(null)}
        />
      )}

      {/* Clear Chat Confirmation Modal */}
      {showClearConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-chat-window-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-4 animate-wa-pop">
            <div className="space-y-1.5">
              <h3
                id="clear-chat-window-title"
                className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]"
              >
                Clear this chat?
              </h3>
              <p className="text-xs text-neutral-600 dark:text-[#aebac1] leading-relaxed">
                Messages in <span className="font-semibold">{chatTitle}</span> will be cleared from your chat history. Other participants can still see their copy of the chat.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={clearingChat}
                onClick={() => setShowClearConfirm(false)}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef] hover:bg-neutral-50 dark:hover:bg-[#2a3942]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingChat}
                onClick={async () => {
                  setClearingChat(true);
                  try {
                    await onClearChat();
                    setShowClearConfirm(false);
                  } finally {
                    setClearingChat(false);
                  }
                }}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium bg-[#00a884] hover:bg-[#008f72] disabled:opacity-60 text-white inline-flex items-center gap-1.5"
              >
                <Eraser className="w-3.5 h-3.5" />
                {clearingChat ? 'Clearing...' : 'Clear chat'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
