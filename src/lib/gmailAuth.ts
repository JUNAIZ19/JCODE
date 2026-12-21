import { GoogleAuthProvider, reauthenticateWithPopup, signInWithPopup } from 'firebase/auth';
import { auth } from './firebase';
import { normalizeInviteEmail } from './inviteAccess';
import { GMAIL_SCOPES, setGmailAccessToken } from './gmailSender';

export function addGmailScopes(provider: GoogleAuthProvider): GoogleAuthProvider {
  for (const scope of GMAIL_SCOPES) {
    provider.addScope(scope);
  }
  return provider;
}

export async function connectGmailAccount(loginHint?: string): Promise<string> {
  const provider = addGmailScopes(new GoogleAuthProvider());
  const params: Record<string, string> = { prompt: 'select_account' };
  if (loginHint) {
    params.login_hint = normalizeInviteEmail(loginHint);
  }
  provider.setCustomParameters(params);

  const current = auth.currentUser;
  const usesGoogle = Boolean(current?.providerData?.some((p) => p.providerId === 'google.com'));

  if (current && !usesGoogle) {
    throw new Error(
      'Direct Gmail API sending requires a Google sign-in session. Use Open Gmail, Mail App, or Copy Link to send this invite.'
    );
  }

  const result = current
    ? await reauthenticateWithPopup(current, provider)
    : await signInWithPopup(auth, provider);

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Gmail send permission. Please allow Gmail access and try again.');
  }

  setGmailAccessToken(credential.accessToken);
  return credential.accessToken;
}
