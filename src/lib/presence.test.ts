import test from 'node:test';
import assert from 'node:assert/strict';
import { isPresenceHiddenByPrivacy, isUserOnline, ONLINE_RECENCY_THRESHOLD_MS } from './presence';

const mockTs = (ms: number) => ({
  toMillis: () => ms,
});

test('isUserOnline returns true when uid is in WebSocket onlineIds', () => {
  assert.equal(
    isUserOnline({
      uid: 'u2',
      onlineIds: new Set(['u2']),
      user: { uid: 'u2', isOnline: false },
    }),
    true
  );
});

test('isUserOnline respects privacyOnline=same_as_last_seen with privacyLastSeen=nobody for peers', () => {
  assert.equal(
    isPresenceHiddenByPrivacy({
      uid: 'u2',
      privacyOnline: 'same_as_last_seen',
      privacyLastSeen: 'nobody',
    }),
    true
  );
  assert.equal(
    isUserOnline({
      uid: 'u2',
      onlineIds: new Set(['u2']),
      user: {
        uid: 'u2',
        isOnline: true,
        privacyOnline: 'same_as_last_seen',
        privacyLastSeen: 'nobody',
      },
    }),
    false
  );
});

test('isUserOnline uses Firestore isOnline when lastSeen is fresh and rejects stale heartbeats', () => {
  const now = 1_700_000_000_000;
  assert.equal(
    isUserOnline({
      uid: 'u2',
      onlineIds: new Set(),
      user: {
        uid: 'u2',
        isOnline: true,
        lastSeen: mockTs(now - 30_000) as never,
      },
      nowMs: now,
    }),
    true
  );

  assert.equal(
    isUserOnline({
      uid: 'u2',
      onlineIds: new Set(),
      user: {
        uid: 'u2',
        isOnline: true,
        lastSeen: mockTs(now - ONLINE_RECENCY_THRESHOLD_MS - 5000) as never,
      },
      nowMs: now,
    }),
    false
  );
});

test('isUserOnline shows self as online when signed in unless explicitly offline', () => {
  assert.equal(
    isUserOnline({
      uid: 'me',
      onlineIds: new Set(),
      user: { uid: 'me', privacyOnline: 'same_as_last_seen', privacyLastSeen: 'nobody' },
      isSelf: true,
    }),
    true
  );
});
