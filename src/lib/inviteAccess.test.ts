import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_EMAIL,
  buildGmailInviteComposeUrl,
  buildInviteLink,
  buildMailtoInviteUrl,
  evaluateAccessGate,
  extractInviteCodeFromInput,
  findReusablePendingInviteId,
  isAdminEmailMatch,
  isValidInviteEmail,
} from './inviteAccess';

test('blocks Google sign-in for non-admin users even if they have an invite or profile', () => {
  const gate = evaluateAccessGate({
    authReady: true,
    profileLoaded: true,
    hasFirebaseUser: true,
    firebaseUserEmail: 'otheruser@gmail.com',
    isVerified: true,
    isGoogleProvider: true,
    hasUserProfile: true,
    pendingInvite: {
      status: 'pending',
      invitedEmail: 'otheruser@gmail.com',
    },
  });
  assert.equal(gate, 'blocked_google_non_admin');
});

test('allows Google sign-in for the admin email', () => {
  const gate = evaluateAccessGate({
    authReady: true,
    profileLoaded: true,
    hasFirebaseUser: true,
    firebaseUserEmail: ADMIN_EMAIL.toUpperCase(),
    isVerified: true,
    isGoogleProvider: true,
    hasUserProfile: false,
    pendingInvite: null,
  });
  assert.equal(gate, 'needs_profile_setup');
});

test('blocks uninvited email-link user from entering or creating profile', () => {
  const gate = evaluateAccessGate({
    authReady: true,
    profileLoaded: true,
    hasFirebaseUser: true,
    firebaseUserEmail: 'stranger@gmail.com',
    isVerified: true,
    isGoogleProvider: false,
    hasUserProfile: false,
    pendingInvite: null,
  });
  assert.equal(gate, 'blocked_invite_required');
});

test('allows new user via email link with matching pending Gmail invite to profile setup', () => {
  const gate = evaluateAccessGate({
    authReady: true,
    profileLoaded: true,
    hasFirebaseUser: true,
    firebaseUserEmail: 'Friend@Gmail.com',
    isVerified: true,
    isGoogleProvider: false,
    hasUserProfile: false,
    pendingInvite: {
      status: 'pending',
      invitedEmail: 'friend@gmail.com',
    },
  });
  assert.equal(gate, 'needs_profile_setup');
});

test('blocks new user if invite belongs to a different Gmail or is revoked', () => {
  const wrongEmail = evaluateAccessGate({
    authReady: true,
    profileLoaded: true,
    hasFirebaseUser: true,
    firebaseUserEmail: 'other@gmail.com',
    isVerified: true,
    isGoogleProvider: false,
    hasUserProfile: false,
    pendingInvite: {
      status: 'pending',
      invitedEmail: 'friend@gmail.com',
    },
  });
  assert.equal(wrongEmail, 'blocked_invite_required');

  const revokedInvite = evaluateAccessGate({
    authReady: true,
    profileLoaded: true,
    hasFirebaseUser: true,
    firebaseUserEmail: 'friend@gmail.com',
    isVerified: true,
    isGoogleProvider: false,
    hasUserProfile: false,
    pendingInvite: {
      status: 'revoked',
      invitedEmail: 'friend@gmail.com',
    },
  });
  assert.equal(revokedInvite, 'blocked_invite_required');
});

test('extracts invite codes from full URLs and raw codes while rejecting invalid strings', () => {
  assert.equal(
    extractInviteCodeFromInput('https://example.com/?invite=inv_170000_abc123'),
    'inv_170000_abc123'
  );
  assert.equal(extractInviteCodeFromInput('inv_170000_abc123'), 'inv_170000_abc123');
  assert.equal(extractInviteCodeFromInput('https://example.com/?foo=bar'), null);
  assert.equal(extractInviteCodeFromInput('bad code with spaces'), null);
});

test('builds invite link and Gmail compose URL safely', () => {
  assert.equal(isValidInviteEmail('friend@gmail.com'), true);
  assert.equal(isValidInviteEmail('not-an-email'), false);

  const link = buildInviteLink('https://my-app.run.app/', 'inv_abc_123');
  assert.equal(link, 'https://my-app.run.app/?invite=inv_abc_123');

  const gmailUrl = buildGmailInviteComposeUrl({
    recipientEmail: 'Friend@Gmail.com',
    inviteUrl: link,
    inviterName: 'Junais',
  });
  assert.ok(gmailUrl.startsWith('https://mail.google.com/mail/?view=cm&fs=1&'));
  assert.ok(gmailUrl.includes('to=friend%40gmail.com'));
  assert.ok(gmailUrl.includes(encodeURIComponent(link)));

  const mailtoUrl = buildMailtoInviteUrl({
    recipientEmail: 'Friend@Gmail.com',
    inviteUrl: link,
    inviterName: 'Junais',
  });
  assert.ok(mailtoUrl.startsWith('mailto:friend%40gmail.com?subject='));
  assert.ok(mailtoUrl.includes(encodeURIComponent(link)));
});

test('recognizes only the admin Gmail account regardless of case or surrounding spaces', () => {
  assert.equal(isAdminEmailMatch('junaism19@gmail.com'), true);
  assert.equal(isAdminEmailMatch('  JUNAISM19@Gmail.com '), true);
  assert.equal(isAdminEmailMatch('otheruser@gmail.com'), false);
  assert.equal(isAdminEmailMatch(''), false);
});

test('reuses only pending invites matching the target Gmail', () => {
  const invites = [
    { id: 'inv_old', invitedEmail: 'friend@gmail.com', status: 'revoked' },
    { id: 'inv_used', invitedEmail: 'other@gmail.com', status: 'accepted' },
    { id: 'inv_live', invitedEmail: 'friend@gmail.com', status: 'pending' },
  ];
  assert.equal(findReusablePendingInviteId(invites, '  Friend@Gmail.com '), 'inv_live');
  assert.equal(findReusablePendingInviteId(invites, 'other@gmail.com'), null);
});
