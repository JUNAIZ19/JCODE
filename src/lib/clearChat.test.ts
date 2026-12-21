import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClearedAtMap,
  filterClearedMessages,
  getChatClearedAtMs,
  isChatPreviewCleared,
} from './clearChat';
import { getChatUnreadInfo } from './unreadMessages';

const ts = (ms: number) => ({ toMillis: () => ms });

test('filterClearedMessages hides messages at or before clearedAtMs and keeps newer or pending ones', () => {
  const msgs = [
    { id: 'm1', text: 'old', createdAt: ts(1000) },
    { id: 'm2', text: 'exact', createdAt: ts(2000) },
    { id: 'm3', text: 'new', createdAt: ts(3000) },
    { id: 'm4', text: 'pending', createdAt: null },
  ];

  const visible = filterClearedMessages(msgs, 2000);
  assert.deepEqual(
    visible.map((m) => m.id),
    ['m3', 'm4']
  );
});

test('getChatClearedAtMs prefers persisted server timestamp over optimistic fallback to avoid clock skew', () => {
  const clearedMs = getChatClearedAtMs({
    chatId: 'c1',
    persistedClearedMap: { c1: ts(5000) },
    optimisticClearedMap: { c1: 99999 },
  });
  assert.equal(clearedMs, 5000);

  const fallbackMs = getChatClearedAtMs({
    chatId: 'c2',
    persistedClearedMap: {},
    optimisticClearedMap: { c2: 4500 },
  });
  assert.equal(fallbackMs, 4500);
});

test('isChatPreviewCleared returns true only when no visible messages remain and lastMessageAt <= clearedAtMs', () => {
  assert.equal(
    isChatPreviewCleared({
      chat: { lastMessageAt: ts(2000), updatedAt: ts(2000) },
      visibleMessages: [],
      clearedAtMs: 2000,
    }),
    true
  );

  assert.equal(
    isChatPreviewCleared({
      chat: { lastMessageAt: ts(3000), updatedAt: ts(3000) },
      visibleMessages: [],
      clearedAtMs: 2000,
    }),
    false
  );
});

test('getChatUnreadInfo and buildClearedAtMap reset unread badges when a chat is cleared', () => {
  const clearedMap = buildClearedAtMap({ c1: ts(5000) }, { c1: 4000 });
  const unread = getChatUnreadInfo({
    chat: {
      id: 'c1',
      type: 'direct',
      participantIds: ['me', 'peer'],
      lastMessageSenderId: 'peer',
      lastMessageAt: ts(4500),
    },
    messages: [{ id: 'm1', senderId: 'peer', readBy: [], createdAt: ts(4500) }],
    currentUid: 'me',
    lastReadAtMs: 0,
    clearedAtMs: clearedMap.c1,
  });

  assert.equal(unread.hasUnread, false);
  assert.equal(unread.unreadCount, 0);
});
