export const ADMIN_EMAIL = 'junaism19@gmail.com';

export type AccessGateState =
  | 'loading'
  | 'unauthenticated'
  | 'unverified'
  | 'blocked_google_non_admin'
  | 'blocked_invite_required'
  | 'needs_profile_setup'
  | 'allowed';

export function normalizeInviteEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidInviteEmail(email: string): boolean {
  const clean = normalizeInviteEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) && clean.length <= 200;
}

export function isAdminEmailMatch(email: string, adminEmail: string = ADMIN_EMAIL): boolean {
  const clean = normalizeInviteEmail(email);
  const target = normalizeInviteEmail(adminEmail);
  return Boolean(clean) && clean === target;
}

export function extractInviteCodeFromInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const fromQuery = url.searchParams.get('invite');
      if (fromQuery && /^[a-zA-Z0-9_-]{4,128}$/.test(fromQuery.trim())) {
        return fromQuery.trim();
      }
      return null;
    }
  } catch {
    return null;
  }

  if (trimmed.includes('invite=')) {
    const match = trimmed.match(/[?&]?invite=([a-zA-Z0-9_-]{4,128})/);
    return match ? match[1] : null;
  }

  if (/^[a-zA-Z0-9_-]{4,128}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function buildInviteLink(origin: string, inviteCode: string): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}/?invite=${encodeURIComponent(inviteCode)}`;
}

export function buildGmailInviteComposeUrl(params: {
  recipientEmail: string;
  inviteUrl: string;
  inviterName?: string;
}): string {
  const to = normalizeInviteEmail(params.recipientEmail);
  const sender = params.inviterName?.trim() || 'An administrator';
  const subject = 'Your Private Invite Link to jcode';
  const body = [
    `Hi,`,
    '',
    `${sender} invited you to join our private jcode workspace.`,
    '',
    `Open your invite link below and verify with your Gmail (${to}) email link:`,
    params.inviteUrl,
    '',
    `Note: Access is private and restricted to ${to}.`,
  ].join('\n');

  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;
}

export function buildMailtoInviteUrl(params: {
  recipientEmail: string;
  inviteUrl: string;
  inviterName?: string;
}): string {
  const to = normalizeInviteEmail(params.recipientEmail);
  const sender = params.inviterName?.trim() || 'An administrator';
  const subject = 'Your Private Invite Link to jcode';
  const body = [
    `Hi,`,
    '',
    `${sender} invited you to join our private jcode workspace.`,
    '',
    `Open your invite link below:`,
    params.inviteUrl,
    '',
    `Note: Access is private and restricted to ${to}.`,
  ].join('\n');

  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function findReusablePendingInviteId(
  invites: ReadonlyArray<{ id: string; invitedEmail: string; status: string }>,
  email: string
): string | null {
  const clean = normalizeInviteEmail(email);
  if (!clean) return null;
  const match = invites.find(
    (inv) => inv.status === 'pending' && normalizeInviteEmail(inv.invitedEmail) === clean
  );
  return match ? match.id : null;
}

export interface AccessGateInput {
  authReady: boolean;
  profileLoaded: boolean;
  hasFirebaseUser: boolean;
  firebaseUserEmail?: string | null;
  isVerified: boolean;
  isGoogleProvider?: boolean;
  hasUserProfile: boolean;
  pendingInvite?: {
    status: 'pending' | 'accepted' | 'revoked';
    invitedEmail: string;
  } | null;
  adminEmail?: string;
}

export function evaluateAccessGate(input: AccessGateInput): AccessGateState {
  if (!input.authReady || (input.hasFirebaseUser && !input.profileLoaded)) {
    return 'loading';
  }

  if (!input.hasFirebaseUser) {
    return 'unauthenticated';
  }

  const normalizedUserEmail = normalizeInviteEmail(input.firebaseUserEmail || '');
  const admin = normalizeInviteEmail(input.adminEmail || ADMIN_EMAIL);

  if (input.isGoogleProvider && normalizedUserEmail !== admin) {
    return 'blocked_google_non_admin';
  }

  if (!input.isVerified) {
    return 'unverified';
  }

  if (input.hasUserProfile) {
    return 'allowed';
  }

  if (normalizedUserEmail && normalizedUserEmail === admin) {
    return 'needs_profile_setup';
  }

  if (
    input.pendingInvite &&
    input.pendingInvite.status === 'pending' &&
    normalizedUserEmail &&
    normalizeInviteEmail(input.pendingInvite.invitedEmail) === normalizedUserEmail
  ) {
    return 'needs_profile_setup';
  }

  return 'blocked_invite_required';
}
