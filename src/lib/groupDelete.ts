import type { Channel, Chat, Community } from '../types/chat';

export function canDeleteGroupChat(params: {
  chat: Pick<Chat, 'type' | 'createdBy' | 'adminIds' | 'participantIds'>;
  currentUid: string;
  isAppAdmin?: boolean;
}): boolean {
  const { chat, currentUid, isAppAdmin = false } = params;
  if (chat.type === 'direct') return false;
  return (
    chat.createdBy === currentUid ||
    Boolean(chat.adminIds?.includes(currentUid)) ||
    chat.participantIds.length <= 1 ||
    isAppAdmin
  );
}

export function canDeleteCommunity(params: {
  community: Pick<Community, 'createdBy' | 'adminIds'>;
  currentUid: string;
  isAppAdmin?: boolean;
}): boolean {
  const { community, currentUid, isAppAdmin = false } = params;
  return (
    community.createdBy === currentUid ||
    Boolean(community.adminIds?.includes(currentUid)) ||
    isAppAdmin
  );
}

export function canDeleteChannel(params: {
  channel: Pick<Channel, 'createdBy'>;
  currentUid: string;
  isAppAdmin?: boolean;
}): boolean {
  const { channel, currentUid, isAppAdmin = false } = params;
  return channel.createdBy === currentUid || isAppAdmin;
}

export function computeGroupDeletePlan(params: {
  chat: Pick<Chat, 'id' | 'type' | 'createdBy' | 'adminIds' | 'participantIds'>;
  currentUid: string;
  isAppAdmin?: boolean;
  communities: ReadonlyArray<Pick<Community, 'id' | 'createdBy' | 'adminIds' | 'groupChatIds'>>;
}): {
  action: 'delete' | 'leave';
  chatId: string;
  communityIdsToUnlink: string[];
} {
  const { chat, currentUid, isAppAdmin = false, communities } = params;
  const canDelete = canDeleteGroupChat({ chat, currentUid, isAppAdmin });
  if (!canDelete) {
    return {
      action: 'leave',
      chatId: chat.id,
      communityIdsToUnlink: [],
    };
  }

  const communityIdsToUnlink = communities
    .filter(
      (comm) =>
        Boolean(comm.groupChatIds?.includes(chat.id)) &&
        (comm.createdBy === currentUid || Boolean(comm.adminIds?.includes(currentUid)))
    )
    .map((comm) => comm.id);

  return {
    action: 'delete',
    chatId: chat.id,
    communityIdsToUnlink,
  };
}

export function computeCommunityDeletePlan(params: {
  community: Pick<Community, 'id' | 'createdBy' | 'adminIds' | 'announcementChatId'>;
  chats: ReadonlyArray<Pick<Chat, 'id' | 'type' | 'createdBy' | 'adminIds' | 'participantIds' | 'communityId'>>;
  currentUid: string;
  isAppAdmin?: boolean;
}): {
  action: 'delete' | 'leave';
  communityId: string;
  chatIdsToDelete: string[];
  chatIdsToLeave: string[];
} {
  const { community, chats, currentUid, isAppAdmin = false } = params;
  const canDelete = canDeleteCommunity({ community, currentUid, isAppAdmin });

  const ownedCommunityChats = chats.filter(
    (c) => c.id === community.announcementChatId || c.communityId === community.id
  );

  if (!canDelete) {
    const chatIdsToLeave: string[] = [];
    const chatIdsToDelete: string[] = [];
    ownedCommunityChats.forEach((c) => {
      if (!c.participantIds.includes(currentUid)) return;
      if (c.participantIds.length <= 1 || c.createdBy === currentUid) {
        chatIdsToDelete.push(c.id);
      } else {
        chatIdsToLeave.push(c.id);
      }
    });
    return {
      action: 'leave',
      communityId: community.id,
      chatIdsToDelete,
      chatIdsToLeave,
    };
  }

  const chatIdsToDelete = Array.from(
    new Set(
      ownedCommunityChats
        .filter((c) =>
          canDeleteGroupChat({ chat: c, currentUid, isAppAdmin })
        )
        .map((c) => c.id)
    )
  );

  const chatIdsToLeave = Array.from(
    new Set(
      ownedCommunityChats
        .filter(
          (c) =>
            !chatIdsToDelete.includes(c.id) &&
            c.participantIds.includes(currentUid)
        )
        .map((c) => c.id)
    )
  );

  return {
    action: 'delete',
    communityId: community.id,
    chatIdsToDelete,
    chatIdsToLeave,
  };
}

export function removeChatIdsFromList(
  existingIds: ReadonlyArray<string> | undefined,
  removedIds: ReadonlyArray<string>
): string[] | undefined {
  if (!existingIds || removedIds.length === 0) return undefined;
  const removeSet = new Set(removedIds);
  if (!existingIds.some((id) => removeSet.has(id))) return undefined;
  return existingIds.filter((id) => !removeSet.has(id));
}
