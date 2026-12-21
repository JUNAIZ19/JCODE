import React, { useMemo, useState } from 'react';
import { Ban, Check, Copy, ExternalLink, Mail, MoreVertical, Plus, Search, Send, Trash2, UserPlus, Users, X } from 'lucide-react';
import { Contact, UserPrivate, UserPublic } from '../types/chat';
import { Avatar } from './Avatar';
import { SAMPLE_PROFILES } from '../lib/seedData';
import {
  buildGmailInviteComposeUrl,
  buildMailtoInviteUrl,
  isValidInviteEmail,
  normalizeInviteEmail,
} from '../lib/inviteAccess';
import { findWorkspaceUserByGmail } from '../lib/contactSync';
import { isUserOnline } from '../lib/presence';
import { buildWhatsAppChatUrl } from '../lib/whatsappBridge';

export interface AddContactResult {
  invitedEmail?: string;
  inviteUrl?: string;
  linkSent: boolean;
  connected?: boolean;
  connectedUid?: string;
  connectedName?: string;
  connectedAvatar?: string;
  message: string;
}

interface ContactsModalProps {
  mode: 'chat' | 'group';
  currentUser: UserPublic;
  userPrivate: UserPrivate | null;
  contacts: Contact[];
  userDirectory: Record<string, UserPublic>;
  onlineIds: Set<string>;
  unreadPeerUids?: Set<string>;
  onClose: () => void;
  onStartDirectChat: (targetUid: string, targetName: string, targetAvatar?: string) => Promise<string | null>;
  onAddContact: (data: { displayName: string; username: string; email: string; phone?: string }) => Promise<AddContactResult>;
  onSendInviteViaGmail: (params: { recipientEmail: string; inviteUrl: string }) => Promise<void>;
  canSendDirectGmail?: boolean;
  onDeleteContact: (target: {
    contactId?: string;
    targetUid?: string;
    email?: string;
    displayName: string;
  }) => Promise<void>;
  onCreateGroup: (title: string, description: string, memberIds: string[]) => Promise<void>;
  onUnblockUser: (targetUid: string) => Promise<void>;
}

