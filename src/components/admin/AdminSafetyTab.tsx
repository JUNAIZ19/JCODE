import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Flag,
  Plus,
  ShieldAlert,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { AdminConfig, AdminRole, Report, ReportPriority, UserPublic } from '../../types/chat';
import {
  canPerformAdminAction,
  canSuspendTargetUser,
  formatShortDateTime,
  inferReportCategory,
  inferReportPriority,
} from '../../lib/adminConsole';

interface AdminSafetyTabProps {
  currentUser: UserPublic;
  currentRole: AdminRole;
  reports: Report[];
  userDirectory: Record<string, UserPublic>;
  config: AdminConfig;
  query: string;
  onUpdateReportStatus: (report: Report, status: 'open' | 'resolved' | 'dismissed') => Promise<void>;
  onDismissReport: (reportId: string) => Promise<void>;
  onSuspendUser: (user: UserPublic, durationHours: number | null) => Promise<void>;
  onBanUser: (user: UserPublic, ban: boolean) => Promise<void>;
  onSaveConfig: (patch: Partial<AdminConfig>, summary: string) => Promise<void>;
}

const PRIORITY_BADGE: Record<ReportPriority, string> = {
  critical: 'bg-red-600 text-white',
  high: 'bg-red-500/15 text-red-700 dark:text-red-300',
  medium: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  low: 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300',
};

