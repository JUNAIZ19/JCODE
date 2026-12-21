import { buildInviteLink } from './inviteAccess';

export const EMAIL_FOR_SIGN_IN_STORAGE_KEY = 'whatsapp_email_for_signin';

const FIREBASE_EMAIL_LINK_PARAMS = ['oobCode', 'mode', 'apiKey', 'lang', 'continueUrl', 'invite'];

export function buildEmailLinkActionCodeSettings(origin: string, inviteCode?: string | null) {
  const url = inviteCode ? buildInviteLink(origin, inviteCode) : `${origin.replace(/\/+$/, '')}/`;
  return {
    url,
    handleCodeInApp: true,
  };
}

export function stripEmailLinkAndInviteParams(search: string): string {
  const params = new URLSearchParams(search);
  for (const key of FIREBASE_EMAIL_LINK_PARAMS) {
    params.delete(key);
  }
  const next = params.toString();
  return next ? `?${next}` : '';
}

export function formatEmailLinkAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const message = err instanceof Error ? err.message : '';

  if (code === 'auth/operation-not-allowed' || message.includes('OPERATION_NOT_ALLOWED')) {
    return 'Email-link sign-in is not enabled yet in Firebase Authentication. Enable Email/Password -> Email link (passwordless sign-in) in the Firebase Console.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid Gmail address.';
  }
  if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
    return 'This Gmail sign-in link has expired or was already used. Request a fresh sign-in link below.';
  }
  if (code === 'auth/quota-exceeded') {
    return 'Daily email-link quota reached. Try again shortly or ask the admin for a new invite link.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized in Firebase Authentication settings.';
  }
  return message || 'Failed to verify Gmail sign-in link.';
}
