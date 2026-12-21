import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Camera,
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  Globe,
  HardDrive,
  ImagePlus,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Palette,
  Send,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { AppInvite, Chat, ChatMessage, CloudFile, PrivacyScope, UserPrivate, UserPublic } from '../types/chat';
import { Avatar } from './Avatar';
import { CloudStorageView } from './CloudStorageView';
import {
  AVATAR_COMPRESS_OPTIONS,
  WALLPAPER_COMPRESS_OPTIONS,
  compressImageToDataUrl,
  isCustomWallpaperUrl,
} from '../lib/imageDataUrl';
import { SAMPLE_PROFILES } from '../lib/seedData';
import {
  buildGmailInviteComposeUrl,
  buildInviteLink,
  buildMailtoInviteUrl,
  isValidInviteEmail,
} from '../lib/inviteAccess';

interface SettingsViewProps {
  currentUser: UserPublic;
  userPrivate: UserPrivate | null;
  chats: Chat[];
  messagesByChat: Record<string, ChatMessage[]>;
  userDirectory: Record<string, UserPublic>;
  isAdmin: boolean;
  invites: AppInvite[];
  onCreateInvite: (gmail: string) => Promise<AppInvite>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onUpdateProfile: (patch: Partial<UserPublic>) => Promise<void>;
  onUpdatePrivate: (patch: Partial<UserPrivate>) => Promise<void>;
  onUnblockUser: (uid: string) => Promise<void>;
  onSendInviteViaGmail: (params: { recipientEmail: string; inviteUrl: string }) => Promise<void>;
  canSendDirectGmail?: boolean;
  cloudFiles: CloudFile[];
  maxUploadSizeMb: number;
  onAddCloudFile: (file: Omit<CloudFile, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  onDeleteCloudFile: (file: CloudFile) => Promise<void>;
  onSendFileToChat?: (file: CloudFile) => Promise<void>;
  canSendToChat?: boolean;
  onLogout: () => Promise<void>;
}

const WALLPAPERS = [
  { id: 'default', label: 'Classic Doodles' },
  { id: 'sage', label: 'Emerald Mist' },
  { id: 'ocean', label: 'Ocean Slate' },
  { id: 'sand', label: 'Warm Sand' },
  { id: 'solid', label: 'Minimal Solid' },
];

export function SettingsView({
  currentUser,
  userPrivate,
  chats,
  messagesByChat,
  userDirectory,
  isAdmin,
  invites,
  onCreateInvite,
  onRevokeInvite,
  onUpdateProfile,
  onUpdatePrivate,
  onUnblockUser,
  onSendInviteViaGmail,
  canSendDirectGmail = false,
  cloudFiles,
  maxUploadSizeMb,
  onAddCloudFile,
  onDeleteCloudFile,
  onSendFileToChat,
  canSendToChat = false,
  onLogout,
}: SettingsViewProps) {
  const [section, setSection] = useState<'main' | 'invites' | 'profile' | 'privacy' | 'chats' | 'notifications' | 'storage'>('main');
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [username, setUsername] = useState(currentUser.username);
  const [about, setAbout] = useState(currentUser.about || '');
  const [savedNotice, setSavedNotice] = useState(false);

  const [pinInput, setPinInput] = useState('');
  const [showPinSetup, setShowPinSetup] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [pendingGmailSend, setPendingGmailSend] = useState<{
    inviteId: string;
    recipientEmail: string;
    inviteUrl: string;
  } | null>(null);
  const [sendingGmail, setSendingGmail] = useState(false);
  const [gmailSendError, setGmailSendError] = useState<string | null>(null);
  const [sentInviteIds, setSentInviteIds] = useState<Record<string, boolean>>({});

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const wallpaperInputRef = useRef<HTMLInputElement>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [uploadingWallpaper, setUploadingWallpaper] = useState(false);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);

