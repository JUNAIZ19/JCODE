import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSampleDemoChat,
  isSampleDemoCommunity,
  isSampleDemoContact,
  isSampleDemoStatus,
} from './seedData';

test('isSampleDemoChat matches only user-owned chats whose other participants are all sample_ users', () => {
  assert.equal(
    isSampleDemoChat(
      { id: 'chat_alice_u1', createdBy: 'u1', participantIds: ['u1', 'sample_alice'] },
      'u1'
    ),
    true
  );
  assert.equal(
    isSampleDemoChat(
      {
        id: 'chat_baking_u1',
        createdBy: 'u1',
        participantIds: ['u1', 'sample_alice', 'sample_maya', 'sample_jason'],
      },
      'u1'
    ),
    true
  );
  // Real user direct chat must never match
  assert.equal(
    isSampleDemoChat(
      { id: 'chat_real_1', createdBy: 'u1', participantIds: ['u1', 'u2'] },
      'u1'
    ),
    false
  );
  // Mixed group containing a real user must never match
  assert.equal(
    isSampleDemoChat(
      { id: 'chat_mix', createdBy: 'u1', participantIds: ['u1', 'sample_alice', 'u2'] },
      'u1'
    ),
    false
  );
  // Chat created by someone else must never match
  assert.equal(
    isSampleDemoChat(
      { id: 'chat_other', createdBy: 'u2', participantIds: ['u1', 'sample_alice'] },
      'u1'
    ),
    false
  );
});

test('isSampleDemoContact, Status, and Community only match sample_ records', () => {
  assert.equal(isSampleDemoContact({ id: 'sample_alice', contactUid: 'sample_alice' }), true);
  assert.equal(
    isSampleDemoContact({
      id: 'cnt_legacy',
      contactUid: 'cnt_legacy',
      username: 'alice_w',
      displayName: 'Alice Whitman',
      phone: '+1 (415) 555-0142',
    }),
    true
  );
  // Real user with email must never match even if name matches
  assert.equal(
    isSampleDemoContact({
      id: 'cnt_real_alice',
      contactUid: 'u_real',
      username: 'alice_w',
      displayName: 'Alice Whitman',
      phone: '+1 (415) 555-0142',
      email: 'alice@gmail.com',
    }),
    false
  );
  assert.equal(isSampleDemoContact({ id: 'cnt_123', contactUid: 'u2' }), false);

  assert.equal(isSampleDemoStatus({ ownerId: 'u1', authorId: 'sample_maya' }, 'u1'), true);
  assert.equal(isSampleDemoStatus({ ownerId: 'u1', authorId: 'u1' }, 'u1'), false);
  assert.equal(isSampleDemoStatus({ ownerId: 'u2', authorId: 'sample_maya' }, 'u1'), false);

  assert.equal(
    isSampleDemoCommunity(
      { id: 'comm_1', createdBy: 'u1', memberIds: ['u1', 'sample_alice', 'sample_maya'] },
      'u1'
    ),
    true
  );
  assert.equal(
    isSampleDemoCommunity(
      { id: 'comm_2', createdBy: 'u1', memberIds: ['u1', 'sample_alice', 'u2'] },
      'u1'
    ),
    false
  );
});
