import React, { useMemo, useState } from 'react';
import { Download, History, Lock, ShieldCheck, X } from 'lucide-react';
import { AdminRole, AuditLogEntry, UserPublic } from '../../types/chat';
import { Avatar } from '../Avatar';
import {
  ADMIN_ROLE_META,
  canPerformAdminAction,
  formatAuditAction,
  formatShortDateTime,
  getEffectiveAdminRole,
} from '../../lib/adminConsole';
import { ADMIN_EMAIL, normalizeInviteEmail } from '../../lib/inviteAccess';

interface AdminSecurityTabProps {
  currentUser: UserPublic;
  currentRole: AdminRole;
  users: UserPublic[];
  auditLogs: AuditLogEntry[];
  query: string;
  onAssignRole: (targetUser: UserPublic, role: AdminRole) => Promise<void>;
}

export function AdminSecurityTab({
  currentUser,
  currentRole,
  users,
  auditLogs,
  query,
  onAssignRole,
}: AdminSecurityTabProps) {
  const canManageRbac = canPerformAdminAction(currentRole, 'manage_rbac');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.adminEmail.toLowerCase().includes(q) ||
        (l.targetLabel || '').toLowerCase().includes(q) ||
        (l.details || '').toLowerCase().includes(q) ||
        l.targetType.toLowerCase().includes(q)
    );
  }, [auditLogs, query]);

  const sortedUsers = useMemo(
    () =>
      [...users].sort((a, b) => {
        const order: Record<AdminRole, number> = {
          super_admin: 0,
          moderator: 1,
          support: 2,
          analyst: 3,
        };
        return order[getEffectiveAdminRole(a)] - order[getEffectiveAdminRole(b)];
      }),
    [users]
  );

  const handleRoleChange = async (user: UserPublic, role: AdminRole) => {
    setErrorMsg(null);
    setBusyUid(user.uid);
    try {
      await onAssignRole(user, role);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update role.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleExportLogs = () => {
    const payload = auditLogs.map((l) => ({
      id: l.id,
      action: l.action,
      adminEmail: l.adminEmail,
      adminUid: l.adminUid,
      targetType: l.targetType,
      targetId: l.targetId,
      targetLabel: l.targetLabel || null,
      details: l.details || null,
      createdAt: l.createdAt?.toDate ? l.createdAt.toDate().toISOString() : null,
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jcode_audit_logs_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div className="px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Role Definitions Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {(Object.keys(ADMIN_ROLE_META) as AdminRole[]).map((role) => (
          <div
            key={role}
            className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-3.5 space-y-1.5"
          >
            <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold ${ADMIN_ROLE_META[role].badgeClass}`}>
              {ADMIN_ROLE_META[role].label}
            </span>
            <p className="text-[11px] text-neutral-600 dark:text-[#aebac1] leading-relaxed">
              {ADMIN_ROLE_META[role].description}
            </p>
          </div>
        ))}
      </div>

      {/* RBAC Role Assignment Table */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#00a884]" />
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
            Team Access &amp; RBAC Roles
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#1a252b] text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-[#8696a0]">
                <th className="py-2.5 px-4">Member</th>
                <th className="py-2.5 px-4 hidden sm:table-cell">Gmail</th>
                <th className="py-2.5 px-4 text-right">Assigned Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {sortedUsers.map((u) => {
                const isPrimary = normalizeInviteEmail(u.email || '') === ADMIN_EMAIL;
                const isSelf = u.uid === currentUser.uid;
                const role = getEffectiveAdminRole(u, isPrimary);
                return (
                  <tr key={u.uid}>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <Avatar src={u.avatarUrl} name={u.displayName} size="sm" />
                        <span className="font-medium text-neutral-900 dark:text-[#e9edef]">
                          {u.displayName}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 hidden sm:table-cell text-neutral-500 dark:text-[#8696a0]">
                      {u.email || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {isPrimary ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00a884]/15 text-[#008069] dark:text-[#25d366] text-[11px] font-semibold">
                          <Lock className="w-3 h-3" /> Primary Super Admin
                        </span>
                      ) : (
                        <select
                          disabled={!canManageRbac || isSelf || busyUid === u.uid}
                          value={role}
                          onChange={(e) => void handleRoleChange(u, e.target.value as AdminRole)}
                          className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-xs text-neutral-900 dark:text-[#e9edef] disabled:opacity-60"
                        >
                          <option value="super_admin">Super Admin</option>
                          <option value="moderator">Trust &amp; Safety</option>
                          <option value="support">Support Agent</option>
                          <option value="analyst">Read-Only Analyst</option>
                        </select>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Immutable Audit Log Timeline */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-sky-500" />
            <div>
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
                Immutable Audit Log ({filteredLogs.length})
              </h2>
              <p className="text-[11px] text-neutral-500 dark:text-[#8696a0]">
                Enforced append-only by Firestore security rules — entries cannot be edited or deleted
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleExportLogs}
            className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-[#202c33] text-xs font-medium text-neutral-700 dark:text-[#e9edef] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#1a252b] text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-[#8696a0]">
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4 hidden md:table-cell">Target</th>
                <th className="py-2.5 px-4 hidden lg:table-cell">Admin</th>
                <th className="py-2.5 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-neutral-500 dark:text-[#8696a0]">
                    No audit events recorded yet. Administrative actions will appear here automatically.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-neutral-50 dark:hover:bg-[#1a252b]/70">
                    <td className="py-2.5 px-4 whitespace-nowrap tabular-nums text-neutral-500 dark:text-[#8696a0]">
                      {formatShortDateTime(log.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-[#202c33] text-neutral-800 dark:text-[#e9edef] font-medium">
                        {formatAuditAction(log.action)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 hidden md:table-cell">
                      <span className="uppercase text-[10px] text-neutral-400 mr-1.5">
                        {log.targetType}
                      </span>
                      <span className="text-neutral-800 dark:text-[#d1d7db]">
                        {log.targetLabel || log.targetId.slice(0, 12)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 hidden lg:table-cell text-neutral-500 dark:text-[#8696a0]">
                      {log.adminEmail}
                    </td>
                    <td className="py-2.5 px-4 text-neutral-600 dark:text-[#aebac1] max-w-[260px] truncate">
                      {log.details || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
