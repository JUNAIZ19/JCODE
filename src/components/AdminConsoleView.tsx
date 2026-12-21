import React, { useMemo, useState } from 'react';
import {
  Activity,
  Download,
  Flag,
  History,
  LayoutDashboard,
  Mail,
  Menu,
  MessagesSquare,
  Phone,
  Search,
  Settings2,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AdminConfig,
  AdminRole,
  AppInvite,
  AuditLogEntry,
  BroadcastCohort,
  BroadcastSeverity,
  CallRecord,
  Channel,
  Chat,
  CloudFile,
  Contact,
  Report,
  SystemBroadcast,
  UserPublic,
} from '../types/chat';
import { Avatar } from './Avatar';
import {
  ADMIN_ROLE_META,
  AdminEmailStatus,
  DEFAULT_ADMIN_CONFIG,
  buildAdminEmailDirectory,
  canPerformAdminAction,
  filterAdminContacts,
  getEffectiveAdminRole,
} from '../lib/adminConsole';
import { AdminOverviewTab } from './admin/AdminOverviewTab';
import { AdminUsersTab } from './admin/AdminUsersTab';
import { AdminGroupsTab } from './admin/AdminGroupsTab';
import { AdminSafetyTab } from './admin/AdminSafetyTab';
import { AdminConfigTab } from './admin/AdminConfigTab';
import { AdminSecurityTab } from './admin/AdminSecurityTab';

export type AdminSection =
  | 'overview'
  | 'users'
  | 'groups'
  | 'safety'
  | 'config'
  | 'security'
  | 'contacts'
  | 'gmails';

interface AdminConsoleViewProps {
  currentUser: UserPublic;
  userDirectory: Record<string, UserPublic>;
  allContacts: Contact[];
  invites: AppInvite[];
  reports?: Report[];
  channels?: Channel[];
  allChats?: Chat[];
  allCalls?: CallRecord[];
  allFiles?: CloudFile[];
  adminConfig?: AdminConfig;
  broadcasts?: SystemBroadcast[];
  auditLogs?: AuditLogEntry[];
  onlineIds: Set<string>;
  wsConnected?: boolean;
  firestorePingMs?: number | null;
  pingLoading?: boolean;
  onMeasurePing?: () => void;
  onSuspendUser: (targetUser: UserPublic, durationHours: number | null) => Promise<void>;
  onRestoreUser: (targetUser: UserPublic) => Promise<void>;
  onBanUser: (targetUser: UserPublic, ban: boolean) => Promise<void>;
  onForceLogoutUser: (targetUser: UserPublic) => Promise<void>;
  onToggleVerifyUser: (targetUser: UserPublic, verified: boolean) => Promise<void>;
  onAssignRole: (targetUser: UserPublic, role: AdminRole) => Promise<void>;
  onToggleFreezeGroup: (chat: Chat, freeze: boolean) => Promise<void>;
  onDissolveGroup: (chat: Chat) => Promise<void>;
  onDemoteGroupAdmin: (chat: Chat, memberUid: string) => Promise<void>;
  onUpdateReportStatus: (report: Report, status: 'open' | 'resolved' | 'dismissed') => Promise<void>;
  onSaveConfig: (patch: Partial<AdminConfig>, summary: string) => Promise<void>;
  onPublishBroadcast: (payload: {
    title: string;
    body: string;
    cohort: BroadcastCohort;
    severity: BroadcastSeverity;
  }) => Promise<void>;
  onDeleteBroadcast: (broadcast: SystemBroadcast) => Promise<void>;
  onMessageUser?: (targetUser: UserPublic) => Promise<void>;
  onRevokeInvite?: (inviteId: string) => Promise<void>;
  onDeleteInvite?: (inviteId: string) => Promise<void>;
  onDismissReport?: (reportId: string) => Promise<void>;
  onToggleVerifyChannel?: (channel: Channel) => Promise<void>;
  onDeleteChannel?: (channel: Channel) => Promise<void>;
}

