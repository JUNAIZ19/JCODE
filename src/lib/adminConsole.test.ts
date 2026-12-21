import test from 'node:test';
import assert from 'node:assert/strict';
import {
  build30DayGrowthSeries,
  buildAdminEmailDirectory,
  canPerformAdminAction,
  canSuspendTargetUser,
  computeAdminOverviewMetrics,
  filterAdminContacts,
  filterAdminUsers,
  findBlockedContentViolation,
  getEffectiveAdminRole,
  getUserEffectiveStatus,
  inferReportCategory,
  inferReportPriority,
} from './adminConsole';
import type { Timestamp } from 'firebase/firestore';
import type { AppInvite, CallRecord, Chat, Contact, Report, UserPublic } from '../types/chat';

function makeTs(ms: number): Timestamp {
  return {
    toMillis: () => ms,
    toDate: () => new Date(ms),
    seconds: Math.floor(ms / 1000),
  } as unknown as Timestamp;
}

const ts = makeTs(Date.now());

function makeUser(overrides: Partial<UserPublic>): UserPublic {
  return {
    uid: 'u1',
    displayName: 'Alice',
    username: 'alice',
    email: 'alice@gmail.com',
    createdAt: ts,
    updatedAt: ts,
    ...overrides,
  };
}

function makeContact(overrides: Partial<Contact>): Contact {
  return {
    id: 'c1',
    ownerId: 'u1',
    displayName: 'Bob',
    createdAt: ts,
    ...overrides,
  };
}

function makeInvite(overrides: Partial<AppInvite>): AppInvite {
  return {
    id: 'inv1',
    invitedEmail: 'charlie@gmail.com',
    invitedBy: 'admin_uid',
    status: 'pending',
    createdAt: ts,
    updatedAt: ts,
    ...overrides,
  };
}

test('canSuspendTargetUser blocks self-suspend and admin email suspend', () => {
  assert.equal(
    canSuspendTargetUser({ targetUser: { uid: 'admin_1', email: 'other@gmail.com' }, adminUid: 'admin_1' }),
    false
  );
  assert.equal(
    canSuspendTargetUser({ targetUser: { uid: 'u2', email: 'JUNAISM19@GMAIL.COM' }, adminUid: 'admin_1' }),
    false
  );
  assert.equal(
    canSuspendTargetUser({ targetUser: { uid: 'u3', email: 'member@gmail.com' }, adminUid: 'admin_1' }),
    true
  );
});

test('filterAdminUsers filters by status and search query and ranks banned > suspended > active', () => {
  const users = [
    makeUser({ uid: 'u1', displayName: 'Alice', email: 'alice@gmail.com', isSuspended: false }),
    makeUser({ uid: 'u2', displayName: 'Zara', email: 'zara@gmail.com', isSuspended: true }),
    makeUser({ uid: 'u3', displayName: 'Ben', email: 'ben@gmail.com', isBanned: true, isVerified: true }),
  ];

  const all = filterAdminUsers({ users, query: '', statusFilter: 'all' });
  assert.deepEqual(all.map((u) => u.uid), ['u3', 'u2', 'u1']);

  const suspended = filterAdminUsers({ users, query: '', statusFilter: 'suspended' });
  assert.deepEqual(suspended.map((u) => u.uid), ['u2']);

  const banned = filterAdminUsers({ users, query: '', statusFilter: 'banned' });
  assert.deepEqual(banned.map((u) => u.uid), ['u3']);

  const verified = filterAdminUsers({ users, query: '', statusFilter: 'verified' });
  assert.deepEqual(verified.map((u) => u.uid), ['u3']);

  const searched = filterAdminUsers({ users, query: 'alice@', statusFilter: 'active' });
  assert.deepEqual(searched.map((u) => u.uid), ['u1']);
});

test('getUserEffectiveStatus respects temporary suspension expiry and permanent ban', () => {
  const now = 1_700_000_000_000;
  assert.equal(
    getUserEffectiveStatus({ isSuspended: true, suspendedUntil: makeTs(now - 1000) }, now),
    'active'
  );
  assert.equal(
    getUserEffectiveStatus({ isSuspended: true, suspendedUntil: makeTs(now + 60_000) }, now),
    'suspended'
  );
  assert.equal(
    getUserEffectiveStatus({ isSuspended: true, isBanned: true }, now),
    'banned'
  );
});

test('RBAC helpers enforce role boundaries accurately', () => {
  assert.equal(getEffectiveAdminRole({ email: 'junaism19@gmail.com', adminRole: 'analyst' }), 'super_admin');
  assert.equal(canPerformAdminAction('super_admin', 'manage_rbac'), true);
  assert.equal(canPerformAdminAction('moderator', 'ban_user'), true);
  assert.equal(canPerformAdminAction('moderator', 'edit_config'), false);
  assert.equal(canPerformAdminAction('support', 'force_logout'), true);
  assert.equal(canPerformAdminAction('support', 'dissolve_group'), false);
  assert.equal(canPerformAdminAction('analyst', 'suspend_user'), false);
});

