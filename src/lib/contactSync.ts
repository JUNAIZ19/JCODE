import { normalizeInviteEmail } from './inviteAccess';

export interface SyncUserSummary {
  uid: string;
  displayName: string;
  username: string;
  email?: string;
  avatarUrl?: string;
  about?: string;
}

export interface SyncContactSummary {
  id: string;
  contactUid?: string;
  displayName: string;
  username?: string;
  email?: string;
  avatarUrl?: string;
}

export interface SyncInviteSummary {
  id: string;
  invitedEmail: string;
  invitedBy: string;
  status: 'pending' | 'accepted' | 'revoked';
  acceptedBy?: string;
}

export interface SyncChatSummary {
  id: string;
  type: 'direct' | 'group' | 'announcement';
  participantIds: string[];
}

export interface ContactUpdateOp {
  contactId: string;
  targetUid: string;
  patch: {
    contactUid: string;
    username?: string;
    avatarUrl?: string;
    about?: string;
  };
}

export interface ContactCreateOp {
  contactId: string;
  targetUid: string;
  displayName: string;
  username: string;
  email: string;
  avatarUrl: string;
  about: string;
}

export function findWorkspaceUserByGmail(
  userDirectory: Record<string, SyncUserSummary>,
  email: string
): SyncUserSummary | null {
  const clean = normalizeInviteEmail(email);
  if (!clean) return null;
  for (const user of Object.values(userDirectory)) {
    if (user.email && normalizeInviteEmail(user.email) === clean) {
      return user;
    }
  }
  return null;
}

export function findAcceptedInviteUidByGmail(
  invites: ReadonlyArray<SyncInviteSummary>,
  email: string
): string | null {
  const clean = normalizeInviteEmail(email);
  if (!clean) return null;
  const found = invites.find(
    (inv) =>
      inv.status === 'accepted' &&
      Boolean(inv.acceptedBy) &&
      normalizeInviteEmail(inv.invitedEmail) === clean
  );
  return found?.acceptedBy || null;
}

export function buildConnectedContactId(targetUid: string): string {
  const clean = targetUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return `cnt_link_${clean}`;
}

export function findMatchingContactIdsToDelete(
  contacts: ReadonlyArray<SyncContactSummary>,
  targetUid?: string,
  email?: string
): string[] {
  const cleanEmail = email ? normalizeInviteEmail(email) : '';
  const ids = new Set<string>();
  for (const c of contacts) {
    if (targetUid && (c.id === targetUid || c.contactUid === targetUid)) {
      ids.add(c.id);
      continue;
    }
    if (cleanEmail && c.email && normalizeInviteEmail(c.email) === cleanEmail) {
      ids.add(c.id);
    }
  }
  return Array.from(ids);
}

export function computeContactSyncOperations(params: {
  currentUid: string;
  contacts: ReadonlyArray<SyncContactSummary>;
  userDirectory: Record<string, SyncUserSummary>;
  invites: ReadonlyArray<SyncInviteSummary>;
  chats: ReadonlyArray<SyncChatSummary>;
  deletedContactUids?: ReadonlyArray<string>;
}): { updates: ContactUpdateOp[]; creates: ContactCreateOp[] } {
  const { currentUid, contacts, userDirectory, invites, chats, deletedContactUids } = params;
  const deletedSet = new Set(deletedContactUids || []);
  const updates: ContactUpdateOp[] = [];
  const creates: ContactCreateOp[] = [];

  const linkedUids = new Set<string>();
  contacts.forEach((c) => {
    if (c.contactUid && c.contactUid !== c.id) {
      linkedUids.add(c.contactUid);
    }
  });

  // 1. Upgrade any Gmail contact whose invite was accepted or whose Gmail joined the workspace
  for (const contact of contacts) {
    if (!contact.email) continue;
    const cleanEmail = normalizeInviteEmail(contact.email);
    if (!cleanEmail) continue;

    const matchedUser = findWorkspaceUserByGmail(userDirectory, cleanEmail);
    const acceptedUid = findAcceptedInviteUidByGmail(invites, cleanEmail);
    const targetUid = matchedUser?.uid || acceptedUid;
    if (!targetUid || targetUid === currentUid) continue;

    if (contact.contactUid !== targetUid) {
      const resolvedUsername = matchedUser?.username || contact.username;
      const patch: ContactUpdateOp['patch'] = {
        contactUid: targetUid,
        avatarUrl: (matchedUser?.avatarUrl || contact.avatarUrl || '').slice(0, 500),
        about: (matchedUser?.about || 'Available').slice(0, 200),
      };
      if (resolvedUsername) {
        patch.username = resolvedUsername.slice(0, 40);
      }
      updates.push({
        contactId: contact.id,
        targetUid,
        patch,
      });
      linkedUids.add(targetUid);
    }
  }

  // 2. Collect connected workspace peers from accepted invites & direct chats with real users
  const candidatePeers = new Map<string, { email?: string }>();

  for (const inv of invites) {
    if (inv.status === 'accepted' && inv.acceptedBy && inv.invitedBy === currentUid) {
      if (inv.acceptedBy !== currentUid) {
        candidatePeers.set(inv.acceptedBy, {
          email: normalizeInviteEmail(inv.invitedEmail),
        });
      }
    }
  }

  for (const chat of chats) {
    if (chat.type !== 'direct' || !chat.participantIds.includes(currentUid)) continue;
    const peerUid = chat.participantIds.find((id) => id !== currentUid);
    if (!peerUid || !userDirectory[peerUid]) continue;
    if (!candidatePeers.has(peerUid)) {
      candidatePeers.set(peerUid, {
        email: userDirectory[peerUid].email
          ? normalizeInviteEmail(userDirectory[peerUid].email!)
          : undefined,
      });
    }
  }

  for (const [targetUid, meta] of candidatePeers.entries()) {
    if (linkedUids.has(targetUid) || deletedSet.has(targetUid)) continue;

    const peer = userDirectory[targetUid];
    const peerEmail = meta.email || (peer?.email ? normalizeInviteEmail(peer.email) : '');

    // Avoid duplicating if user already saved this Gmail manually
    const existingByEmail = peerEmail
      ? contacts.some((c) => c.email && normalizeInviteEmail(c.email) === peerEmail)
      : false;
    if (existingByEmail) continue;

    const fallbackName = peerEmail ? peerEmail.split('@')[0] : 'Workspace Member';
    const displayName = peer?.displayName || fallbackName;
    const username =
      peer?.username || displayName.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 32) || 'member';

    creates.push({
      contactId: buildConnectedContactId(targetUid),
      targetUid,
      displayName: displayName.slice(0, 80),
      username: username.slice(0, 40),
      email: peerEmail.slice(0, 200),
      avatarUrl: (peer?.avatarUrl || '').slice(0, 500),
      about: (peer?.about || 'Available').slice(0, 200),
    });
    linkedUids.add(targetUid);
  }

  return { updates, creates };
}
