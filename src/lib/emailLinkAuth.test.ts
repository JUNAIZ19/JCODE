import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEmailLinkActionCodeSettings,
  formatEmailLinkAuthError,
  stripEmailLinkAndInviteParams,
} from './emailLinkAuth.ts';

test('builds actionCodeSettings with invite URL when inviteCode is present', () => {
  const settings = buildEmailLinkActionCodeSettings('https://chat.example.com/', 'inv_abc_123');
  assert.deepEqual(settings, {
    url: 'https://chat.example.com/?invite=inv_abc_123',
    handleCodeInApp: true,
  });
});

test('builds actionCodeSettings with clean origin URL when no inviteCode is present', () => {
  const settings = buildEmailLinkActionCodeSettings('https://chat.example.com/', null);
  assert.deepEqual(settings, {
    url: 'https://chat.example.com/',
    handleCodeInApp: true,
  });
});

test('strips Firebase email-link and invite params while preserving unrelated params', () => {
  const cleaned = stripEmailLinkAndInviteParams(
    '?invite=inv_123&mode=signIn&oobCode=xyz&apiKey=abc&lang=en&tab=chats'
  );
  assert.equal(cleaned, '?tab=chats');
  assert.equal(stripEmailLinkAndInviteParams('?invite=inv_123&oobCode=xyz'), '');
});

test('formats auth/operation-not-allowed into clear Firebase Console guidance', () => {
  const msg = formatEmailLinkAuthError({ code: 'auth/operation-not-allowed' });
  assert.match(msg, /Email link \(passwordless sign-in\)/i);
  assert.match(msg, /Firebase Console/i);
});
