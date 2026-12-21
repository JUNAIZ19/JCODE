import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canDeleteChannel,
  canDeleteCommunity,
  canDeleteGroupChat,
  computeCommunityDeletePlan,
  computeGroupDeletePlan,
  removeChatIdsFromList,
} from './groupDelete.ts';

test('canDeleteGroupChat allows creator, group admin, sole participant, or app admin, and denies direct chats', () => {
  assert.equal(
    canDeleteGroupChat({
      chat: { type: 'direct', createdBy: 'u1', adminIds: ['u1'], participantIds: ['u1', 'u2'] },
      currentUid: 'u1',
      isAppAdmin: true,
    }),
    false
  );

  assert.equal(
    canDeleteGroupChat({
      chat: { type: 'group', createdBy: 'u1', adminIds: ['u1'], participantIds: ['u1', 'u2'] },
      currentUid: 'u1',
    }),
    true
  );

  assert.equal(
    canDeleteGroupChat({
      chat: { type: 'group', createdBy: 'u1', adminIds: ['u1', 'u2'], participantIds: ['u1', 'u2', 'u3'] },
      currentUid: 'u2',
    }),
    true
  );

  assert.equal(
    canDeleteGroupChat({
      chat: { type: 'group', createdBy: 'u1', adminIds: ['u1'], participantIds: ['u1', 'u2', 'u3'] },
      currentUid: 'u3',
    }),
    false
  );

  assert.equal(
    canDeleteGroupChat({
      chat: { type: 'group', createdBy: 'u1', adminIds: ['u1'], participantIds: ['u3'] },
      currentUid: 'u3',
    }),
    true
  );

  assert.equal(
    canDeleteGroupChat({
      chat: { type: 'group', createdBy: 'u1', adminIds: ['u1'], participantIds: ['u1', 'u2'] },
      currentUid: 'admin_uid',
      isAppAdmin: true,
    }),
    true
  );
});

test('computeGroupDeletePlan unlinks group from communities controlled by user when deleting', () => {
  const plan = computeGroupDeletePlan({
    chat: {
      id: 'chat_baking_1',
      type: 'group',
      createdBy: 'u1',
      adminIds: ['u1'],
      participantIds: ['u1', 'u2'],
    },
    currentUid: 'u1',
    communities: [
      { id: 'comm_1', createdBy: 'u1', adminIds: ['u1'], groupChatIds: ['chat_baking_1', 'chat_other'] },
      { id: 'comm_2', createdBy: 'u2', adminIds: ['u2'], groupChatIds: ['chat_baking_1'] },
    ],
  });

  assert.equal(plan.action, 'delete');
  assert.equal(plan.chatId, 'chat_baking_1');
  assert.deepEqual(plan.communityIdsToUnlink, ['comm_1']);

  const leavePlan = computeGroupDeletePlan({
    chat: {
      id: 'chat_baking_1',
      type: 'group',
      createdBy: 'u1',
      adminIds: ['u1'],
      participantIds: ['u1', 'u2'],
    },
    currentUid: 'u2',
    communities: [{ id: 'comm_1', createdBy: 'u1', adminIds: ['u1'], groupChatIds: ['chat_baking_1'] }],
  });

  assert.equal(leavePlan.action, 'leave');
  assert.deepEqual(leavePlan.communityIdsToUnlink, []);
});

test('computeCommunityDeletePlan deletes announcement and community-owned group chats for creator/admin and leaves for regular members', () => {
  assert.equal(
    canDeleteCommunity({ community: { createdBy: 'u1', adminIds: ['u2'] }, currentUid: 'u2' }),
    true
  );
  assert.equal(
    canDeleteChannel({ channel: { createdBy: 'u1' }, currentUid: 'u2' }),
    false
  );
  assert.equal(
    canDeleteChannel({ channel: { createdBy: 'u1' }, currentUid: 'u2', isAppAdmin: true }),
    true
  );

  const deletePlan = computeCommunityDeletePlan({
    community: {
      id: 'comm_makers',
      createdBy: 'u1',
      adminIds: ['u1'],
      announcementChatId: 'chat_ann_1',
    },
    chats: [
      {
        id: 'chat_ann_1',
        type: 'announcement',
        createdBy: 'u1',
        adminIds: ['u1'],
        participantIds: ['u1', 'u2'],
        communityId: 'comm_makers',
      },
      {
        id: 'chat_sub_1',
        type: 'group',
        createdBy: 'u1',
        adminIds: ['u1'],
        participantIds: ['u1', 'u2'],
        communityId: 'comm_makers',
      },
      {
        id: 'chat_unrelated',
        type: 'group',
        createdBy: 'u1',
        adminIds: ['u1'],
        participantIds: ['u1', 'u2'],
      },
    ],
    currentUid: 'u1',
  });

  assert.equal(deletePlan.action, 'delete');
  assert.deepEqual(deletePlan.chatIdsToDelete, ['chat_ann_1', 'chat_sub_1']);
  assert.deepEqual(deletePlan.chatIdsToLeave, []);

  const memberLeavePlan = computeCommunityDeletePlan({
    community: {
      id: 'comm_makers',
      createdBy: 'u1',
      adminIds: ['u1'],
      announcementChatId: 'chat_ann_1',
    },
    chats: [
      {
        id: 'chat_ann_1',
        type: 'announcement',
        createdBy: 'u1',
        adminIds: ['u1'],
        participantIds: ['u1', 'u2'],
        communityId: 'comm_makers',
      },
    ],
    currentUid: 'u2',
  });

  assert.equal(memberLeavePlan.action, 'leave');
  assert.deepEqual(memberLeavePlan.chatIdsToLeave, ['chat_ann_1']);
});

test('removeChatIdsFromList strips deleted chat IDs only when needed', () => {
  assert.equal(removeChatIdsFromList(['a', 'b'], ['c']), undefined);
  assert.deepEqual(removeChatIdsFromList(['a', 'b', 'c'], ['b']), ['a', 'c']);
});
