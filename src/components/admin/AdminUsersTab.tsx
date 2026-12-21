import React, { useMemo, useState } from 'react';
import {
  BadgeCheck,
  Ban,
  CheckCircle2,
  Clock,
  LogOut,
  Mail,
  MessageSquare,
  ShieldAlert,
  UserX,
  X,
} from 'lucide-react';
import { AdminRole, Contact, Report, UserPublic } from '../../types/chat';
import { Avatar } from '../Avatar';
import { isUserOnline } from '../../lib/presence';
import {
  ADMIN_ROLE_META,
  AdminPermissionAction,
  canPerformAdminAction,
  canSuspendTargetUser,
  filterAdminUsers,
  formatShortDate,
  formatShortDateTime,
  getEffectiveAdminRole,
  getUserEffectiveStatus,
} from '../../lib/adminConsole';

interface AdminUsersTabProps {
  currentUser: UserPublic;
  currentRole: AdminRole;
  users: UserPublic[];
  contacts: Contact[];
  reports: Report[];
  onlineIds: Set<string>;
  query: string;
  onMessageUser?: (targetUser: UserPublic) => Promise<void>;
  onSuspendUser: (targetUser: UserPublic, durationHours: number | null) => Promise<void>;
  onRestoreUser: (targetUser: UserPublic) => Promise<void>;
  onBanUser: (targetUser: UserPublic, ban: boolean) => Promise<void>;
  onForceLogoutUser: (targetUser: UserPublic) => Promise<void>;
  onToggleVerifyUser: (targetUser: UserPublic, verified: boolean) => Promise<void>;
}

type ConfirmModalState =
  | { type: 'suspend'; user: UserPublic }
  | { type: 'restore'; user: UserPublic }
  | { type: 'ban'; user: UserPublic }
  | { type: 'unban'; user: UserPublic }
  | { type: 'force_logout'; user: UserPublic };

const SUSPEND_DURATIONS: Array<{ label: string; hours: number | null }> = [
  { label: '1 hour', hours: 1 },
  { label: '24 hours', hours: 24 },
  { label: '7 days', hours: 24 * 7 },
  { label: '30 days', hours: 24 * 30 },
  { label: 'Indefinite', hours: null },
];

