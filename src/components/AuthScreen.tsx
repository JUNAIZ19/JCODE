import React, { useRef, useState } from 'react';
import {
  User,
  GoogleAuthProvider,
  sendEmailVerification,
  sendSignInLinkToEmail,
  signInWithPopup,
} from 'firebase/auth';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  Link2,
  Lock,
  Mail,
  MessageSquare,
  Moon,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { addGmailScopes } from '../lib/gmailAuth';
import { clearGmailAccessToken, setGmailAccessToken } from '../lib/gmailSender';
import { AVATAR_COMPRESS_OPTIONS, compressImageToDataUrl } from '../lib/imageDataUrl';
import {
  ADMIN_EMAIL,
  isAdminEmailMatch,
  isValidInviteEmail,
  normalizeInviteEmail,
} from '../lib/inviteAccess';
import {
  buildEmailLinkActionCodeSettings,
  EMAIL_FOR_SIGN_IN_STORAGE_KEY,
  formatEmailLinkAuthError,
} from '../lib/emailLinkAuth';

interface AuthScreenProps {
  currentUser: User | null;
  needsProfileSetup: boolean;
  accessBlocked: boolean;
  pendingInviteCode: string | null;
  inviteCheckLoading: boolean;
  inviteCheckFailed: boolean;
  hasPendingEmailSignIn: boolean;
  emailLinkError: string | null;
  googleBlockedNotice: string | null;
  darkMode: boolean;
  onClearGoogleBlockedNotice: () => void;
  onCompleteEmailLinkSignIn: (email: string) => Promise<void>;
  onCancelEmailLinkSignIn: () => void;
  onToggleDark: () => void;
  onApplyInviteInput: (raw: string) => boolean;
  onClearInvite: () => void;
  onCompleteProfile: (data: {
    displayName: string;
    username: string;
    about: string;
    phone: string;
    avatarUrl: string;
  }) => Promise<void>;
}

