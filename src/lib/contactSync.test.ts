import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConnectedContactId,
  computeContactSyncOperations,
  findAcceptedInviteUidByGmail,
  findMatchingContactIdsToDelete,
  findWorkspaceUserByGmail,
} from './contactSync';

test('finds workspace user by normalized Gmail', () => {
  const dir = {
    u1: { uid: 'u1', displayName: 'Alice', username: 'alice', email: 'alice@gmail.com' },
  };
  assert.equal(findWorkspaceUserByGmail(dir, '  ALICE@GMAIL.COM ')?.uid, 'u1');
  assert.equal(findWorkspaceUserByGmail(dir, 'missing@gmail.com'), null);
});

test('finds accepted invite UID by Gmail and ignores pending/revoked invites', () => {
  const invites = [
    { id: 'i1', invitedEmail: 'bob@gmail.com', invitedBy: 'admin1', status: 'pending' as const },
    {
      id: 'i2',
      invitedEmail: 'carol@gmail.com',
      invitedBy: 'admin1',
      status: 'accepted' as const,
      acceptedBy: 'u_carol',
    },
  ];
  assert.equal(findAcceptedInviteUidByGmail(invites, 'Carol@Gmail.com'), 'u_carol');
  assert.equal(findAcceptedInviteUidByGmail(invites, 'bob@gmail.com'), null);
});

test('upgrades placeholder Gmail contact to real UID when member joins and avoids duplicates', () => {
  const ops = computeContactSyncOperations({
    currentUid: 'admin1',
    contacts: [
      {
        id: 'cnt_1',
        contactUid: 'cnt_1',
        displayName: 'Carol',
        username: 'carol',
        email: 'carol@gmail.com',
      },
    ],
    userDirectory: {
      u_carol: {
        uid: 'u_carol',
        displayName: 'Carol Lee',
        username: 'carol_lee',
        email: 'carol@gmail.com',
        avatarUrl: 'https://img/carol.png',
      },
    },
    invites: [
      {
        id: 'inv_1',
        invitedEmail: 'carol@gmail.com',
        invitedBy: 'admin1',
        status: 'accepted',
        acceptedBy: 'u_carol',
      },
    ],
    chats: [],
  });

  assert.equal(ops.updates.length, 1);
  assert.deepEqual(ops.updates[0], {
    contactId: 'cnt_1',
    targetUid: 'u_carol',
    patch: {
      contactUid: 'u_carol',
      username: 'carol_lee',
      avatarUrl: 'https://img/carol.png',
      about: 'Available',
    },
  });
  assert.equal(ops.creates.length, 0);
});

test('auto-creates connected contact from direct chat or accepted invite when missing', () => {
  const ops = computeContactSyncOperations({
    currentUid: 'u_alice',
    contacts: [],
    userDirectory: {
      u_alice: { uid: 'u_alice', displayName: 'Alice', username: 'alice', email: 'alice@gmail.com' },
      u_bob: {
        uid: 'u_bob',
        displayName: 'Bob',
        username: 'bob',
        email: 'bob@gmail.com',
        about: 'In meetings',
      },
    },
    invites: [],
    chats: [
      { id: 'c_1', type: 'direct', participantIds: ['u_alice', 'u_bob'] },
      { id: 'c_sample', type: 'direct', participantIds: ['u_alice', 'sample_1'] },
    ],
  });

  assert.equal(ops.updates.length, 0);
  assert.equal(ops.creates.length, 1);
  assert.equal(ops.creates[0].contactId, buildConnectedContactId('u_bob'));
  assert.equal(ops.creates[0].targetUid, 'u_bob');
  assert.equal(ops.creates[0].email, 'bob@gmail.com');
});

test('does not re-create deleted contacts from accepted invites or direct chats', () => {
  const ops = computeContactSyncOperations({
    currentUid: 'admin1',
    contacts: [],
    userDirectory: {
      u_bob: { uid: 'u_bob', displayName: 'Bob', username: 'bob', email: 'bob@gmail.com' },
    },
    invites: [
      {
        id: 'inv_1',
        invitedEmail: 'bob@gmail.com',
        invitedBy: 'admin1',
        status: 'accepted',
        acceptedBy: 'u_bob',
      },
    ],
    chats: [{ id: 'c_1', type: 'direct', participantIds: ['admin1', 'u_bob'] }],
    deletedContactUids: ['u_bob'],
  });

  assert.equal(ops.updates.length, 0);
  assert.equal(ops.creates.length, 0);
});

test('findMatchingContactIdsToDelete matches by id, contactUid, or normalized email', () => {
  const contacts = [
    { id: 'cnt_1', contactUid: 'u_bob', displayName: 'Bob', email: 'bob@gmail.com' },
    { id: 'sample_alice', contactUid: 'sample_alice', displayName: 'Alice' },
    { id: 'cnt_2', contactUid: 'cnt_2', displayName: 'Other', email: 'other@gmail.com' },
  ];
  assert.deepEqual(findMatchingContactIdsToDelete(contacts, 'u_bob', 'BOB@gmail.com'), ['cnt_1']);
  assert.deepEqual(findMatchingContactIdsToDelete(contacts, 'sample_alice'), ['sample_alice']);
  assert.deepEqual(findMatchingContactIdsToDelete(contacts, undefined, 'other@gmail.com'), ['cnt_2']);
});
