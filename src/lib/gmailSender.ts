import { normalizeInviteEmail } from './inviteAccess';

export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.send'] as const;

let cachedGmailAccessToken: string | null = null;

export function setGmailAccessToken(token: string | null): void {
  cachedGmailAccessToken = token && token.trim() ? token : null;
}

export function getGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function clearGmailAccessToken(): void {
  cachedGmailAccessToken = null;
}

export class GmailApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'GmailApiError';
    this.status = status;
  }
}

export function sanitizeEmailHeader(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function buildInviteEmailContent(params: {
  recipientEmail: string;
  inviteUrl: string;
  inviterName?: string;
}): { to: string; subject: string; body: string } {
  const to = sanitizeEmailHeader(normalizeInviteEmail(params.recipientEmail));
  const sender = sanitizeEmailHeader(params.inviterName?.trim() || 'An administrator');
  const subject = 'Your Private Invite Link to jcode';
  const body = [
    'Hi,',
    '',
    `${sender} invited you to join our private jcode workspace.`,
    '',
    `Open your invite link below and verify with your Gmail (${to}) email link:`,
    params.inviteUrl.trim(),
    '',
    `Note: Access is private and restricted to ${to}.`,
  ].join('\r\n');

  return { to, subject, body };
}

export function buildInviteRawEmail(params: {
  recipientEmail: string;
  inviteUrl: string;
  inviterName?: string;
  senderEmail?: string;
}): string {
  const { to, subject, body } = buildInviteEmailContent(params);
  const encodedSubject = `=?UTF-8?B?${encodeBase64UrlUtf8(subject).replace(/-/g, '+').replace(/_/g, '/')}?=`;
  const headers: string[] = [];

  if (params.senderEmail) {
    const cleanFrom = sanitizeEmailHeader(normalizeInviteEmail(params.senderEmail));
    if (cleanFrom) {
      headers.push(`From: ${cleanFrom}`);
    }
  }

  headers.push(`To: ${to}`);
  headers.push(`Subject: ${encodedSubject}`);
  headers.push('MIME-Version: 1.0');
  headers.push('Content-Type: text/plain; charset="UTF-8"');
  headers.push('Content-Transfer-Encoding: 8bit');

  const rfc2822 = `${headers.join('\r\n')}\r\n\r\n${body}`;
  return encodeBase64UrlUtf8(rfc2822);
}

export async function sendInviteEmailViaGmail(params: {
  accessToken: string;
  recipientEmail: string;
  inviteUrl: string;
  inviterName?: string;
  senderEmail?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ messageId: string }> {
  const fetcher = params.fetchImpl || fetch;
  const raw = buildInviteRawEmail({
    recipientEmail: params.recipientEmail,
    inviteUrl: params.inviteUrl,
    inviterName: params.inviterName,
    senderEmail: params.senderEmail,
  });

  const response = await fetcher('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!response.ok) {
    let errorMessage = `Gmail request failed (${response.status}).`;
    try {
      const payload = (await response.json()) as { error?: { message?: string } };
      if (payload?.error?.message) {
        errorMessage = payload.error.message;
      }
    } catch {
      // Keep fallback message
    }

    if (response.status === 401 || response.status === 403) {
      clearGmailAccessToken();
      throw new GmailApiError(
        response.status,
        response.status === 401
          ? 'Your Gmail session expired. Please reconnect Gmail and try sending again.'
          : 'Gmail send permission is required. Please reconnect Gmail and allow sending email.'
      );
    }

    throw new GmailApiError(response.status, errorMessage);
  }

  const data = (await response.json()) as { id?: string };
  return { messageId: data.id || '' };
}
