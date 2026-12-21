import { UserPublic } from '../types/chat';

export const ONLINE_RECENCY_THRESHOLD_MS = 3 * 60 * 1000;

export type PresenceUserShape = Pick<
  Partial<UserPublic>,
  'uid' | 'isOnline' | 'lastSeen' | 'privacyOnline' | 'privacyLastSeen'
>;

export function isPresenceHiddenByPrivacy(user?: PresenceUserShape | null): boolean {
  if (!user) return false;
  return user.privacyOnline === 'same_as_last_seen' && user.privacyLastSeen === 'nobody';
}

export function isUserOnline(params: {
  uid?: string | null;
  onlineIds: Set<string>;
  user?: PresenceUserShape | null;
  nowMs?: number;
  isSelf?: boolean;
}): boolean {
  const { uid, onlineIds, user, nowMs = Date.now(), isSelf = false } = params;
  if (!uid) return false;

  if (!isSelf && isPresenceHiddenByPrivacy(user)) {
    return false;
  }

  if (onlineIds.has(uid)) {
    return true;
  }

  if (isSelf) {
    return user?.isOnline !== false;
  }

  if (user?.isOnline === true) {
    const lastSeenMs = user.lastSeen?.toMillis?.();
    if (typeof lastSeenMs === 'number') {
      return nowMs - lastSeenMs <= ONLINE_RECENCY_THRESHOLD_MS;
    }
    return true;
  }

  return false;
}