export function AdminUsersTab({
  currentUser,
  currentRole,
  users,
  contacts,
  reports,
  onlineIds,
  query,
  onMessageUser,
  onSuspendUser,
  onRestoreUser,
  onBanUser,
  onForceLogoutUser,
  onToggleVerifyUser,
}: AdminUsersTabProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'banned' | 'verified'>('all');
  const [selectedUser, setSelectedUser] = useState<UserPublic | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);
  const [suspendHours, setSuspendHours] = useState<number | null>(24);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canDo = (action: AdminPermissionAction) => canPerformAdminAction(currentRole, action);

  const filteredUsers = useMemo(
    () => filterAdminUsers({ users, query, statusFilter }),
    [users, query, statusFilter]
  );

  const counts = useMemo(() => {
    let active = 0;
    let suspended = 0;
    let banned = 0;
    let verified = 0;
    for (const u of users) {
      const eff = getUserEffectiveStatus(u);
      if (eff === 'banned') banned += 1;
      else if (eff === 'suspended') suspended += 1;
      else active += 1;
      if (u.isVerified) verified += 1;
    }
    return { all: users.length, active, suspended, banned, verified };
  }, [users]);

  const liveSelectedUser = selectedUser
    ? users.find((u) => u.uid === selectedUser.uid) || selectedUser
    : null;

  const selectedUserReports = useMemo(
    () => (liveSelectedUser ? reports.filter((r) => r.targetUserId === liveSelectedUser.uid) : []),
    [liveSelectedUser, reports]
  );

  const selectedUserSavedCount = useMemo(
    () =>
      liveSelectedUser
        ? contacts.filter((c) => c.ownerId === liveSelectedUser.uid).length
        : 0,
    [liveSelectedUser, contacts]
  );

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setErrorMsg(null);
    setBusyKey(key);
    try {
      await fn();
      setConfirmModal(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'active', 'suspended', 'banned', 'verified'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setStatusFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors tabular-nums ${
              statusFilter === f
                ? 'bg-[#00a884] text-white'
                : 'bg-white dark:bg-[#111b21] border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-[#aebac1] hover:bg-neutral-50 dark:hover:bg-[#1a252b]'
            }`}
          >
            {f} ({counts[f]})
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Responsive Data Table */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#1a252b] text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-[#8696a0]">
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4 hidden md:table-cell">Gmail / UID</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 hidden lg:table-cell">Role</th>
                <th className="py-3 px-4 hidden xl:table-cell">Last Seen</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-xs">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-neutral-500 dark:text-[#8696a0]">
                    No users match your current search or filter.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const eff = getUserEffectiveStatus(user);
                  const isSelf = user.uid === currentUser.uid;
                  const canModerate = canSuspendTargetUser({
                    targetUser: user,
                    adminUid: currentUser.uid,
                  });
                  const role = getEffectiveAdminRole(user);
                  const online =
                    eff === 'active' &&
                    isUserOnline({ uid: user.uid, onlineIds, user, isSelf });

                  return (
                    <tr
                      key={user.uid}
                      onClick={() => setSelectedUser(user)}
                      className="hover:bg-neutral-50 dark:hover:bg-[#1a252b]/80 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar src={user.avatarUrl} name={user.displayName} size="sm" isOnline={online} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                              <span className="truncate">{user.displayName}</span>
                              {user.isVerified && (
                                <BadgeCheck className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-neutral-500 dark:text-[#8696a0] truncate">
                              @{user.username}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell">
                        <div className="text-neutral-700 dark:text-[#d1d7db] truncate max-w-[220px]">
                          {user.email || '—'}
                        </div>
                        <div className="text-[10px] font-mono text-neutral-400 truncate max-w-[160px]">
                          {user.uid}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium ${
                            eff === 'banned'
                              ? 'bg-red-600/15 text-red-700 dark:text-red-300'
                              : eff === 'suspended'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {eff === 'banned' ? 'Banned' : eff === 'suspended' ? 'Suspended' : 'Active'}
                        </span>
                        {eff === 'suspended' && user.suspendedUntil && (
                          <div className="text-[10px] text-neutral-400 mt-0.5">
                            Until {formatShortDateTime(user.suspendedUntil)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 hidden lg:table-cell">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-medium ${ADMIN_ROLE_META[role].badgeClass}`}
                        >
                          {role === 'analyst' && canModerate ? 'Member' : ADMIN_ROLE_META[role].label}
                        </span>
                      </td>
                      <td className="py-3 px-4 hidden xl:table-cell text-neutral-500 dark:text-[#8696a0] tabular-nums">
                        {online ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">Online</span>
                        ) : (
                          formatShortDateTime(user.lastSeen || user.updatedAt)
                        )}
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {!isSelf && onMessageUser && (
                            <button
                              type="button"
                              onClick={() => void runAction(`msg:${user.uid}`, () => onMessageUser(user))}
                              title="Message user"
                              className="p-1.5 rounded-lg bg-neutral-100 hover:bg-[#00a884]/15 dark:bg-[#202c33] text-neutral-600 dark:text-[#aebac1] hover:text-[#008069] dark:hover:text-[#25d366]"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDo('verify_user') && (
                            <button
                              type="button"
                              disabled={busyKey === `ver:${user.uid}`}
                              onClick={() =>
                                void runAction(`ver:${user.uid}`, () =>
                                  onToggleVerifyUser(user, !user.isVerified)
                                )
                              }
                              title={user.isVerified ? 'Remove verified badge' : 'Grant verified badge'}
                              className={`p-1.5 rounded-lg ${
                                user.isVerified
                                  ? 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]'
                                  : 'bg-neutral-100 dark:bg-[#202c33] text-neutral-500 hover:text-[#00a884]'
                              }`}
                            >
                              <BadgeCheck className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canModerate && canDo('suspend_user') && (
                            eff === 'active' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setSuspendHours(24);
                                  setConfirmModal({ type: 'suspend', user });
                                }}
                                className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[11px] font-medium"
                              >
                                Suspend
                              </button>
                            ) : eff === 'suspended' ? (
                              <button
                                type="button"
                                onClick={() => setConfirmModal({ type: 'restore', user })}
                                className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium"
                              >
                                Restore
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmModal({ type: 'unban', user })}
                                className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium"
                              >
                                Unban
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Detail Slide-Over Drawer */}
      {liveSelectedUser && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end"
          onClick={() => setSelectedUser(null)}
        >
          <div
            className="w-full max-w-md h-full bg-white dark:bg-[#111b21] border-l border-neutral-200 dark:border-neutral-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
                User Profile &amp; Security
              </h3>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-[#202c33] text-neutral-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Profile Card */}
              <div className="flex items-center gap-3.5">
                <Avatar src={liveSelectedUser.avatarUrl} name={liveSelectedUser.displayName} size="lg" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-base font-semibold text-neutral-900 dark:text-[#e9edef] truncate">
                      {liveSelectedUser.displayName}
                    </h4>
                    {liveSelectedUser.isVerified && (
                      <BadgeCheck className="w-4 h-4 text-[#00a884] shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-[#8696a0]">@{liveSelectedUser.username}</p>
                  {liveSelectedUser.email && (
                    <p className="text-xs text-neutral-600 dark:text-[#aebac1] flex items-center gap-1 mt-0.5 truncate">
                      <Mail className="w-3 h-3 shrink-0" />
                      {liveSelectedUser.email}
                    </p>
                  )}
                </div>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3">
                  <div className="text-[10px] uppercase text-neutral-500 dark:text-[#8696a0]">Status</div>
                  <div className="mt-1 font-semibold capitalize text-neutral-900 dark:text-[#e9edef]">
                    {getUserEffectiveStatus(liveSelectedUser)}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3">
                  <div className="text-[10px] uppercase text-neutral-500 dark:text-[#8696a0]">Registered</div>
                  <div className="mt-1 font-medium text-neutral-900 dark:text-[#e9edef] tabular-nums">
                    {formatShortDate(liveSelectedUser.createdAt)}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3">
                  <div className="text-[10px] uppercase text-neutral-500 dark:text-[#8696a0]">Last Seen</div>
                  <div className="mt-1 font-medium text-neutral-900 dark:text-[#e9edef] tabular-nums">
                    {formatShortDateTime(liveSelectedUser.lastSeen || liveSelectedUser.updatedAt)}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3">
                  <div className="text-[10px] uppercase text-neutral-500 dark:text-[#8696a0]">Saved Contacts</div>
                  <div className="mt-1 font-semibold text-neutral-900 dark:text-[#e9edef] tabular-nums">
                    {selectedUserSavedCount}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 text-xs space-y-1.5">
                <div className="text-[10px] uppercase text-neutral-500 dark:text-[#8696a0]">Account Identifiers</div>
                <div className="font-mono text-[11px] text-neutral-700 dark:text-[#d1d7db] break-all">
                  UID: {liveSelectedUser.uid}
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-[#8696a0]">
                  Last Forced Logout: {formatShortDateTime(liveSelectedUser.forceLogoutAt)}
                </div>
                {liveSelectedUser.suspendedUntil && (
                  <div className="text-[11px] text-amber-600 dark:text-amber-300">
                    Suspension Ends: {formatShortDateTime(liveSelectedUser.suspendedUntil)}
                  </div>
                )}
              </div>

              {/* Admin Controls */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-[#8696a0]">
                  Administrative Actions
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {canDo('verify_user') && (
                    <button
                      type="button"
                      disabled={busyKey === `ver:${liveSelectedUser.uid}`}
                      onClick={() =>
                        void runAction(`ver:${liveSelectedUser.uid}`, () =>
                          onToggleVerifyUser(liveSelectedUser, !liveSelectedUser.isVerified)
                        )
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-[#1a252b] text-xs font-medium text-neutral-800 dark:text-[#e9edef] flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2">
                        <BadgeCheck className="w-4 h-4 text-[#00a884]" />
                        {liveSelectedUser.isVerified ? 'Remove Verified Badge' : 'Grant Verified Badge'}
                      </span>
                    </button>
                  )}

                  {canSuspendTargetUser({ targetUser: liveSelectedUser, adminUid: currentUser.uid }) && (
                    <>
                      {canDo('force_logout') && (
                        <button
                          type="button"
                          onClick={() => setConfirmModal({ type: 'force_logout', user: liveSelectedUser })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 hover:bg-sky-100/70 text-xs font-medium text-sky-700 dark:text-sky-300 flex items-center gap-2"
                        >
                          <LogOut className="w-4 h-4" />
                          Force Logout All Devices
                        </button>
                      )}

                      {canDo('suspend_user') && (
                        <button
                          type="button"
                          onClick={() => {
                            if (getUserEffectiveStatus(liveSelectedUser) === 'suspended') {
                              setConfirmModal({ type: 'restore', user: liveSelectedUser });
                            } else {
                              setSuspendHours(24);
                              setConfirmModal({ type: 'suspend', user: liveSelectedUser });
                            }
                          }}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/70 text-xs font-medium text-amber-700 dark:text-amber-300 flex items-center gap-2"
                        >
                          {getUserEffectiveStatus(liveSelectedUser) === 'suspended' ? (
                            <>
                              <CheckCircle2 className="w-4 h-4" />
                              Restore Suspended Account
                            </>
                          ) : (
                            <>
                              <Clock className="w-4 h-4" />
                              Temporary Suspend (with Timer)
                            </>
                          )}
                        </button>
                      )}

                      {canDo('ban_user') && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmModal({
                              type: liveSelectedUser.isBanned ? 'unban' : 'ban',
                              user: liveSelectedUser,
                            })
                          }
                          className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2 ${
                            liveSelectedUser.isBanned
                              ? 'border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                              : 'bg-red-600 hover:bg-red-700 text-white'
                          }`}
                        >
                          {liveSelectedUser.isBanned ? (
                            <>
                              <CheckCircle2 className="w-4 h-4" />
                              Lift Permanent Ban
                            </>
                          ) : (
                            <>
                              <UserX className="w-4 h-4" />
                              Permanently Ban Account
                            </>
                          )}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Report History */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-[#8696a0]">
                  Report History ({selectedUserReports.length})
                </div>
                {selectedUserReports.length === 0 ? (
                  <p className="text-xs text-neutral-500 dark:text-[#8696a0] bg-neutral-50 dark:bg-[#1a252b] rounded-xl p-3">
                    No reports filed against this user.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedUserReports.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] text-neutral-400">
                          <span className="uppercase font-medium">{r.category || 'report'}</span>
                          <span>{formatShortDate(r.createdAt)}</span>
                        </div>
                        <p className="text-neutral-800 dark:text-[#d1d7db]">{r.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmModal && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                {confirmModal.type === 'ban' ? (
                  <Ban className="w-5 h-5 text-red-600 dark:text-red-400" />
                ) : confirmModal.type === 'force_logout' ? (
                  <LogOut className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                ) : (
                  <ShieldAlert className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
                  {confirmModal.type === 'suspend' && 'Suspend User Account'}
                  {confirmModal.type === 'restore' && 'Restore User Account'}
                  {confirmModal.type === 'ban' && 'Permanently Ban User?'}
                  {confirmModal.type === 'unban' && 'Lift Permanent Ban?'}
                  {confirmModal.type === 'force_logout' && 'Force Logout All Devices?'}
                </h3>
                <p className="text-xs text-neutral-600 dark:text-[#aebac1] mt-1 leading-relaxed">
                  {confirmModal.type === 'suspend' &&
                    `Lock ${confirmModal.user.displayName} out of messaging and workspace actions. Choose a duration:`}
                  {confirmModal.type === 'restore' &&
                    `${confirmModal.user.displayName} will immediately regain access to jcode.`}
                  {confirmModal.type === 'ban' &&
                    `${confirmModal.user.displayName} will be permanently blocked from accessing jcode. This is logged in the immutable audit trail.`}
                  {confirmModal.type === 'unban' &&
                    `${confirmModal.user.displayName} will regain access to jcode.`}
                  {confirmModal.type === 'force_logout' &&
                    `All active sessions for ${confirmModal.user.displayName} will be signed out immediately.`}
                </p>
              </div>
            </div>

            {confirmModal.type === 'suspend' && (
              <div className="grid grid-cols-3 gap-1.5">
                {SUSPEND_DURATIONS.map((d) => (
                  <button
                    key={d.label}
                    type="button"
                    onClick={() => setSuspendHours(d.hours)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border transition-colors ${
                      suspendHours === d.hours
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-[#e9edef]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => {
                  const u = confirmModal.user;
                  if (confirmModal.type === 'suspend') {
                    void runAction(`mod:${u.uid}`, () => onSuspendUser(u, suspendHours));
                  } else if (confirmModal.type === 'restore') {
                    void runAction(`mod:${u.uid}`, () => onRestoreUser(u));
                  } else if (confirmModal.type === 'ban') {
                    void runAction(`mod:${u.uid}`, () => onBanUser(u, true));
                  } else if (confirmModal.type === 'unban') {
                    void runAction(`mod:${u.uid}`, () => onBanUser(u, false));
                  } else if (confirmModal.type === 'force_logout') {
                    void runAction(`mod:${u.uid}`, () => onForceLogoutUser(u));
                  }
                }}
                className={`px-4 py-2 rounded-xl text-xs font-medium text-white disabled:opacity-60 ${
                  confirmModal.type === 'ban'
                    ? 'bg-red-600 hover:bg-red-700'
                    : confirmModal.type === 'suspend'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : confirmModal.type === 'force_logout'
                    ? 'bg-sky-600 hover:bg-sky-700'
                    : 'bg-[#00a884] hover:bg-[#008f72]'
                }`}
              >
                {busyKey ? 'Saving...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
