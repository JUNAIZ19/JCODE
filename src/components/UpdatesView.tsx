import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  Image as ImageIcon,
  MoreVertical,
  Plus,
  Send,
  Trash2,
  Type,
  Users,
  X,
} from 'lucide-react';
import { Channel, ChannelUpdate, StatusUpdate, UserPublic } from '../types/chat';
import { Avatar } from './Avatar';
import { uploadMediaFile } from '../lib/uploadMedia';
import { canDeleteChannel } from '../lib/groupDelete';
import { isUserOnline } from '../lib/presence';
import {
  computeChannelFollowState,
  filterActiveStatuses,
  groupFriendStatusesByAuthor,
} from '../lib/updatesLogic';

interface UpdatesViewProps {
  currentUser: UserPublic;
  statuses: StatusUpdate[];
  channels: Channel[];
  channelUpdates: Record<string, ChannelUpdate[]>;
  userDirectory: Record<string, UserPublic>;
  onlineIds: Set<string>;
  onCreateStatus: (payload: {
    type: 'text' | 'image' | 'video';
    content: string;
    mediaUrl?: string;
    bgColor?: string;
    privacy: 'everyone' | 'contacts' | 'except';
  }) => Promise<void>;
  onViewStatus: (status: StatusUpdate) => Promise<void>;
  onReactStatus: (status: StatusUpdate, emoji: string) => Promise<void>;
  onReplyStatus: (status: StatusUpdate, text: string) => Promise<void>;
  onDeleteStatus: (statusId: string) => Promise<void>;
  onCreateChannel: (name: string, description: string, avatarUrl?: string) => Promise<void>;
  onToggleFollowChannel: (channel: Channel) => Promise<void>;
  onPostChannelUpdate: (channelId: string, text: string, mediaUrl?: string) => Promise<void>;
  onReactChannelUpdate: (channelId: string, update: ChannelUpdate, emoji: string) => Promise<void>;
  onOpenChannelFeed: (channelId: string) => void;
  onDeleteChannel: (channel: Channel) => Promise<void>;
  isAppAdmin?: boolean;
  maxUploadSizeMb?: number;
  featureStatuses?: boolean;
  featureChannels?: boolean;
}

const STATUS_COLORS = ['#008069', '#1d4ed8', '#7c3aed', '#be123c', '#0f172a', '#b45309'];
const STATUS_REACTIONS = ['😍', '😂', '😮', '👏', '🔥', '❤️'];

