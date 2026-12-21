import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BellOff,
  Check,
  CheckCheck,
  Eraser,
  Moon,
  Pin,
  PinOff,
  Plus,
  Search,
  Sun,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Chat, ChatMessage, Contact, UserPrivate, UserPublic } from '../types/chat';
import { Avatar } from './Avatar';
import { TypingUser } from '../hooks/useSocket';
import { SAMPLE_PROFILES } from '../lib/seedData';
import { getChatUnreadInfo } from '../lib/unreadMessages';
import { filterClearedMessages, isChatPreviewCleared } from '../lib/clearChat';
import { canDeleteGroupChat } from '../lib/groupDelete';
import { isUserOnline } from '../lib/presence';
import { canViewProfilePhoto } from '../lib/imageDataUrl';
import { GeminiSparkleIcon } from './GeminiAssistantModal';

interface ChatListSidebarProps {
  currentUser: UserPublic;
  userPrivate: UserPrivate | null;
  chats: Chat[];
  messagesByChat: Record<string, ChatMessage[]>;
  lastReadAtByChat: Record<string, number>;
  clearedAtByChat?: Record<string, number>;
  contacts?: Contact[];
  userDirectory: Record<string, UserPublic>;
  onlineIds: Set<string>;
  typingByChat: Record<string, TypingUser[]>;
  activeChatId: string | null;
  darkMode: boolean;
  isAppAdmin?: boolean;
  onToggleDark: () => void;
  onSelectChat: (chatId: string) => void;
  onOpenNewChat: () => void;
  onOpenNewGroup: () => void;
  onOpenProfile: () => void;
  onTogglePin: (chatId: string) => void;
  onToggleArchive: (chatId: string) => void;
  onToggleMute: (chatId: string) => void;
  onClearChat: (chat: Chat) => Promise<void>;
  onDeleteContact: (params: { chat: Chat; peerUid?: string; displayName: string }) => Promise<void>;
  onDeleteGroup: (chat: Chat) => Promise<void>;
  onOpenGeminiAI?: () => void;
}

