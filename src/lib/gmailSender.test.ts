import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInviteRawEmail,
  clearGmailAccessToken,
  getGmailAccessToken,
  GmailApiError,
  sanitizeEmailHeader,
  sendInviteEmailViaGmail,
  setGmailAccessToken,
} from './gmailSender';

function decodeBase64UrlUtf8(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64').toString('utf8');
}

test('sanitizeEmailHeader strips CR and LF characters to prevent header injection', () => {
  assert.equal(sanitizeEmailHeader('Alex\r\nBcc: evil@example.com'), 'Alex Bcc: evil@example.com');
  assert.equal(sanitizeEmailHeader('  friend@gmail.com\n'), 'friend@gmail.com');
});

test('buildInviteRawEmail produces valid base64url RFC 2822 message containing recipient and invite link', () => {
  const raw = buildInviteRawEmail({
    recipientEmail: 'Friend@Gmail.com',
    inviteUrl: 'https://example.app/?invite=inv_123',
    inviterName: 'Junais — Admin',
    senderEmail: 'junaism19@gmail.com',
  });

  assert.equal(/[+/=]/.test(raw), false);
  const decoded = decodeBase64UrlUtf8(raw);
  assert.match(decoded, /^From: junaism19@gmail\.com\r\n/m);
  assert.match(decoded, /^To: friend@gmail\.com\r\n/m);
  assert.match(decoded, /^MIME-Version: 1\.0\r\n/m);
  assert.match(decoded, /https:\/\/example\.app\/\?invite=inv_123/);
  assert.match(decoded, /Junais — Admin/);
});

test('sendInviteEmailViaGmail posts bearer token and raw payload to Gmail messages/send endpoint', async () => {
  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;

  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedInit = init;
    return new Response(JSON.stringify({ id: 'msg_abc123' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const res = await sendInviteEmailViaGmail({
    accessToken: 'tok_test',
    recipientEmail: 'friend@gmail.com',
    inviteUrl: 'https://example.app/?invite=inv_999',
    inviterName: 'Junais',
    fetchImpl: mockFetch,
  });

  assert.equal(res.messageId, 'msg_abc123');
  assert.equal(capturedUrl, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  const headers = capturedInit?.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer tok_test');
  const parsed = JSON.parse(String(capturedInit?.body)) as { raw: string };
  assert.match(decodeBase64UrlUtf8(parsed.raw), /inv_999/);
});

test('sendInviteEmailViaGmail clears cached token and throws GmailApiError on 401', async () => {
  setGmailAccessToken('expired_tok');
  assert.equal(getGmailAccessToken(), 'expired_tok');

  const mockFetch = (async () =>
    new Response(JSON.stringify({ error: { message: 'Invalid Credentials' } }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  await assert.rejects(
    () =>
      sendInviteEmailViaGmail({
        accessToken: 'expired_tok',
        recipientEmail: 'friend@gmail.com',
        inviteUrl: 'https://example.app/?invite=inv_1',
        fetchImpl: mockFetch,
      }),
    (err: unknown) => err instanceof GmailApiError && err.status === 401
  );

  assert.equal(getGmailAccessToken(), null);
  clearGmailAccessToken();
});
