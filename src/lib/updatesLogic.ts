import { Channel, StatusUpdate } from '../types/chat';

export interface StatusAuthorGroup {
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  statuses: StatusUpdate[];
  hasUnviewed: boolean;
  latestCreatedAtMs: number;
}

export function getStatusCreatedAtMs(st: Pick<StatusUpdate, 'createdAt'>): number {
  return st.createdAt?.toMillis?.() || 0;
}

export function filterActiveStatuses(statuses: StatusUpdate[], nowMs = Date.now()): StatusUpdate[] {
  return statuses
    .filter((s) => {
      const exp = s.expiresAt?.toMillis?.();
      return !exp || exp > nowMs;
    })
    .sort((a, b) => getStatusCreatedAtMs(b) - getStatusCreatedAtMs(a));
}

export function groupFriendStatusesByAuthor(
  statuses: StatusUpdate[],
  currentUid: string
): StatusAuthorGroup[] {
  const byAuthor = new Map<string, StatusAuthorGroup>();

  for (const st of statuses) {
    if (st.authorId === currentUid) continue;
    const createdMs = getStatusCreatedAtMs(st);
    const viewed = (st.viewerIds || []).includes(currentUid);
    const existing = byAuthor.get(st.authorId);

    if (!existing) {
      byAuthor.set(st.authorId, {
        authorId: st.authorId,
        authorName: st.authorName || 'Friend',
        authorAvatar: st.authorAvatar,
        statuses: [st],
        hasUnviewed: !viewed,
        latestCreatedAtMs: createdMs,
      });
    } else {
      existing.statuses.push(st);
      if (!viewed) existing.hasUnviewed = true;
      if (createdMs > existing.latestCreatedAtMs) {
        existing.latestCreatedAtMs = createdMs;
        if (st.authorAvatar) existing.authorAvatar = st.authorAvatar;
        if (st.authorName) existing.authorName = st.authorName;
      }
    }
  }

  const groups = Array.from(byAuthor.values());
  groups.forEach((g) => {
    // Story playback runs chronologically oldest -> newest
    g.statuses.sort((a, b) => getStatusCreatedAtMs(a) - getStatusCreatedAtMs(b));
  });

  // Unviewed updates first, then most recently posted
  groups.sort((a, b) => {
    if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
    return b.latestCreatedAtMs - a.latestCreatedAtMs;
  });

  return groups;
}

export function computeChannelFollowState(channel: Channel, currentUid: string): {
  isFollowing: boolean;
  nextFollowerCount: number;
} {
  const followerIds = channel.followerIds || [];
  const isFollowing = followerIds.includes(currentUid);
  const baseCount =
    typeof channel.followerCount === 'number' ? channel.followerCount : followerIds.length;
  const nextFollowerCount = isFollowing ? Math.max(0, baseCount - 1) : baseCount + 1;
  return { isFollowing, nextFollowerCount };
}

export function computeChannelReactionUpdate(params: {
  reactions?: Record<string, number>;
  reactedBy?: Record<string, string>;
  currentUid: string;
  emoji: string;
}): {
  reactions: Record<string, number>;
  reactedBy: Record<string, string>;
  activeEmoji: string | null;
} {
  const reactions: Record<string, number> = { ...(params.reactions || {}) };
  const reactedBy: Record<string, string> = { ...(params.reactedBy || {}) };
  const prevEmoji = reactedBy[params.currentUid] || '';

  if (prevEmoji === params.emoji) {
    // Tapping the same emoji again toggles it off
    delete reactedBy[params.currentUid];
    const prevCount = typeof reactions[params.emoji] === 'number' ? reactions[params.emoji] : 0;
    reactions[params.emoji] = Math.max(0, prevCount - 1);
    return { reactions, reactedBy, activeEmoji: null };
  }

  // If the user previously reacted with a different emoji, decrement that one first
  if (prevEmoji) {
    const prevCount = typeof reactions[prevEmoji] === 'number' ? reactions[prevEmoji] : 0;
    reactions[prevEmoji] = Math.max(0, prevCount - 1);
  }

  reactedBy[params.currentUid] = params.emoji;
  const nextCount = typeof reactions[params.emoji] === 'number' ? reactions[params.emoji] : 0;
  reactions[params.emoji] = nextCount + 1;
  return { reactions, reactedBy, activeEmoji: params.emoji };
}

