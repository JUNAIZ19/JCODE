import type { Timestamp } from 'firebase/firestore';

export type PrivacyScope = 'everyone' | 'contacts' | 'nobody';

export type AdminRole = 'super_admin' | 'moderator' | 'support' | 'analyst';

export interface UserPublic {
  uid: string;
  displayName: string;
  username: string;
  email?: string;
  about?: string;
  avatarUrl?: string;
  isOnline?: boolean;
  lastSeen?: Timestamp;
  privacyLastSeen?: PrivacyScope;
  privacyOnline?: 'everyone' | 'same_as_last_seen';
  privacyPhoto?: PrivacyScope;
  privacyReadReceipts?: boolean;
  inviteCode?: string;
  isSuspended?: boolean;
  suspendedAt?: Timestamp;
  suspendedUntil?: Timestamp;
  isBanned?: boolean;
  isVerified?: boolean;
  forceLogoutAt?: Timestamp;
  adminRole?: AdminRole;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type InviteStatus = 'pending' | 'accepted' | 'revoked';

export interface AppInvite {
  id: string;
  invitedEmail: string;
  invitedBy: string;
  invitedByName?: string;
  status: InviteStatus;
  acceptedBy?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserPrivate {
  uid: string;
  email?: string;
  phone?: string;
  twoFactorEnabled?: boolean;
  twoFactorPinHash?: string;
  blockedUserIds?: string[];
  deletedContactUids?: string[];
  archivedChatIds?: string[];
  pinnedChatIds?: string[];
  mutedChatIds?: string[];
  clearedChatAt?: Record<string, Timestamp | number>;
  theme?: 'light' | 'dark' | 'system';
  wallpaper?: string;
  language?: string;
  notificationsEnabled?: boolean;
  soundEnabled?: boolean;
  desktopNotifications?: boolean;
  seededDemo?: boolean;
  updatedAt: Timestamp;
}

export interface Contact {
  id: string;
  ownerId: string;
  contactUid?: string;
  displayName: string;
  username?: string;
  email?: string;
  phone?: string;
  about?: string;
  avatarUrl?: string;
  isBlocked?: boolean;
  createdAt: Timestamp;
}

export type ChatType = 'direct' | 'group' | 'announcement';

export interface Chat {
  id: string;
  type: ChatType;
  title?: string;
  description?: string;
  avatarUrl?: string;
  createdBy: string;
  participantIds: string[];
  adminIds?: string[];
  inviteCode?: string;
  communityId?: string;
  disappearingSeconds?: number;
  isFrozen?: boolean;
  lastMessageText?: string;
  lastMessageSenderId?: string;
  lastMessageAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type MessageType =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'voice'
  | 'file'
  | 'gif'
  | 'sticker'
  | 'call';

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName?: string;
  type: MessageType;
  text?: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  durationSec?: number;
  replyToId?: string;
  replyToText?: string;
  replyToSender?: string;
  forwarded?: boolean;
  edited?: boolean;
  deleted?: boolean;
  starredBy?: string[];
  readBy?: string[];
  deliveredTo?: string[];
  reactions?: Record<string, string>;
  mentions?: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StatusUpdate {
  id: string;
  ownerId: string;
  authorId: string;
  authorName?: string;
  authorAvatar?: string;
  type: 'image' | 'video' | 'text';
  content?: string;
  mediaUrl?: string;
  bgColor?: string;
  privacy?: 'everyone' | 'contacts' | 'except';
  viewerIds?: string[];
  reactions?: Record<string, string>;
  expiresAt: Timestamp;
  createdAt: Timestamp;
}

export interface Community {
  id: string;
  name: string;
  description?: string;
  avatarUrl?: string;
  createdBy: string;
  adminIds?: string[];
  memberIds: string[];
  announcementChatId?: string;
  groupChatIds?: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Channel {
  id: string;
  name: string;
  description?: string;
  avatarUrl?: string;
  verified?: boolean;
  createdBy: string;
  followerIds?: string[];
  followerCount?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ChannelUpdate {
  id: string;
  channelId: string;
  authorId: string;
  text: string;
  mediaUrl?: string;
  reactions?: Record<string, number>;
  reactedBy?: Record<string, string>;
  createdAt: Timestamp;
}

export interface CallRecord {
  id: string;
  callerId: string;
  callerName?: string;
  callerAvatar?: string;
  calleeId: string;
  calleeName?: string;
  calleeAvatar?: string;
  participantIds: string[];
  callType: 'voice' | 'video';
  status: 'ringing' | 'active' | 'ended' | 'missed' | 'declined';
  durationSec?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type ReportCategory = 'spam' | 'harassment' | 'csam' | 'phishing' | 'other';
export type ReportPriority = 'low' | 'medium' | 'high' | 'critical';
export type ReportStatus = 'open' | 'resolved' | 'dismissed';

export interface Report {
  id: string;
  reporterId: string;
  targetUserId: string;
  reason: string;
  category?: ReportCategory;
  priority?: ReportPriority;
  status?: ReportStatus;
  createdAt: Timestamp;
}

export interface AdminConfig {
  maxUploadSizeMb: number;
  allowedFileExtensions: string[];
  maxForwardLimit: number;
  maxIdenticalMsgsPerMin: number;
  maxGroupsPerHour: number;
  maxDailyInvitesPerUser: number;
  autoFlagSpam: boolean;
  blockedDomains: string[];
  blockedKeywords: string[];
  featureVideoCalls: boolean;
  featureStatuses: boolean;
  featureVoiceNotes: boolean;
  featurePayments: boolean;
  featureChannels: boolean;
  minVersionIos: string;
  minVersionAndroid: string;
  updatedAt?: Timestamp;
}

export type BroadcastCohort = 'all' | 'verified' | 'admins';
export type BroadcastSeverity = 'info' | 'warning' | 'critical';

export interface SystemBroadcast {
  id: string;
  title: string;
  body: string;
  cohort: BroadcastCohort;
  severity?: BroadcastSeverity;
  createdBy: string;
  createdByName?: string;
  createdAt: Timestamp;
}

export type AuditTargetType =
  | 'user'
  | 'group'
  | 'channel'
  | 'invite'
  | 'report'
  | 'config'
  | 'broadcast'
  | 'role';

export interface AuditLogEntry {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetType: AuditTargetType;
  targetId: string;
  targetLabel?: string;
  details?: string;
  createdAt: Timestamp;
}

export interface CloudFile {
  id: string;
  ownerId: string;
  name: string;
  url: string;
  storagePath?: string;
  size: number;
  mimeType: string;
  category: 'image' | 'video' | 'audio' | 'document';
  provider: 'firebase' | 'server';
  createdAt: Timestamp;
}

export type MainNavTab = 'chats' | 'updates' | 'calls' | 'settings' | 'admin';

export interface ActiveCallSession {
  callId: string;
  peerUid: string;
  peerName: string;
  peerAvatar?: string;
  callType: 'voice' | 'video';
  direction: 'incoming' | 'outgoing';
  status: 'ringing' | 'connecting' | 'connected' | 'ended';
  offer?: RTCSessionDescriptionInit;
}