const EMAIL_STATUS_META: Record<AdminEmailStatus, { label: string; className: string }> = {
  admin: { label: 'Admin', className: 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]' },
  active: { label: 'Active', className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  suspended: { label: 'Suspended', className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  banned: { label: 'Banned', className: 'bg-red-500/15 text-red-700 dark:text-red-300' },
  invite_pending: { label: 'Pending invite', className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  invite_accepted: { label: 'Accepted', className: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  invite_revoked: { label: 'Revoked', className: 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300' },
  contact_only: { label: 'Contact', className: 'bg-neutral-100 dark:bg-[#202c33] text-neutral-600 dark:text-[#aebac1]' },
};

export function AdminConsoleView({
  currentUser,
  userDirectory,
  allContacts,
  invites,
  reports = [],
  channels = [],
  allChats = [],
  allCalls = [],
  allFiles = [],
  adminConfig = DEFAULT_ADMIN_CONFIG,
  broadcasts = [],
  auditLogs = [],
  onlineIds,
  wsConnected = false,
  firestorePingMs = null,
  pingLoading = false,
  onMeasurePing,
  onSuspendUser,
  onRestoreUser,
  onBanUser,
  onForceLogoutUser,
  onToggleVerifyUser,
  onAssignRole,
  onToggleFreezeGroup,
  onDissolveGroup,
  onDemoteGroupAdmin,
  onUpdateReportStatus,
  onSaveConfig,
  onPublishBroadcast,
  onDeleteBroadcast,
  onMessageUser,
  onRevokeInvite,
  onDeleteInvite,
  onDismissReport,
  onToggleVerifyChannel,
  onDeleteChannel,
}: AdminConsoleViewProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [query, setQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const currentRole = useMemo(() => getEffectiveAdminRole(currentUser, true), [currentUser]);
  const usersList = useMemo(() => Object.values(userDirectory), [userDirectory]);
  const openReportsCount = useMemo(
    () => reports.filter((r) => !r.status || r.status === 'open').length,
    [reports]
  );

  const filteredContacts = useMemo(
    () => filterAdminContacts({ contacts: allContacts, query }),
    [allContacts, query]
  );

  const emailEntries = useMemo(
    () => buildAdminEmailDirectory({ users: usersList, contacts: allContacts, invites, query }),
    [usersList, allContacts, invites, query]
  );

  const invitesByEmail = useMemo(() => {
    const map = new Map<string, AppInvite>();
    for (const inv of invites) {
      const key = (inv.invitedEmail || '').trim().toLowerCase();
      if (!key) continue;
      const existing = map.get(key);
      if (!existing || (existing.status !== 'pending' && inv.status === 'pending')) {
        map.set(key, inv);
      }
    }
    return map;
  }, [invites]);

  const navItems: Array<{
    id: AdminSection;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'users', label: 'User Management', icon: <Users className="w-4 h-4" />, badge: usersList.length },
    { id: 'groups', label: 'Groups & Channels', icon: <MessagesSquare className="w-4 h-4" /> },
    { id: 'safety', label: 'Trust & Safety', icon: <Flag className="w-4 h-4" />, badge: openReportsCount },
    { id: 'config', label: 'Config & Broadcasts', icon: <Settings2 className="w-4 h-4" /> },
    { id: 'security', label: 'Security & Audit', icon: <History className="w-4 h-4" /> },
    { id: 'contacts', label: 'Contacts Directory', icon: <Phone className="w-4 h-4" /> },
    { id: 'gmails', label: 'Gmails & Invites', icon: <Mail className="w-4 h-4" /> },
  ];

  const handleExportDirectory = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      users: usersList.map((u) => ({
        uid: u.uid,
        displayName: u.displayName,
        username: u.username,
        email: u.email || null,
        isSuspended: Boolean(u.isSuspended),
        isBanned: Boolean(u.isBanned),
        isVerified: Boolean(u.isVerified),
        adminRole: u.adminRole || null,
      })),
      contacts: allContacts.map((c) => ({
        ownerId: c.ownerId,
        displayName: c.displayName,
        email: c.email || null,
        phone: c.phone || null,
      })),
      invites: invites.map((inv) => ({
        id: inv.id,
        invitedEmail: inv.invitedEmail,
        invitedBy: inv.invitedByName || inv.invitedBy,
        status: inv.status,
      })),
      gmails: emailEntries,
      reports: reports.map((r) => ({
        id: r.id,
        reporterId: r.reporterId,
        targetUserId: r.targetUserId,
        reason: r.reason,
        status: r.status || 'open',
      })),
      channels: channels.map((c) => ({
        id: c.id,
        name: c.name,
        verified: Boolean(c.verified),
        followerCount: c.followerCount || 0,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jcode_admin_directory_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeTitle = navItems.find((n) => n.id === section)?.label || 'Admin Dashboard';

  return (
    <div className="flex h-full w-full min-w-0 bg-neutral-50 dark:bg-[#0b141a] overflow-hidden">
      {/* Inner Enterprise Sidebar Navigation (Desktop) */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 border-r border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21]">
        <div className="px-4 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#00a884]/15 text-[#008069] dark:text-[#25d366] flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold font-display text-neutral-900 dark:text-[#e9edef] truncate">
              jcode Admin
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-[#8696a0] truncate">
              Enterprise Console
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                  active
                    ? 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]'
                    : 'text-neutral-600 dark:text-[#aebac1] hover:bg-neutral-100 dark:hover:bg-[#1a252b]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                      item.id === 'safety'
                        ? 'bg-red-500 text-white'
                        : 'bg-neutral-200/70 dark:bg-[#202c33] text-neutral-700 dark:text-[#aebac1]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-neutral-200 dark:border-neutral-800">
          <div className="rounded-xl bg-neutral-50 dark:bg-[#1a252b] p-3 flex items-center gap-2.5">
            <Avatar src={currentUser.avatarUrl} name={currentUser.displayName} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                {currentUser.displayName}
              </div>
              <div className="text-[10px] text-[#008069] dark:text-[#25d366] font-medium truncate">
                {ADMIN_ROLE_META[currentRole].label}
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/50 backdrop-blur-xs flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-64 max-w-[85vw] h-full bg-white dark:bg-[#111b21] border-r border-neutral-200 dark:border-neutral-800 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <span className="text-sm font-bold text-neutral-900 dark:text-[#e9edef]">
                jcode Admin
              </span>
              <button type="button" onClick={() => setMobileMenuOpen(false)}>
                <X className="w-4 h-4 text-neutral-500" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-2 ${
                    section === item.id
                      ? 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]'
                      : 'text-neutral-600 dark:text-[#aebac1]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    {item.label}
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-[#202c33] text-[10px]">
                      {item.badge}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {/* Top Search & Profile Bar */}
        <header className="px-4 lg:px-6 py-3 bg-white dark:bg-[#111b21] border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin navigation"
              className="lg:hidden p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-bold font-display text-neutral-900 dark:text-[#e9edef] truncate">
                {activeTitle}
              </h1>
            </div>
            <span
              className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium ${
                wsConnected
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              <Activity className="w-3 h-3" />
              {wsConnected ? 'Live' : 'Syncing'}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative w-full sm:w-64 lg:w-72">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search users, groups, logs..."
                className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-neutral-100 dark:bg-[#202c33] text-xs text-neutral-900 dark:text-[#e9edef] placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-[#00a884]/40"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleExportDirectory}
              title="Export directory JSON"
              className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-[#202c33] text-xs font-medium text-neutral-700 dark:text-[#e9edef] inline-flex items-center gap-1.5 shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Export JSON</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <div className="flex-1 overflow-y-auto p-4 lg:p-6">
          <div className="max-w-7xl mx-auto">
            {section === 'overview' && (
              <AdminOverviewTab
                users={usersList}
                onlineIds={onlineIds}
                chats={allChats}
                calls={allCalls}
                channels={channels}
                reports={reports}
                invites={invites}
                contacts={allContacts}
                allFiles={allFiles}
                wsConnected={wsConnected}
                firestorePingMs={firestorePingMs}
                pingLoading={pingLoading}
                onMeasurePing={onMeasurePing}
                onNavigateTab={(t) => setSection(t)}
              />
            )}

            {section === 'users' && (
              <AdminUsersTab
                currentUser={currentUser}
                currentRole={currentRole}
                users={usersList}
                contacts={allContacts}
                reports={reports}
                onlineIds={onlineIds}
                query={query}
                onMessageUser={onMessageUser}
                onSuspendUser={onSuspendUser}
                onRestoreUser={onRestoreUser}
                onBanUser={onBanUser}
                onForceLogoutUser={onForceLogoutUser}
                onToggleVerifyUser={onToggleVerifyUser}
              />
            )}

            {section === 'groups' && (
              <AdminGroupsTab
                currentRole={currentRole}
                chats={allChats}
                channels={channels}
                userDirectory={userDirectory}
                query={query}
                onToggleFreezeGroup={onToggleFreezeGroup}
                onDissolveGroup={onDissolveGroup}
                onDemoteGroupAdmin={onDemoteGroupAdmin}
                onToggleVerifyChannel={onToggleVerifyChannel}
                onDeleteChannel={onDeleteChannel}
              />
            )}

            {section === 'safety' && (
              <AdminSafetyTab
                currentUser={currentUser}
                currentRole={currentRole}
                reports={reports}
                userDirectory={userDirectory}
                config={adminConfig}
                query={query}
                onUpdateReportStatus={onUpdateReportStatus}
                onDismissReport={onDismissReport || (async () => {})}
                onSuspendUser={onSuspendUser}
                onBanUser={onBanUser}
                onSaveConfig={onSaveConfig}
              />
            )}

            {section === 'config' && (
              <AdminConfigTab
                currentRole={currentRole}
                config={adminConfig}
                broadcasts={broadcasts}
                onSaveConfig={onSaveConfig}
                onPublishBroadcast={onPublishBroadcast}
                onDeleteBroadcast={onDeleteBroadcast}
              />
            )}

            {section === 'security' && (
              <AdminSecurityTab
                currentUser={currentUser}
                currentRole={currentRole}
                users={usersList}
                auditLogs={auditLogs}
                query={query}
                onAssignRole={onAssignRole}
              />
            )}

            {section === 'contacts' && (
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] overflow-hidden">
                <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
                  <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
                    Saved Contacts Directory ({filteredContacts.length})
                  </h2>
                </div>
                <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                  {filteredContacts.length === 0 ? (
                    <div className="p-8 text-center text-xs text-neutral-500">
                      No saved contacts found.
                    </div>
                  ) : (
                    filteredContacts.map((c, idx) => {
                      const owner = userDirectory[c.ownerId];
                      return (
                        <div
                          key={`${c.ownerId}_${c.id}_${idx}`}
                          className="px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar src={c.avatarUrl} name={c.displayName} size="sm" />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                                {c.displayName}
                              </div>
                              <div className="text-[11px] text-neutral-500 dark:text-[#8696a0] truncate">
                                {c.email || 'No Gmail'}
                                {c.phone ? ` · ${c.phone}` : ''}
                              </div>
                            </div>
                          </div>
                          <span className="text-[11px] text-neutral-400 shrink-0">
                            by {owner?.displayName || c.ownerId.slice(0, 8)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {section === 'gmails' && (
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] overflow-hidden">
                <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
                  <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
                    Gmails &amp; Invites ({emailEntries.length})
                  </h2>
                </div>
                <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                  {emailEntries.length === 0 ? (
                    <div className="p-8 text-center text-xs text-neutral-500">
                      No Gmail addresses found.
                    </div>
                  ) : (
                    emailEntries.map((entry) => {
                      const badge = EMAIL_STATUS_META[entry.status];
                      const invite = invitesByEmail.get(entry.email.trim().toLowerCase());
                      const canInv = canPerformAdminAction(currentRole, 'manage_invites');
                      return (
                        <div
                          key={entry.email}
                          className="px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                              {entry.email}
                            </div>
                            <div className="text-[11px] text-neutral-500 dark:text-[#8696a0] truncate">
                              {entry.name}
                              {entry.phone ? ` · ${entry.phone}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${badge.className}`}>
                              {badge.label}
                            </span>
                            {canInv && invite && invite.status === 'pending' && onRevokeInvite && (
                              <button
                                type="button"
                                disabled={busyKey === `rev:${invite.id}`}
                                onClick={async () => {
                                  setBusyKey(`rev:${invite.id}`);
                                  try {
                                    await onRevokeInvite(invite.id);
                                  } finally {
                                    setBusyKey(null);
                                  }
                                }}
                                className="px-2 py-1 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-medium"
                              >
                                Revoke
                              </button>
                            )}
                            {canInv && invite && onDeleteInvite && (
                              <button
                                type="button"
                                disabled={busyKey === `delInv:${invite.id}`}
                                onClick={async () => {
                                  setBusyKey(`delInv:${invite.id}`);
                                  try {
                                    await onDeleteInvite(invite.id);
                                  } finally {
                                    setBusyKey(null);
                                  }
                                }}
                                className="p-1.5 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