  const storageStats = useMemo(() => {
    let totalMessages = 0;
    let totalBytes = 0;
    let mediaCount = 0;
    Object.values(messagesByChat).forEach((list) => {
      totalMessages += list.length;
      list.forEach((m) => {
        if (m.fileSize) totalBytes += m.fileSize;
        if (m.mediaUrl) mediaCount += 1;
      });
    });
    return { totalMessages, totalBytes, mediaCount };
  }, [messagesByChat]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setAvatarError(null);
    setUploadingAvatar(true);
    try {
      const dataUrl = await compressImageToDataUrl(f, AVATAR_COMPRESS_OPTIONS);
      await onUpdateProfile({ avatarUrl: dataUrl });
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Could not update profile photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleWallpaperChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setWallpaperError(null);
    setUploadingWallpaper(true);
    try {
      const dataUrl = await compressImageToDataUrl(f, WALLPAPER_COMPRESS_OPTIONS);
      await onUpdatePrivate({ wallpaper: dataUrl });
    } catch (err) {
      setWallpaperError(err instanceof Error ? err.message : 'Could not set wallpaper photo.');
    } finally {
      setUploadingWallpaper(false);
    }
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      user: { uid: currentUser.uid, displayName: currentUser.displayName, username: currentUser.username },
      chats: chats.map((c) => ({
        id: c.id,
        title: c.title,
        type: c.type,
        messages: (messagesByChat[c.id] || []).map((m) => ({
          senderName: m.senderName,
          type: m.type,
          text: m.text,
          mediaUrl: m.mediaUrl,
          fileName: m.fileName,
        })),
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jcode_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(pinInput)) return;
    const encoder = new TextEncoder();
    const buf = await crypto.subtle.digest('SHA-256', encoder.encode(pinInput));
    const hash = Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    await onUpdatePrivate({ twoFactorEnabled: true, twoFactorPinHash: hash });
    setPinInput('');
    setShowPinSetup(false);
  };

  const requestDesktopNotifications = async (enable: boolean) => {
    if (enable && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
    await onUpdatePrivate({ desktopNotifications: enable });
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111b21] overflow-y-auto">
      <div className="px-4 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {section !== 'main' && (
            <button
              type="button"
              onClick={() => setSection('main')}
              aria-label="Back to settings"
              className="min-h-[40px] min-w-[40px] -ml-2 rounded-full hover:bg-neutral-100 dark:hover:bg-[#202c33] text-neutral-700 dark:text-[#e9edef] flex items-center justify-center"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <h1 className="text-xl font-bold font-display text-neutral-900 dark:text-[#e9edef] capitalize">
            {section === 'main' ? 'Settings' : section}
          </h1>
        </div>
      </div>

      {section === 'main' && (
        <div className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
          {/* Profile Summary Card */}
          <button
            type="button"
            onClick={() => setSection('profile')}
            className="w-full p-4 flex items-center gap-3.5 hover:bg-neutral-50 dark:hover:bg-[#202c33] text-left transition-colors"
          >
            <Avatar src={currentUser.avatarUrl} name={currentUser.displayName} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="text-base font-semibold text-neutral-900 dark:text-[#e9edef] truncate">
                {currentUser.displayName}
              </div>
              <div className="text-xs text-[#00a884] truncate">@{currentUser.username}</div>
              <div className="text-xs text-neutral-500 dark:text-[#8696a0] truncate mt-0.5">
                {currentUser.about || 'Hey there! I am using jcode.'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSection('invites')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-neutral-50 dark:hover:bg-[#202c33] text-left"
          >
            <Mail className="w-5 h-5 text-[#00a884] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-neutral-900 dark:text-[#e9edef]">
                {isAdmin ? 'Secret Access & Gmail Invites' : 'Gmail Invites'}
              </div>
              <div className="text-xs text-neutral-500 dark:text-[#8696a0]">
                Invite members via Gmail link · {invites.filter((i) => i.status === 'pending').length} pending
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSection('privacy')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-neutral-50 dark:hover:bg-[#202c33] text-left"
          >
            <Lock className="w-5 h-5 text-[#00a884]" />
            <div>
              <div className="text-sm font-medium text-neutral-900 dark:text-[#e9edef]">
                Privacy &amp; Two-Step Verification
              </div>
              <div className="text-xs text-neutral-500 dark:text-[#8696a0]">
                Last seen, profile photo, read receipts, blocked contacts, 2FA PIN
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSection('chats')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-neutral-50 dark:hover:bg-[#202c33] text-left"
          >
            <Palette className="w-5 h-5 text-[#00a884]" />
            <div>
              <div className="text-sm font-medium text-neutral-900 dark:text-[#e9edef]">
                Chats, Theme &amp; Wallpaper
              </div>
              <div className="text-xs text-neutral-500 dark:text-[#8696a0]">
                Light/Dark mode, custom chat wallpaper, chat backup export
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSection('notifications')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-neutral-50 dark:hover:bg-[#202c33] text-left"
          >
            <Bell className="w-5 h-5 text-[#00a884]" />
            <div>
              <div className="text-sm font-medium text-neutral-900 dark:text-[#e9edef]">
                Notifications &amp; Sounds
              </div>
              <div className="text-xs text-neutral-500 dark:text-[#8696a0]">
                Message tones, desktop alerts
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSection('storage')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-neutral-50 dark:hover:bg-[#202c33] text-left"
          >
            <HardDrive className="w-5 h-5 text-[#00a884]" />
            <div>
              <div className="text-sm font-medium text-neutral-900 dark:text-[#e9edef]">
                Cloud Storage &amp; Data
              </div>
              <div className="text-xs text-neutral-500 dark:text-[#8696a0]">
                Cloud vault ({cloudFiles.length} files), large uploads, language
              </div>
            </div>
          </button>

          <div className="p-4">
            <button
              type="button"
              onClick={onLogout}
              className="w-full py-2.5 px-4 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/50 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Log out
            </button>
          </div>
        </div>
      )}

      {section === 'invites' && (
        <div className="p-4 space-y-5 text-sm">
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
            Anyone outside cannot join this workspace. Enter a person&apos;s Gmail address below to create a single-use invite link restricted to that Gmail.
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setInviteError(null);
              if (!isValidInviteEmail(inviteEmail)) {
                setInviteError('Please enter a valid Gmail or email address.');
                return;
              }
              setCreatingInvite(true);
              try {
                await onCreateInvite(inviteEmail);
                setInviteEmail('');
              } catch (err) {
                setInviteError(err instanceof Error ? err.message : 'Could not create invite.');
              } finally {
                setCreatingInvite(false);
              }
            }}
            className="space-y-2.5"
          >
            <label className="block text-xs font-medium text-neutral-600 dark:text-[#8696a0]">
              Invite Gmail Address
            </label>
            <div className="flex gap-2">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => {
                  setInviteEmail(e.target.value);
                  setInviteError(null);
                }}
                placeholder="friend@gmail.com"
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#202c33] text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none focus:ring-2 focus:ring-[#00a884]/40"
              />
              <button
                type="submit"
                disabled={creatingInvite}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f72] disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                {creatingInvite ? 'Creating...' : 'Create Link'}
              </button>
            </div>
            {inviteError && <p className="text-xs text-red-600 dark:text-red-400">{inviteError}</p>}
          </form>

          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-[#8696a0]">
              Issued Gmail Invites ({invites.length})
            </h2>
            {invites.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-[#8696a0] py-4 text-center">
                No Gmail invites issued yet.
              </p>
            ) : (
              invites.map((inv) => {
                const inviteUrl = buildInviteLink(window.location.origin, inv.id);
                const gmailComposeUrl = buildGmailInviteComposeUrl({
                  recipientEmail: inv.invitedEmail,
                  inviteUrl,
                  inviterName: currentUser.displayName,
                });
                const isPending = inv.status === 'pending';

                return (
                  <div
                    key={inv.id}
                    className="p-3 rounded-xl bg-neutral-50 dark:bg-[#202c33] border border-neutral-200/80 dark:border-neutral-800 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-neutral-900 dark:text-[#e9edef] truncate">
                          {inv.invitedEmail}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-[#8696a0] font-mono truncate">
                          {inv.id}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded shrink-0 ${
                          inv.status === 'pending'
                            ? 'bg-emerald-500/15 text-[#008069] dark:text-[#25d366]'
                            : inv.status === 'accepted'
                            ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                            : 'bg-neutral-500/15 text-neutral-500'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>

                    {isPending && (
                      <div className="space-y-2">
                        {sentInviteIds[inv.id] && (
                          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#008069] dark:text-[#25d366]">
                            <Check className="w-3.5 h-3.5" />
                            <span>Sent via Gmail</span>
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          {canSendDirectGmail && (
                            <button
                              type="button"
                              onClick={() => {
                                setGmailSendError(null);
                                setPendingGmailSend({
                                  inviteId: inv.id,
                                  recipientEmail: inv.invitedEmail,
                                  inviteUrl,
                                });
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#008f72] text-white text-xs font-medium inline-flex items-center gap-1.5"
                            >
                              <Send className="w-3.5 h-3.5" />
                              {sentInviteIds[inv.id] ? 'Resend via Gmail' : 'Send via Gmail'}
                            </button>
                          )}
                          <a
                            href={gmailComposeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-[#e9edef] hover:bg-neutral-100 dark:hover:bg-[#2a3942] inline-flex items-center gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open Gmail
                          </a>
                          <a
                            href={buildMailtoInviteUrl({
                              recipientEmail: inv.invitedEmail,
                              inviteUrl,
                              inviterName: currentUser.displayName,
                            })}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-[#e9edef] hover:bg-neutral-100 dark:hover:bg-[#2a3942] inline-flex items-center gap-1.5"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            Mail App
                          </a>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(inviteUrl);
                            setCopiedInviteId(inv.id);
                            setTimeout(() => setCopiedInviteId(null), 2000);
                          }}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-[#e9edef] hover:bg-neutral-100 dark:hover:bg-[#2a3942] inline-flex items-center gap-1.5"
                        >
                          {copiedInviteId === inv.id ? (
                            <Check className="w-3.5 h-3.5 text-[#00a884]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedInviteId === inv.id ? 'Copied' : 'Copy Link'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRevokeInvite(inv.id)}
                          aria-label={`Revoke invite for ${inv.invitedEmail}`}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1 ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Revoke
                        </button>
                      </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {section === 'profile' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onUpdateProfile({
              displayName: displayName.trim() || currentUser.displayName,
              username: username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_') || currentUser.username,
              about: about.trim(),
            });
            setSavedNotice(true);
            setTimeout(() => setSavedNotice(false), 2000);
          }}
          className="p-4 space-y-4"
        >
          <div className="flex flex-col items-center gap-2">
            <div className="relative">
              <Avatar src={currentUser.avatarUrl} name={currentUser.displayName} size="xl" />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[#00a884] text-white flex items-center justify-center shadow disabled:opacity-60"
                aria-label="Update profile photo"
              >
                <Camera className="w-4 h-4" />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarChange}
              />
            </div>
            <span className="text-xs text-neutral-500">
              {uploadingAvatar ? 'Uploading photo...' : 'Tap camera to update profile photo'}
            </span>
            {avatarError && (
              <p className="text-xs text-red-600 dark:text-red-400 text-center">{avatarError}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-500 mb-1">Display Name</label>
            <input
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#202c33] text-sm text-neutral-900 dark:text-[#e9edef]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-500 mb-1">Username</label>
            <input
              type="text"
              required
              maxLength={40}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#202c33] text-sm text-neutral-900 dark:text-[#e9edef]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-500 mb-1">About</label>
            <input
              type="text"
              maxLength={200}
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#202c33] text-sm text-neutral-900 dark:text-[#e9edef]"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-white text-sm font-medium inline-flex items-center justify-center gap-2"
          >
            {savedNotice ? <Check className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
            {savedNotice ? 'Profile Saved' : 'Save Profile'}
          </button>
        </form>
      )}

      {section === 'privacy' && (
        <div className="p-4 space-y-5 text-sm">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-neutral-800 dark:text-[#e9edef]">Last seen</span>
              <select
                value={currentUser.privacyLastSeen || 'everyone'}
                onChange={(e) =>
                  onUpdateProfile({ privacyLastSeen: e.target.value as PrivacyScope })
                }
                className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-[#202c33] text-xs"
              >
                <option value="everyone">Everyone</option>
                <option value="contacts">My contacts</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-neutral-800 dark:text-[#e9edef]">Online status</span>
              <select
                value={currentUser.privacyOnline || 'everyone'}
                onChange={(e) =>
                  onUpdateProfile({
                    privacyOnline: e.target.value as 'everyone' | 'same_as_last_seen',
                  })
                }
                className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-[#202c33] text-xs"
              >
                <option value="everyone">Everyone</option>
                <option value="same_as_last_seen">Same as last seen</option>
              </select>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-neutral-800 dark:text-[#e9edef]">Profile photo</span>
              <select
                value={currentUser.privacyPhoto || 'everyone'}
                onChange={(e) =>
                  onUpdateProfile({ privacyPhoto: e.target.value as PrivacyScope })
                }
                className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-[#202c33] text-xs"
              >
                <option value="everyone">Everyone</option>
                <option value="contacts">My contacts</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>

            <label className="flex items-center justify-between cursor-pointer pt-1">
              <div>
                <div className="text-neutral-800 dark:text-[#e9edef]">Read receipts</div>
                <div className="text-xs text-neutral-500">Show blue checkmarks when you read messages</div>
              </div>
              <input
                type="checkbox"
                checked={currentUser.privacyReadReceipts !== false}
                onChange={(e) => onUpdateProfile({ privacyReadReceipts: e.target.checked })}
                className="w-4 h-4 accent-[#00a884]"
              />
            </label>
          </div>

          {/* Two-step verification */}
          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#00a884]" />
                <span className="font-medium text-neutral-900 dark:text-[#e9edef]">
                  Two-step verification
                </span>
              </div>
              {userPrivate?.twoFactorEnabled ? (
                <button
                  type="button"
                  onClick={() => onUpdatePrivate({ twoFactorEnabled: false, twoFactorPinHash: '' })}
                  className="text-xs text-red-500 hover:underline"
                >
                  Disable PIN
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowPinSetup((s) => !s)}
                  className="text-xs font-medium text-[#00a884] hover:underline"
                >
                  Enable 6-digit PIN
                </button>
              )}
            </div>
            {showPinSetup && (
              <form onSubmit={handleSavePin} className="flex items-center gap-2">
                <input
                  type="password"
                  required
                  maxLength={6}
                  pattern="\d{6}"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter 6-digit PIN"
                  className="flex-1 px-3 py-2 rounded-xl bg-neutral-100 dark:bg-[#202c33] text-xs font-mono tracking-widest"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#00a884] text-white text-xs font-medium"
                >
                  Save PIN
                </button>
              </form>
            )}
          </div>

          {/* Blocked contacts */}
          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
            <div className="flex items-center gap-2 font-medium text-neutral-900 dark:text-[#e9edef]">
              <Shield className="w-4 h-4 text-neutral-500" />
              Blocked contacts ({(userPrivate?.blockedUserIds || []).length})
            </div>
            {(userPrivate?.blockedUserIds || []).map((bId) => {
              const p = userDirectory[bId] || SAMPLE_PROFILES[bId];
              return (
                <div key={bId} className="flex items-center justify-between py-1 text-xs">
                  <span>{p?.displayName || bId}</span>
                  <button
                    type="button"
                    onClick={() => onUnblockUser(bId)}
                    className="text-[#00a884] hover:underline"
                  >
                    Unblock
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {section === 'chats' && (
        <div className="p-4 space-y-5 text-sm">
          <div>
            <label className="block text-xs font-medium text-neutral-500 mb-2">Theme</label>
            <div className="grid grid-cols-3 gap-2">
              {(['light', 'dark', 'system'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onUpdatePrivate({ theme: t })}
                  className={`py-2 px-3 rounded-xl text-xs font-medium capitalize border transition-colors ${
                    (userPrivate?.theme || 'light') === t
                      ? 'bg-[#00a884]/15 border-[#00a884] text-[#008069] dark:text-[#25d366]'
                      : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-medium text-neutral-500">Chat Wallpaper</label>

            {/* Custom Photo Wallpaper */}
            <div className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-[#202c33]/60 space-y-2.5">
              {isCustomWallpaperUrl(userPrivate?.wallpaper) ? (
                <div className="space-y-2">
                  <div
                    className="h-24 rounded-lg border border-black/10 bg-cover bg-center relative overflow-hidden"
                    style={{ backgroundImage: `url("${userPrivate?.wallpaper}")` }}
                  >
                    <div className="absolute inset-0 bg-white/30 dark:bg-black/40 flex items-center justify-center">
                      <span className="px-2.5 py-1 rounded-full bg-black/55 text-white text-[11px] font-medium">
                        Custom photo active
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingWallpaper}
                      onClick={() => wallpaperInputRef.current?.click()}
                      className="flex-1 py-2 px-3 rounded-lg bg-[#00a884] hover:bg-[#008f72] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      {uploadingWallpaper ? 'Saving...' : 'Change photo'}
                    </button>
                    <button
                      type="button"
                      disabled={uploadingWallpaper}
                      onClick={() => void onUpdatePrivate({ wallpaper: 'default' })}
                      className="py-2 px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploadingWallpaper}
                  onClick={() => wallpaperInputRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-lg border border-dashed border-[#00a884]/70 hover:bg-[#00a884]/10 text-[#008069] dark:text-[#25d366] text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <ImagePlus className="w-4 h-4" />
                  {uploadingWallpaper ? 'Applying photo...' : 'Choose photo from device'}
                </button>
              )}
              <input
                ref={wallpaperInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleWallpaperChange}
              />
              {wallpaperError && (
                <p className="text-xs text-red-600 dark:text-red-400">{wallpaperError}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {WALLPAPERS.map((wp) => (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => onUpdatePrivate({ wallpaper: wp.id })}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    (userPrivate?.wallpaper || 'default') === wp.id
                      ? 'border-[#00a884] ring-2 ring-[#00a884]/30'
                      : 'border-neutral-200 dark:border-neutral-700'
                  }`}
                >
                  <div className={`h-10 rounded-lg mb-1.5 border border-black/5 wa-wallpaper-${wp.id}`} />
                  <span className="text-xs font-medium text-neutral-800 dark:text-[#e9edef]">
                    {wp.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2 font-medium text-neutral-900 dark:text-[#e9edef]">
                <Database className="w-4 h-4 text-[#00a884]" />
                Chat Backup
              </div>
            </div>
            <p className="text-xs text-neutral-500 dark:text-[#8696a0] mb-3">
              Export all your conversations and message history as a portable JSON backup file.
            </p>
            <button
              type="button"
              onClick={handleExportBackup}
              className="w-full py-2.5 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-white text-xs font-medium inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Export Chat Backup (.json)
            </button>
          </div>
        </div>
      )}

      {section === 'notifications' && (
        <div className="p-4 space-y-4 text-sm">
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <div className="text-neutral-900 dark:text-[#e9edef] font-medium">Message notifications</div>
              <div className="text-xs text-neutral-500">Show unread indicators and banners</div>
            </div>
            <input
              type="checkbox"
              checked={userPrivate?.notificationsEnabled !== false}
              onChange={(e) => onUpdatePrivate({ notificationsEnabled: e.target.checked })}
              className="w-4 h-4 accent-[#00a884]"
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <div className="text-neutral-900 dark:text-[#e9edef] font-medium">Conversation sounds</div>
              <div className="text-xs text-neutral-500">Play subtle tones for sent &amp; incoming messages</div>
            </div>
            <input
              type="checkbox"
              checked={userPrivate?.soundEnabled !== false}
              onChange={(e) => onUpdatePrivate({ soundEnabled: e.target.checked })}
              className="w-4 h-4 accent-[#00a884]"
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <div className="text-neutral-900 dark:text-[#e9edef] font-medium">Desktop notifications</div>
              <div className="text-xs text-neutral-500">Receive browser notifications when tabbed away</div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(userPrivate?.desktopNotifications)}
              onChange={(e) => requestDesktopNotifications(e.target.checked)}
              className="w-4 h-4 accent-[#00a884]"
            />
          </label>
        </div>
      )}

      {section === 'storage' && (
        <div className="p-4 space-y-5 text-sm">
          <CloudStorageView
            files={cloudFiles}
            chatMediaBytes={storageStats.totalBytes}
            chatMediaCount={storageStats.mediaCount}
            chatCount={chats.length}
            totalMessages={storageStats.totalMessages}
            maxUploadSizeMb={maxUploadSizeMb}
            onAddCloudFile={onAddCloudFile}
            onDeleteCloudFile={onDeleteCloudFile}
            onSendFileToChat={onSendFileToChat}
            canSendToChat={canSendToChat}
          />

          <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <span className="flex items-center gap-2 text-neutral-800 dark:text-[#e9edef]">
              <Globe className="w-4 h-4 text-[#00a884]" />
              App Language
            </span>
            <select
              value={userPrivate?.language || 'en'}
              onChange={(e) => onUpdatePrivate({ language: e.target.value })}
              className="px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-[#202c33] text-xs"
            >
              <option value="en">English</option>
              <option value="es">Español</option>
              <option value="fr">Français</option>
              <option value="de">Deutsch</option>
              <option value="ar">العربية</option>
            </select>
          </div>
        </div>
      )}
      {pendingGmailSend && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-confirm-gmail-send-title"
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-4 animate-wa-pop">
            <div className="space-y-1.5">
              <h4
                id="settings-confirm-gmail-send-title"
                className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]"
              >
                Send invite link through Gmail?
              </h4>
              <p className="text-xs text-neutral-600 dark:text-[#aebac1] leading-relaxed">
                This will send an email from your Gmail account to{' '}
                <span className="font-semibold text-neutral-900 dark:text-white">
                  {pendingGmailSend.recipientEmail}
                </span>{' '}
                with their private invite link.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#111b21] border border-neutral-200/80 dark:border-neutral-800 space-y-1.5 text-[11px]">
              <div className="text-neutral-500 dark:text-[#8696a0]">
                <span className="font-semibold text-neutral-700 dark:text-[#d1d7db]">Subject:</span>{' '}
                Your Private Invite Link to jcode
              </div>
              <div className="font-mono break-all text-neutral-700 dark:text-[#d1d7db]">
                {pendingGmailSend.inviteUrl}
              </div>
            </div>
            {gmailSendError && (
              <p className="text-xs text-red-600 dark:text-red-400">{gmailSendError}</p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={sendingGmail}
                onClick={() => setPendingGmailSend(null)}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingGmail}
                onClick={async () => {
                  setSendingGmail(true);
                  setGmailSendError(null);
                  try {
                    await onSendInviteViaGmail({
                      recipientEmail: pendingGmailSend.recipientEmail,
                      inviteUrl: pendingGmailSend.inviteUrl,
                    });
                    setSentInviteIds((prev) => ({ ...prev, [pendingGmailSend.inviteId]: true }));
                    setPendingGmailSend(null);
                  } catch (err) {
                    setGmailSendError(
                      err instanceof Error ? err.message : 'Could not send invite email via Gmail.'
                    );
                  } finally {
                    setSendingGmail(false);
                  }
                }}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium bg-[#00a884] hover:bg-[#008f72] disabled:opacity-60 text-white inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingGmail ? 'Sending...' : 'Send via Gmail'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
