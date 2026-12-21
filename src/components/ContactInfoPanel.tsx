import React, { useMemo, useRef, useState } from 'react';
import {
  Ban,
  BellOff,
  Camera,
  Check,
  Copy,
  Download,
  Edit3,
  Eraser,
  ExternalLink,
  FileText,
  Flag,
  Link2,
  Lock,
  LogOut,
  Shield,
  Star,
  Timer,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { Chat, ChatMessage, Contact, UserPrivate, UserPublic } from '../types/chat';
import { Avatar } from './Avatar';
import { SAMPLE_PROFILES } from '../lib/seedData';
import { formatFileSize } from '../lib/uploadMedia';
import { canDeleteGroupChat } from '../lib/groupDelete';
import { isUserOnline } from '../lib/presence';
import { buildWhatsAppChatUrl, resolveContactWhatsAppPhone } from '../lib/whatsappBridge';
import {
  AVATAR_COMPRESS_OPTIONS,
  canViewProfilePhoto,
  compressImageToDataUrl,
  isSafeImageSrc,
} from '../lib/imageDataUrl';

interface ContactInfoPanelProps {
  currentUser: UserPublic;
  userPrivate: UserPrivate | null;
  chat: Chat;
  messages: ChatMessage[];
  contacts: Contact[];
  userDirectory: Record<string, UserPublic>;
  onlineIds: Set<string>;
  onClose: () => void;
  onToggleMute: (chatId: string) => void;
  onToggleBlock: (targetUid: string) => Promise<void>;
  onReportUser: (targetUid: string, reason: string) => Promise<void>;
  onUpdateDisappearing: (chatId: string, seconds: number) => Promise<void>;
  onUpdateGroupInfo: (
    chatId: string,
    patch: { title?: string; description?: string; avatarUrl?: string }
  ) => Promise<void>;
  onAddGroupMember: (chatId: string, memberUid: string) => Promise<void>;
  onRemoveGroupMember: (chatId: string, memberUid: string) => Promise<void>;
  onToggleGroupAdmin: (chatId: string, memberUid: string) => Promise<void>;
  onGenerateInviteCode: (chatId: string) => Promise<string>;
  onClearChat: (chatId: string) => Promise<void>;
  onDeleteGroup: (chat: Chat) => Promise<void>;
  isAppAdmin?: boolean;
}

export function ContactInfoPanel({
  currentUser,
  userPrivate,
  chat,
  messages,
  contacts,
  userDirectory,
  onlineIds,
  onClose,
  onToggleMute,
  onToggleBlock,
  onReportUser,
  onUpdateDisappearing,
  onUpdateGroupInfo,
  onAddGroupMember,
  onRemoveGroupMember,
  onToggleGroupAdmin,
  onGenerateInviteCode,
  onClearChat,
  onDeleteGroup,
  isAppAdmin = false,
}: ContactInfoPanelProps) {
  const [galleryTab, setGalleryTab] = useState<'media' | 'docs' | 'starred'>('media');
  const [editingGroup, setEditingGroup] = useState(false);
  const [groupTitle, setGroupTitle] = useState(chat.title || '');
  const [groupDesc, setGroupDesc] = useState(chat.description || '');
  const [showAddMember, setShowAddMember] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Spam or unwanted messages');
  const [showEncryptionDetails, setShowEncryptionDetails] = useState(false);
  const [showClearChatModal, setShowClearChatModal] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);
  const [showDeleteGroupModal, setShowDeleteGroupModal] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [viewingAvatar, setViewingAvatar] = useState(false);

  const groupPhotoInputRef = useRef<HTMLInputElement>(null);

  const isGroup = chat.type !== 'direct';
  const peerUid = !isGroup ? chat.participantIds.find((id) => id !== currentUser.uid) : undefined;
  const peer = peerUid ? userDirectory[peerUid] || SAMPLE_PROFILES[peerUid] : undefined;
  const savedContact = peerUid ? contacts.find((c) => c.contactUid === peerUid || c.id === peerUid) : undefined;
  const isBlocked = peerUid ? (userPrivate?.blockedUserIds || []).includes(peerUid) : false;
  const isMuted = (userPrivate?.mutedChatIds || []).includes(chat.id);
  const isAdmin =
    chat.createdBy === currentUser.uid || (chat.adminIds || []).includes(currentUser.uid);

  const title = isGroup ? chat.title || 'Group' : peer?.displayName || chat.title || 'Contact';
  const canSeePeerPhoto =
    isGroup ||
    canViewProfilePhoto({
      privacyPhoto: peer && 'privacyPhoto' in peer ? peer.privacyPhoto : undefined,
      isSelf: peerUid === currentUser.uid,
      isContact: Boolean(savedContact),
    });
  const avatar = isGroup
    ? chat.avatarUrl
    : canSeePeerPhoto
    ? peer?.avatarUrl || chat.avatarUrl
    : undefined;
  const displayPhone = !isGroup ? savedContact?.phone : undefined;
  const whatsAppUrl = !isGroup
    ? buildWhatsAppChatUrl(resolveContactWhatsAppPhone(savedContact?.phone))
    : null;

  const mediaMessages = useMemo(
    () => messages.filter((m) => !m.deleted && (m.type === 'image' || m.type === 'video') && m.mediaUrl),
    [messages]
  );

  const docMessages = useMemo(
    () => messages.filter((m) => !m.deleted && m.type === 'file'),
    [messages]
  );

  const starredMessages = useMemo(
    () => messages.filter((m) => !m.deleted && (m.starredBy || []).includes(currentUser.uid)),
    [messages, currentUser.uid]
  );

  const availableToAdd = useMemo(() => {
    const existing = new Set(chat.participantIds);
    const candidates: { uid: string; name: string; avatarUrl?: string }[] = [];
    Object.values(userDirectory).forEach((u) => {
      if (!existing.has(u.uid)) candidates.push({ uid: u.uid, name: u.displayName, avatarUrl: u.avatarUrl });
    });
    contacts.forEach((c) => {
      if (c.contactUid && !existing.has(c.contactUid) && !candidates.some((x) => x.uid === c.contactUid)) {
        candidates.push({ uid: c.contactUid, name: c.displayName, avatarUrl: c.avatarUrl });
      }
    });
    return candidates;
  }, [chat.participantIds, userDirectory, contacts]);

  const safetyNumber = useMemo(() => {
    const seed = [...chat.participantIds].sort().join(':');
    let hash = 2166136261;
    const digits: string[] = [];
    for (let i = 0; i < 12; i++) {
      for (let j = 0; j < seed.length; j++) {
        hash ^= seed.charCodeAt(j) + i;
        hash = Math.imul(hash, 16777619);
      }
      digits.push(String(Math.abs(hash) % 100000).padStart(5, '0'));
    }
    return digits.join(' ');
  }, [chat.participantIds]);

  const handleGroupPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, AVATAR_COMPRESS_OPTIONS);
      await onUpdateGroupInfo(chat.id, { avatarUrl: dataUrl });
    } catch {
      // Ignore invalid or oversized group image uploads
    }
  };

  const handleCopyInvite = async () => {
    const code = chat.inviteCode || (await onGenerateInviteCode(chat.id));
    const link = `${window.location.origin}/?join=${encodeURIComponent(code)}`;
    await navigator.clipboard.writeText(link);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#111b21] border-l border-neutral-200 dark:border-neutral-800 overflow-y-auto">
      {/* Top Bar */}
      <div className="px-4 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between sticky top-0 bg-white dark:bg-[#111b21] z-10">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-neutral-100 dark:hover:bg-[#202c33] text-neutral-600 dark:text-[#aebac1]"
            aria-label="Close info panel"
          >
            <X className="w-5 h-5" />
          </button>
          <h3 className="text-sm font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
            {isGroup ? 'Group info' : 'Contact info'}
          </h3>
        </div>
      </div>

      {/* Profile Header */}
      <div className="p-6 flex flex-col items-center text-center border-b border-neutral-100 dark:border-neutral-800">
        <div className="relative">
          {avatar && isSafeImageSrc(avatar) ? (
            <button
              type="button"
              onClick={() => setViewingAvatar(true)}
              aria-label={`View ${title}'s photo`}
              title="View full photo"
              className="rounded-full focus:outline-none focus:ring-2 focus:ring-[#00a884]/50"
            >
              <Avatar
                src={avatar}
                name={title}
                size="xl"
                isGroup={isGroup}
                isOnline={!isGroup && Boolean(peerUid) && isUserOnline({ uid: peerUid, onlineIds, user: peer })}
              />
            </button>
          ) : (
            <Avatar
              src={avatar}
              name={title}
              size="xl"
              isGroup={isGroup}
              isOnline={!isGroup && Boolean(peerUid) && isUserOnline({ uid: peerUid, onlineIds, user: peer })}
            />
          )}
          {isGroup && isAdmin && (
            <>
              <button
                type="button"
                onClick={() => groupPhotoInputRef.current?.click()}
                className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[#00a884] text-white flex items-center justify-center shadow-md hover:bg-[#008f72]"
                title="Change group icon"
              >
                <Camera className="w-4 h-4" />
              </button>
              <input
                ref={groupPhotoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleGroupPhotoUpload}
              />
            </>
          )}
        </div>

        {editingGroup ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onUpdateGroupInfo(chat.id, {
                title: groupTitle.trim() || chat.title,
                description: groupDesc.trim(),
              });
              setEditingGroup(false);
            }}
            className="w-full mt-4 space-y-2.5 text-left"
          >
            <input
              type="text"
              required
              maxLength={100}
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-neutral-100 dark:bg-[#202c33] text-sm text-neutral-900 dark:text-[#e9edef]"
              placeholder="Group name"
            />
            <textarea
              rows={2}
              maxLength={500}
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-neutral-100 dark:bg-[#202c33] text-xs text-neutral-900 dark:text-[#e9edef]"
              placeholder="Group description"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingGroup(false)}
                className="px-3 py-1.5 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs rounded-lg bg-[#00a884] text-white font-medium"
              >
                Save
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="mt-3 flex items-center gap-2">
              <h4 className="text-lg font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
                {title}
              </h4>
              {isGroup && isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setGroupTitle(chat.title || '');
                    setGroupDesc(chat.description || '');
                    setEditingGroup(true);
                  }}
                  className="p-1 text-neutral-400 hover:text-[#00a884]"
                  title="Edit group details"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              )}
            </div>
            {peer?.username && (
              <p className="text-xs text-neutral-500 dark:text-[#8696a0] mt-0.5">@{peer.username}</p>
            )}
            {displayPhone && (
              <p className="text-xs text-neutral-500 dark:text-[#8696a0] mt-0.5 tabular-nums">
                {displayPhone}
              </p>
            )}
            {whatsAppUrl && (
              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00a884]/12 hover:bg-[#00a884]/20 text-[#008069] dark:text-[#25d366] text-xs font-medium transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Message on WhatsApp
              </a>
            )}
            <p className="text-xs text-neutral-600 dark:text-[#aebac1] mt-2 max-w-xs">
              {isGroup
                ? chat.description || `${chat.participantIds.length} group participants`
                : peer?.about || 'Hey there! I am using jcode.'}
            </p>
          </>
        )}
      </div>

      {/* Media, Docs & Starred Gallery */}
      <div className="p-4 border-b border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#202c33] rounded-xl mb-3">
          {(['media', 'docs', 'starred'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setGalleryTab(t)}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium capitalize transition-colors ${
                galleryTab === t
                  ? 'bg-white dark:bg-[#2a3942] text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-500 dark:text-[#8696a0]'
              }`}
            >
              {t} (
              {t === 'media'
                ? mediaMessages.length
                : t === 'docs'
                ? docMessages.length
                : starredMessages.length}
              )
            </button>
          ))}
        </div>

        {galleryTab === 'media' && (
          mediaMessages.length === 0 ? (
            <p className="text-xs text-neutral-500 dark:text-[#8696a0] text-center py-4">
              No photos or videos shared yet.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {mediaMessages.slice(0, 9).map((m) => (
                <a
                  key={m.id}
                  href={m.mediaUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="aspect-square rounded-lg overflow-hidden bg-neutral-100 dark:bg-[#202c33]"
                >
                  {m.type === 'video' ? (
                    <video src={m.mediaUrl} className="w-full h-full object-cover" />
                  ) : (
                    <img
                      src={m.mediaUrl}
                      alt={m.text || 'Media'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                </a>
              ))}
            </div>
          )
        )}

        {galleryTab === 'docs' && (
          docMessages.length === 0 ? (
            <p className="text-xs text-neutral-500 dark:text-[#8696a0] text-center py-4">
              No documents shared yet.
            </p>
          ) : (
            <div className="space-y-2">
              {docMessages.map((m) => {
                const href = m.mediaUrl?.startsWith('/uploads/')
                  ? `${m.mediaUrl}?download=1&name=${encodeURIComponent(m.fileName || 'file')}`
                  : m.mediaUrl;
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-neutral-50 dark:bg-[#202c33]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-[#00a884] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate text-neutral-900 dark:text-[#e9edef]">
                          {m.fileName || 'Document'}
                        </div>
                        <div className="text-[11px] text-neutral-500 tabular-nums">
                          {formatFileSize(m.fileSize)}
                        </div>
                      </div>
                    </div>
                    {href && (
                      <a
                        href={href}
                        download={m.fileName || 'document'}
                        className="p-1.5 rounded-lg hover:bg-neutral-200 dark:hover:bg-[#2a3942]"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}

        {galleryTab === 'starred' && (
          starredMessages.length === 0 ? (
            <p className="text-xs text-neutral-500 dark:text-[#8696a0] text-center py-4">
              No starred messages in this chat.
            </p>
          ) : (
            <div className="space-y-2">
              {starredMessages.map((m) => (
                <div
                  key={m.id}
                  className="p-2.5 rounded-xl bg-neutral-50 dark:bg-[#202c33] text-xs space-y-1"
                >
                  <div className="flex items-center justify-between text-neutral-500">
                    <span className="font-medium text-[#00a884]">{m.senderName || 'User'}</span>
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  </div>
                  <p className="text-neutral-800 dark:text-[#e9edef]">{m.text || m.fileName || `[${m.type}]`}</p>
                </div>
              ))}
            </div>
          )
        )}
      </div>

      {/* Chat Options: Mute, Disappearing, Encryption */}
      <div className="p-4 space-y-3 border-b border-neutral-100 dark:border-neutral-800 text-sm">
        <button
          type="button"
          onClick={() => onToggleMute(chat.id)}
          className="w-full flex items-center justify-between py-1.5 text-neutral-800 dark:text-[#e9edef] hover:text-[#00a884]"
        >
          <span className="flex items-center gap-3">
            <BellOff className="w-4 h-4 text-neutral-500" />
            Mute notifications
          </span>
          <span className="text-xs font-medium text-[#00a884]">{isMuted ? 'Muted' : 'Off'}</span>
        </button>

        <div className="flex items-center justify-between py-1.5">
          <span className="flex items-center gap-3 text-neutral-800 dark:text-[#e9edef]">
            <Timer className="w-4 h-4 text-neutral-500" />
            Disappearing messages
          </span>
          <select
            value={chat.disappearingSeconds || 0}
            onChange={(e) => onUpdateDisappearing(chat.id, Number(e.target.value))}
            className="text-xs bg-neutral-100 dark:bg-[#202c33] text-neutral-800 dark:text-[#e9edef] rounded-lg px-2 py-1 focus:outline-none"
          >
            <option value={0}>Off</option>
            <option value={86400}>24 hours</option>
            <option value={604800}>7 days</option>
            <option value={7776000}>90 days</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowEncryptionDetails((s) => !s)}
          className="w-full text-left py-1.5"
        >
          <div className="flex items-start gap-3">
            <Lock className="w-4 h-4 text-[#00a884] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm text-neutral-800 dark:text-[#e9edef]">Encryption</div>
              <div className="text-xs text-neutral-500 dark:text-[#8696a0]">
                Messages and calls are end-to-end encrypted. Tap to verify security code.
              </div>
            </div>
          </div>
          {showEncryptionDetails && (
            <div className="mt-2 p-3 rounded-xl bg-neutral-50 dark:bg-[#202c33] font-mono text-[11px] tracking-wider text-neutral-700 dark:text-neutral-300 leading-relaxed tabular-nums">
              {safetyNumber}
            </div>
          )}
        </button>
      </div>

      {/* Group Members & Invite Link */}
      {isGroup && (
        <div className="p-4 space-y-3 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 dark:text-[#8696a0]">
              {chat.participantIds.length} participants
            </span>
            {isAdmin && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#00a884] hover:underline"
                >
                  {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                  {copiedInvite ? 'Copied Link' : 'Invite Link'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddMember((s) => !s)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#00a884] hover:underline"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            )}
          </div>

          {showAddMember && (
            <div className="p-2 rounded-xl bg-neutral-50 dark:bg-[#202c33] space-y-1 max-h-40 overflow-y-auto">
              {availableToAdd.length === 0 ? (
                <p className="text-xs text-neutral-500 p-2">All contacts are already in this group.</p>
              ) : (
                availableToAdd.map((cand) => (
                  <button
                    key={cand.uid}
                    type="button"
                    onClick={async () => {
                      await onAddGroupMember(chat.id, cand.uid);
                      setShowAddMember(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg hover:bg-neutral-200/70 dark:hover:bg-[#2a3942] flex items-center gap-2 text-xs text-left"
                  >
                    <Avatar
                      src={cand.avatarUrl}
                      name={cand.name}
                      size="xs"
                      isOnline={isUserOnline({ uid: cand.uid, onlineIds, user: userDirectory[cand.uid] })}
                    />
                    <span className="truncate font-medium text-neutral-900 dark:text-[#e9edef]">
                      {cand.name}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          <div className="space-y-2">
            {chat.participantIds.map((pid) => {
              const member =
                pid === currentUser.uid
                  ? currentUser
                  : userDirectory[pid] || SAMPLE_PROFILES[pid];
              const memberName =
                pid === currentUser.uid ? 'You' : member?.displayName || 'Member';
              const memberIsAdmin =
                chat.createdBy === pid || (chat.adminIds || []).includes(pid);

              return (
                <div key={pid} className="flex items-center justify-between gap-2 py-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={member?.avatarUrl}
                      name={memberName}
                      size="sm"
                      isOnline={isUserOnline({
                        uid: pid,
                        onlineIds,
                        user: member,
                        isSelf: pid === currentUser.uid,
                      })}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                        {memberName}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-[#8696a0] truncate">
                        {memberIsAdmin ? 'Group Admin' : member?.about || 'Member'}
                      </div>
                    </div>
                  </div>
                  {isAdmin && pid !== currentUser.uid && pid !== chat.createdBy && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleGroupAdmin(chat.id, pid)}
                        title={memberIsAdmin ? 'Dismiss as admin' : 'Make group admin'}
                        aria-label={memberIsAdmin ? 'Dismiss as admin' : 'Make group admin'}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-neutral-100 dark:hover:bg-[#202c33] text-neutral-500 hover:text-[#00a884]"
                      >
                        <Shield className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveGroupMember(chat.id, pid)}
                        title="Remove from group"
                        aria-label="Remove from group"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 text-neutral-500 hover:text-red-500"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Safety Actions: Clear Chat / Block / Report / Leave or Delete Group */}
      <div className="p-4 space-y-2 text-sm">
        <button
          type="button"
          onClick={() => setShowClearChatModal(true)}
          className="w-full py-2.5 px-3 rounded-xl text-neutral-700 dark:text-[#e9edef] hover:bg-neutral-100 dark:hover:bg-[#202c33] flex items-center gap-3 font-medium"
        >
          <Eraser className="w-4 h-4 text-neutral-500" />
          Clear chat
        </button>
        {isGroup ? (
          <>
            {chat.participantIds.length > 1 && (
              <button
                type="button"
                onClick={() => onRemoveGroupMember(chat.id, currentUser.uid)}
                className="w-full py-2.5 px-3 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-3 font-medium"
              >
                <LogOut className="w-4 h-4" />
                Leave group
              </button>
            )}
            {canDeleteGroupChat({ chat, currentUid: currentUser.uid, isAppAdmin }) && (
              <button
                type="button"
                onClick={() => setShowDeleteGroupModal(true)}
                className="w-full py-2.5 px-3 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-3 font-medium"
              >
                <Trash2 className="w-4 h-4" />
                Delete group
              </button>
            )}
          </>
        ) : (
          peerUid && (
            <>
              <button
                type="button"
                onClick={() => onToggleBlock(peerUid)}
                className="w-full py-2.5 px-3 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-3 font-medium"
              >
                <Ban className="w-4 h-4" />
                {isBlocked ? `Unblock ${title}` : `Block ${title}`}
              </button>
              <button
                type="button"
                onClick={() => setShowReportModal(true)}
                className="w-full py-2.5 px-3 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-3 font-medium"
              >
                <Flag className="w-4 h-4" />
                Report {title}
              </button>
            </>
          )
        )}
      </div>

      {/* Report Modal */}
      {showReportModal && peerUid && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-xl">
            <h4 className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef] mb-2">
              Report {title}
            </h4>
            <p className="text-xs text-neutral-500 dark:text-[#8696a0] mb-3">
              Select a reason to submit a safety report.
            </p>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef] mb-4"
            >
              <option>Spam or unwanted messages</option>
              <option>Impersonation or fake account</option>
              <option>Harassment or abusive content</option>
              <option>Suspicious links or scam</option>
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="px-4 py-2 rounded-xl text-xs border border-neutral-200 dark:border-neutral-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onReportUser(peerUid, reportReason);
                  setShowReportModal(false);
                }}
                className="px-4 py-2 rounded-xl text-xs bg-red-600 text-white font-medium hover:bg-red-700"
              >
                Submit Report
              </button>
            </div>
          </div>
        </div>
      )}
      {showDeleteGroupModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="info-delete-group-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-4 animate-wa-pop">
            <div className="space-y-1.5">
              <h4
                id="info-delete-group-title"
                className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]"
              >
                Delete group?
              </h4>
              <p className="text-xs text-neutral-600 dark:text-[#aebac1] leading-relaxed">
                Permanently delete <span className="font-semibold">{title}</span> and remove it from the chat list?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingGroup}
                onClick={() => setShowDeleteGroupModal(false)}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingGroup}
                onClick={async () => {
                  setDeletingGroup(true);
                  try {
                    await onDeleteGroup(chat);
                    setShowDeleteGroupModal(false);
                  } finally {
                    setDeletingGroup(false);
                  }
                }}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingGroup ? 'Deleting...' : 'Delete group'}
              </button>
            </div>
          </div>
        </div>
      )}
      {showClearChatModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="info-clear-chat-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-4 animate-wa-pop">
            <div className="space-y-1.5">
              <h4
                id="info-clear-chat-title"
                className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]"
              >
                Clear this chat?
              </h4>
              <p className="text-xs text-neutral-600 dark:text-[#aebac1] leading-relaxed">
                Messages in <span className="font-semibold">{title}</span> will be cleared from your chat history. Other participants can still see their copy of the chat.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={clearingChat}
                onClick={() => setShowClearChatModal(false)}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingChat}
                onClick={async () => {
                  setClearingChat(true);
                  try {
                    await onClearChat(chat.id);
                    setShowClearChatModal(false);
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
      {/* Fullscreen Avatar Preview Modal */}
      {viewingAvatar && avatar && isSafeImageSrc(avatar) && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setViewingAvatar(false)}
        >
          <div className="relative max-w-md w-full flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setViewingAvatar(false)}
              aria-label="Close photo preview"
              className="self-end p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={avatar}
              alt={title}
              referrerPolicy="no-referrer"
              className="w-72 h-72 sm:w-80 sm:h-80 rounded-2xl object-cover shadow-2xl border border-white/10"
            />
            <span className="text-sm font-medium text-white">{title}</span>
          </div>
        </div>
      )}
    </div>
  );
}
