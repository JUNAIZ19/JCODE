import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextLastReadTimestamp,
  getChatUnreadInfo,
  getUnreadPeerUids,
  parseLastReadMap,
} from './unreadMessages';

const ts = (ms: number) => ({ toMillis: () => ms });

test('marks unopened chat as unread when incoming message arrives via chat metadata', () => {
  const chat = {
    id: 'chat_1',
    type: 'direct' as const,
    participantIds: ['me', 'friend'],
    lastMessageSenderId: 'friend',
    lastMessageAt: ts(5000),
  };

  assert.deepEqual(
    getChatUnreadInfo({ chat, messages: undefined, currentUid: 'me', lastReadAtMs: 0 }),
    { hasUnread: true, unreadCount: 1 }
  );
});

test('does not mark chat as unread when last message was sent by current user', () => {
  const chat = {
    id: 'chat_1',
    type: 'direct' as const,
    participantIds: ['me', 'friend'],
    lastMessageSenderId: 'me',
    lastMessageAt: ts(5000),
  };

  assert.deepEqual(
    getChatUnreadInfo({ chat, messages: [], currentUid: 'me', lastReadAtMs: 0 }),
    { hasUnread: false, unreadCount: 0 }
  );
});

test('clears unread state after reading even with server clock skew, then re-triggers on newer incoming message', () => {
  const chatAt5000 = {
    id: 'chat_1',
    type: 'direct' as const,
    participantIds: ['me', 'friend'],
    lastMessageSenderId: 'friend',
    lastMessageAt: ts(5000),
  };

  // Client clock is behind server timestamp (4000 < 5000)
  const readAt = computeNextLastReadTimestamp(chatAt5000, 4000, 0);
  assert.equal(readAt, 5000);

  assert.deepEqual(
    getChatUnreadInfo({ chat: chatAt5000, messages: [], currentUid: 'me', lastReadAtMs: readAt }),
    { hasUnread: false, unreadCount: 0 }
  );

  // Newer incoming message arrives at 6000
  const chatAt6000 = { ...chatAt5000, lastMessageAt: ts(6000) };
  assert.deepEqual(
    getChatUnreadInfo({ chat: chatAt6000, messages: [], currentUid: 'me', lastReadAtMs: readAt }),
    { hasUnread: true, unreadCount: 1 }
  );
});

test('counts multiple unread messages when chat messages are loaded and collects unread peer UIDs', () => {
  const chats = [
    {
      id: 'c_direct',
      type: 'direct' as const,
      participantIds: ['me', 'peer_1'],
      lastMessageSenderId: 'peer_1',
      lastMessageAt: ts(2000),
    },
    {
      id: 'c_group',
      type: 'group' as const,
      participantIds: ['me', 'peer_2'],
      lastMessageSenderId: 'peer_2',
      lastMessageAt: ts(2000),
    },
  ];

  const messagesByChat = {
    c_direct: [
      { id: 'm1', senderId: 'peer_1', readBy: ['peer_1'] },
      { id: 'm2', senderId: 'peer_1', readBy: ['peer_1'] },
      { id: 'm3', senderId: 'me', readBy: ['me'] },
    ],
  };

  assert.deepEqual(
    getChatUnreadInfo({
      chat: chats[0],
      messages: messagesByChat.c_direct,
      currentUid: 'me',
      lastReadAtMs: 2000,
    }),
    { hasUnread: true, unreadCount: 2 }
  );

  const peers = getUnreadPeerUids({
    chats,
    messagesByChat,
    currentUid: 'me',
    lastReadAtByChat: {},
  });
  assert.equal(peers.has('peer_1'), true);
  assert.equal(peers.has('peer_2'), false);
});

test('parseLastReadMap safely ignores invalid JSON or non-numeric entries', () => {
  assert.deepEqual(parseLastReadMap(null), {});
  assert.deepEqual(parseLastReadMap('not-json'), {});
  assert.deepEqual(parseLastReadMap('{"c1": 1234, "bad": "str", "zero": 0}'), { c1: 1234 });
});