export function AuthScreen({
  currentUser,
  needsProfileSetup,
  accessBlocked,
  pendingInviteCode,
  inviteCheckLoading,
  inviteCheckFailed,
  hasPendingEmailSignIn,
  emailLinkError,
  googleBlockedNotice,
  darkMode,
  onClearGoogleBlockedNotice,
  onCompleteEmailLinkSignIn,
  onCancelEmailLinkSignIn,
  onToggleDark,
  onApplyInviteInput,
  onClearInvite,
  onCompleteProfile,
}: AuthScreenProps) {
  const [guestEmail, setGuestEmail] = useState('');
  const [confirmSignInEmail, setConfirmSignInEmail] = useState('');
  const [inviteInput, setInviteInput] = useState(pendingInviteCode || '');
  const [inviteInputError, setInviteInputError] = useState<string | null>(null);
  const [showInviteInput, setShowInviteInput] = useState(false);

  const [displayName, setDisplayName] = useState(currentUser?.displayName || '');
  const [username, setUsername] = useState(
    (currentUser?.displayName || currentUser?.email?.split('@')[0] || 'user')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .slice(0, 24)
  );
  const [about, setAbout] = useState('Hey there! I am using jcode.');
  const [profilePhone, setProfilePhone] = useState(currentUser?.phoneNumber || '');
  const [avatarUrl, setAvatarUrl] = useState(currentUser?.photoURL || '');

  const [loading, setLoading] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const isAdminEmailTyped = isAdminEmailMatch(guestEmail);

  const handleAdminGoogleSignIn = async () => {
    setError(null);
    setInfoNotice(null);
    onClearGoogleBlockedNotice();
    setLoading(true);
    try {
      const provider = addGmailScopes(new GoogleAuthProvider());
      provider.setCustomParameters({ prompt: 'select_account', login_hint: ADMIN_EMAIL });
      const result = await signInWithPopup(auth, provider);
      if (normalizeInviteEmail(result.user.email || '') !== ADMIN_EMAIL) {
        clearGmailAccessToken();
        await auth.signOut();
        setError(
          `Google sign-in is disabled for other users (${result.user.email || 'this account'}). Join using the one-time invite link sent to your Gmail.`
        );
      } else {
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          setGmailAccessToken(credential.accessToken);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendGuestEmailLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAdminEmailTyped) {
      await handleAdminGoogleSignIn();
      return;
    }
    setError(null);
    setInfoNotice(null);
    onClearGoogleBlockedNotice();

    const cleanEmail = normalizeInviteEmail(guestEmail);
    if (!isValidInviteEmail(cleanEmail)) {
      setError('Please enter a valid Gmail address.');
      return;
    }

    setSendingLink(true);
    try {
      const actionSettings = buildEmailLinkActionCodeSettings(
        window.location.origin,
        pendingInviteCode
      );
      await sendSignInLinkToEmail(auth, cleanEmail, actionSettings);
      window.localStorage.setItem(EMAIL_FOR_SIGN_IN_STORAGE_KEY, cleanEmail);
      setInfoNotice(
        `One-time sign-in link sent to ${cleanEmail}. Open the link in your Gmail inbox to enter the private workspace.`
      );
    } catch (err) {
      setError(formatEmailLinkAuthError(err));
    } finally {
      setSendingLink(false);
    }
  };

  const handleConfirmEmailLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);
    const cleanEmail = normalizeInviteEmail(confirmSignInEmail);
    if (!isValidInviteEmail(cleanEmail)) {
      setError('Enter the invited Gmail address to complete sign-in.');
      return;
    }
    setLoading(true);
    try {
      await onCompleteEmailLinkSignIn(cleanEmail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to complete Gmail link sign-in.');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyInviteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setInviteInputError(null);
    const ok = onApplyInviteInput(inviteInput);
    if (!ok) {
      setInviteInputError('Enter a valid Gmail invite link or invite code.');
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, AVATAR_COMPRESS_OPTIONS);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload profile photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Please enter your display name.');
      return;
    }
    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'user';
    if (cleanUsername.length < 2) {
      setError('Username must be at least 2 characters.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await onCompleteProfile({
        displayName: displayName.trim(),
        username: cleanUsername,
        about: about.trim() || 'Hey there! I am using jcode.',
        phone: profilePhone.trim(),
        avatarUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setLoading(false);
    }
  };

  const unverifiedEmailUser =
    currentUser &&
    currentUser.email &&
    !currentUser.emailVerified &&
    !currentUser.phoneNumber;

  const activeError = error || emailLinkError || googleBlockedNotice;

  return (
    <div className="min-h-dvh bg-[#eae6df] dark:bg-[#0b141a] flex flex-col">
      {/* Emerald top strip */}
      <div className="h-36 sm:h-44 bg-[#00a884] dark:bg-[#005c4b] w-full px-4 sm:px-6 py-4 sm:py-5 flex items-start justify-between">
        <div className="max-w-4xl mx-auto w-full flex items-center justify-between">
          <div className="flex items-center gap-3 text-white">
            <div className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="text-lg font-semibold font-display tracking-tight whitespace-nowrap block">
                jcode
              </span>
              <span className="text-[11px] text-white/80 block">Private Invite-Only Workspace</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleDark}
            aria-label="Toggle theme"
            className="min-h-[44px] min-w-[44px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors shrink-0"
          >
            {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Main Card */}
      <div className="flex-1 px-3 sm:px-4 -mt-16 sm:-mt-24 pb-8 sm:pb-10 flex items-start justify-center">
        <div className="max-w-3xl w-full bg-white dark:bg-[#202c33] rounded-2xl shadow-xl border border-neutral-200/80 dark:border-neutral-800 overflow-hidden">
          {unverifiedEmailUser ? (
            <div className="p-8 text-center max-w-md mx-auto">
              <div className="w-14 h-14 rounded-full bg-[#00a884]/15 text-[#00a884] flex items-center justify-center mx-auto mb-4">
                <Mail className="w-7 h-7" />
              </div>
              <h2 className="text-xl font-semibold font-display text-neutral-900 dark:text-[#e9edef] mb-2">
                Verify your email address
              </h2>
              <p className="text-sm text-neutral-600 dark:text-[#8696a0] mb-6">
                We sent a verification link to{' '}
                <span className="font-medium text-neutral-900 dark:text-white">{currentUser.email}</span>.
                Verify your account and continue.
              </p>
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    await currentUser.reload();
                    window.location.reload();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-white font-medium text-sm transition-colors"
                >
                  I Verified My Email — Continue
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await sendEmailVerification(currentUser);
                    setInfoNotice('Verification email resent.');
                  }}
                  className="w-full py-2.5 px-4 rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 text-sm font-medium hover:bg-neutral-50 dark:hover:bg-[#2a3942]"
                >
                  Resend Verification Email
                </button>
                <button
                  type="button"
                  onClick={() => auth.signOut()}
                  className="text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 mt-1"
                >
                  Sign out and use another account
                </button>
              </div>
            </div>
          ) : accessBlocked && currentUser ? (
            <div className="p-6 sm:p-10 max-w-lg mx-auto text-center space-y-5">
              <div className="w-16 h-16 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <div>
                <h1 className="text-2xl font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
                  Invite Required to Join
                </h1>
                <p className="text-sm text-neutral-600 dark:text-[#8696a0] mt-2 leading-relaxed">
                  This workspace is private and closed to public sign-ups. Signed in as{' '}
                  <span className="font-medium text-neutral-900 dark:text-white">
                    {currentUser.email || 'this account'}
                  </span>
                  , which does not have an active Gmail invite.
                </p>
              </div>

              <form onSubmit={handleApplyInviteSubmit} className="space-y-3 text-left bg-neutral-50 dark:bg-[#111b21] p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800">
                <label className="block text-xs font-medium text-neutral-700 dark:text-[#d1d7db]">
                  Have a Gmail invite link or code? Paste it below:
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={inviteInput}
                    onChange={(e) => {
                      setInviteInput(e.target.value);
                      setInviteInputError(null);
                    }}
                    placeholder="https://.../?invite=inv_..."
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#2a3942] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none focus:border-[#00a884]"
                  />
                  <button
                    type="submit"
                    disabled={inviteCheckLoading}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#00a884] hover:bg-[#008f72] disabled:opacity-60 text-white text-sm font-medium whitespace-nowrap"
                  >
                    {inviteCheckLoading ? 'Checking...' : 'Verify Invite'}
                  </button>
                </div>
                {(inviteInputError || inviteCheckFailed) && (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {inviteInputError ||
                      'That invite link is invalid, revoked, already used, or issued to a different Gmail address.'}
                  </p>
                )}
              </form>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => auth.signOut()}
                  className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-sm font-medium text-neutral-800 dark:text-[#e9edef] hover:bg-neutral-50 dark:hover:bg-[#2a3942]"
                >
                  Sign out &amp; switch Gmail
                </button>
              </div>
            </div>
          ) : needsProfileSetup && currentUser ? (
            <form onSubmit={handleProfileSubmit} className="p-6 sm:p-10">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00a884] mb-1">
                    <ShieldCheck className="w-4 h-4" />
                    Gmail invite verified ({currentUser.email})
                  </span>
                  <h1 className="text-2xl font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
                    Set up your profile
                  </h1>
                  <p className="text-sm text-neutral-600 dark:text-[#8696a0] mt-1">
                    Complete your profile to enter the private workspace.
                  </p>
                </div>
                <UserCheck className="w-7 h-7 text-[#00a884] shrink-0" />
              </div>

              <div className="flex flex-col sm:flex-row gap-8 items-center sm:items-start">
                <div className="flex flex-col items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="relative w-28 h-28 rounded-full bg-neutral-100 dark:bg-[#2a3942] border-2 border-dashed border-[#00a884]/60 flex items-center justify-center overflow-hidden group"
                  >
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="Profile preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <Camera className="w-8 h-8 text-[#00a884]" />
                    )}
                    <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-medium">
                      {uploadingAvatar ? 'Uploading...' : 'Change Photo'}
                    </div>
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleAvatarUpload}
                  />
                  <span className="text-xs text-neutral-500 dark:text-[#8696a0]">Tap to upload photo</span>
                </div>

                <div className="flex-1 w-full space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-[#8696a0] mb-1.5">
                      Display Name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Alex Rivera"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#2a3942] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none focus:border-[#00a884]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-[#8696a0] mb-1.5">
                        Username (for @mentions)
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={40}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="alex_rivera"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#2a3942] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none focus:border-[#00a884]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-[#8696a0] mb-1.5">
                        Phone Number (optional)
                      </label>
                      <input
                        type="tel"
                        maxLength={32}
                        value={profilePhone}
                        onChange={(e) => setProfilePhone(e.target.value)}
                        placeholder="+1 415 555 0100"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#2a3942] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none focus:border-[#00a884]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-[#8696a0] mb-1.5">
                      About Status
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={about}
                      onChange={(e) => setAbout(e.target.value)}
                      placeholder="Hey there! I am using jcode."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#2a3942] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none focus:border-[#00a884]"
                    />
                  </div>
                </div>
              </div>

              {error && (
                <div className="mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="mt-6 flex items-center justify-between pt-4 border-t border-neutral-200 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => auth.signOut()}
                  className="text-sm text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
                >
                  Switch account
                </button>
                <button
                  type="submit"
                  disabled={loading || uploadingAvatar}
                  className="px-6 py-2.5 rounded-xl bg-[#00a884] hover:bg-[#008f72] disabled:opacity-60 text-white font-medium text-sm transition-colors inline-flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {loading ? 'Joining workspace...' : 'Start Messaging'}
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12">
              {/* Left info panel */}
              <div className="md:col-span-5 p-6 sm:p-8 bg-neutral-50 dark:bg-[#111b21] border-b md:border-b-0 md:border-r border-neutral-200 dark:border-neutral-800 flex flex-col justify-between">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00a884] mb-2">
                    <Lock className="w-3.5 h-3.5" />
                    Secret · Invite-Only Access
                  </span>
                  <h1 className="text-2xl font-semibold font-display text-neutral-900 dark:text-[#e9edef] leading-tight">
                    Private messaging for invited members
                  </h1>
                  <p className="text-sm text-neutral-600 dark:text-[#8696a0] mt-3 leading-relaxed">
                    Public registration and Google sign-in for guests are disabled. Only invited users can join with a Gmail invite link.
                  </p>
                  <ul className="mt-6 space-y-3 text-sm text-neutral-700 dark:text-[#d1d7db]">
                    <li className="flex items-center gap-2.5">
                      <Mail className="w-4 h-4 text-[#00a884] shrink-0" />
                      <span>Join exclusively via personal Gmail link</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-[#00a884] shrink-0" />
                      <span>Admin approval &amp; 2FA PIN protection</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <MessageSquare className="w-4 h-4 text-[#00a884] shrink-0" />
                      <span>Real-time chats, media &amp; WebRTC calls</span>
                    </li>
                  </ul>
                </div>
                <div className="mt-8 pt-4 border-t border-neutral-200 dark:border-neutral-800 flex items-center gap-2 text-xs text-neutral-500 dark:text-[#8696a0]">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Enforced by Firebase Auth &amp; Firestore Rules</span>
                </div>
              </div>

              {/* Right sign-in panel */}
              <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-5">
                {pendingInviteCode && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Link2 className="w-4 h-4 text-[#00a884] mt-0.5 shrink-0" />
                      <div className="text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
                        <span className="font-semibold block">Gmail invite link ready</span>
                        Enter your invited Gmail address below to receive a one-time sign-in link.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setInviteInput('');
                        onClearInvite();
                      }}
                      className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
                    >
                      Clear
                    </button>
                  </div>
                )}

                {hasPendingEmailSignIn ? (
                  <form onSubmit={handleConfirmEmailLinkSubmit} className="space-y-3.5">
                    <div>
                      <h2 className="text-lg font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
                        Confirm Your Invited Gmail
                      </h2>
                      <p className="text-sm text-neutral-600 dark:text-[#8696a0] mt-1">
                        You opened a Gmail sign-in link on this browser. Enter your invited Gmail address to finish entering the workspace.
                      </p>
                    </div>
                    <input
                      type="email"
                      required
                      value={confirmSignInEmail}
                      onChange={(e) => {
                        setConfirmSignInEmail(e.target.value);
                        setError(null);
                      }}
                      placeholder="you@gmail.com"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#2a3942] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none focus:border-[#00a884]"
                    />
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="submit"
                        disabled={loading}
                        className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-[#00a884] hover:bg-[#008f72] disabled:opacity-60 text-white font-medium text-sm transition-colors inline-flex items-center justify-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {loading ? 'Verifying...' : 'Complete Gmail Sign-In'}
                      </button>
                      <button
                        type="button"
                        onClick={onCancelEmailLinkSignIn}
                        className="min-h-[44px] px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-[#d1d7db] hover:bg-neutral-50 dark:hover:bg-[#2a3942]"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleSendGuestEmailLink} className="space-y-3.5">
                    <div>
                      <h2 className="text-lg font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
                        {pendingInviteCode ? 'Verify Your Invited Gmail' : 'Join with Gmail Invite Link'}
                      </h2>
                      <p className="text-sm text-neutral-600 dark:text-[#8696a0] mt-1">
                        Google sign-in is disabled for guests. Enter your invited Gmail address to receive a one-time sign-in link in your inbox.
                      </p>
                    </div>
                    <div className="space-y-2.5">
                      <label htmlFor="guest-gmail-input" className="sr-only">
                        Gmail Address
                      </label>
                      <input
                        id="guest-gmail-input"
                        type="email"
                        required
                        value={guestEmail}
                        onChange={(e) => {
                          setGuestEmail(e.target.value);
                          setError(null);
                          onClearGoogleBlockedNotice();
                        }}
                        placeholder="you@gmail.com"
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#2a3942] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none focus:border-[#00a884]"
                      />

                      {isAdminEmailTyped ? (
                        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 space-y-2.5">
                          <div className="flex items-center gap-2 text-xs font-semibold text-[#008069] dark:text-[#25d366]">
                            <ShieldCheck className="w-4 h-4 shrink-0" />
                            <span>Admin account recognized</span>
                          </div>
                          <button
                            type="submit"
                            disabled={loading}
                            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#00a884] hover:bg-[#008f72] disabled:opacity-60 text-white font-medium text-sm transition-colors flex items-center justify-center gap-2.5 shadow-sm"
                          >
                            <svg className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24">
                              <path
                                fill="#4285F4"
                                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                              />
                              <path
                                fill="#34A853"
                                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                              />
                              <path
                                fill="#FBBC05"
                                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                              />
                              <path
                                fill="#EA4335"
                                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                              />
                            </svg>
                            {loading ? 'Signing in as Admin...' : 'Sign in with Google as Admin'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="submit"
                          disabled={sendingLink}
                          className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[#00a884] hover:bg-[#008f72] disabled:opacity-60 text-white font-medium text-sm transition-colors flex items-center justify-center gap-2 shadow-sm"
                        >
                          <Send className="w-4 h-4" />
                          {sendingLink ? 'Sending Gmail link...' : 'Send One-Time Gmail Link'}
                        </button>
                      )}
                    </div>
                  </form>
                )}

                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setShowInviteInput((s) => !s)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00a884] hover:underline min-h-[36px]"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {showInviteInput ? 'Hide invite link input' : 'Have a Gmail invite link or code?'}
                  </button>

                  {showInviteInput && (
                    <form onSubmit={handleApplyInviteSubmit} className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={inviteInput}
                        onChange={(e) => {
                          setInviteInput(e.target.value);
                          setInviteInputError(null);
                        }}
                        placeholder="Paste Gmail invite link or code"
                        className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-neutral-50 dark:bg-[#2a3942] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none focus:border-[#00a884]"
                      />
                      <button
                        type="submit"
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-neutral-900 dark:bg-[#2a3942] text-white text-xs font-medium hover:bg-neutral-800"
                      >
                        Apply Invite
                      </button>
                    </form>
                  )}
                  {inviteInputError && (
                    <p className="text-xs text-red-600 dark:text-red-400">{inviteInputError}</p>
                  )}
                </div>

                {infoNotice && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                    {infoNotice}
                  </div>
                )}
                {activeError && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                    {activeError}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
