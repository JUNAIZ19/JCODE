import { UnreadChatLike, getChatLastMessageMs } from './unreadMessages';

export type ClearedTimestampValue =
  | number
  | { toMillis?: () => number }
  | null
  | undefined;

export function toClearedEpochMs(val: ClearedTimestampValue): number {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return val;
  }
  if (val && typeof val === 'object' && typeof val.toMillis === 'function') {
    const ms = val.toMillis();
    if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
      return ms;
    }
  }
  return 0;
}

export function getChatClearedAtMs(params: {
  chatId?: string | null;
  persistedClearedMap?: Record<string, ClearedTimestampValue> | null;
  optimisticClearedMap?: Record<string, number> | null;
}): number {
  const { chatId, persistedClearedMap, optimisticClearedMap } = params;
  if (!chatId) return 0;
  const persisted = toClearedEpochMs(persistedClearedMap?.[chatId]);
  if (persisted > 0) return persisted;
  return toClearedEpochMs(optimisticClearedMap?.[chatId]);
}

export function buildClearedAtMap(
  persistedClearedMap?: Record<string, ClearedTimestampValue> | null,
  optimisticClearedMap?: Record<string, number> | null
): Record<string, number> {
  const out: Record<string, number> = {};
  if (optimisticClearedMap) {
    for (const [chatId, val] of Object.entries(optimisticClearedMap)) {
      const ms = toClearedEpochMs(val);
      if (ms > 0) out[chatId] = ms;
    }
  }
  if (persistedClearedMap) {
    for (const [chatId, val] of Object.entries(persistedClearedMap)) {
      const ms = toClearedEpochMs(val);
      if (ms > 0) out[chatId] = ms;
    }
  }
  return out;
}

export function filterClearedMessages<
  T extends { createdAt?: { toMillis?: () => number } | null }
>(messages: ReadonlyArray<T>, clearedAtMs: number): T[] {
  if (!clearedAtMs || clearedAtMs <= 0) {
    return [...messages];
  }
  return messages.filter((msg) => {
    const createdMs = msg.createdAt?.toMillis?.();
    if (typeof createdMs !== 'number' || !Number.isFinite(createdMs)) {
      // Pending optimistic local message (serverTimestamp not yet resolved)
      return true;
    }
    return createdMs > clearedAtMs;
  });
}

export function isChatPreviewCleared(params: {
  chat: Pick<UnreadChatLike, 'lastMessageAt' | 'updatedAt'>;
  visibleMessages: ReadonlyArray<unknown>;
  clearedAtMs: number;
}): boolean {
  const { chat, visibleMessages, clearedAtMs } = params;
  if (!clearedAtMs || clearedAtMs <= 0) return false;
  if (visibleMessages.length > 0) return false;
  return getChatLastMessageMs(chat) <= clearedAtMs;
}