export function UpdatesView({
  currentUser,
  statuses,
  channels,
  channelUpdates,
  userDirectory,
  onlineIds,
  onCreateStatus,
  onViewStatus,
  onReactStatus,
  onReplyStatus,
  onDeleteStatus,
  onCreateChannel,
  onToggleFollowChannel,
  onPostChannelUpdate,
  onReactChannelUpdate,
  onOpenChannelFeed,
  onDeleteChannel,
  isAppAdmin = false,
  maxUploadSizeMb = 250,
  featureStatuses = true,
  featureChannels = true,
}: UpdatesViewProps) {
  // Store active story playlist + active status ID so viewer always reads live status updates
  const [viewerPlaylistIds, setViewerPlaylistIds] = useState<string[]>([]);
  const [activeStatusId, setActiveStatusId] = useState<string | null>(null);
  const [showViewers, setShowViewers] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);

  const [showCreateStatus, setShowCreateStatus] = useState(false);
  const [statusMode, setStatusMode] = useState<'text' | 'media'>('text');
  const [statusText, setStatusText] = useState('');
  const [statusBg, setStatusBg] = useState(STATUS_COLORS[0]);
  const [statusPrivacy, setStatusPrivacy] = useState<'everyone' | 'contacts' | 'except'>('everyone');
  const [statusMediaFile, setStatusMediaFile] = useState<File | null>(null);
  const [statusMediaPreview, setStatusMediaPreview] = useState<string>('');
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [chName, setChName] = useState('');
  const [chDesc, setChDesc] = useState('');
  const [savingChannel, setSavingChannel] = useState(false);
  const [channelError, setChannelError] = useState<string | null>(null);

  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [channelPostText, setChannelPostText] = useState('');
  const [channelPostFile, setChannelPostFile] = useState<File | null>(null);
  const [channelPostPreview, setChannelPostPreview] = useState<string>('');
  const [postingChannelUpdate, setPostingChannelUpdate] = useState(false);
  const [channelPostError, setChannelPostError] = useState<string | null>(null);

  const [channelMenuId, setChannelMenuId] = useState<string | null>(null);
  const [confirmDeleteChannel, setConfirmDeleteChannel] = useState<Channel | null>(null);
  const [deletingChannel, setDeletingChannel] = useState(false);
  const [reactingUpdateId, setReactingUpdateId] = useState<string | null>(null);

  const statusFileRef = useRef<HTMLInputElement>(null);
  const channelFileRef = useRef<HTMLInputElement>(null);

  const activeStatuses = useMemo(() => filterActiveStatuses(statuses), [statuses]);

  const myStatuses = useMemo(
    () =>
      activeStatuses
        .filter((s) => s.authorId === currentUser.uid)
        .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0)),
    [activeStatuses, currentUser.uid]
  );

  const friendStatusGroups = useMemo(
    () => groupFriendStatusesByAuthor(activeStatuses, currentUser.uid),
    [activeStatuses, currentUser.uid]
  );

  const activeStatus = useMemo(
    () => (activeStatusId ? activeStatuses.find((s) => s.id === activeStatusId) || null : null),
    [activeStatuses, activeStatusId]
  );

  const activePlaylist = useMemo(() => {
    const existing = viewerPlaylistIds
      .map((id) => activeStatuses.find((s) => s.id === id))
      .filter((s): s is StatusUpdate => Boolean(s));
    if (existing.length > 0) return existing;
    return activeStatus ? [activeStatus] : [];
  }, [viewerPlaylistIds, activeStatuses, activeStatus]);

  const activePlaylistIndex = activeStatus
    ? Math.max(0, activePlaylist.findIndex((s) => s.id === activeStatus.id))
    : -1;

  const selectedChannel = useMemo(
    () => channels.find((c) => c.id === selectedChannelId) || null,
    [channels, selectedChannelId]
  );

  const markStatusViewedIfNeeded = (st: StatusUpdate) => {
    if (st.authorId !== currentUser.uid && !(st.viewerIds || []).includes(currentUser.uid)) {
      void onViewStatus(st).catch(() => {});
    }
  };

  const openPlaylistAt = (list: StatusUpdate[], index = 0) => {
    const clamped = list[Math.max(0, Math.min(index, list.length - 1))];
    if (!clamped) return;
    setViewerPlaylistIds(list.map((s) => s.id));
    setActiveStatusId(clamped.id);
    setShowViewers(false);
    setViewerError(null);
    markStatusViewedIfNeeded(clamped);
  };

  const closeStatusViewer = () => {
    setActiveStatusId(null);
    setViewerPlaylistIds([]);
    setShowViewers(false);
    setViewerError(null);
  };

  const goToRelativeStory = (delta: number) => {
    if (activePlaylist.length === 0 || activePlaylistIndex < 0) {
      closeStatusViewer();
      return;
    }
    const nextIdx = activePlaylistIndex + delta;
    if (nextIdx < 0 || nextIdx >= activePlaylist.length) {
      if (delta > 0) closeStatusViewer();
      return;
    }
    const nextSt = activePlaylist[nextIdx];
    setActiveStatusId(nextSt.id);
    setShowViewers(false);
    setViewerError(null);
    markStatusViewedIfNeeded(nextSt);
  };

  const clearStatusMediaPreview = () => {
    if (statusMediaPreview) URL.revokeObjectURL(statusMediaPreview);
    setStatusMediaPreview('');
    setStatusMediaFile(null);
  };

  const clearChannelMediaPreview = () => {
    if (channelPostPreview) URL.revokeObjectURL(channelPostPreview);
    setChannelPostPreview('');
    setChannelPostFile(null);
  };

  const handleCreateStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    if (statusMode === 'text' && !statusText.trim()) {
      setStatusError('Please enter text for your status.');
      return;
    }
    if (statusMode === 'media' && !statusMediaFile) {
      setStatusError('Please select a photo or video.');
      return;
    }

    setSavingStatus(true);
    try {
      if (statusMode === 'media' && statusMediaFile) {
        const uploaded = await uploadMediaFile(statusMediaFile, { maxSizeMb: maxUploadSizeMb });
        const type = uploaded.mimeType.startsWith('video/') ? 'video' : 'image';
        await onCreateStatus({
          type,
          content: statusText.trim(),
          mediaUrl: uploaded.url,
          privacy: statusPrivacy,
        });
      } else {
        await onCreateStatus({
          type: 'text',
          content: statusText.trim(),
          bgColor: statusBg,
          privacy: statusPrivacy,
        });
      }
      setStatusText('');
      clearStatusMediaPreview();
      setShowCreateStatus(false);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to post status update.');
    } finally {
      setSavingStatus(false);
    }
  };

  if (selectedChannel) {
    const updates = channelUpdates[selectedChannel.id] || [];
    const { isFollowing } = computeChannelFollowState(selectedChannel, currentUser.uid);
    const isCreator = selectedChannel.createdBy === currentUser.uid;

    return (
      <div className="flex flex-col h-full bg-white dark:bg-[#111b21]">
        <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                clearChannelMediaPreview();
                setChannelPostError(null);
                setSelectedChannelId(null);
              }}
              aria-label="Back to updates"
              className="min-h-[40px] min-w-[40px] -ml-2 rounded-full hover:bg-neutral-100 dark:hover:bg-[#202c33] flex items-center justify-center"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <Avatar src={selectedChannel.avatarUrl} name={selectedChannel.name} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-semibold font-display truncate text-neutral-900 dark:text-[#e9edef]">
                  {selectedChannel.name}
                </h2>
                {selectedChannel.verified && <BadgeCheck className="w-4 h-4 text-[#00a884] shrink-0" />}
              </div>
              <p className="text-xs text-neutral-500 tabular-nums">
                {(selectedChannel.followerCount || 0).toLocaleString()} followers
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void onToggleFollowChannel(selectedChannel)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                isFollowing
                  ? 'bg-neutral-100 dark:bg-[#202c33] text-neutral-700 dark:text-[#e9edef]'
                  : 'bg-[#00a884] text-white hover:bg-[#008f72]'
              }`}
            >
              {isFollowing ? 'Following' : 'Follow'}
            </button>
            {canDeleteChannel({ channel: selectedChannel, currentUid: currentUser.uid, isAppAdmin }) && (
              <button
                type="button"
                onClick={() => setConfirmDeleteChannel(selectedChannel)}
                aria-label={`Delete ${selectedChannel.name}`}
                title="Delete channel"
                className="min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 wa-wallpaper-default">
          {updates.length === 0 ? (
            <div className="text-center py-10 text-xs text-neutral-500 dark:text-[#8696a0]">
              No updates posted in this channel yet.
            </div>
          ) : (
            updates.map((upd) => (
              <div
                key={upd.id}
                className="bg-white dark:bg-[#202c33] rounded-2xl p-4 shadow-xs border border-neutral-200/70 dark:border-neutral-800 space-y-2.5"
              >
                {upd.mediaUrl && (
                  <img
                    src={upd.mediaUrl}
                    alt="Channel update"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-60 object-cover rounded-xl"
                  />
                )}
                {upd.text && (
                  <p className="text-sm text-neutral-900 dark:text-[#e9edef] leading-relaxed">{upd.text}</p>
                )}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {['❤️', '👍', '🔥'].map((em) => {
                      const isActive = upd.reactedBy?.[currentUser.uid] === em;
                      const isBusy = reactingUpdateId === upd.id;
                      return (
                        <button
                          key={em}
                          type="button"
                          disabled={isBusy}
                          aria-pressed={isActive}
                          title={isActive ? 'Tap to remove your reaction' : `React with ${em} (1 per user)`}
                          onClick={async () => {
                            if (isBusy) return;
                            setReactingUpdateId(upd.id);
                            setChannelPostError(null);
                            try {
                              await onReactChannelUpdate(selectedChannel.id, upd, em);
                            } catch (err) {
                              setChannelPostError(
                                err instanceof Error ? err.message : 'Could not update reaction.'
                              );
                            } finally {
                              setReactingUpdateId(null);
                            }
                          }}
                          className={`px-2.5 py-0.5 rounded-full text-xs tabular-nums transition-colors border disabled:opacity-60 ${
                            isActive
                              ? 'bg-[#00a884]/15 border-[#00a884] text-[#008069] dark:text-[#25d366] font-semibold'
                              : 'bg-neutral-100 dark:bg-[#2a3942] border-transparent hover:bg-[#00a884]/15 text-neutral-700 dark:text-[#e9edef]'
                          }`}
                        >
                          {em} {upd.reactions?.[em] || 0}
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-[11px] text-neutral-500 tabular-nums">
                    {upd.createdAt?.toDate
                      ? upd.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : 'Now'}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {isCreator && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!channelPostText.trim() && !channelPostFile) return;
              setChannelPostError(null);
              setPostingChannelUpdate(true);
              try {
                let uploadedUrl: string | undefined;
                if (channelPostFile) {
                  const uploaded = await uploadMediaFile(channelPostFile, {
                    maxSizeMb: maxUploadSizeMb,
                  });
                  uploadedUrl = uploaded.url;
                }
                await onPostChannelUpdate(selectedChannel.id, channelPostText.trim(), uploadedUrl);
                setChannelPostText('');
                clearChannelMediaPreview();
              } catch (err) {
                setChannelPostError(
                  err instanceof Error ? err.message : 'Could not publish channel update.'
                );
              } finally {
                setPostingChannelUpdate(false);
              }
            }}
            className="p-3 bg-white dark:bg-[#202c33] border-t border-neutral-200 dark:border-neutral-800 space-y-2"
          >
            {channelPostPreview && (
              <div className="relative inline-block">
                <img
                  src={channelPostPreview}
                  alt="Attachment preview"
                  className="h-20 rounded-xl object-cover border border-neutral-200 dark:border-neutral-700"
                />
                <button
                  type="button"
                  onClick={clearChannelMediaPreview}
                  aria-label="Remove attachment"
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-neutral-900 text-white flex items-center justify-center"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
            {channelPostError && (
              <p className="text-xs text-red-600 dark:text-red-400">{channelPostError}</p>
            )}
            <div className="flex items-center gap-2">
              <input
                ref={channelFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (channelPostPreview) URL.revokeObjectURL(channelPostPreview);
                  setChannelPostFile(file);
                  setChannelPostPreview(URL.createObjectURL(file));
                }}
              />
              <button
                type="button"
                onClick={() => channelFileRef.current?.click()}
                disabled={postingChannelUpdate}
                className="p-2.5 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-neutral-600 dark:text-[#aebac1] hover:text-[#00a884]"
                title="Attach photo"
                aria-label="Attach photo"
              >
                <ImageIcon className="w-4 h-4" />
              </button>
              <input
                type="text"
                maxLength={2000}
                value={channelPostText}
                onChange={(e) => setChannelPostText(e.target.value)}
                placeholder="Post an announcement to followers..."
                className="flex-1 px-4 py-2 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef] focus:outline-none"
              />
              <button
                type="submit"
                disabled={postingChannelUpdate || (!channelPostText.trim() && !channelPostFile)}
                className="p-2.5 rounded-xl bg-[#00a884] text-white hover:bg-[#008f72] disabled:opacity-50"
                aria-label="Post update"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        {confirmDeleteChannel && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-channel-header-title"
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-4 animate-wa-pop">
              <div className="space-y-1.5">
                <h4
                  id="delete-channel-header-title"
                  className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]"
                >
                  Delete channel?
                </h4>
                <p className="text-xs text-neutral-600 dark:text-[#aebac1] leading-relaxed">
                  Permanently delete <span className="font-semibold">{confirmDeleteChannel.name}</span>?
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingChannel}
                  onClick={() => setConfirmDeleteChannel(null)}
                  className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingChannel}
                  onClick={async () => {
                    setDeletingChannel(true);
                    try {
                      await onDeleteChannel(confirmDeleteChannel);
                      setConfirmDeleteChannel(null);
                      setSelectedChannelId(null);
                    } finally {
                      setDeletingChannel(false);
                    }
                  }}
                  className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deletingChannel ? 'Deleting...' : 'Delete channel'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111b21] overflow-y-auto">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
        <h1 className="text-xl font-bold font-display text-neutral-900 dark:text-[#e9edef]">Updates</h1>
        <div className="flex items-center gap-1.5">
          {featureStatuses && (
            <button
              type="button"
              onClick={() => {
                setStatusError(null);
                setShowCreateStatus(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Status
            </button>
          )}
        </div>
      </div>

      {/* Status Section */}
      <div className="p-4 border-b border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold font-display text-neutral-800 dark:text-[#e9edef]">
            Status (24h)
          </h2>
          <span className="text-[11px] text-neutral-500 dark:text-[#8696a0]">
            {featureStatuses ? 'Disappears after 24 hours' : 'Paused by admin'}
          </span>
        </div>

        <div className="flex items-center gap-3.5 overflow-x-auto pb-2">
          {/* My Status */}
          <button
            type="button"
            disabled={myStatuses.length === 0 && !featureStatuses}
            onClick={() => {
              if (myStatuses.length > 0) {
                openPlaylistAt(myStatuses, 0);
              } else if (featureStatuses) {
                setShowCreateStatus(true);
              }
            }}
            className="flex flex-col items-center gap-1.5 shrink-0 w-16 disabled:opacity-60"
          >
            <div
              className={`relative rounded-full p-0.5 ${
                myStatuses.length > 0 ? 'ring-2 ring-[#00a884]' : ''
              }`}
            >
              <Avatar
                src={currentUser.avatarUrl}
                name={currentUser.displayName}
                size="lg"
                isOnline={isUserOnline({
                  uid: currentUser.uid,
                  onlineIds,
                  user: currentUser,
                  isSelf: true,
                })}
              />
              {featureStatuses && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setStatusError(null);
                    setShowCreateStatus(true);
                  }}
                  title="Add new status"
                  className="absolute -bottom-0.5 -left-0.5 w-5 h-5 rounded-full bg-[#00a884] text-white flex items-center justify-center ring-2 ring-white dark:ring-[#111b21]"
                >
                  <Plus className="w-3 h-3" />
                </span>
              )}
            </div>
            <span className="text-[11px] text-neutral-700 dark:text-[#d1d7db] truncate w-full text-center">
              {myStatuses.length > 0 ? `My (${myStatuses.length})` : 'My status'}
            </span>
          </button>

          {/* Friends' Statuses (grouped per author) */}
          {friendStatusGroups.map((group) => {
            const peerUser = userDirectory[group.authorId];
            return (
              <button
                key={group.authorId}
                type="button"
                onClick={() => {
                  const firstUnviewedIdx = group.statuses.findIndex(
                    (s) => !(s.viewerIds || []).includes(currentUser.uid)
                  );
                  openPlaylistAt(group.statuses, firstUnviewedIdx >= 0 ? firstUnviewedIdx : 0);
                }}
                className="flex flex-col items-center gap-1.5 shrink-0 w-16"
              >
                <div
                  className={`rounded-full p-0.5 ring-2 ${
                    group.hasUnviewed ? 'ring-[#25d366]' : 'ring-neutral-300 dark:ring-neutral-700'
                  }`}
                >
                  <Avatar
                    src={peerUser?.avatarUrl || group.authorAvatar}
                    name={peerUser?.displayName || group.authorName}
                    size="lg"
                    isOnline={isUserOnline({ uid: group.authorId, onlineIds, user: peerUser })}
                  />
                </div>
                <span className="text-[11px] text-neutral-700 dark:text-[#d1d7db] truncate w-full text-center">
                  {(peerUser?.displayName || group.authorName).split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Channels Section */}
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold font-display text-neutral-800 dark:text-[#e9edef]">
              Channels
            </h2>
            <p className="text-xs text-neutral-500 dark:text-[#8696a0]">
              Stay updated on topics you care about
            </p>
          </div>
          {featureChannels ? (
            <button
              type="button"
              onClick={() => {
                setChannelError(null);
                setShowCreateChannel(true);
              }}
              className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-[#e9edef] hover:bg-neutral-50 dark:hover:bg-[#202c33] inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Create
            </button>
          ) : (
            <span className="text-[11px] text-amber-600 dark:text-amber-400">Paused by admin</span>
          )}
        </div>

        <div className="divide-y divide-neutral-100 dark:divide-neutral-800/60">
          {channels.map((ch) => {
            const { isFollowing } = computeChannelFollowState(ch, currentUser.uid);
            const canDelCh = canDeleteChannel({
              channel: ch,
              currentUid: currentUser.uid,
              isAppAdmin,
            });
            return (
              <div
                key={ch.id}
                onClick={() => {
                  setSelectedChannelId(ch.id);
                  onOpenChannelFeed(ch.id);
                }}
                className="relative py-3 flex items-center justify-between gap-2 cursor-pointer hover:bg-neutral-50 dark:hover:bg-[#202c33]/70 -mx-2 px-2 rounded-xl transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={ch.avatarUrl} name={ch.name} size="md" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef] truncate">
                        {ch.name}
                      </span>
                      {ch.verified && <BadgeCheck className="w-4 h-4 text-[#00a884] shrink-0" />}
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-[#8696a0] truncate">
                      {(ch.followerCount || 0).toLocaleString()} followers · {ch.description || 'Public channel'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onToggleFollowChannel(ch);
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium shrink-0 transition-colors ${
                      isFollowing
                        ? 'bg-neutral-100 dark:bg-[#2a3942] text-neutral-700 dark:text-[#e9edef]'
                        : 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366] hover:bg-[#00a884]/25'
                    }`}
                  >
                    {isFollowing ? 'Following' : 'Follow'}
                  </button>
                  {canDelCh && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setChannelMenuId(channelMenuId === ch.id ? null : ch.id);
                      }}
                      aria-label={`Channel options for ${ch.name}`}
                      title="Channel options"
                      className="min-h-[34px] min-w-[34px] rounded-full flex items-center justify-center text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-[#374248]"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {channelMenuId === ch.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-2 top-12 z-30 w-40 bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg py-1 text-xs text-neutral-800 dark:text-[#e9edef] animate-wa-pop"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setChannelMenuId(null);
                        setConfirmDeleteChannel(ch);
                      }}
                      className="w-full px-3.5 py-2 text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete channel
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Create Status Modal */}
      {showCreateStatus && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateStatusSubmit}
            className="max-w-md w-full bg-white dark:bg-[#202c33] rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden animate-wa-pop"
          >
            <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
                Create 24-hour Status
              </h3>
              <button
                type="button"
                onClick={() => {
                  clearStatusMediaPreview();
                  setStatusError(null);
                  setShowCreateStatus(false);
                }}
                className="p-1 rounded-full hover:bg-neutral-100 dark:hover:bg-[#2a3942]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStatusMode('text')}
                  className={`flex-1 py-2 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                    statusMode === 'text'
                      ? 'bg-[#00a884] text-white'
                      : 'bg-neutral-100 dark:bg-[#2a3942] text-neutral-700 dark:text-[#e9edef]'
                  }`}
                >
                  <Type className="w-3.5 h-3.5" />
                  Text Status
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStatusMode('media');
                    statusFileRef.current?.click();
                  }}
                  className={`flex-1 py-2 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                    statusMode === 'media'
                      ? 'bg-[#00a884] text-white'
                      : 'bg-neutral-100 dark:bg-[#2a3942] text-neutral-700 dark:text-[#e9edef]'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Photo / Video
                </button>
                <input
                  ref={statusFileRef}
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) {
                      if (statusMediaPreview) URL.revokeObjectURL(statusMediaPreview);
                      setStatusMediaFile(f);
                      setStatusMediaPreview(URL.createObjectURL(f));
                      setStatusMode('media');
                      setStatusError(null);
                    }
                  }}
                />
              </div>

              {statusMode === 'text' ? (
                <div className="space-y-2">
                  <textarea
                    rows={4}
                    maxLength={700}
                    required
                    value={statusText}
                    onChange={(e) => setStatusText(e.target.value)}
                    placeholder="Type a status update..."
                    style={{ backgroundColor: statusBg }}
                    className="w-full p-5 rounded-2xl text-white placeholder:text-white/70 text-center text-lg font-medium focus:outline-none"
                  />
                  <div className="flex items-center gap-2 justify-center">
                    {STATUS_COLORS.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setStatusBg(col)}
                        style={{ backgroundColor: col }}
                        className={`w-6 h-6 rounded-full ${
                          statusBg === col ? 'ring-2 ring-offset-2 ring-[#00a884]' : ''
                        }`}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {statusMediaPreview ? (
                    statusMediaFile?.type.startsWith('video/') ? (
                      <video src={statusMediaPreview} controls className="w-full max-h-56 rounded-xl" />
                    ) : (
                      <img src={statusMediaPreview} alt="Status" className="w-full max-h-56 object-cover rounded-xl" />
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => statusFileRef.current?.click()}
                      className="w-full h-40 rounded-xl border-2 border-dashed border-neutral-300 dark:border-neutral-700 flex flex-col items-center justify-center gap-2 text-xs text-neutral-500"
                    >
                      <Camera className="w-6 h-6 text-[#00a884]" />
                      Select photo or video
                    </button>
                  )}
                  <input
                    type="text"
                    maxLength={300}
                    value={statusText}
                    onChange={(e) => setStatusText(e.target.value)}
                    placeholder="Add a caption (optional)..."
                    className="w-full px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef]"
                  />
                </div>
              )}

              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-600 dark:text-[#8696a0]">Status Privacy:</span>
                <select
                  value={statusPrivacy}
                  onChange={(e) => setStatusPrivacy(e.target.value as 'everyone' | 'contacts' | 'except')}
                  className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-[#2a3942] text-neutral-800 dark:text-[#e9edef]"
                >
                  <option value="everyone">All Contacts</option>
                  <option value="contacts">Close Friends</option>
                  <option value="except">My Contacts Except...</option>
                </select>
              </div>

              {statusError && (
                <p className="text-xs text-red-600 dark:text-red-400">{statusError}</p>
              )}
            </div>

            <div className="px-4 py-3 border-t border-neutral-200 dark:border-neutral-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  clearStatusMediaPreview();
                  setStatusError(null);
                  setShowCreateStatus(false);
                }}
                className="px-4 py-2 rounded-xl text-xs border border-neutral-200 dark:border-neutral-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingStatus || (statusMode === 'media' && !statusMediaFile)}
                className="px-5 py-2 rounded-xl bg-[#00a884] text-white text-xs font-medium hover:bg-[#008f72] disabled:opacity-50"
              >
                {savingStatus ? 'Posting...' : 'Post Status'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fullscreen Status Viewer */}
      {activeStatus && (
        <div className="fixed inset-0 z-50 bg-[#0b141a] text-white flex flex-col">
          {/* Segmented progress bars */}
          <div className="px-4 pt-3 flex items-center gap-1.5">
            {activePlaylist.map((st, idx) => (
              <button
                key={st.id}
                type="button"
                onClick={() => openPlaylistAt(activePlaylist, idx)}
                aria-label={`View update ${idx + 1} of ${activePlaylist.length}`}
                className="h-1 flex-1 bg-white/25 rounded-full overflow-hidden"
              >
                <div
                  className={`h-full rounded-full transition-all ${
                    idx <= activePlaylistIndex ? 'bg-white w-full' : 'bg-transparent w-0'
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Avatar
                src={userDirectory[activeStatus.authorId]?.avatarUrl || activeStatus.authorAvatar}
                name={userDirectory[activeStatus.authorId]?.displayName || activeStatus.authorName || 'User'}
                size="sm"
                isOnline={isUserOnline({
                  uid: activeStatus.authorId,
                  onlineIds,
                  user: userDirectory[activeStatus.authorId],
                  isSelf: activeStatus.authorId === currentUser.uid,
                })}
              />
              <div>
                <div className="text-sm font-semibold">
                  {activeStatus.authorId === currentUser.uid
                    ? 'My status'
                    : userDirectory[activeStatus.authorId]?.displayName || activeStatus.authorName || 'User'}
                </div>
                <div className="text-[11px] text-neutral-400 tabular-nums">
                  {activeStatus.createdAt?.toDate
                    ? activeStatus.createdAt.toDate().toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Just now'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {(activeStatus.ownerId === currentUser.uid || activeStatus.authorId === currentUser.uid) && (
                <button
                  type="button"
                  onClick={async () => {
                    const remaining = activePlaylist.filter((s) => s.id !== activeStatus.id);
                    await onDeleteStatus(activeStatus.id);
                    if (remaining.length > 0) {
                      openPlaylistAt(remaining, Math.min(activePlaylistIndex, remaining.length - 1));
                    } else {
                      closeStatusViewer();
                    }
                  }}
                  className="p-2 rounded-full hover:bg-white/10 text-red-400"
                  title="Delete status"
                  aria-label="Delete status"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={closeStatusViewer}
                className="p-2 rounded-full hover:bg-white/10"
                aria-label="Close status viewer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="relative flex-1 flex items-center justify-center p-4 overflow-hidden">
            {activePlaylistIndex > 0 && (
              <button
                type="button"
                onClick={() => goToRelativeStory(-1)}
                aria-label="Previous status"
                className="absolute left-3 z-10 w-10 h-10 rounded-full bg-black/40 hover:bg-black/65 flex items-center justify-center text-white"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            {activeStatus.type === 'text' ? (
              <div
                style={{ backgroundColor: activeStatus.bgColor || '#008069' }}
                className="max-w-md w-full min-h-[320px] rounded-3xl p-8 flex items-center justify-center text-center text-2xl font-medium"
              >
                {activeStatus.content}
              </div>
            ) : activeStatus.type === 'video' && activeStatus.mediaUrl ? (
              <video src={activeStatus.mediaUrl} controls autoPlay className="max-h-[70vh] rounded-2xl" />
            ) : (
              <div className="flex flex-col items-center gap-3">
                <img
                  src={activeStatus.mediaUrl}
                  alt={activeStatus.content || 'Status'}
                  referrerPolicy="no-referrer"
                  className="max-h-[65vh] rounded-2xl object-contain"
                />
                {activeStatus.content && (
                  <p className="text-sm text-neutral-200 max-w-md text-center">{activeStatus.content}</p>
                )}
              </div>
            )}

            {activePlaylistIndex >= 0 && activePlaylistIndex < activePlaylist.length - 1 && (
              <button
                type="button"
                onClick={() => goToRelativeStory(1)}
                aria-label="Next status"
                className="absolute right-3 z-10 w-10 h-10 rounded-full bg-black/40 hover:bg-black/65 flex items-center justify-center text-white"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Footer: Viewers (own) OR React + Reply */}
          <div className="p-4 border-t border-white/10">
            {activeStatus.authorId === currentUser.uid ? (
              <div className="max-w-md mx-auto space-y-2">
                <div className="flex items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => setShowViewers((s) => !s)}
                    className="flex items-center gap-2 text-xs text-neutral-300 hover:text-white"
                  >
                    <Eye className="w-4 h-4" />
                    Viewed by {(activeStatus.viewerIds || []).length}
                  </button>
                  {Object.keys(activeStatus.reactions || {}).length > 0 && (
                    <span className="text-xs text-neutral-300">
                      {Object.values(activeStatus.reactions || {}).slice(0, 6).join(' ')}
                    </span>
                  )}
                </div>
                {showViewers && (
                  <div className="mt-2 p-3 rounded-xl bg-white/10 text-xs space-y-1.5 max-h-32 overflow-y-auto">
                    {(activeStatus.viewerIds || []).length === 0 ? (
                      <p className="text-neutral-400 text-center">No viewers yet.</p>
                    ) : (
                      (activeStatus.viewerIds || []).map((vid) => (
                        <div key={vid} className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Users className="w-3.5 h-3.5 text-[#25d366]" />
                            <span>{userDirectory[vid]?.displayName || vid}</span>
                          </div>
                          {activeStatus.reactions?.[vid] && (
                            <span>{activeStatus.reactions[vid]}</span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="max-w-md mx-auto space-y-3">
                <div className="flex items-center justify-center gap-3">
                  {STATUS_REACTIONS.map((em) => {
                    const selected = activeStatus.reactions?.[currentUser.uid] === em;
                    return (
                      <button
                        key={em}
                        type="button"
                        onClick={() => void onReactStatus(activeStatus, em)}
                        className={`text-2xl p-1 rounded-full transition-transform hover:scale-125 ${
                          selected ? 'bg-white/20 ring-2 ring-[#25d366] scale-110' : ''
                        }`}
                        aria-label={`React with ${em}`}
                      >
                        {em}
                      </button>
                    );
                  })}
                </div>
                {viewerError && (
                  <p className="text-xs text-red-400 text-center">{viewerError}</p>
                )}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!replyText.trim() || sendingReply) return;
                    setViewerError(null);
                    setSendingReply(true);
                    try {
                      await onReplyStatus(activeStatus, replyText.trim());
                      setReplyText('');
                      closeStatusViewer();
                    } catch (err) {
                      setViewerError(err instanceof Error ? err.message : 'Could not send reply.');
                    } finally {
                      setSendingReply(false);
                    }
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={`Reply to ${activeStatus.authorName || 'status'}...`}
                    className="flex-1 px-4 py-2.5 rounded-full bg-white/10 text-sm text-white placeholder:text-neutral-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    className="p-2.5 rounded-full bg-[#00a884] text-white disabled:opacity-50"
                    aria-label="Send reply"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Channel Modal */}
      {showCreateChannel && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!chName.trim() || savingChannel) return;
              setChannelError(null);
              setSavingChannel(true);
              try {
                await onCreateChannel(chName.trim(), chDesc.trim());
                setChName('');
                setChDesc('');
                setShowCreateChannel(false);
              } catch (err) {
                setChannelError(err instanceof Error ? err.message : 'Failed to create channel.');
              } finally {
                setSavingChannel(false);
              }
            }}
            className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-xl space-y-4"
          >
            <h3 className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
              Create Public Channel
            </h3>
            <input
              type="text"
              required
              maxLength={100}
              value={chName}
              onChange={(e) => setChName(e.target.value)}
              placeholder="Channel name"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef]"
            />
            <textarea
              rows={3}
              maxLength={500}
              value={chDesc}
              onChange={(e) => setChDesc(e.target.value)}
              placeholder="Describe what you'll share..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef]"
            />
            {channelError && (
              <p className="text-xs text-red-600 dark:text-red-400">{channelError}</p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setChannelError(null);
                  setShowCreateChannel(false);
                }}
                className="px-4 py-2 rounded-xl text-xs border border-neutral-200 dark:border-neutral-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingChannel || !chName.trim()}
                className="px-4 py-2 rounded-xl text-xs bg-[#00a884] text-white font-medium hover:bg-[#008f72] disabled:opacity-50"
              >
                {savingChannel ? 'Creating...' : 'Create Channel'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmDeleteChannel && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-channel-list-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#202c33] rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-4 animate-wa-pop">
            <div className="space-y-1.5">
              <h4
                id="delete-channel-list-title"
                className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]"
              >
                Delete channel?
              </h4>
              <p className="text-xs text-neutral-600 dark:text-[#aebac1] leading-relaxed">
                Permanently delete <span className="font-semibold">{confirmDeleteChannel.name}</span>?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingChannel}
                onClick={() => setConfirmDeleteChannel(null)}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-[#e9edef]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingChannel}
                onClick={async () => {
                  setDeletingChannel(true);
                  try {
                    await onDeleteChannel(confirmDeleteChannel);
                    setConfirmDeleteChannel(null);
                  } finally {
                    setDeletingChannel(false);
                  }
                }}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-medium bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingChannel ? 'Deleting...' : 'Delete channel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
