import {
  AdminConfig,
  AdminRole,
  AppInvite,
  CallRecord,
  Channel,
  Chat,
  Contact,
  Report,
  ReportCategory,
  ReportPriority,
  UserPublic,
} from '../types/chat';
import { ADMIN_EMAIL, normalizeInviteEmail } from './inviteAccess';

export type AdminEmailStatus =
  | 'admin'
  | 'active'
  | 'suspended'
  | 'banned'
  | 'invite_pending'
  | 'invite_accepted'
  | 'invite_revoked'
  | 'contact_only';

export type EffectiveUserStatus = 'active' | 'suspended' | 'banned';

export interface AdminEmailDirectoryEntry {
  email: string;
  name: string;
  phone?: string;
  uid?: string;
  status: AdminEmailStatus;
  sources: Array<'user' | 'contact' | 'invite'>;
}

export const DEFAULT_ADMIN_CONFIG: AdminConfig = {
  maxUploadSizeMb: 250,
  allowedFileExtensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'mp3', 'wav', 'pdf', 'doc', 'docx', 'txt', 'zip'],
  maxForwardLimit: 5,
  maxIdenticalMsgsPerMin: 50,
  maxGroupsPerHour: 10,
  maxDailyInvitesPerUser: 20,
  autoFlagSpam: true,
  blockedDomains: [],
  blockedKeywords: [],
  featureVideoCalls: true,
  featureStatuses: true,
  featureVoiceNotes: true,
  featurePayments: false,
  featureChannels: true,
  minVersionIos: '1.0.0',
  minVersionAndroid: '1.0.0',
};

export const ADMIN_ROLE_META: Record<
  AdminRole,
  { label: string; description: string; badgeClass: string }
> = {
  super_admin: {
    label: 'Super Admin',
    description: 'Full access to users, groups, safety rules, configuration, broadcasts, and RBAC.',
    badgeClass: 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]',
  },
  moderator: {
    label: 'Trust & Safety',
    description: 'Can review reports, suspend/ban users, freeze groups, and manage blocked terms.',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  support: {
    label: 'Support Agent',
    description: 'Can inspect user profiles, force logouts, manage invites, and message members.',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  analyst: {
    label: 'Read-Only Analyst',
    description: 'View-only access to overview metrics, directories, and immutable audit logs.',
    badgeClass: 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300',
  },
};

export type AdminPermissionAction =
  | 'suspend_user'
  | 'ban_user'
  | 'force_logout'
  | 'verify_user'
  | 'moderate_group'
  | 'dissolve_group'
  | 'moderate_reports'
  | 'edit_config'
  | 'send_broadcast'
  | 'manage_rbac'
  | 'manage_invites';

const ROLE_PERMISSIONS: Record<AdminRole, ReadonlySet<AdminPermissionAction>> = {
  super_admin: new Set([
    'suspend_user',
    'ban_user',
    'force_logout',
    'verify_user',
    'moderate_group',
    'dissolve_group',
    'moderate_reports',
    'edit_config',
    'send_broadcast',
    'manage_rbac',
    'manage_invites',
  ]),
  moderator: new Set([
    'suspend_user',
    'ban_user',
    'moderate_group',
    'dissolve_group',
    'moderate_reports',
  ]),
  support: new Set(['force_logout', 'verify_user', 'manage_invites']),
  analyst: new Set([]),
};

export function getEffectiveAdminRole(
  user: Pick<UserPublic, 'email' | 'adminRole'> | null | undefined,
  isPrimaryAdmin = false
): AdminRole {
  if (isPrimaryAdmin || normalizeInviteEmail(user?.email || '') === ADMIN_EMAIL) {
    return 'super_admin';
  }
  return user?.adminRole || 'analyst';
}

export function canPerformAdminAction(role: AdminRole, action: AdminPermissionAction): boolean {
  return ROLE_PERMISSIONS[role]?.has(action) ?? false;
}

function getTimestampMs(ts: unknown): number | null {
  if (!ts) return null;
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'object' && ts !== null) {
    const maybe = ts as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof maybe.toMillis === 'function') {
      const val = maybe.toMillis();
      return Number.isFinite(val) ? val : null;
    }
    if (typeof maybe.toDate === 'function') {
      const val = maybe.toDate().getTime();
      return Number.isFinite(val) ? val : null;
    }
    if (typeof maybe.seconds === 'number') {
      return maybe.seconds * 1000;
    }
  }
  return null;
}

