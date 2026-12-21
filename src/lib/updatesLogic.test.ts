import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeChannelFollowState,
  computeChannelReactionUpdate,
  filterActiveStatuses,
  groupFriendStatusesByAuthor,
} from './updatesLogic';
import { Channel, StatusUpdate } from '../types/chat';

const ts = (ms: number) => ({ toMillis: () => ms }) as never;

test('filterActiveStatuses excludes expired statuses and sorts newest first', () => {
  const now = 10_000;
  const list = [
    { id: 'old_expired', ownerId: 'u1', authorId: 'u1', type: 'text', createdAt: ts(1000), expiresAt: ts(9000) },
    { id: 'older', ownerId: 'u1', authorId: 'u1', type: 'text', createdAt: ts(2000), expiresAt: ts(20_000) },
    { id: 'newer', ownerId: 'u1', authorId: 'u1', type: 'text', createdAt: ts(5000), expiresAt: ts(25_000) },
  ] as StatusUpdate[];

  const active = filterActiveStatuses(list, now);
  assert.deepEqual(
    active.map((s) => s.id),
    ['newer', 'older']
  );
});

test('groupFriendStatusesByAuthor groups stories chronologically and ranks unviewed friends first', () => {
  const list = [
    {
      id: 'my_1',
      ownerId: 'me',
      authorId: 'me',
      type: 'text',
      viewerIds: [],
      createdAt: ts(9000),
      expiresAt: ts(90_000),
    },
    {
      id: 'alice_2',
      ownerId: 'alice',
      authorId: 'alice',
      authorName: 'Alice',
      type: 'text',
      viewerIds: ['me'],
      createdAt: ts(6000),
      expiresAt: ts(90_000),
    },
    {
      id: 'alice_1',
      ownerId: 'alice',
      authorId: 'alice',
      authorName: 'Alice',
      type: 'text',
      viewerIds: ['me'],
      createdAt: ts(4000),
      expiresAt: ts(90_000),
    },
    {
      id: 'maya_1',
      ownerId: 'maya',
      authorId: 'maya',
      authorName: 'Maya',
      type: 'text',
      viewerIds: [],
      createdAt: ts(3000),
      expiresAt: ts(90_000),
    },
  ] as StatusUpdate[];

  const groups = groupFriendStatusesByAuthor(list, 'me');
  assert.equal(groups.length, 2);
  assert.equal(groups[0].authorId, 'maya');
  assert.equal(groups[0].hasUnviewed, true);
  assert.equal(groups[1].authorId, 'alice');
  assert.equal(groups[1].hasUnviewed, false);
  assert.deepEqual(
    groups[1].statuses.map((s) => s.id),
    ['alice_1', 'alice_2']
  );
});

test('computeChannelFollowState prevents negative follower counts', () => {
  const channel = {
    id: 'ch1',
    name: 'Test',
    createdBy: 'owner',
    followerIds: ['me'],
    followerCount: 0,
    createdAt: ts(1000),
    updatedAt: ts(1000),
  } as Channel;

  const unfollow = computeChannelFollowState(channel, 'me');
  assert.equal(unfollow.isFollowing, true);
  assert.equal(unfollow.nextFollowerCount, 0);

  const follow = computeChannelFollowState({ ...channel, followerIds: [], followerCount: 5 }, 'me');
  assert.equal(follow.isFollowing, false);
  assert.equal(follow.nextFollowerCount, 6);
});

test('computeChannelReactionUpdate limits each user to one reaction with toggle and switch', () => {
  // First tap adds 1 on top of legacy counts
  const first = computeChannelReactionUpdate({
    reactions: { '❤️': 34, '👍': 10, '🔥': 0 },
    reactedBy: {},
    currentUid: 'u1',
    emoji: '❤️',
  });
  assert.equal(first.activeEmoji, '❤️');
  assert.equal(first.reactions['❤️'], 35);
  assert.equal(first.reactedBy.u1, '❤️');

  // Tapping the same emoji again removes the user's reaction instead of stacking to 36
  const toggledOff = computeChannelReactionUpdate({
    reactions: first.reactions,
    reactedBy: first.reactedBy,
    currentUid: 'u1',
    emoji: '❤️',
  });
  assert.equal(toggledOff.activeEmoji, null);
  assert.equal(toggledOff.reactions['❤️'], 34);
  assert.equal(toggledOff.reactedBy.u1, undefined);

  // Switching from heart to thumbs-up decrements heart and increments thumbs-up
  const switched = computeChannelReactionUpdate({
    reactions: first.reactions,
    reactedBy: first.reactedBy,
    currentUid: 'u1',
    emoji: '👍',
  });
  assert.equal(switched.activeEmoji, '👍');
  assert.equal(switched.reactions['❤️'], 34);
  assert.equal(switched.reactions['👍'], 11);
  assert.equal(switched.reactedBy.u1, '👍');

  // Never dips below zero when removing a reaction with count 0
  const floored = computeChannelReactionUpdate({
    reactions: { '🔥': 0 },
    reactedBy: { u1: '🔥' },
    currentUid: 'u1',
    emoji: '🔥',
  });
  assert.equal(floored.reactions['🔥'], 0);
  assert.equal(floored.reactedBy.u1, undefined);
});
