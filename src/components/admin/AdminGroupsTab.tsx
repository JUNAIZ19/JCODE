import React, { useMemo, useState } from 'react';
import {
  BadgeCheck,
  Lock,
  ShieldOff,
  Snowflake,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { AdminRole, Channel, Chat, UserPublic } from '../../types/chat';
import { Avatar } from '../Avatar';
import { canPerformAdminAction, formatShortDate } from '../../lib/adminConsole';

interface AdminGroupsTabProps {
  currentRole: AdminRole;
  chats: Chat[];
  channels: Channel[];
  userDirectory: Record<string, UserPublic>;
  query: string;
  onToggleFreezeGroup: (chat: Chat, freeze: boolean) => Promise<void>;
  onDissolveGroup: (chat: Chat) => Promise<void>;
  onDemoteGroupAdmin: (chat: Chat, memberUid: string) => Promise<void>;
  onToggleVerifyChannel?: (channel: Channel) => Promise<void>;
  onDeleteChannel?: (channel: Channel) => Promise<void>;
}

export function AdminGroupsTab({
  currentRole,
  chats,
  channels,
  userDirectory,
  query,
  onToggleFreezeGroup,
  onDissolveGroup,
  onDemoteGroupAdmin,
  onToggleVerifyChannel,
  onDeleteChannel,
}: AdminGroupsTabProps) {
  const [managingGroup, setManagingGroup] = useState<Chat | null>(null);
  const [dissolveTarget, setDissolveTarget] = useState<Chat | null>(null);
  const [deleteChannelTarget, setDeleteChannelTarget] = useState<Channel | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canModerate = canPerformAdminAction(currentRole, 'moderate_group');
  const canDissolve = canPerformAdminAction(currentRole, 'dissolve_group');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chats
      .filter((c) => c.type === 'group' || c.type === 'announcement')
      .filter((c) => {
        if (!q) return true;
        const creator = userDirectory[c.createdBy]?.displayName || '';
        return (
          (c.title || '').toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          creator.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.participantIds?.length || 0) - (a.participantIds?.length || 0));
  }, [chats, query, userDirectory]);

  const filteredChannels = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q)
    );
  }, [channels, query]);

  const liveManaging = managingGroup
    ? chats.find((c) => c.id === managingGroup.id) || managingGroup
    : null;

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setErrorMsg(null);
    setBusyKey(key);
    try {
      await fn();
      setDissolveTarget(null);
      setDeleteChannelTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Moderation action failed.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1a252b] px-4 py-2.5 flex items-center gap-2 text-xs text-neutral-600 dark:text-[#aebac1]">
        <Lock className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
        <span>
          Metadata-only view: group names, membership, admins, and status are shown. Private group messages remain end-to-end encrypted and inaccessible.
        </span>
      </div>

      {errorMsg && (
        <div className="px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Groups Directory */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
            Groups &amp; Announcement Chats ({groups.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#1a252b] text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-[#8696a0]">
                <th className="py-3 px-4">Group</th>
                <th className="py-3 px-4 hidden md:table-cell">Creator</th>
                <th className="py-3 px-4">Members</th>
                <th className="py-3 px-4 hidden lg:table-cell">Created</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {groups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-neutral-500 dark:text-[#8696a0]">
                    No groups or announcement chats found.
                  </td>
                </tr>
              ) : (
                groups.map((group) => {
                  const creator = userDirectory[group.createdBy];
                  const frozen = Boolean(group.isFrozen);
                  return (
                    <tr key={group.id} className="hover:bg-neutral-50 dark:hover:bg-[#1a252b]/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar src={group.avatarUrl} name={group.title || 'Group'} size="sm" />
                          <div className="min-w-0">
                            <div className="font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                              {group.title || 'Untitled Group'}
                            </div>
                            <div className="text-[10px] font-mono text-neutral-400 truncate max-w-[160px]">
                              {group.id}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell text-neutral-700 dark:text-[#d1d7db]">
                        {creator?.displayName || group.createdBy.slice(0, 10)}
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-neutral-400" />
                          {group.participantIds?.length || 0}
                        </span>
                      </td>
                      <td className="py-3 px-4 hidden lg:table-cell text-neutral-500 dark:text-[#8696a0] tabular-nums">
                        {formatShortDate(group.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${
                            frozen
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {frozen ? 'Frozen' : 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canModerate && (
                            <>
                              <button
                                type="button"
                                onClick={() => setManagingGroup(group)}
                                className="px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-medium text-neutral-700 dark:text-[#e9edef] hover:bg-neutral-100 dark:hover:bg-[#202c33]"
                              >
                                Admins ({group.adminIds?.length || 0})
                              </button>
                              <button
                                type="button"
                                disabled={busyKey === `fr:${group.id}`}
                                onClick={() =>
                                  void runAction(`fr:${group.id}`, () =>
                                    onToggleFreezeGroup(group, !frozen)
                                  )
                                }
                                className={`px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-60 ${
                                  frozen
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                                }`}
                              >
                                <Snowflake className="w-3 h-3" />
                                {frozen ? 'Unfreeze' : 'Freeze'}
                              </button>
                            </>
                          )}
                          {canDissolve && (
                            <button
                              type="button"
                              onClick={() => setDissolveTarget(group)}
                              title="Dissolve group"
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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

      {/* Channels Control */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
            Broadcast Channels ({filteredChannels.length})
          </h2>
        </div>
        {filteredChannels.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500 dark:text-[#8696a0]">
            No broadcast channels created yet.
          </div>
        ) : (
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
            {filteredChannels.map((ch) => (
              <div key={ch.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={ch.avatarUrl} name={ch.name} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-xs font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                      {ch.name}
                      {ch.verified && <BadgeCheck className="w-3.5 h-3.5 text-[#00a884] shrink-0" />}
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-[#8696a0] tabular-nums">
                      {(ch.followerCount || 0).toLocaleString()} followers
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onToggleVerifyChannel && canModerate && (
                    <button
                      type="button"
                      disabled={busyKey === `chv:${ch.id}`}
                      onClick={() =>
                        void runAction(`chv:${ch.id}`, () => onToggleVerifyChannel(ch))
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                        ch.verified
                          ? 'bg-neutral-100 dark:bg-[#202c33] text-neutral-700 dark:text-[#aebac1]'
                          : 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]'
                      }`}
                    >
                      {ch.verified ? 'Unverify' : 'Verify'}
                    </button>
                  )}
                  {onDeleteChannel && canDissolve && (
                    <button
                      type="button"
                      onClick={() => setDeleteChannelTarget(ch)}
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Group Admins Modal */}
      {liveManaging && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
                  Manage Admins: {liveManaging.title || 'Group'}
                </h3>
                <p className="text-[11px] text-neutral-500 dark:text-[#aebac1]">
                  Demote group administrators without viewing messages
                </p>
              </div>
              <button type="button" onClick={() => setManagingGroup(null)}>
                <X className="w-4 h-4 text-neutral-500" />
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-neutral-200 dark:divide-neutral-700">
              {(liveManaging.adminIds || []).length === 0 ? (
                <p className="py-6 text-center text-xs text-neutral-500">
                  No delegated group admins assigned.
                </p>
              ) : (
                (liveManaging.adminIds || []).map((adminId) => {
                  const member = userDirectory[adminId];
                  const isCreator = adminId === liveManaging.createdBy;
                  return (
                    <div key={adminId} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={member?.avatarUrl} name={member?.displayName || adminId} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-neutral-900 dark:text-[#e9edef] truncate">
                            {member?.displayName || adminId.slice(0, 12)}
                          </div>
                          <div className="text-[10px] text-neutral-500">
                            {isCreator ? 'Creator' : 'Group Admin'}
                          </div>
                        </div>
                      </div>
                      {!isCreator && (
                        <button
                          type="button"
                          disabled={busyKey === `dem:${liveManaging.id}:${adminId}`}
                          onClick={() =>
                            void runAction(`dem:${liveManaging.id}:${adminId}`, () =>
                              onDemoteGroupAdmin(liveManaging, adminId)
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-300 text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <UserMinus className="w-3 h-3" />
                          Demote
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dissolve Group Confirm */}
      {dissolveTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-950/50 text-red-600 flex items-center justify-center shrink-0">
                <ShieldOff className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
                  Dissolve group?
                </h3>
                <p className="text-xs text-neutral-600 dark:text-[#aebac1] mt-1">
                  "{dissolveTarget.title || 'Untitled Group'}" will be permanently removed for all members.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDissolveTarget(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-[#e9edef]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyKey === `del:${dissolveTarget.id}`}
                onClick={() =>
                  void runAction(`del:${dissolveTarget.id}`, () => onDissolveGroup(dissolveTarget))
                }
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium disabled:opacity-60"
              >
                {busyKey ? 'Deleting...' : 'Dissolve group'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Channel Confirm */}
      {deleteChannelTarget && onDeleteChannel && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-2xl p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
              Delete channel "{deleteChannelTarget.name}"?
            </h3>
            <p className="text-xs text-neutral-600 dark:text-[#aebac1]">
              This channel and its updates will be permanently deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteChannelTarget(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-[#e9edef]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyKey === `dch:${deleteChannelTarget.id}`}
                onClick={() =>
                  void runAction(`dch:${deleteChannelTarget.id}`, () =>
                    onDeleteChannel(deleteChannelTarget)
                  )
                }
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