test('computeAdminOverviewMetrics and build30DayGrowthSeries aggregate real timestamps', () => {
  const now = Date.UTC(2026, 11, 20, 12, 0, 0);
  const oneHourAgo = makeTs(now - 60 * 60 * 1000);
  const tenDaysAgo = makeTs(now - 10 * 24 * 60 * 60 * 1000);

  const users = [
    makeUser({ uid: 'u1', lastSeen: oneHourAgo, createdAt: oneHourAgo, isVerified: true }),
    makeUser({ uid: 'u2', lastSeen: tenDaysAgo, createdAt: tenDaysAgo, isSuspended: true }),
  ];
  const calls: CallRecord[] = [
    {
      id: 'call1',
      callerId: 'u1',
      calleeId: 'u2',
      participantIds: ['u1', 'u2'],
      callType: 'video',
      status: 'active',
      createdAt: oneHourAgo,
      updatedAt: oneHourAgo,
    },
  ];
  const chats: Chat[] = [
    {
      id: 'g1',
      type: 'group',
      title: 'Team',
      createdBy: 'u1',
      participantIds: ['u1', 'u2'],
      isFrozen: true,
      createdAt: oneHourAgo,
      updatedAt: oneHourAgo,
    },
  ];
  const reports: Report[] = [
    { id: 'r1', reporterId: 'u1', targetUserId: 'u2', reason: 'Phishing link', createdAt: oneHourAgo },
    { id: 'r2', reporterId: 'u1', targetUserId: 'u2', reason: 'Old spam', status: 'resolved', createdAt: tenDaysAgo },
  ];

  const metrics = computeAdminOverviewMetrics({
    users,
    onlineIds: new Set(['u1']),
    chats,
    calls,
    channels: [],
    reports,
    invites: [makeInvite({ status: 'pending' })],
    contacts: [makeContact({})],
    nowMs: now,
  });

  assert.equal(metrics.totalUsers, 2);
  assert.equal(metrics.dauCount, 1);
  assert.equal(metrics.mauCount, 2);
  assert.equal(metrics.verifiedUsers, 1);
  assert.equal(metrics.suspendedUsers, 1);
  assert.equal(metrics.activeCalls, 1);
  assert.equal(metrics.totalGroups, 1);
  assert.equal(metrics.frozenGroups, 1);
  assert.equal(metrics.openReports, 1);

  const series = build30DayGrowthSeries({ users, calls, chats, days: 30, nowMs: now });
  assert.equal(series.length, 30);
  const lastPoint = series[series.length - 1];
  assert.equal(lastPoint.users, 1);
  assert.equal(lastPoint.calls, 1);
  assert.equal(lastPoint.chats, 1);
});

test('inferReportCategory and inferReportPriority classify report reasons', () => {
  assert.equal(inferReportCategory('Sent a phishing scam link'), 'phishing');
  assert.equal(inferReportPriority('phishing'), 'high');
  assert.equal(inferReportCategory('Spam bot flood'), 'spam');
  assert.equal(inferReportPriority('spam'), 'medium');
  assert.equal(inferReportCategory('CSAM report'), 'csam');
  assert.equal(inferReportPriority('csam'), 'critical');
});

test('filterAdminContacts searches name, email, username, and phone', () => {
  const contacts = [
    makeContact({ id: 'c1', displayName: 'Devon', phone: '+91 9876543210', email: 'devon@gmail.com' }),
    makeContact({ id: 'c2', displayName: 'Maya', username: 'maya_k' }),
  ];
  assert.deepEqual(filterAdminContacts({ contacts, query: '98765' }).map((c) => c.id), ['c1']);
  assert.deepEqual(filterAdminContacts({ contacts, query: 'maya_k' }).map((c) => c.id), ['c2']);
});

test('buildAdminEmailDirectory merges users, contacts, and invites with highest-priority status', () => {
  const users = [
    makeUser({ uid: 'admin_uid', displayName: 'Admin', email: 'junaism19@gmail.com' }),
    makeUser({ uid: 'u2', displayName: 'Sam', email: 'sam@gmail.com', isSuspended: true }),
  ];
  const contacts = [
    makeContact({ id: 'c1', displayName: 'Sam Saved', email: 'SAM@gmail.com', phone: '+1 555 0100' }),
    makeContact({ id: 'c2', displayName: 'Priya', email: 'priya@gmail.com', phone: '+91 90000 00000' }),
  ];
  const invites = [
    makeInvite({ id: 'i1', invitedEmail: 'sam@gmail.com', status: 'accepted' }),
    makeInvite({ id: 'i2', invitedEmail: 'newuser@gmail.com', status: 'pending' }),
  ];

  const entries = buildAdminEmailDirectory({ users, contacts, invites, query: '' });
  assert.equal(entries.length, 4);

  const sam = entries.find((e) => e.email === 'sam@gmail.com');
  assert.ok(sam);
  assert.equal(sam.status, 'suspended');
  assert.equal(sam.phone, '+1 555 0100');
  assert.deepEqual(sam.sources.sort(), ['contact', 'invite', 'user']);

  const admin = entries.find((e) => e.email === 'junaism19@gmail.com');
  assert.equal(admin?.status, 'admin');

  const pending = entries.find((e) => e.email === 'newuser@gmail.com');
  assert.equal(pending?.status, 'invite_pending');
});

test('findBlockedContentViolation catches blacklisted domains and keywords cleanly', () => {
  const cfg = {
    blockedDomains: ['evil-phish.com', 'https://scam.net/login'],
    blockedKeywords: ['free crypto now'],
  };
  assert.equal(findBlockedContentViolation('Hello friend!', cfg), null);
  assert.ok(findBlockedContentViolation('Check https://evil-phish.com/reset', cfg)?.includes('evil-phish.com'));
  assert.ok(findBlockedContentViolation('Visit scam.net today', cfg)?.includes('scam.net'));
  assert.equal(findBlockedContentViolation('not-evil-phish.com', cfg), null);
  assert.ok(findBlockedContentViolation('Claim FREE CRYPTO NOW please', cfg)?.includes('keyword'));
});

