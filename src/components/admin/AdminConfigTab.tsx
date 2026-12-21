import React, { useState } from 'react';
import {
  Bell,
  Megaphone,
  Settings2,
  Smartphone,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import {
  AdminConfig,
  AdminRole,
  BroadcastCohort,
  BroadcastSeverity,
  SystemBroadcast,
} from '../../types/chat';
import { canPerformAdminAction, formatShortDateTime } from '../../lib/adminConsole';

interface AdminConfigTabProps {
  currentRole: AdminRole;
  config: AdminConfig;
  broadcasts: SystemBroadcast[];
  onSaveConfig: (patch: Partial<AdminConfig>, summary: string) => Promise<void>;
  onPublishBroadcast: (payload: {
    title: string;
    body: string;
    cohort: BroadcastCohort;
    severity: BroadcastSeverity;
  }) => Promise<void>;
  onDeleteBroadcast: (broadcast: SystemBroadcast) => Promise<void>;
}

export function AdminConfigTab({
  currentRole,
  config,
  broadcasts,
  onSaveConfig,
  onPublishBroadcast,
  onDeleteBroadcast,
}: AdminConfigTabProps) {
  const canEdit = canPerformAdminAction(currentRole, 'edit_config');
  const canBroadcast = canPerformAdminAction(currentRole, 'send_broadcast');

  const [maxUploadMb, setMaxUploadMb] = useState(config.maxUploadSizeMb);
  const [maxForward, setMaxForward] = useState(config.maxForwardLimit);
  const [extensions, setExtensions] = useState(config.allowedFileExtensions.join(', '));
  const [minIos, setMinIos] = useState(config.minVersionIos);
  const [minAndroid, setMinAndroid] = useState(config.minVersionAndroid);

  const [bTitle, setBTitle] = useState('');
  const [bBody, setBBody] = useState('');
  const [bCohort, setBCohort] = useState<BroadcastCohort>('all');
  const [bSeverity, setBSeverity] = useState<BroadcastSeverity>('info');

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const runAction = async (key: string, fn: () => Promise<void>, okText?: string) => {
    setFeedback(null);
    setBusyKey(key);
    try {
      await fn();
      if (okText) setFeedback({ type: 'ok', text: okText });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setBusyKey(null);
    }
  };

  const featureFlags: Array<{
    key: keyof Pick<
      AdminConfig,
      'featureVideoCalls' | 'featureStatuses' | 'featureVoiceNotes' | 'featurePayments' | 'featureChannels'
    >;
    label: string;
    description: string;
  }> = [
    { key: 'featureVideoCalls', label: 'Video Calls', description: 'Allow WebRTC video calling across chats.' },
    { key: 'featureStatuses', label: 'Status / Stories', description: 'Enable 24-hour status updates in Updates tab.' },
    { key: 'featureVoiceNotes', label: 'Voice Notes', description: 'Allow recording and sending voice messages.' },
    { key: 'featureChannels', label: 'Public Channels', description: 'Enable broadcast channels and reactions.' },
    { key: 'featurePayments', label: 'In-App Payments', description: 'Reserved toggle for peer payment rollouts.' },
  ];

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bTitle.trim() || !bBody.trim()) return;
    await runAction(
      'broadcast',
      async () => {
        await onPublishBroadcast({
          title: bTitle.trim().slice(0, 120),
          body: bBody.trim().slice(0, 1000),
          cohort: bCohort,
          severity: bSeverity,
        });
        setBTitle('');
        setBBody('');
      },
      'System broadcast published to workspace.'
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

      {/* Global Controls & Force Update Manager */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4 space-y-4">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-[#00a884]" />
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
              Global Upload &amp; Messaging Controls
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-neutral-600 dark:text-[#aebac1]">Max Upload Size (MB)</span>
              <input
                type="number"
                min={1}
                max={2048}
                disabled={!canEdit}
                value={maxUploadMb}
                onChange={(e) => setMaxUploadMb(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef] tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-neutral-600 dark:text-[#aebac1]">Forward Limit (chats)</span>
              <input
                type="number"
                min={1}
                max={50}
                disabled={!canEdit}
                value={maxForward}
                onChange={(e) => setMaxForward(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef] tabular-nums"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="text-neutral-600 dark:text-[#aebac1]">Allowed Extensions (comma separated)</span>
            <input
              type="text"
              disabled={!canEdit}
              value={extensions}
              onChange={(e) => setExtensions(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef] font-mono text-[11px]"
            />
          </label>
          {canEdit && (
            <button
              type="button"
              disabled={busyKey === 'global'}
              onClick={() => {
                const parsedExt = extensions
                  .split(',')
                  .map((s) => s.trim().toLowerCase().replace(/^\./, ''))
                  .filter(Boolean)
                  .slice(0, 50);
                void runAction(
                  'global',
                  () =>
                    onSaveConfig(
                      {
                        maxUploadSizeMb: Math.min(2048, Math.max(1, maxUploadMb)),
                        maxForwardLimit: Math.min(50, Math.max(1, maxForward)),
                        allowedFileExtensions: parsedExt,
                      },
                      `Updated global controls (${maxUploadMb}MB max, forward limit ${maxForward})`
                    ),
                  'Global controls saved.'
                );
              }}
              className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-white text-xs font-medium disabled:opacity-60"
            >
              {busyKey === 'global' ? 'Saving...' : 'Save Global Controls'}
            </button>
          )}
        </div>

        {/* Force Update Manager */}
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4 space-y-4">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-sky-500" />
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
              Force Update Manager
            </h2>
          </div>
          <p className="text-xs text-neutral-500 dark:text-[#8696a0]">
            Define minimum supported mobile client versions enforced on client startup.
          </p>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-neutral-600 dark:text-[#aebac1]">Minimum iOS Version</span>
              <input
                type="text"
                disabled={!canEdit}
                value={minIos}
                onChange={(e) => setMinIos(e.target.value)}
                placeholder="1.0.0"
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef] font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-neutral-600 dark:text-[#aebac1]">Minimum Android Version</span>
              <input
                type="text"
                disabled={!canEdit}
                value={minAndroid}
                onChange={(e) => setMinAndroid(e.target.value)}
                placeholder="1.0.0"
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef] font-mono"
              />
            </label>
          </div>
          {canEdit && (
            <button
              type="button"
              disabled={busyKey === 'versions'}
              onClick={() =>
                void runAction(
                  'versions',
                  () =>
                    onSaveConfig(
                      {
                        minVersionIos: minIos.trim().slice(0, 24) || '1.0.0',
                        minVersionAndroid: minAndroid.trim().slice(0, 24) || '1.0.0',
                      },
                      `Updated min versions (iOS ${minIos}, Android ${minAndroid})`
                    ),
                  'Minimum app versions saved.'
                )
              }
              className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-white text-xs font-medium disabled:opacity-60"
            >
              {busyKey === 'versions' ? 'Saving...' : 'Save Version Policy'}
            </button>
          )}
        </div>
      </div>

      {/* Feature Flags */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4 space-y-3">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
          Global Feature Flags
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {featureFlags.map((flag) => {
            const enabled = Boolean(config[flag.key]);
            return (
              <button
                key={flag.key}
                type="button"
                disabled={!canEdit || busyKey === flag.key}
                onClick={() =>
                  void runAction(
                    flag.key,
                    () =>
                      onSaveConfig(
                        { [flag.key]: !enabled },
                        `${!enabled ? 'Enabled' : 'Disabled'} feature flag: ${flag.label}`
                      )
                  )
                }
                className="text-left rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1a252b] p-3 flex items-center justify-between gap-3 hover:border-[#00a884]/40 transition-colors disabled:opacity-60"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-neutral-900 dark:text-[#e9edef]">
                    {flag.label}
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-[#8696a0] leading-snug">
                    {flag.description}
                  </div>
                </div>
                {enabled ? (
                  <ToggleRight className="w-7 h-7 text-[#00a884] shrink-0" />
                ) : (
                  <ToggleLeft className="w-7 h-7 text-neutral-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* System Broadcast Composer & History */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <form
          onSubmit={handlePublish}
          className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
              Publish System Broadcast
            </h2>
          </div>
          <input
            type="text"
            required
            disabled={!canBroadcast}
            value={bTitle}
            onChange={(e) => setBTitle(e.target.value)}
            maxLength={120}
            placeholder="Announcement title..."
            className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-xs text-neutral-900 dark:text-[#e9edef]"
          />
          <textarea
            rows={3}
            required
            disabled={!canBroadcast}
            value={bBody}
            onChange={(e) => setBBody(e.target.value)}
            maxLength={1000}
            placeholder="Message shown as an official banner inside jcode..."
            className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-xs text-neutral-900 dark:text-[#e9edef] resize-none"
          />
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <select
              disabled={!canBroadcast}
              value={bCohort}
              onChange={(e) => setBCohort(e.target.value as BroadcastCohort)}
              className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef]"
            >
              <option value="all">Cohort: All users</option>
              <option value="verified">Cohort: Verified users</option>
              <option value="admins">Cohort: Admins only</option>
            </select>
            <select
              disabled={!canBroadcast}
              value={bSeverity}
              onChange={(e) => setBSeverity(e.target.value as BroadcastSeverity)}
              className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef]"
            >
              <option value="info">Severity: Info</option>
              <option value="warning">Severity: Warning</option>
              <option value="critical">Severity: Critical</option>
            </select>
          </div>
          {canBroadcast && (
            <button
              type="submit"
              disabled={busyKey === 'broadcast' || !bTitle.trim() || !bBody.trim()}
              className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Bell className="w-3.5 h-3.5" />
              {busyKey === 'broadcast' ? 'Publishing...' : 'Send Broadcast'}
            </button>
          )}
        </form>

        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
            Broadcast History ({broadcasts.length})
          </h2>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {broadcasts.length === 0 ? (
              <p className="text-xs text-neutral-500 py-6 text-center">
                No announcements published yet.
              </p>
            ) : (
              broadcasts.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1a252b] p-3 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-neutral-900 dark:text-[#e9edef]">
                        {b.title}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-[#2a3942] uppercase font-medium">
                        {b.cohort}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 uppercase font-medium">
                        {b.severity || 'info'}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-600 dark:text-[#aebac1] mt-1">
                      {b.body}
                    </p>
                    <div className="text-[10px] text-neutral-400 mt-1">
                      {formatShortDateTime(b.createdAt)}
                    </div>
                  </div>
                  {canBroadcast && (
                    <button
                      type="button"
                      disabled={busyKey === `delB:${b.id}`}
                      onClick={() => void runAction(`delB:${b.id}`, () => onDeleteBroadcast(b))}
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