export function AdminSafetyTab({
  currentUser,
  currentRole,
  reports,
  userDirectory,
  config,
  query,
  onUpdateReportStatus,
  onDismissReport,
  onSuspendUser,
  onBanUser,
  onSaveConfig,
}: AdminSafetyTabProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved' | 'dismissed'>('all');
  const [newDomain, setNewDomain] = useState('');
  const [newKeyword, setNewKeyword] = useState('');
  const [maxMsgs, setMaxMsgs] = useState(config.maxIdenticalMsgsPerMin);
  const [maxGroups, setMaxGroups] = useState(config.maxGroupsPerHour);
  const [maxInvites, setMaxInvites] = useState(config.maxDailyInvitesPerUser);
  const [autoFlag, setAutoFlag] = useState(config.autoFlagSpam);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canModerate = canPerformAdminAction(currentRole, 'moderate_reports');
  const canEditConfig = canPerformAdminAction(currentRole, 'edit_config');

  const filteredReports = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports.filter((r) => {
      const st = r.status || 'open';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (!q) return true;
      const targetName = userDirectory[r.targetUserId]?.displayName || r.targetUserId;
      const reporterName = userDirectory[r.reporterId]?.displayName || r.reporterId;
      return (
        r.reason.toLowerCase().includes(q) ||
        targetName.toLowerCase().includes(q) ||
        reporterName.toLowerCase().includes(q)
      );
    });
  }, [reports, statusFilter, query, userDirectory]);

  const runAction = async (key: string, fn: () => Promise<void>, okText?: string) => {
    setFeedback(null);
    setBusyKey(key);
    try {
      await fn();
      if (okText) setFeedback({ type: 'ok', text: okText });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Action failed.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddDomain = () => {
    const clean = newDomain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!clean) return;
    if (config.blockedDomains.includes(clean)) {
      setNewDomain('');
      return;
    }
    void runAction(
      'addDomain',
      () => onSaveConfig({ blockedDomains: [...config.blockedDomains, clean] }, `Blocked domain: ${clean}`),
      `Added blocked domain "${clean}".`
    ).then(() => setNewDomain(''));
  };

  const handleRemoveDomain = (domain: string) => {
    void runAction(
      `remDom:${domain}`,
      () =>
        onSaveConfig(
          { blockedDomains: config.blockedDomains.filter((d) => d !== domain) },
          `Removed blocked domain: ${domain}`
        )
    );
  };

  const handleAddKeyword = () => {
    const clean = newKeyword.trim().toLowerCase();
    if (!clean) return;
    if (config.blockedKeywords.includes(clean)) {
      setNewKeyword('');
      return;
    }
    void runAction(
      'addKw',
      () =>
        onSaveConfig(
          { blockedKeywords: [...config.blockedKeywords, clean] },
          `Blocked keyword: ${clean}`
        ),
      `Added banned keyword "${clean}".`
    ).then(() => setNewKeyword(''));
  };

  const handleRemoveKeyword = (kw: string) => {
    void runAction(
      `remKw:${kw}`,
      () =>
        onSaveConfig(
          { blockedKeywords: config.blockedKeywords.filter((k) => k !== kw) },
          `Removed blocked keyword: ${kw}`
        )
    );
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Report Center Ticket Queue */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
              Report Center ({filteredReports.length})
            </h2>
          </div>
          <div className="flex items-center gap-1">
            {(['all', 'open', 'resolved', 'dismissed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize ${
                  statusFilter === st
                    ? 'bg-[#00a884] text-white'
                    : 'bg-neutral-100 dark:bg-[#202c33] text-neutral-600 dark:text-[#aebac1]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="p-4 space-y-2.5">
          {filteredReports.length === 0 ? (
            <div className="py-8 text-center text-xs text-neutral-500 dark:text-[#8696a0]">
              Queue is clear. No matching reports found.
            </div>
          ) : (
            filteredReports.map((r) => {
              const category = r.category || inferReportCategory(r.reason);
              const priority = r.priority || inferReportPriority(category);
              const status = r.status || 'open';
              const target = userDirectory[r.targetUserId];
              const reporter = userDirectory[r.reporterId];
              const canTarget =
                target && canSuspendTargetUser({ targetUser: target, adminUid: currentUser.uid });

              return (
                <div
                  key={r.id}
                  className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1a252b] p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${PRIORITY_BADGE[priority]}`}>
                          {priority}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-neutral-200 dark:bg-[#2a3942] text-[10px] font-medium uppercase text-neutral-700 dark:text-[#e9edef]">
                          {category}
                        </span>
                        <span className="px-2 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 text-[10px] font-medium capitalize text-neutral-600 dark:text-[#aebac1]">
                          {status}
                        </span>
                      </div>
                      <div className="mt-1.5 text-xs font-semibold text-neutral-900 dark:text-[#e9edef]">
                        Reported: {target?.displayName || r.targetUserId.slice(0, 12)}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-[#8696a0]">
                        Filed by {reporter?.displayName || r.reporterId.slice(0, 12)} · {formatShortDateTime(r.createdAt)}
                      </div>
                    </div>

                    {canModerate && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {canTarget && target && !target.isSuspended && (
                          <button
                            type="button"
                            disabled={busyKey === `sus:${r.id}`}
                            onClick={() =>
                              void runAction(
                                `sus:${r.id}`,
                                () => onSuspendUser(target, 24),
                                `Suspended ${target.displayName} for 24h.`
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[11px] font-medium"
                          >
                            Suspend 24h
                          </button>
                        )}
                        {canTarget && target && !target.isBanned && (
                          <button
                            type="button"
                            disabled={busyKey === `ban:${r.id}`}
                            onClick={() =>
                              void runAction(
                                `ban:${r.id}`,
                                () => onBanUser(target, true),
                                `Permanently banned ${target.displayName}.`
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-medium inline-flex items-center gap-1"
                          >
                            <Ban className="w-3 h-3" />
                            Ban
                          </button>
                        )}
                        {status === 'open' && (
                          <button
                            type="button"
                            disabled={busyKey === `res:${r.id}`}
                            onClick={() =>
                              void runAction(`res:${r.id}`, () =>
                                onUpdateReportStatus(r, 'resolved')
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Resolve
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyKey === `del:${r.id}`}
                          onClick={() =>
                            void runAction(`del:${r.id}`, () => onDismissReport(r.id))
                          }
                          title="Delete report"
                          className="p-1.5 rounded-lg text-neutral-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-neutral-700 dark:text-[#d1d7db] leading-relaxed">
                    {r.reason}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Spam & Rate-Limit Rules Engine */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#00a884]" />
          <div>
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
              Spam &amp; Rate-Limit Rules Engine
            </h2>
            <p className="text-[11px] text-neutral-500 dark:text-[#8696a0]">
              Automated thresholds to protect workspace integrity
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-neutral-600 dark:text-[#aebac1]">Max identical msgs / min</span>
            <input
              type="number"
              min={1}
              max={1000}
              disabled={!canEditConfig}
              value={maxMsgs}
              onChange={(e) => setMaxMsgs(Number(e.target.value) || 1)}
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef] tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-neutral-600 dark:text-[#aebac1]">Max groups created / hour</span>
            <input
              type="number"
              min={1}
              max={200}
              disabled={!canEditConfig}
              value={maxGroups}
              onChange={(e) => setMaxGroups(Number(e.target.value) || 1)}
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef] tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-neutral-600 dark:text-[#aebac1]">Max daily invites / user</span>
            <input
              type="number"
              min={1}
              max={500}
              disabled={!canEditConfig}
              value={maxInvites}
              onChange={(e) => setMaxInvites(Number(e.target.value) || 1)}
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef] tabular-nums"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-[#d1d7db] cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEditConfig}
              checked={autoFlag}
              onChange={(e) => setAutoFlag(e.target.checked)}
              className="rounded border-neutral-300 text-[#00a884] focus:ring-[#00a884]"
            />
            Automatically flag accounts breaching rate limits
          </label>
          {canEditConfig && (
            <button
              type="button"
              disabled={busyKey === 'saveRules'}
              onClick={() =>
                void runAction(
                  'saveRules',
                  () =>
                    onSaveConfig(
                      {
                        maxIdenticalMsgsPerMin: Math.min(1000, Math.max(1, maxMsgs)),
                        maxGroupsPerHour: Math.min(200, Math.max(1, maxGroups)),
                        maxDailyInvitesPerUser: Math.min(500, Math.max(1, maxInvites)),
                        autoFlagSpam: autoFlag,
                      },
                      `Updated rate limits (${maxMsgs}/min, ${maxGroups} groups/hr)`
                    ),
                  'Rate-limit rules saved.'
                )
              }
              className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-white text-xs font-medium disabled:opacity-60"
            >
              {busyKey === 'saveRules' ? 'Saving...' : 'Save Rules'}
            </button>
          )}
        </div>
      </div>

      {/* Blocked Domains & Banned Keywords CRUD */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-500" />
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
              Blocked Phishing Domains ({config.blockedDomains.length})
            </h3>
          </div>
          {canEditConfig && (
            <div className="flex gap-2">
              <input
                type="text"
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddDomain()}
                placeholder="example-phish.com"
                className="flex-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-xs text-neutral-900 dark:text-[#e9edef]"
              />
              <button
                type="button"
                onClick={handleAddDomain}
                className="px-3 py-2 rounded-xl bg-[#00a884] text-white text-xs font-medium inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
            {config.blockedDomains.length === 0 ? (
              <span className="text-xs text-neutral-500">No blocked domains added yet.</span>
            ) : (
              config.blockedDomains.map((d) => (
                <span
                  key={d}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-300 text-xs font-mono"
                >
                  {d}
                  {canEditConfig && (
                    <button type="button" onClick={() => handleRemoveDomain(d)} aria-label={`Remove ${d}`}>
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
              Banned Keywords ({config.blockedKeywords.length})
            </h3>
          </div>
          {canEditConfig && (
            <div className="flex gap-2">
              <input
                type="text"
                value={newKeyword}
                onChange={(e) => setNewKeyword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddKeyword()}
                placeholder="Enter banned phrase..."
                className="flex-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-xs text-neutral-900 dark:text-[#e9edef]"
              />
              <button
                type="button"
                onClick={handleAddKeyword}
                className="px-3 py-2 rounded-xl bg-[#00a884] text-white text-xs font-medium inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
            {config.blockedKeywords.length === 0 ? (
              <span className="text-xs text-neutral-500">No banned keywords added yet.</span>
            ) : (
              config.blockedKeywords.map((kw) => (
                <span
                  key={kw}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/35 text-amber-700 dark:text-amber-300 text-xs"
                >
                  {kw}
                  {canEditConfig && (
                    <button type="button" onClick={() => handleRemoveKeyword(kw)} aria-label={`Remove ${kw}`}>
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
