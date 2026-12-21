export interface TimestampLike {
  toMillis?: () => number;
}

export interface UnreadChatLike {
  id: string;
  type: 'direct' | 'group' | 'announcement';
  participantIds: string[];
  lastMessageSenderId?: string;
  lastMessageAt?: TimestampLike | null;
  updatedAt?: TimestampLike | null;
}

export interface UnreadMessageLike {
  id: string;
  senderId: string;
  readBy?: string[];
  createdAt?: TimestampLike | null;
}

export function getChatLastMessageMs(chat: Pick<UnreadChatLike, 'lastMessageAt' | 'updatedAt'>): number {
  const fromLast = chat.lastMessageAt?.toMillis?.();
  if (typeof fromLast === 'number' && Number.isFinite(fromLast)) {
    return fromLast;
  }
  const fromUpdated = chat.updatedAt?.toMillis?.();
  if (typeof fromUpdated === 'number' && Number.isFinite(fromUpdated)) {
    return fromUpdated;
  }
  return 0;
}

export function getChatUnreadInfo(params: {
  chat: UnreadChatLike;
  messages?: ReadonlyArray<UnreadMessageLike>;
  currentUid: string;
  lastReadAtMs?: number;
  clearedAtMs?: number;
}): { hasUnread: boolean; unreadCount: number } {
  const { chat, messages = [], currentUid, lastReadAtMs = 0, clearedAtMs = 0 } = params;

  const visibleMessages =
    clearedAtMs > 0
      ? messages.filter((m) => {
          const createdMs = m.createdAt?.toMillis?.();
          return typeof createdMs !== 'number' || !Number.isFinite(createdMs) || createdMs > clearedAtMs;
        })
      : messages;

  const unreadFromMessages = visibleMessages.filter(
    (m) => m.senderId !== currentUid && !(m.readBy || []).includes(currentUid)
  ).length;

  const effectiveReadAtMs = Math.max(lastReadAtMs, clearedAtMs);
  const lastMsgMs = getChatLastMessageMs(chat);
  const hasNewerIncomingViaMeta =
    Boolean(chat.lastMessageSenderId) &&
    chat.lastMessageSenderId !== currentUid &&
    lastMsgMs > effectiveReadAtMs;

  if (visibleMessages.length > 0) {
    const unreadCount = hasNewerIncomingViaMeta
      ? Math.max(unreadFromMessages, 1)
      : unreadFromMessages;
    return {
      hasUnread: unreadCount > 0,
      unreadCount,
    };
  }

  return {
    hasUnread: hasNewerIncomingViaMeta,
    unreadCount: hasNewerIncomingViaMeta ? 1 : 0,
  };
}

export function computeNextLastReadTimestamp(
  chat: Pick<UnreadChatLike, 'lastMessageAt' | 'updatedAt'>,
  nowMs: number = Date.now(),
  previousMs: number = 0
): number {
  return Math.max(previousMs, nowMs, getChatLastMessageMs(chat));
}

export function getUnreadPeerUids(params: {
  chats: ReadonlyArray<UnreadChatLike>;
  messagesByChat: Record<string, ReadonlyArray<UnreadMessageLike>>;
  currentUid: string;
  lastReadAtByChat: Record<string, number>;
  clearedAtByChat?: Record<string, number>;
}): Set<string> {
  const { chats, messagesByChat, currentUid, lastReadAtByChat, clearedAtByChat = {} } = params;
  const peers = new Set<string>();

  for (const chat of chats) {
    if (chat.type !== 'direct') continue;
    const { hasUnread } = getChatUnreadInfo({
      chat,
      messages: messagesByChat[chat.id],
      currentUid,
      lastReadAtMs: lastReadAtByChat[chat.id] || 0,
      clearedAtMs: clearedAtByChat[chat.id] || 0,
    });
    if (!hasUnread) continue;
    const peerUid = chat.participantIds.find((id) => id !== currentUid);
    if (peerUid) peers.add(peerUid);
  }

  return peers;
}

export function parseLastReadMap(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}