export function getUserEffectiveStatus(
  user: Pick<UserPublic, 'isSuspended' | 'suspendedUntil' | 'isBanned'>,
  nowMs: number = Date.now()
): EffectiveUserStatus {
  if (user.isBanned) return 'banned';
  if (user.isSuspended) {
    const untilMs = getTimestampMs(user.suspendedUntil);
    if (untilMs !== null && untilMs <= nowMs) {
      return 'active';
    }
    return 'suspended';
  }
  return 'active';
}

export function isUserLockedOut(
  user: Pick<UserPublic, 'isSuspended' | 'suspendedUntil' | 'isBanned'> | null | undefined,
  isAdminUser: boolean,
  nowMs: number = Date.now()
): boolean {
  if (!user || isAdminUser) return false;
  return getUserEffectiveStatus(user, nowMs) !== 'active';
}

export function canSuspendTargetUser(params: {
  targetUser: Pick<UserPublic, 'uid' | 'email'>;
  adminUid: string;
}): boolean {
  const { targetUser, adminUid } = params;
  if (!targetUser.uid || targetUser.uid === adminUid) return false;
  if (normalizeInviteEmail(targetUser.email || '') === ADMIN_EMAIL) return false;
  return true;
}

export function filterAdminUsers(params: {
  users: UserPublic[];
  query: string;
  statusFilter: 'all' | 'active' | 'suspended' | 'banned' | 'verified';
  nowMs?: number;
}): UserPublic[] {
  const { users, statusFilter, nowMs = Date.now() } = params;
  const q = params.query.trim().toLowerCase();

  return [...users]
    .filter((u) => {
      const eff = getUserEffectiveStatus(u, nowMs);
      if (statusFilter === 'suspended' && eff !== 'suspended') return false;
      if (statusFilter === 'banned' && eff !== 'banned') return false;
      if (statusFilter === 'active' && eff !== 'active') return false;
      if (statusFilter === 'verified' && !u.isVerified) return false;
      if (!q) return true;
      return (
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.uid || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const rank: Record<EffectiveUserStatus, number> = { banned: 2, suspended: 1, active: 0 };
      const diff = rank[getUserEffectiveStatus(b, nowMs)] - rank[getUserEffectiveStatus(a, nowMs)];
      if (diff !== 0) return diff;
      return (a.displayName || '').localeCompare(b.displayName || '');
    });
}

export function filterAdminContacts(params: {
  contacts: Contact[];
  query: string;
}): Contact[] {
  const q = params.query.trim().toLowerCase();
  return [...params.contacts]
    .filter((c) => {
      if (!q) return true;
      return (
        (c.displayName || '').toLowerCase().includes(q) ||
        (c.username || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
}

export function buildAdminEmailDirectory(params: {
  users: UserPublic[];
  contacts: Contact[];
  invites: AppInvite[];
  query: string;
}): AdminEmailDirectoryEntry[] {
  const map = new Map<string, AdminEmailDirectoryEntry>();

  const upsert = (
    rawEmail: string | undefined,
    patch: Partial<AdminEmailDirectoryEntry> & { source: 'user' | 'contact' | 'invite' }
  ) => {
    const email = normalizeInviteEmail(rawEmail || '');
    if (!email || !email.includes('@')) return;

    const existing = map.get(email);
    if (!existing) {
      map.set(email, {
        email,
        name: patch.name || email.split('@')[0],
        phone: patch.phone,
        uid: patch.uid,
        status: patch.status || 'contact_only',
        sources: [patch.source],
      });
      return;
    }

    if (!existing.sources.includes(patch.source)) {
      existing.sources.push(patch.source);
    }
    if (!existing.phone && patch.phone) existing.phone = patch.phone;
    if (!existing.uid && patch.uid) existing.uid = patch.uid;
    if (patch.name && (existing.name === email.split('@')[0] || patch.source === 'user')) {
      existing.name = patch.name;
    }
    if (patch.status) {
      const priority: Record<AdminEmailStatus, number> = {
        admin: 7,
        banned: 6,
        suspended: 5,
        active: 4,
        invite_pending: 3,
        invite_accepted: 2,
        invite_revoked: 1,
        contact_only: 0,
      };
      if (priority[patch.status] > priority[existing.status]) {
        existing.status = patch.status;
      }
    }
  };

  for (const u of params.users) {
    const isAdmin = normalizeInviteEmail(u.email || '') === ADMIN_EMAIL;
    const eff = getUserEffectiveStatus(u);
    upsert(u.email, {
      name: u.displayName,
      uid: u.uid,
      status: isAdmin ? 'admin' : eff === 'banned' ? 'banned' : eff === 'suspended' ? 'suspended' : 'active',
      source: 'user',
    });
  }

  for (const c of params.contacts) {
    upsert(c.email, {
      name: c.displayName,
      phone: c.phone,
      uid: c.contactUid,
      status: 'contact_only',
      source: 'contact',
    });
  }

  for (const inv of params.invites) {
    const status: AdminEmailStatus =
      inv.status === 'pending'
        ? 'invite_pending'
        : inv.status === 'accepted'
        ? 'invite_accepted'
        : 'invite_revoked';
    upsert(inv.invitedEmail, {
      name: inv.invitedEmail.split('@')[0],
      status,
      source: 'invite',
    });
  }

  const q = params.query.trim().toLowerCase();
  return Array.from(map.values())
    .filter((entry) => {
      if (!q) return true;
      return (
        entry.email.toLowerCase().includes(q) ||
        entry.name.toLowerCase().includes(q) ||
        (entry.phone || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => a.email.localeCompare(b.email));
}

export interface AdminOverviewMetrics {
  totalUsers: number;
  dauCount: number;
  mauCount: number;
  onlineCount: number;
  verifiedUsers: number;
  suspendedUsers: number;
  bannedUsers: number;
  activeCalls: number;
  callsLast24h: number;
  totalGroups: number;
  frozenGroups: number;
  totalDirectChats: number;
  totalChannels: number;
  openReports: number;
  pendingInvites: number;
  totalContacts: number;
}

export function computeAdminOverviewMetrics(params: {
  users: UserPublic[];
  onlineIds: Set<string>;
  chats: Chat[];
  calls: CallRecord[];
  channels: Channel[];
  reports: Report[];
  invites: AppInvite[];
  contacts: Contact[];
  nowMs?: number;
}): AdminOverviewMetrics {
  const nowMs = params.nowMs ?? Date.now();
  const dayAgo = nowMs - 24 * 60 * 60 * 1000;
  const monthAgo = nowMs - 30 * 24 * 60 * 60 * 1000;

  let dauCount = 0;
  let mauCount = 0;
  let verifiedUsers = 0;
  let suspendedUsers = 0;
  let bannedUsers = 0;

  for (const u of params.users) {
    const eff = getUserEffectiveStatus(u, nowMs);
    if (eff === 'suspended') suspendedUsers += 1;
    if (eff === 'banned') bannedUsers += 1;
    if (u.isVerified) verifiedUsers += 1;

    const lastMs = getTimestampMs(u.lastSeen) ?? getTimestampMs(u.updatedAt) ?? getTimestampMs(u.createdAt);
    const isOnlineNow = params.onlineIds.has(u.uid) || Boolean(u.isOnline);
    if (isOnlineNow || (lastMs !== null && lastMs >= dayAgo)) dauCount += 1;
    if (isOnlineNow || (lastMs !== null && lastMs >= monthAgo)) mauCount += 1;
  }

  let activeCalls = 0;
  let callsLast24h = 0;
  for (const c of params.calls) {
    if (c.status === 'ringing' || c.status === 'active') activeCalls += 1;
    const ms = getTimestampMs(c.createdAt);
    if (ms !== null && ms >= dayAgo) callsLast24h += 1;
  }

  let totalGroups = 0;
  let frozenGroups = 0;
  let totalDirectChats = 0;
  for (const ch of params.chats) {
    if (ch.type === 'group' || ch.type === 'announcement') {
      totalGroups += 1;
      if (ch.isFrozen) frozenGroups += 1;
    } else {
      totalDirectChats += 1;
    }
  }

  const openReports = params.reports.filter((r) => !r.status || r.status === 'open').length;
  const pendingInvites = params.invites.filter((i) => i.status === 'pending').length;

  return {
    totalUsers: params.users.length,
    dauCount,
    mauCount,
    onlineCount: params.onlineIds.size,
    verifiedUsers,
    suspendedUsers,
    bannedUsers,
    activeCalls,
    callsLast24h,
    totalGroups,
    frozenGroups,
    totalDirectChats,
    totalChannels: params.channels.length,
    openReports,
    pendingInvites,
    totalContacts: params.contacts.length,
  };
}

export interface GrowthSeriesPoint {
  date: string;
  label: string;
  users: number;
  calls: number;
  chats: number;
}

export function build30DayGrowthSeries(params: {
  users: UserPublic[];
  calls: CallRecord[];
  chats: Chat[];
  days?: number;
  nowMs?: number;
}): GrowthSeriesPoint[] {
  const days = params.days ?? 30;
  const nowMs = params.nowMs ?? Date.now();
  const buckets = new Map<string, GrowthSeriesPoint>();

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(nowMs - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    buckets.set(key, { date: key, label, users: 0, calls: 0, chats: 0 });
  }

  for (const u of params.users) {
    const ms = getTimestampMs(u.createdAt);
    if (ms === null) continue;
    const key = new Date(ms).toISOString().slice(0, 10);
    const point = buckets.get(key);
    if (point) point.users += 1;
  }

  for (const c of params.calls) {
    const ms = getTimestampMs(c.createdAt);
    if (ms === null) continue;
    const key = new Date(ms).toISOString().slice(0, 10);
    const point = buckets.get(key);
    if (point) point.calls += 1;
  }

  for (const ch of params.chats) {
    const ms = getTimestampMs(ch.createdAt);
    if (ms === null) continue;
    const key = new Date(ms).toISOString().slice(0, 10);
    const point = buckets.get(key);
    if (point) point.chats += 1;
  }

  return Array.from(buckets.values());
}

export function buildResourceBreakdownSeries(metrics: AdminOverviewMetrics): Array<{
  name: string;
  count: number;
}> {
  return [
    { name: 'Users', count: metrics.totalUsers },
    { name: 'Contacts', count: metrics.totalContacts },
    { name: 'Direct Chats', count: metrics.totalDirectChats },
    { name: 'Groups', count: metrics.totalGroups },
    { name: 'Channels', count: metrics.totalChannels },
    { name: 'Invites', count: metrics.pendingInvites },
    { name: 'Reports', count: metrics.openReports },
  ];
}

export function inferReportCategory(reason: string): ReportCategory {
  const lower = (reason || '').toLowerCase();
  if (lower.includes('csam') || lower.includes('child') || lower.includes('minor')) return 'csam';
  if (lower.includes('phish') || lower.includes('scam') || lower.includes('link') || lower.includes('fraud')) return 'phishing';
  if (lower.includes('harass') || lower.includes('abuse') || lower.includes('threat') || lower.includes('bully')) return 'harassment';
  if (lower.includes('spam') || lower.includes('bot') || lower.includes('flood')) return 'spam';
  return 'other';
}

export function inferReportPriority(category: ReportCategory): ReportPriority {
  if (category === 'csam') return 'critical';
  if (category === 'phishing' || category === 'harassment') return 'high';
  if (category === 'spam') return 'medium';
  return 'low';
}

export function formatShortDate(ts: unknown): string {
  const ms = getTimestampMs(ts);
  if (ms === null) return '—';
  return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatShortDateTime(ts: unknown): string {
  const ms = getTimestampMs(ts);
  if (ms === null) return '—';
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatAuditAction(action: string): string {
  return action
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function findBlockedContentViolation(
  text: string | undefined,
  config: Pick<AdminConfig, 'blockedDomains' | 'blockedKeywords'>
): string | null {
  if (!text) return null;
  const lower = text.toLowerCase();

  for (const rawDomain of config.blockedDomains || []) {
    const domain = rawDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!domain) continue;
    const escaped = domain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z0-9-])${escaped}([^a-z0-9-]|$)`, 'i');
    if (re.test(lower)) {
      return `Message blocked: contains a restricted domain (${domain}).`;
    }
  }

  for (const rawKw of config.blockedKeywords || []) {
    const kw = rawKw.trim().toLowerCase();
    if (!kw) continue;
    if (lower.includes(kw)) {
      return 'Message blocked: contains a restricted keyword.';
    }
  }

  return null;
}