function formatChatTime(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '';
  const date = ts.toDate();
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();
  if (isToday) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear()
  ) {
    return 'Yesterday';
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function ChatListSidebar({
  currentUser,
  userPrivate,
  chats,
  messagesByChat,
  lastReadAtByChat,
  clearedAtByChat = {},
  contacts = [],
  userDirectory,
  onlineIds,
  typingByChat,
  activeChatId,
  darkMode,
  isAppAdmin = false,
  onToggleDark,
  onSelectChat,
  onOpenNewChat,
  onOpenNewGroup,
  onOpenProfile,
  onTogglePin,
  onToggleArchive,
  onToggleMute,
  onClearChat,
  onDeleteContact,
  onDeleteGroup,
  onOpenGeminiAI,
}: ChatListSidebarProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread' | 'pinned' | 'groups'>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [menuChatId, setMenuChatId] = useState<string | null>(null);
  const [confirmClearTarget, setConfirmClearTarget] = useState<{
    chat: Chat;
    displayName: string;
  } | null>(null);
  const [clearingChat, setClearingChat] = useState(false);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{
    kind: 'contact' | 'group' | 'leave-group';
    chat: Chat;
    peerUid?: string;
    displayName: string;
  } | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);

  const pinnedSet = useMemo(() => new Set(userPrivate?.pinnedChatIds || []), [userPrivate]);
  const archivedSet = useMemo(() => new Set(userPrivate?.archivedChatIds || []), [userPrivate]);
  const mutedSet = useMemo(() => new Set(userPrivate?.mutedChatIds || []), [userPrivate]);

  const getChatDisplay = (chat: Chat) => {
    if (chat.type !== 'direct') {
      return {
        title: chat.title || 'Group Chat',
        avatar: chat.avatarUrl,
        isOnline: false,
        peerUid: undefined,
      };
    }
    const peerUid = chat.participantIds.find((id) => id !== currentUser.uid) || currentUser.uid;
    const peer = userDirectory[peerUid] || SAMPLE_PROFILES[peerUid];
    const isContact = contacts.some((c) => c.contactUid === peerUid || c.id === peerUid);
    const showPhoto = canViewProfilePhoto({
      privacyPhoto: peer && 'privacyPhoto' in peer ? peer.privacyPhoto : undefined,
      isSelf: peerUid === currentUser.uid,
      isContact,
    });
    return {
      title: peer?.displayName || chat.title || 'Contact',
      avatar: showPhoto ? peer?.avatarUrl || chat.avatarUrl : undefined,
      isOnline: isUserOnline({ uid: peerUid, onlineIds, user: peer }),
      peerUid,
    };
  };

  const getUnreadCount = (chat: Chat) => {
    return getChatUnreadInfo({
      chat,
      messages: messagesByChat[chat.id],
      currentUid: currentUser.uid,
      lastReadAtMs: lastReadAtByChat[chat.id] || 0,
      clearedAtMs: clearedAtByChat[chat.id] || 0,
    }).unreadCount;
  };

  const archivedCount = useMemo(
    () => chats.filter((c) => archivedSet.has(c.id)).length,
    [chats, archivedSet]
  );

  const visibleChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chats
      .filter((chat) => {
        const isArchived = archivedSet.has(chat.id);
        if (showArchived ? !isArchived : isArchived) return false;
        if (filter === 'unread' && getUnreadCount(chat) === 0) return false;
        if (filter === 'pinned' && !pinnedSet.has(chat.id)) return false;
        if (filter === 'groups' && chat.type === 'direct') return false;
        if (q) {
          const info = getChatDisplay(chat);
          const matchTitle = info.title.toLowerCase().includes(q);
          const clearedAtMs = clearedAtByChat[chat.id] || 0;
          const visibleMsgs = filterClearedMessages(messagesByChat[chat.id] || [], clearedAtMs);
          const previewCleared = isChatPreviewCleared({ chat, visibleMessages: visibleMsgs, clearedAtMs });
          const matchLast = !previewCleared && (chat.lastMessageText || '').toLowerCase().includes(q);
          if (!matchTitle && !matchLast) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aPin = pinnedSet.has(a.id) ? 1 : 0;
        const bPin = pinnedSet.has(b.id) ? 1 : 0;
        if (aPin !== bPin) return bPin - aPin;
        const aTime = a.lastMessageAt?.toMillis?.() || a.updatedAt?.toMillis?.() || 0;
        const bTime = b.lastMessageAt?.toMillis?.() || b.updatedAt?.toMillis?.() || 0;
        return bTime - aTime;
      });
  }, [chats, archivedSet, showArchived, filter, search, pinnedSet, messagesByChat, lastReadAtByChat, clearedAtByChat, userDirectory, onlineIds]);

  return (
    <div className="relative flex flex-col h-full bg-white dark:bg-[#111b21] border-r border-neutral-200 dark:border-neutral-800">
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800/80">
        <div className="flex items-center gap-3 min-w-0">
          {showArchived ? (
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className="p-2 -ml-2 rounded-full hover:bg-neutral-100 dark:hover:bg-[#202c33] text-neutral-700 dark:text-[#e9edef]"
              aria-label="Back to chats"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenProfile}
              className="rounded-full focus-visible:outline-2 focus-visible:outline-[#00a884]"
              title="Your profile & settings"
            >
              <Avatar
                src={currentUser.avatarUrl}
                name={currentUser.displayName}
                size="sm"
                isOnline={isUserOnline({
                  uid: currentUser.uid,
                  onlineIds,
                  user: currentUser,
                  isSelf: true,
                })}
              />
            </button>
          )}
          <h1 className="text-xl font-bold font-display text-neutral-900 dark:text-[#e9edef] truncate">
            {showArchived ? 'Archived' : 'Chats'}
          </h1>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-full hover:bg-neutral-100 dark:hover:bg-[#202c33] text-neutral-600 dark:text-[#aebac1] flex items-center justify-center transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenNewGroup}
            aria-label="New Group"
            title="New Group"
            className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-full hover:bg-neutral-100 dark:hover:bg-[#202c33] text-neutral-600 dark:text-[#aebac1] flex items-center justify-center transition-colors"
          >
            <Users className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenNewChat}
            aria-label="New Chat or Contacts"
            title="New Chat / Contacts"
            className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-full hover:bg-neutral-100 dark:hover:bg-[#202c33] text-neutral-600 dark:text-[#aebac1] flex items-center justify-center transition-colors"
          >
            <UserPlus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="px-3 pt-2.5 pb-2 space-y-2 border-b border-neutral-100 dark:border-neutral-800/60">
        <div className="relative">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search or start new chat"
            className="w-full pl-10 pr-8 py-2 rounded-xl bg-neutral-100 dark:bg-[#202c33] text-sm text-neutral-900 dark:text-[#e9edef] placeholder:text-neutral-500 dark:placeholder:text-[#8696a0] focus:outline-none focus:ring-2 focus:ring-[#00a884]/40"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(['all', 'unread', 'pinned', 'groups'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                filter === tab
                  ? 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]'
                  : 'bg-neutral-100 dark:bg-[#202c33] text-neutral-600 dark:text-[#8696a0] hover:bg-neutral-200/70 dark:hover:bg-[#2a3942]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Archived folder row */}
      {!showArchived && archivedCount > 0 && (
        <button
          type="button"
          onClick={() => setShowArchived(true)}
          className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-[#202c33]/70 border-b border-neutral-100 dark:border-neutral-800/60 transition-colors"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-full flex items-center justify-center text-[#00a884]">
              <Archive className="w-4 h-4" />
            </div>
            <span className="text-sm font-medium text-neutral-800 dark:text-[#e9edef]">Archived</span>
          </div>
          <span className="text-xs font-semibold text-[#00a884] tabular-nums">{archivedCount}</span>
        </button>
      )}

      {/* Chat Rows */}
      <div className={`flex-1 overflow-y-auto ${onOpenGeminiAI ? 'pb-20' : ''}`}>
        {visibleChats.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-neutral-500 dark:text-[#8696a0] mb-3">
              {search ? 'No conversations match your search.' : 'No conversations in this view yet.'}
            </p>
            <button
              type="button"
              onClick={onOpenNewChat}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-white text-xs font-medium transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Start a new chat
            </button>
          </div>
        ) : (
          visibleChats.map((chat) => {
            const info = getChatDisplay(chat);
            const isSelected = activeChatId === chat.id;
            const isPinned = pinnedSet.has(chat.id);
            const isMuted = mutedSet.has(chat.id);
            const isArchived = archivedSet.has(chat.id);
            const unread = getUnreadCount(chat);
            const typing = typingByChat[chat.id] || [];
            const clearedAtMs = clearedAtByChat[chat.id] || 0;
            const msgs = filterClearedMessages(messagesByChat[chat.id] || [], clearedAtMs);
            const previewCleared = isChatPreviewCleared({ chat, visibleMessages: msgs, clearedAtMs });
            const lastMsg = msgs[msgs.length - 1];
            const sentByMe =
              !previewCleared &&
              (lastMsg?.senderId === currentUser.uid || chat.lastMessageSenderId === currentUser.uid);
            const isReadByPeer =
              lastMsg &&
              chat.participantIds.some((id) => id !== currentUser.uid && (lastMsg.readBy || []).includes(id));
            const isDelivered =
              lastMsg &&
              chat.participantIds.some(
                (id) => id !== currentUser.uid && (lastMsg.deliveredTo || []).includes(id)
              );

            return (
              <div
                key={chat.id}
                className={`group relative flex items-center gap-3 px-3.5 py-3 cursor-pointer border-b border-neutral-100/80 dark:border-neutral-800/50 transition-colors ${
                  isSelected
                    ? 'bg-neutral-100 dark:bg-[#2a3942]'
                    : 'hover:bg-neutral-50 dark:hover:bg-[#202c33]'
                }`}
                onClick={() => onSelectChat(chat.id)}
              >
                <Avatar
                  src={info.avatar}
                  name={info.title}
                  size="md"
                  isGroup={chat.type !== 'direct'}
                  isOnline={info.isOnline}
                  hasUnread={unread > 0}
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                      {info.title}
                    </span>
                    <span
                      className={`text-[11px] tabular-nums shrink-0 ${
                        unread > 0
                          ? 'text-[#00a884] font-semibold'
                          : 'text-neutral-500 dark:text-[#8696a0]'
                      }`}
                    >
                      {previewCleared ? '' : formatChatTime(chat.lastMessageAt || chat.updatedAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <div className="flex items-center gap-1 min-w-0 text-[13px] text-neutral-500 dark:text-[#8696a0]">
                      {typing.length > 0 ? (
                        <span className="text-[#00a884] font-medium truncate">
                          {chat.type === 'direct' ? 'typing...' : `${typing[0].name} is typing...`}
                        </span>
                      ) : (
                        <>
                          {sentByMe && lastMsg && (
                            <span className="shrink-0">
                              {isReadByPeer ? (
                                <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />
                              ) : isDelivered ? (
                                <CheckCheck className="w-3.5 h-3.5 text-neutral-400" />
                              ) : (
                                <Check className="w-3.5 h-3.5 text-neutral-400" />
                              )}
                            </span>
                          )}
                          <span className="truncate">
                            {previewCleared ? 'No messages yet' : chat.lastMessageText || 'No messages yet'}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isMuted && <BellOff className="w-3.5 h-3.5 text-neutral-400" />}
                      {isPinned && <Pin className="w-3.5 h-3.5 text-neutral-400 rotate-45" />}
                      {unread > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#25d366] text-[#111b21] text-[11px] font-bold flex items-center justify-center tabular-nums">
                          {unread}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuChatId(menuChatId === chat.id ? null : chat.id);
                        }}
                        className="opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md hover:bg-neutral-200 dark:hover:bg-[#374248] text-neutral-500 transition-opacity text-xs"
                        aria-label={`Chat options for ${info.title}`}
                      >
                        •••
                      </button>
                    </div>
                  </div>
                </div>

                {menuChatId === chat.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-4 top-12 z-30 w-44 bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg py-1 text-xs text-neutral-800 dark:text-[#e9edef] animate-wa-pop"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onTogglePin(chat.id);
                        setMenuChatId(null);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5"
                    >
                      {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                      {isPinned ? 'Unpin chat' : 'Pin chat'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMute(chat.id);
                        setMenuChatId(null);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5"
                    >
                      <BellOff className="w-3.5 h-3.5" />
                      {isMuted ? 'Unmute' : 'Mute notifications'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onToggleArchive(chat.id);
                        setMenuChatId(null);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5"
                    >
                      {isArchived ? (
                        <ArchiveRestore className="w-3.5 h-3.5" />
                      ) : (
                        <Archive className="w-3.5 h-3.5" />
                      )}
                      {isArchived ? 'Unarchive chat' : 'Archive chat'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuChatId(null);
                        setConfirmClearTarget({ chat, displayName: info.title });
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] flex items-center gap-2.5"
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      Clear chat
                    </button>
                    {chat.type === 'direct' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuChatId(null);
                          setConfirmDeleteTarget({
                            kind: 'contact',
                            chat,
                            peerUid: info.peerUid,
                            displayName: info.title,
                          });
                        }}
                        className="w-full px-3.5 py-2 text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 border-t border-neutral-100 dark:border-neutral-700/70 mt-1 pt-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete contact
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuChatId(null);
                          const canDelete = canDeleteGroupChat({
                            chat,
                            currentUid: currentUser.uid,
                            isAppAdmin,
                          });
                          setConfirmDeleteTarget({
                            kind: canDelete ? 'group' : 'leave-group',
                            chat,
                            displayName: info.title,
                          });
                        }}
                        className="w-full px-3.5 py-2 text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 border-t border-neutral-100 dark:border-neutral-700/70 mt-1 pt-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {canDeleteGroupChat({ chat, currentUid: currentUser.uid, isAppAdmin })
                          ? 'Delete group'
                          : 'Leave group'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {confirmDeleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-chat-target-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-4 animate-wa-pop">
            <div className="space-y-1.5">
              <h3
                id="delete-chat-target-title"
                className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]"
              >
                {confirmDeleteTarget.kind === 'contact'
                  ? 'Delete contact?'
                  : confirmDeleteTarget.kind === 'group'
                  ? 'Delete group?'
                  : 'Leave group?'}
              </h3>
              <p className="text-xs text-neutral-600 dark:text-[#aebac1] leading-relaxed">
                {confirmDeleteTarget.kind === 'contact' ? (
                  <>
                    Remove <span className="font-semibold">{confirmDeleteTarget.displayName}</span> from your contacts and remove this conversation from your chat list?
                  </>
                ) : confirmDeleteTarget.kind === 'group' ? (
                  <>
                    Permanently delete <span className="font-semibold">{confirmDeleteTarget.displayName}</span> and remove it from your chat list?
                  </>
                ) : (
                  <>
                    Leave <span className="font-semibold">{confirmDeleteTarget.displayName}</span> and remove it from your chat list?
                  </>
                )}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingTarget}
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef] hover:bg-neutral-50 dark:hover:bg-[#2a3942]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingTarget}
                onClick={async () => {
                  setDeletingTarget(true);
                  try {
                    if (confirmDeleteTarget.kind === 'contact') {
                      await onDeleteContact({
                        chat: confirmDeleteTarget.chat,
                        peerUid: confirmDeleteTarget.peerUid,
                        displayName: confirmDeleteTarget.displayName,
                      });
                    } else {
                      await onDeleteGroup(confirmDeleteTarget.chat);
                    }
                    setConfirmDeleteTarget(null);
                  } finally {
                    setDeletingTarget(false);
                  }
                }}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingTarget
                  ? 'Deleting...'
                  : confirmDeleteTarget.kind === 'contact'
                  ? 'Delete contact'
                  : confirmDeleteTarget.kind === 'group'
                  ? 'Delete group'
                  : 'Leave group'}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmClearTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-chat-sidebar-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-4 animate-wa-pop">
            <div className="space-y-1.5">
              <h3
                id="clear-chat-sidebar-title"
                className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]"
              >
                Clear this chat?
              </h3>
              <p className="text-xs text-neutral-600 dark:text-[#aebac1] leading-relaxed">
                Messages in <span className="font-semibold">{confirmClearTarget.displayName}</span> will be cleared from your chat history. Other participants can still see their copy of the chat.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={clearingChat}
                onClick={() => setConfirmClearTarget(null)}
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
                    await onClearChat(confirmClearTarget.chat);
                    setConfirmClearTarget(null);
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
      {/* Floating Gemini AI Button (WhatsApp-style) */}
      {onOpenGeminiAI && (
        <button
          type="button"
          onClick={onOpenGeminiAI}
          aria-label="Ask Gemini AI"
          title="Ask Gemini AI"
          className="absolute bottom-4 right-4 z-20 w-11 h-11 rounded-full p-[2px] bg-gradient-to-tr from-[#4285F4] via-[#8B5CF6] to-[#EC4899] shadow-lg hover:scale-105 active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-[#4285F4]"
        >
          <span className="w-full h-full rounded-full bg-white dark:bg-[#202c33] flex items-center justify-center">
            <GeminiSparkleIcon className="w-5 h-5" />
          </span>
        </button>
      )}
    </div>
  );
}