export function ContactsModal({
  mode,
  currentUser,
  userPrivate,
  contacts,
  userDirectory,
  onlineIds,
  unreadPeerUids,
  onClose,
  onStartDirectChat,
  onAddContact,
  onSendInviteViaGmail,
  canSendDirectGmail = false,
  onDeleteContact,
  onCreateGroup,
  onUnblockUser,
}: ContactsModalProps) {
  const [tab, setTab] = useState<'contacts' | 'add' | 'blocked'>(
    mode === 'group' ? 'contacts' : 'contacts'
  );
  const [isGroupMode, setIsGroupMode] = useState(mode === 'group');
  const [search, setSearch] = useState('');

  // Add contact state
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [savingContact, setSavingContact] = useState(false);
  const [addContactError, setAddContactError] = useState<string | null>(null);
  const [addContactResult, setAddContactResult] = useState<AddContactResult | null>(null);
  const [pendingGmailSend, setPendingGmailSend] = useState<{
    recipientEmail: string;
    inviteUrl: string;
  } | null>(null);
  const [sendingGmail, setSendingGmail] = useState(false);
  const [gmailSendError, setGmailSendError] = useState<string | null>(null);
  const [gmailSentForEmail, setGmailSentForEmail] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Group creation state
  const [groupTitle, setGroupTitle] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [menuUid, setMenuUid] = useState<string | null>(null);
  const [confirmDeletePerson, setConfirmDeletePerson] = useState<{
    contactId?: string;
    uid: string;
    email?: string;
    name: string;
  } | null>(null);
  const [deletingContact, setDeletingContact] = useState(false);

  const blockedIds = userPrivate?.blockedUserIds || [];
  const deletedContactSet = useMemo(
    () => new Set(userPrivate?.deletedContactUids || []),
    [userPrivate?.deletedContactUids]
  );

  const matchedWorkspaceUser = useMemo(() => {
    const clean = normalizeInviteEmail(newEmail);
    if (!clean || !isValidInviteEmail(clean)) return null;
    const found = findWorkspaceUserByGmail(userDirectory, clean);
    if (!found || found.uid === currentUser.uid) return null;
    return found;
  }, [newEmail, userDirectory, currentUser.uid]);

  const allPeople = useMemo(() => {
    const map = new Map<
      string,
      {
        uid: string;
        contactId?: string;
        name: string;
        username: string;
        email?: string;
        phone?: string;
        avatarUrl?: string;
        about?: string;
        isConnected: boolean;
      }
    >();
    contacts.forEach((c) => {
      const uid = c.contactUid || c.id;
      if (uid === currentUser.uid) return;
      const dirUser = userDirectory[uid];
      map.set(uid, {
        uid,
        contactId: c.id,
        name: c.displayName,
        username: c.username || dirUser?.username || '',
        email: c.email || dirUser?.email,
        phone: c.phone,
        avatarUrl: c.avatarUrl || dirUser?.avatarUrl,
        about: c.about || dirUser?.about,
        isConnected: Boolean(dirUser),
      });
    });
    Object.values(userDirectory).forEach((u) => {
      if (u.uid === currentUser.uid || deletedContactSet.has(u.uid)) return;
      if (!map.has(u.uid)) {
        map.set(u.uid, {
          uid: u.uid,
          name: u.displayName,
          username: u.username,
          email: u.email,
          avatarUrl: u.avatarUrl,
          about: u.about,
          isConnected: true,
        });
      }
    });
    return Array.from(map.values()).filter((p) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q)
      );
    });
  }, [contacts, userDirectory, deletedContactSet, currentUser.uid, search]);

  const toggleSelect = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="max-w-lg w-full bg-white dark:bg-[#202c33] rounded-t-2xl sm:rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] sm:max-h-[85vh] pb-safe animate-wa-pop">
        <div className="px-4 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h3 className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
            {isGroupMode ? 'Create New Group' : 'Contacts & New Chat'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contacts modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-neutral-100 dark:hover:bg-[#2a3942]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-4 pt-3 pb-1 flex items-center gap-1.5 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsGroupMode(false);
              setTab('contacts');
            }}
            className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              !isGroupMode && tab === 'contacts'
                ? 'bg-[#00a884] text-white'
                : 'bg-neutral-100 dark:bg-[#2a3942] text-neutral-700 dark:text-[#e9edef]'
            }`}
          >
            Contacts ({allPeople.length})
          </button>
          <button
            type="button"
            onClick={() => setIsGroupMode(true)}
            className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
              isGroupMode
                ? 'bg-[#00a884] text-white'
                : 'bg-neutral-100 dark:bg-[#2a3942] text-neutral-700 dark:text-[#e9edef]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            New Group
          </button>
          <button
            type="button"
            onClick={() => {
              setIsGroupMode(false);
              setTab('add');
            }}
            className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
              !isGroupMode && tab === 'add'
                ? 'bg-[#00a884] text-white'
                : 'bg-neutral-100 dark:bg-[#2a3942] text-neutral-700 dark:text-[#e9edef]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Contact
          </button>
          <button
            type="button"
            onClick={() => {
              setIsGroupMode(false);
              setTab('blocked');
            }}
            className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
              !isGroupMode && tab === 'blocked'
                ? 'bg-[#00a884] text-white'
                : 'bg-neutral-100 dark:bg-[#2a3942] text-neutral-700 dark:text-[#e9edef]'
            }`}
          >
            Blocked ({blockedIds.length})
          </button>
        </div>

        {isGroupMode ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!groupTitle.trim() || selectedIds.length === 0) return;
              await onCreateGroup(groupTitle.trim(), groupDesc.trim(), selectedIds);
              onClose();
            }}
            className="flex-1 flex flex-col overflow-hidden p-4 space-y-3"
          >
            <input
              type="text"
              required
              maxLength={100}
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder="Group name"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef]"
            />
            <input
              type="text"
              maxLength={500}
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder="Group description (optional)"
              className="w-full px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-xs text-neutral-900 dark:text-[#e9edef]"
            />
            <div className="text-xs font-medium text-neutral-500">
              Select members ({selectedIds.length} selected):
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-xl">
              {allPeople.map((p) => {
                const picked = selectedIds.includes(p.uid);
                return (
                  <button
                    key={p.uid}
                    type="button"
                    onClick={() => toggleSelect(p.uid)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-[#2a3942]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={p.avatarUrl}
                        name={p.name}
                        size="sm"
                        isOnline={isUserOnline({ uid: p.uid, onlineIds, user: userDirectory[p.uid] })}
                      />
                      <div className="text-left min-w-0">
                        <div className="text-sm font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                          {p.name}
                        </div>
                        <div className="text-xs text-neutral-500 truncate">@{p.username}</div>
                      </div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                        picked
                          ? 'bg-[#00a884] border-[#00a884] text-white'
                          : 'border-neutral-300 dark:border-neutral-600'
                      }`}
                    >
                      {picked && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="submit"
              disabled={!groupTitle.trim() || selectedIds.length === 0}
              className="w-full py-2.5 rounded-xl bg-[#00a884] hover:bg-[#008f72] disabled:opacity-50 text-white text-sm font-medium"
            >
              Create Group
            </button>
          </form>
        ) : tab === 'add' ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setAddContactError(null);
              setAddContactResult(null);
              const resolvedName = newName.trim() || matchedWorkspaceUser?.displayName || '';
              if (!resolvedName) return;
              const cleanEmail = normalizeInviteEmail(newEmail);
              if (cleanEmail && !isValidInviteEmail(cleanEmail)) {
                setAddContactError('Please enter a valid Gmail address.');
                return;
              }
              setSavingContact(true);
              try {
                const res = await onAddContact({
                  displayName: resolvedName,
                  username:
                    newUsername.trim().replace(/^@/, '') ||
                    matchedWorkspaceUser?.username ||
                    resolvedName.toLowerCase().replace(/\s+/g, '_'),
                  email: cleanEmail,
                  phone: newPhone.trim(),
                });
                setNewName('');
                setNewUsername('');
                setNewEmail('');
                setNewPhone('');
                setGmailSendError(null);
                setGmailSentForEmail(null);
                if (cleanEmail) {
                  setAddContactResult(res);
                  if (canSendDirectGmail && res.inviteUrl && res.invitedEmail) {
                    setPendingGmailSend({
                      recipientEmail: res.invitedEmail,
                      inviteUrl: res.inviteUrl,
                    });
                  }
                } else {
                  setTab('contacts');
                }
              } catch (err) {
                setAddContactError(
                  err instanceof Error ? err.message : 'Could not save contact or send link.'
                );
              } finally {
                setSavingContact(false);
              }
            }}
            className="p-4 space-y-3 overflow-y-auto"
          >
            <input
              type="text"
              required={!matchedWorkspaceUser}
              maxLength={80}
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setAddContactResult(null);
              }}
              placeholder={
                matchedWorkspaceUser
                  ? `Contact Name (defaults to ${matchedWorkspaceUser.displayName})`
                  : 'Contact Name'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef]"
            />
            <input
              type="text"
              maxLength={40}
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="Username (e.g. alex_r)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef]"
            />
            <div className="space-y-1.5">
              <input
                type="email"
                maxLength={200}
                value={newEmail}
                onChange={(e) => {
                  setNewEmail(e.target.value);
                  setAddContactError(null);
                  setAddContactResult(null);
                }}
                placeholder="Gmail (friend@gmail.com)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef]"
              />
              <input
                type="tel"
                maxLength={32}
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="Contact number (optional)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef]"
              />
              {matchedWorkspaceUser ? (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300 px-1 font-medium">
                  Found workspace user {matchedWorkspaceUser.displayName} — saving connects both Gmails as contacts right away.
                </p>
              ) : (
                <p className="text-[11px] text-neutral-500 dark:text-[#8696a0] px-1">
                  Enter an existing member’s Gmail to connect immediately, or a new Gmail to create an invite link.
                </p>
              )}
            </div>
            {addContactError && (
              <p className="text-xs text-red-600 dark:text-red-400">{addContactError}</p>
            )}
            <button
              type="submit"
              disabled={savingContact}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#00a884] hover:bg-[#008f72] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {savingContact
                ? 'Connecting...'
                : matchedWorkspaceUser
                ? 'Connect Gmail Contact'
                : 'Save Contact'}
            </button>

            {addContactResult && (
              <div
                className={`p-3.5 rounded-xl border space-y-2.5 text-xs ${
                  addContactResult.linkSent
                    ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                    : 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200'
                }`}
              >
                <div className="flex items-start gap-2 leading-relaxed">
                  {addContactResult.connected ? (
                    <Check className="w-4 h-4 mt-0.5 shrink-0" />
                  ) : (
                    <Mail className="w-4 h-4 mt-0.5 shrink-0" />
                  )}
                  <span>{addContactResult.message}</span>
                </div>
                {addContactResult.connected && addContactResult.connectedUid && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await onStartDirectChat(
                          addContactResult.connectedUid!,
                          addContactResult.connectedName || 'Contact',
                          addContactResult.connectedAvatar
                        );
                        onClose();
                      }}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#008f72] text-white font-medium inline-flex items-center gap-1.5"
                    >
                      Message Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('contacts')}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#202c33] text-neutral-800 dark:text-[#e9edef] font-medium"
                    >
                      View Contacts
                    </button>
                  </div>
                )}
                {addContactResult.inviteUrl && (
                  <div className="px-2.5 py-2 rounded-lg bg-white/80 dark:bg-[#111b21]/80 border border-emerald-200/70 dark:border-emerald-900/60 font-mono text-[11px] break-all select-all text-neutral-800 dark:text-[#e9edef]">
                    {addContactResult.inviteUrl}
                  </div>
                )}
                {addContactResult.inviteUrl && addContactResult.invitedEmail && (
                  <div className="space-y-2.5">
                    {gmailSentForEmail === addContactResult.invitedEmail && (
                      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-600/15 text-emerald-900 dark:text-emerald-100 font-medium">
                        <Check className="w-4 h-4 shrink-0 text-[#00a884]" />
                        <span>Invite link sent through Gmail to {addContactResult.invitedEmail}.</span>
                      </div>
                    )}
                    {gmailSendError && (
                      <p className="text-xs text-red-600 dark:text-red-400">{gmailSendError}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      {canSendDirectGmail && gmailSentForEmail !== addContactResult.invitedEmail && (
                        <button
                          type="button"
                          onClick={() => {
                            setGmailSendError(null);
                            setPendingGmailSend({
                              recipientEmail: addContactResult.invitedEmail!,
                              inviteUrl: addContactResult.inviteUrl!,
                            });
                          }}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#008f72] text-white font-medium inline-flex items-center gap-1.5"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Send via Gmail
                        </button>
                      )}
                      <a
                        href={buildGmailInviteComposeUrl({
                          recipientEmail: addContactResult.invitedEmail,
                          inviteUrl: addContactResult.inviteUrl,
                          inviterName: currentUser.displayName,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#202c33] text-neutral-800 dark:text-[#e9edef] font-medium inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Gmail
                      </a>
                      <a
                        href={buildMailtoInviteUrl({
                          recipientEmail: addContactResult.invitedEmail,
                          inviteUrl: addContactResult.inviteUrl,
                          inviterName: currentUser.displayName,
                        })}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#202c33] text-neutral-800 dark:text-[#e9edef] font-medium inline-flex items-center gap-1.5"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Mail App
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(addContactResult.inviteUrl!);
                          setCopiedInvite(true);
                          setTimeout(() => setCopiedInvite(false), 2000);
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#202c33] text-neutral-800 dark:text-[#e9edef] font-medium inline-flex items-center gap-1.5"
                      >
                        {copiedInvite ? (
                          <Check className="w-3.5 h-3.5 text-[#00a884]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedInvite ? 'Copied Link' : 'Copy Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('contacts')}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg text-neutral-700 dark:text-[#d1d7db] hover:underline ml-auto font-medium"
                      >
                        View Contacts
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </form>
        ) : tab === 'blocked' ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {blockedIds.length === 0 ? (
              <p className="text-sm text-neutral-500 text-center py-8">No blocked contacts.</p>
            ) : (
              blockedIds.map((bUid) => {
                const p = userDirectory[bUid] || SAMPLE_PROFILES[bUid];
                return (
                  <div
                    key={bUid}
                    className="flex items-center justify-between p-3 rounded-xl bg-neutral-50 dark:bg-[#2a3942]"
                  >
                    <div className="flex items-center gap-3">
                      <Ban className="w-4 h-4 text-red-500" />
                      <span className="text-sm font-medium text-neutral-900 dark:text-[#e9edef]">
                        {p?.displayName || bUid}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUnblockUser(bUid)}
                      className="px-3 py-1 rounded-lg bg-[#00a884] text-white text-xs font-medium"
                    >
                      Unblock
                    </button>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search contacts or registered users..."
                className="w-full pl-10 pr-3 py-2 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none"
              />
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
              {allPeople.length === 0 ? (
                <p className="text-sm text-neutral-500 dark:text-[#8696a0] text-center py-8">
                  No contacts found.
                </p>
              ) : (
                allPeople.map((p) => (
                  <div
                    key={p.uid}
                    className="relative py-2 px-2 flex items-center gap-2 hover:bg-neutral-50 dark:hover:bg-[#2a3942] rounded-xl transition-colors"
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        await onStartDirectChat(p.uid, p.name, p.avatarUrl);
                        onClose();
                      }}
                      className="flex-1 min-w-0 py-1 flex items-center gap-3 text-left"
                    >
                      <Avatar
                        src={p.avatarUrl}
                        name={p.name}
                        size="md"
                        isOnline={isUserOnline({ uid: p.uid, onlineIds, user: userDirectory[p.uid] })}
                        hasUnread={Boolean(unreadPeerUids?.has(p.uid))}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                            {p.name}
                          </span>
                          {p.isConnected ? (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 shrink-0">
                              Connected
                            </span>
                          ) : p.email ? (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 shrink-0">
                              Pending Gmail
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-neutral-500 dark:text-[#8696a0] truncate">
                          {p.username ? `@${p.username} · ` : ''}
                          {p.phone ? `${p.phone} · ` : ''}
                          {p.email ? `${p.email} · ` : ''}
                          {p.about || 'Hey there! I am using jcode.'}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMenuUid(menuUid === p.uid ? null : p.uid)}
                      aria-label={`Contact options for ${p.name}`}
                      title="Contact options"
                      className="min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-[#374248] shrink-0"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {menuUid === p.uid && (
                      <div className="absolute right-3 top-12 z-30 w-44 bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg py-1 text-xs text-neutral-800 dark:text-[#e9edef] animate-wa-pop">
                        <button
                          type="button"
                          onClick={async () => {
                            setMenuUid(null);
                            await onStartDirectChat(p.uid, p.name, p.avatarUrl);
                            onClose();
                          }}
                          className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229]"
                        >
                          Message {p.name}
                        </button>
                        {buildWhatsAppChatUrl(p.phone) && (
                          <a
                            href={buildWhatsAppChatUrl(p.phone) || undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setMenuUid(null)}
                            className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#182229] text-[#008069] dark:text-[#25d366] flex items-center gap-2"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open in WhatsApp
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setMenuUid(null);
                            setConfirmDeletePerson({
                              contactId: p.contactId,
                              uid: p.uid,
                              email: p.email,
                              name: p.name,
                            });
                          }}
                          className="w-full px-3.5 py-2 text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2 border-t border-neutral-100 dark:border-neutral-700/70 mt-1 pt-2"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete contact
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {confirmDeletePerson && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-contact-title"
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-4 animate-wa-pop">
            <div className="space-y-1.5">
              <h4
                id="delete-modal-contact-title"
                className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]"
              >
                Delete contact?
              </h4>
              <p className="text-xs text-neutral-600 dark:text-[#aebac1] leading-relaxed">
                Remove <span className="font-semibold">{confirmDeletePerson.name}</span> from your contacts?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingContact}
                onClick={() => setConfirmDeletePerson(null)}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingContact}
                onClick={async () => {
                  setDeletingContact(true);
                  try {
                    await onDeleteContact({
                      contactId: confirmDeletePerson.contactId,
                      targetUid: confirmDeletePerson.uid,
                      email: confirmDeletePerson.email,
                      displayName: confirmDeletePerson.name,
                    });
                    setConfirmDeletePerson(null);
                  } finally {
                    setDeletingContact(false);
                  }
                }}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingContact ? 'Deleting...' : 'Delete contact'}
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingGmailSend && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-gmail-send-title"
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-4 animate-wa-pop">
            <div className="space-y-1.5">
              <h4
                id="confirm-gmail-send-title"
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
                    await onSendInviteViaGmail(pendingGmailSend);
                    setGmailSentForEmail(pendingGmailSend.recipientEmail);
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
