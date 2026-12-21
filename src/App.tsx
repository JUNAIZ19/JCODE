import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isSignInWithEmailLink,
  onAuthStateChanged,
  signInWithEmailLink,
  User,
} from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Ban,
  CircleDashed,
  Lock,
  Megaphone,
  MessageSquare,
  Phone,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import {
  cleanupSampleDemoData,
  isSampleDemoContact,
  purgeAdminSampleContacts,
} from './lib/seedData';
import { playMessageReceivedSound, playMessageSentSound } from './lib/sounds';
import { deleteUploadedMedia } from './lib/uploadMedia';
import { getWorkspacePaneVisibility } from './lib/responsiveLayout';
import {
  ADMIN_EMAIL,
  buildInviteLink,
  evaluateAccessGate,
  extractInviteCodeFromInput,
  findReusablePendingInviteId,
  isValidInviteEmail,
  normalizeInviteEmail,
} from './lib/inviteAccess';
import {
  EMAIL_FOR_SIGN_IN_STORAGE_KEY,
  formatEmailLinkAuthError,
  stripEmailLinkAndInviteParams,
} from './lib/emailLinkAuth';
import {
  buildConnectedContactId,
  computeContactSyncOperations,
  findAcceptedInviteUidByGmail,
  findMatchingContactIdsToDelete,
  findWorkspaceUserByGmail,
} from './lib/contactSync';
import {
  computeNextLastReadTimestamp,
  getChatLastMessageMs,
  getChatUnreadInfo,
  getUnreadPeerUids,
  parseLastReadMap,
} from './lib/unreadMessages';
import { buildClearedAtMap, filterClearedMessages } from './lib/clearChat';
import {
  computeCommunityDeletePlan,
  computeGroupDeletePlan,
  removeChatIdsFromList,
} from './lib/groupDelete';
import { isUserOnline } from './lib/presence';
import { computeChannelFollowState, computeChannelReactionUpdate } from './lib/updatesLogic';
import { connectGmailAccount } from './lib/gmailAuth';
import {
  clearGmailAccessToken,
  getGmailAccessToken,
  sendInviteEmailViaGmail,
} from './lib/gmailSender';
import { useSocket, WebRtcSignalEvent } from './hooks/useSocket';
import {
  DEFAULT_ADMIN_CONFIG,
  formatShortDateTime,
  findBlockedContentViolation,
  inferReportCategory,
  inferReportPriority,
  isUserLockedOut,
} from './lib/adminConsole';
import {
  ActiveCallSession,
  AdminConfig,
  AdminRole,
  AppInvite,
  AuditLogEntry,
  AuditTargetType,
  BroadcastCohort,
  BroadcastSeverity,
  CallRecord,
  Channel,
  ChannelUpdate,
  Chat,
  ChatMessage,
  CloudFile,
  Community,
  Contact,
  MainNavTab,
  MessageType,
  Report,
  StatusUpdate,
  SystemBroadcast,
  UserPrivate,
  UserPublic,
} from './types/chat';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { ChatListSidebar } from './components/ChatListSidebar';
import { ChatWindow } from './components/ChatWindow';
import { ContactInfoPanel } from './components/ContactInfoPanel';
import { ContactsModal } from './components/ContactsModal';
import { UpdatesView } from './components/UpdatesView';
import { CallsView } from './components/CallsView';
import { SettingsView } from './components/SettingsView';
import { AdminConsoleView } from './components/AdminConsoleView';
import { CallModal } from './components/CallModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GeminiAssistantModal } from './components/GeminiAssistantModal';

function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function safeAvatarValue(url?: string): string {
  if (!url) return '';
  return url.length <= 25000 ? url : '';
}

function WhatsAppWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserPublic | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);

  const [pinLocked, setPinLocked] = useState(false);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState('');

  // Navigation & layout state
  const [navTab, setNavTab] = useState<MainNavTab>('chats');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [showInfoPanel, setShowInfoPanel] = useState(false);
  const [contactsModalMode, setContactsModalMode] = useState<'chat' | 'group' | null>(null);
  const [showGeminiModal, setShowGeminiModal] = useState(false);

  // Domain data
  const [userDirectory, setUserDirectory] = useState<Record<string, UserPublic>>({});
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [adminAllContacts, setAdminAllContacts] = useState<Contact[]>([]);
  const [adminReports, setAdminReports] = useState<Report[]>([]);
  const [adminAllChats, setAdminAllChats] = useState<Chat[]>([]);
  const [adminAllCalls, setAdminAllCalls] = useState<CallRecord[]>([]);
  const [adminAllFiles, setAdminAllFiles] = useState<CloudFile[]>([]);
  const [adminConfig, setAdminConfig] = useState<AdminConfig>(DEFAULT_ADMIN_CONFIG);
  const [broadcasts, setBroadcasts] = useState<SystemBroadcast[]>([]);
  const [dismissedBroadcastIds, setDismissedBroadcastIds] = useState<string[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [firestorePingMs, setFirestorePingMs] = useState<number | null>(null);
  const [pingLoading, setPingLoading] = useState(false);
  const sessionStartedAtRef = useRef<number>(Date.now());
  const [chats, setChats] = useState<Chat[]>([]);
  const [messagesByChat, setMessagesByChat] = useState<Record<string, ChatMessage[]>>({});
  const [statuses, setStatuses] = useState<StatusUpdate[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channelUpdates, setChannelUpdates] = useState<Record<string, ChannelUpdate[]>>({});
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [cloudFiles, setCloudFiles] = useState<CloudFile[]>([]);
  const [invites, setInvites] = useState<AppInvite[]>([]);
  const [lastReadAtByChat, setLastReadAtByChat] = useState<Record<string, number>>({});
  const [optimisticClearedAtByChat, setOptimisticClearedAtByChat] = useState<Record<string, number>>({});

  // Invite-only gate state
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const fromUrl = extractInviteCodeFromInput(window.location.search);
    if (fromUrl) {
      window.sessionStorage.setItem('whatsapp_pending_invite_code', fromUrl);
      return fromUrl;
    }
    return window.sessionStorage.getItem('whatsapp_pending_invite_code');
  });
  const [resolvedInvite, setResolvedInvite] = useState<AppInvite | null>(null);
  const [inviteCheckLoading, setInviteCheckLoading] = useState(false);
  const [inviteCheckFailed, setInviteCheckFailed] = useState(false);
  const [pendingEmailSignInHref, setPendingEmailSignInHref] = useState<string | null>(null);
  const [completingEmailSignIn, setCompletingEmailSignIn] = useState(false);
  const [emailLinkError, setEmailLinkError] = useState<string | null>(null);
  const [googleBlockedNotice, setGoogleBlockedNotice] = useState<string | null>(null);

  // Calling state
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [lastSignal, setLastSignal] = useState<WebRtcSignalEvent | null>(null);
  const activeCallRef = useRef<ActiveCallSession | null>(null);
  activeCallRef.current = activeCall;
  const dismissedCallIdsRef = useRef<Set<string>>(new Set());
  const loggedCallMsgIdsRef = useRef<Set<string>>(new Set());
  const [contactsLoaded, setContactsLoaded] = useState(false);
  const seedingRef = useRef(false);
  const syncedContactKeysRef = useRef<Set<string>>(new Set());
  const emailBackfilledRef = useRef(false);
  const channelUnsubsRef = useRef<Record<string, () => void>>({});

  // Theme state
  const [systemDark, setSystemDark] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const [guestTheme, setGuestTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('whatsapp_guest_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light';
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const darkMode = useMemo(() => {
    if (!userPrivate?.theme) return guestTheme === 'dark';
    const pref = userPrivate.theme;
    if (pref === 'system') return systemDark;
    return pref === 'dark';
  }, [userPrivate?.theme, systemDark, guestTheme]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      const isGoogle = Boolean(u?.providerData?.some((p) => p.providerId === 'google.com'));
      if (u && isGoogle && normalizeInviteEmail(u.email || '') !== ADMIN_EMAIL) {
        clearGmailAccessToken();
        setGoogleBlockedNotice(
          `Google sign-in is disabled for other users (${u.email || 'this account'}). Join using the invite link sent to your Gmail.`
        );
        setFirebaseUser(null);
        setCurrentUser(null);
        setUserPrivate(null);
        setAuthReady(true);
        setProfileLoaded(true);
        void auth.signOut();
        return;
      }

      setFirebaseUser(u);
      setAuthReady(true);
      if (!u) {
        clearGmailAccessToken();
        setCurrentUser(null);
        setUserPrivate(null);
        setAdminAllContacts([]);
        setProfileLoaded(true);
        return;
      }

      setProfileLoaded(false);
      try {
        const snap = await getDoc(doc(db, 'users', u.uid));
        if (snap.exists()) {
          setCurrentUser(snap.data() as UserPublic);
        } else {
          setCurrentUser(null);
        }
      } catch (err) {
        console.error('Error loading user profile:', err);
      } finally {
        setProfileLoaded(true);
      }
    });
    return unsub;
  }, []);

  const uid = currentUser?.uid;
  const isGoogleProvider = Boolean(
    firebaseUser?.providerData?.some((p) => p.providerId === 'google.com')
  );
  const isVerified =
    !!firebaseUser &&
    (firebaseUser.emailVerified || !!firebaseUser.phoneNumber);
  const isAdminUser =
    !!firebaseUser &&
    isVerified &&
    normalizeInviteEmail(firebaseUser.email || '') === ADMIN_EMAIL;
  const isSuspendedUser = isUserLockedOut(currentUser, isAdminUser);

  // Capture ?invite= code and complete Firebase Email-Link sign-in cleanly on load
  useEffect(() => {
    const currentHref = window.location.href;
    const fromUrl = extractInviteCodeFromInput(window.location.search);
    if (fromUrl) {
      window.sessionStorage.setItem('whatsapp_pending_invite_code', fromUrl);
      setPendingInviteCode(fromUrl);
    }

    if (isSignInWithEmailLink(auth, currentHref)) {
      const savedEmail = window.localStorage.getItem(EMAIL_FOR_SIGN_IN_STORAGE_KEY);
      if (savedEmail) {
        setCompletingEmailSignIn(true);
        setEmailLinkError(null);
        void signInWithEmailLink(auth, savedEmail, currentHref)
          .then(() => {
            window.localStorage.removeItem(EMAIL_FOR_SIGN_IN_STORAGE_KEY);
            setPendingEmailSignInHref(null);
          })
          .catch((err) => {
            setEmailLinkError(formatEmailLinkAuthError(err));
            setPendingEmailSignInHref(currentHref);
          })
          .finally(() => {
            setCompletingEmailSignIn(false);
          });
      } else {
        setPendingEmailSignInHref(currentHref);
      }
      const cleanedSearch = stripEmailLinkAndInviteParams(window.location.search);
      window.history.replaceState({}, '', `${window.location.pathname}${cleanedSearch}`);
    } else if (fromUrl) {
      const cleanedSearch = stripEmailLinkAndInviteParams(window.location.search);
      window.history.replaceState({}, '', `${window.location.pathname}${cleanedSearch}`);
    }
  }, []);

  // Resolve invite when a verified non-admin user has no profile yet
  useEffect(() => {
    if (!authReady || !firebaseUser || !isVerified || currentUser || isAdminUser) {
      setResolvedInvite(null);
      setInviteCheckLoading(false);
      setInviteCheckFailed(false);
      return;
    }

    let cancelled = false;
    const verifyInvite = async () => {
      setInviteCheckLoading(true);
      setInviteCheckFailed(false);
      try {
        if (pendingInviteCode) {
          const snap = await getDoc(doc(db, 'invites', pendingInviteCode));
          if (!cancelled && snap.exists()) {
            const inv = snap.data() as AppInvite;
            if (
              inv.status === 'pending' &&
              normalizeInviteEmail(inv.invitedEmail) ===
                normalizeInviteEmail(firebaseUser.email || '')
            ) {
              setResolvedInvite(inv);
              return;
            }
          }
          if (!cancelled) {
            setResolvedInvite(null);
            setInviteCheckFailed(true);
          }
          return;
        }

        // Also check if an active pending invite already exists for their signed-in Gmail
        const emailLower = normalizeInviteEmail(firebaseUser.email || '');
        if (!emailLower) {
          if (!cancelled) setResolvedInvite(null);
          return;
        }
        const q = query(
          collection(db, 'invites'),
          where('invitedEmail', '==', emailLower),
          where('status', '==', 'pending'),
          limit(1)
        );
        const snap = await getDocs(q);
        if (!cancelled) {
          if (!snap.empty) {
            const inv = snap.docs[0].data() as AppInvite;
            setResolvedInvite(inv);
            setPendingInviteCode(inv.id);
            window.sessionStorage.setItem('whatsapp_pending_invite_code', inv.id);
          } else {
            setResolvedInvite(null);
          }
        }
      } catch {
        if (!cancelled) {
          setResolvedInvite(null);
          if (pendingInviteCode) setInviteCheckFailed(true);
        }
      } finally {
        if (!cancelled) setInviteCheckLoading(false);
      }
    };

    void verifyInvite();
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, isVerified, currentUser, isAdminUser, pendingInviteCode]);

  // Invite directory subscription (admin sees all invites; members see invites they created)
  useEffect(() => {
    if (!authReady || !uid || !isVerified || isSuspendedUser) {
      setInvites([]);
      return;
    }
    const q = isAdminUser
      ? query(collection(db, 'invites'), limit(50))
      : query(collection(db, 'invites'), where('invitedBy', '==', uid), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as AppInvite)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setInvites(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'invites')
    );
    return unsub;
  }, [authReady, uid, isVerified, isSuspendedUser, isAdminUser]);

  // Live WebSocket for presence, typing, and WebRTC signaling
  const handleWebRtcSignal = useCallback(
    (signal: WebRtcSignalEvent) => {
      setLastSignal(signal);
      if (signal.type === 'webrtc:offer') {
        if (dismissedCallIdsRef.current.has(signal.callId)) return;
        const current = activeCallRef.current;
        if (!current) {
          const caller = userDirectory[signal.fromUid];
          setActiveCall({
            callId: signal.callId,
            peerUid: signal.fromUid,
            peerName: signal.fromName || caller?.displayName || 'Incoming Caller',
            peerAvatar: signal.callerAvatar || caller?.avatarUrl,
            callType: signal.callType || 'voice',
            direction: 'incoming',
            status: 'ringing',
            offer: signal.sdp,
          });
        } else if (current.callId === signal.callId && !current.offer && signal.sdp) {
          setActiveCall((prev) => (prev && prev.callId === signal.callId ? { ...prev, offer: signal.sdp } : prev));
        }
      } else if (signal.type === 'webrtc:hangup' || signal.type === 'webrtc:reject') {
        dismissedCallIdsRef.current.add(signal.callId);
      }
    },
    [userDirectory]
  );

  const { onlineIds, connected: wsConnected, typingByChat, sendTyping, sendSignal } = useSocket(
    uid,
    currentUser?.displayName,
    handleWebRtcSignal
  );

  // Sync user's Firestore online status & lastSeen cleanly without polling
  const lastPresenceWriteRef = useRef<number>(0);
  useEffect(() => {
    if (!authReady || !uid || !isVerified) return;

    const writePresence = (online: boolean, force = false) => {
      const now = Date.now();
      if (!force && online && now - lastPresenceWriteRef.current < 20_000) return;
      lastPresenceWriteRef.current = now;
      void updateDoc(doc(db, 'users', uid), {
        isOnline: online,
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    };

    writePresence(true, true);

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        writePresence(false, true);
      } else {
        writePresence(true, true);
      }
    };

    const handlePageHide = () => {
      writePresence(false, true);
    };

    const heartbeatId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        writePresence(true, true);
      }
    }, 90_000);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(heartbeatId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [authReady, uid, isVerified]);

  // Always keep own public profile synced so suspension/restore applies live
  useEffect(() => {
    if (!authReady || !uid || !isVerified) return;
    return onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) setCurrentUser(snap.data() as UserPublic);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );
  }, [authReady, uid, isVerified]);

  // Enforce remote Force Logout All Devices for non-admin sessions
  useEffect(() => {
    if (!currentUser || isAdminUser || !currentUser.forceLogoutAt) return;
    const forcedMs = currentUser.forceLogoutAt.toMillis?.();
    if (typeof forcedMs === 'number' && forcedMs > sessionStartedAtRef.current) {
      clearGmailAccessToken();
      void auth.signOut();
    }
  }, [currentUser, isAdminUser]);

  // Subscribe to global admin config & active system broadcasts for approved users
  useEffect(() => {
    if (!authReady || !uid || !isVerified || isSuspendedUser) return;
    const unsubCfg = onSnapshot(
      doc(db, 'adminConfig', 'settings'),
      (snap) => {
        if (snap.exists()) {
          setAdminConfig({ ...DEFAULT_ADMIN_CONFIG, ...(snap.data() as Partial<AdminConfig>) });
        }
      },
      () => {}
    );
    const unsubBc = onSnapshot(
      query(collection(db, 'broadcasts'), limit(25)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as SystemBroadcast)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setBroadcasts(list);
      },
      () => {}
    );
    const unsubFiles = onSnapshot(
      query(collection(db, 'users', uid, 'files'), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as CloudFile)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setCloudFiles(list);
      },
      () => {}
    );
    return () => {
      unsubCfg();
      unsubBc();
      unsubFiles();
    };
  }, [authReady, uid, isVerified, isSuspendedUser]);

  // Admin: subscribe to contacts, reports, chat metadata (NOT messages!), calls, and audit logs
  useEffect(() => {
    if (!authReady || !uid || !isAdminUser) {
      setAdminAllContacts([]);
      setAdminReports([]);
      setAdminAllChats([]);
      setAdminAllCalls([]);
      setAdminAllFiles([]);
      setAuditLogs([]);
      return;
    }
    const unsubContacts = onSnapshot(
      query(collectionGroup(db, 'contacts'), limit(250)),
      (snap) => {
        const raw = snap.docs.map((d) => d.data() as Contact);
        const realContacts = raw.filter((c) => !isSampleDemoContact(c));
        setAdminAllContacts(realContacts);
        if (raw.some((c) => c.ownerId && c.id.startsWith('sample_'))) {
          void purgeAdminSampleContacts(raw).catch(() => {});
        }
      },
      (err) => {
        console.warn('Admin collectionGroup contacts listener fallback:', err);
        setAdminAllContacts([]);
      }
    );
    const unsubReports = onSnapshot(
      query(collection(db, 'reports'), limit(150)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Report)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setAdminReports(list);
      },
      (err) => {
        console.warn('Admin reports listener fallback:', err);
        setAdminReports([]);
      }
    );
    const unsubChats = onSnapshot(
      query(collection(db, 'chats'), limit(250)),
      (snap) => {
        setAdminAllChats(snap.docs.map((d) => d.data() as Chat));
      },
      (err) => {
        console.warn('Admin chats metadata listener fallback:', err);
        setAdminAllChats([]);
      }
    );
    const unsubCalls = onSnapshot(
      query(collection(db, 'calls'), limit(250)),
      (snap) => {
        setAdminAllCalls(snap.docs.map((d) => d.data() as CallRecord));
      },
      (err) => {
        console.warn('Admin calls listener fallback:', err);
        setAdminAllCalls([]);
      }
    );
    const unsubAudit = onSnapshot(
      query(collection(db, 'auditLogs'), limit(200)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as AuditLogEntry)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setAuditLogs(list);
      },
      (err) => {
        console.warn('Admin audit logs listener fallback:', err);
        setAuditLogs([]);
      }
    );
    const unsubAllFiles = onSnapshot(
      query(collectionGroup(db, 'files'), limit(500)),
      (snap) => {
        setAdminAllFiles(snap.docs.map((d) => d.data() as CloudFile));
      },
      (err) => {
        console.warn('Admin collectionGroup files listener fallback:', err);
        setAdminAllFiles([]);
      }
    );
    return () => {
      unsubContacts();
      unsubReports();
      unsubChats();
      unsubCalls();
      unsubAudit();
      unsubAllFiles();
    };
  }, [authReady, uid, isAdminUser]);

  // Guard admin tab if signed-in user is not admin
  useEffect(() => {
    if (navTab === 'admin' && !isAdminUser) {
      setNavTab('chats');
    }
  }, [navTab, isAdminUser]);

  // Subscribe to private settings, contacts, chats, statuses, communities, channels, calls
  useEffect(() => {
    if (!authReady || !uid || !isVerified || isSuspendedUser) return;

    const unsubs: (() => void)[] = [];

    // 2. User private doc
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid, 'private', 'account'),
        async (snap) => {
          if (snap.exists()) {
            const priv = snap.data() as UserPrivate;
            setUserPrivate(priv);
            if (!seedingRef.current) {
              seedingRef.current = true;
              try {
                const { deletedChatIds } = await cleanupSampleDemoData(uid);
                if (deletedChatIds.length > 0) {
                  setActiveChatId((prev) => (prev && deletedChatIds.includes(prev) ? null : prev));
                  const nextPinned = removeChatIdsFromList(priv.pinnedChatIds, deletedChatIds);
                  const nextArchived = removeChatIdsFromList(priv.archivedChatIds, deletedChatIds);
                  const nextMuted = removeChatIdsFromList(priv.mutedChatIds, deletedChatIds);
                  const listPatch: Record<string, unknown> = {};
                  if (nextPinned) listPatch.pinnedChatIds = nextPinned;
                  if (nextArchived) listPatch.archivedChatIds = nextArchived;
                  if (nextMuted) listPatch.mutedChatIds = nextMuted;
                  if (Object.keys(listPatch).length > 0) {
                    await updateDoc(doc(db, 'users', uid, 'private', 'account'), {
                      ...listPatch,
                      seededDemo: true,
                      updatedAt: serverTimestamp(),
                    });
                  }
                }
              } catch {
                // Allow retry on next session if offline/transient failure
                seedingRef.current = false;
              }
            }
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/account`)
      )
    );

    // 3. User directory
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users'), limit(100)),
        (snap) => {
          const dir: Record<string, UserPublic> = {};
          snap.forEach((d) => {
            const data = d.data() as UserPublic;
            dir[data.uid] = data;
          });
          setUserDirectory(dir);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      )
    );

    // 4. Contacts
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'contacts'), limit(100)),
        (snap) => {
          setContacts(
            snap.docs
              .map((d) => d.data() as Contact)
              .filter((c) => !isSampleDemoContact(c))
          );
          setContactsLoaded(true);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/contacts`)
      )
    );

    // 5. Chats
    unsubs.push(
      onSnapshot(
        query(collection(db, 'chats'), where('participantIds', 'array-contains', uid), limit(50)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as Chat);
          setChats(list);
          if (!activeChatId && list.length > 0 && window.innerWidth >= 768) {
            const nonArchived = list.find((c) => !(userPrivate?.archivedChatIds || []).includes(c.id));
            setActiveChatId(nonArchived?.id || list[0].id);
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'chats')
      )
    );

    // 6. Statuses
    unsubs.push(
      onSnapshot(
        query(collection(db, 'statuses'), limit(50)),
        (snap) => {
          setStatuses(snap.docs.map((d) => d.data() as StatusUpdate));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'statuses')
      )
    );

    // 7. Communities
    unsubs.push(
      onSnapshot(
        query(collection(db, 'communities'), limit(30)),
        (snap) => {
          setCommunities(snap.docs.map((d) => d.data() as Community));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'communities')
      )
    );

    // 8. Channels
    unsubs.push(
      onSnapshot(
        query(collection(db, 'channels'), limit(30)),
        (snap) => {
          setChannels(snap.docs.map((d) => d.data() as Channel));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'channels')
      )
    );

    // 9. Call history + live incoming call backup via Firestore
    unsubs.push(
      onSnapshot(
        query(collection(db, 'calls'), where('participantIds', 'array-contains', uid), limit(50)),
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as CallRecord)
            .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
          setCalls(list);

          const currentCall = activeCallRef.current;
          if (currentCall) {
            const matched = list.find((c) => c.id === currentCall.callId);
            if (
              matched &&
              (matched.status === 'ended' || matched.status === 'missed' || matched.status === 'declined')
            ) {
              dismissedCallIdsRef.current.add(matched.id);
              setActiveCall(null);
            }
          } else {
            const nowMs = Date.now();
            const recentIncoming = list.find((c) => {
              if (c.calleeId !== uid || c.status !== 'ringing') return false;
              if (dismissedCallIdsRef.current.has(c.id)) return false;
              const createdMs = c.createdAt?.toMillis?.() || nowMs;
              return nowMs - createdMs <= 90_000;
            });
            if (recentIncoming) {
              setActiveCall({
                callId: recentIncoming.id,
                peerUid: recentIncoming.callerId,
                peerName: recentIncoming.callerName || 'Incoming Caller',
                peerAvatar: recentIncoming.callerAvatar,
                callType: recentIncoming.callType,
                direction: 'incoming',
                status: 'ringing',
              });
            }
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'calls')
      )
    );

    return () => {
      setContactsLoaded(false);
      syncedContactKeysRef.current.clear();
      emailBackfilledRef.current = false;
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, isVerified, isSuspendedUser]);

  // Backfill normalized Gmail onto existing UserPublic docs so workspace contacts can match by Gmail
  useEffect(() => {
    if (!authReady || !uid || !isVerified || isSuspendedUser || !currentUser || !firebaseUser?.email) return;
    const normalized = normalizeInviteEmail(firebaseUser.email);
    if (!normalized || currentUser.email === normalized || emailBackfilledRef.current) return;
    emailBackfilledRef.current = true;
    void updateDoc(doc(db, 'users', uid), {
      email: normalized,
      updatedAt: serverTimestamp(),
    }).catch(() => {
      emailBackfilledRef.current = false;
    });
  }, [authReady, uid, isVerified, currentUser, firebaseUser?.email]);

  // Auto-sync Gmail contacts: upgrade placeholders once friends join and add mutual contacts from accepted invites/direct chats
  useEffect(() => {
    if (!authReady || !uid || !isVerified || !contactsLoaded) return;

    const { updates, creates } = computeContactSyncOperations({
      currentUid: uid,
      contacts,
      userDirectory,
      invites,
      chats,
      deletedContactUids: userPrivate?.deletedContactUids,
    });

    updates.forEach((op) => {
      const key = `upd:${op.contactId}:${op.targetUid}`;
      if (syncedContactKeysRef.current.has(key)) return;
      syncedContactKeysRef.current.add(key);
      void updateDoc(doc(db, 'users', uid, 'contacts', op.contactId), op.patch).catch(() => {
        syncedContactKeysRef.current.delete(key);
      });
    });

    creates.forEach((op) => {
      const key = `cre:${op.contactId}`;
      if (syncedContactKeysRef.current.has(key)) return;
      syncedContactKeysRef.current.add(key);
      void setDoc(doc(db, 'users', uid, 'contacts', op.contactId), {
        id: op.contactId,
        ownerId: uid,
        contactUid: op.targetUid,
        displayName: op.displayName,
        username: op.username,
        email: op.email,
        avatarUrl: op.avatarUrl,
        about: op.about,
        isBlocked: false,
        createdAt: serverTimestamp(),
      }).catch(() => {
        syncedContactKeysRef.current.delete(key);
      });
    });
  }, [authReady, uid, isVerified, contactsLoaded, contacts, userDirectory, invites, chats, userPrivate?.deletedContactUids]);

  // Subscribe to active chat messages & mark incoming read
  const prevMsgCountRef = useRef<number>(0);
  useEffect(() => {
    if (!authReady || !uid || !activeChatId) return;

    const path = `chats/${activeChatId}/messages`;
    const q = query(collection(db, 'chats', activeChatId, 'messages'), orderBy('createdAt', 'asc'), limit(150));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const msgs = snap.docs.map((d) => d.data() as ChatMessage);
        setMessagesByChat((prev) => ({ ...prev, [activeChatId]: msgs }));

        // Sound + Desktop Notification for new incoming message
        if (msgs.length > prevMsgCountRef.current && prevMsgCountRef.current > 0) {
          const latest = msgs[msgs.length - 1];
          if (latest && latest.senderId !== uid) {
            playMessageReceivedSound(userPrivate?.soundEnabled !== false);
            if (
              userPrivate?.desktopNotifications &&
              document.hidden &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              new Notification(latest.senderName || 'New Message', {
                body: latest.text || `[${latest.type}]`,
              });
            }
          }
        }
        prevMsgCountRef.current = msgs.length;

        // Mark incoming messages as read if user is actively viewing this chat
        if (navTab === 'chats' && currentUser?.privacyReadReceipts !== false) {
          msgs.forEach((m) => {
            if (m.senderId !== uid && !(m.readBy || []).includes(uid)) {
              void updateDoc(doc(db, 'chats', activeChatId, 'messages', m.id), {
                readBy: arrayUnion(uid),
                deliveredTo: arrayUnion(uid),
                updatedAt: serverTimestamp(),
              }).catch(() => {});
            }
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );

    return () => {
      prevMsgCountRef.current = 0;
      unsub();
    };
  }, [authReady, uid, activeChatId, navTab]);

  // Load persisted last-read timestamps per user
  useEffect(() => {
    if (!uid) {
      setLastReadAtByChat({});
      setOptimisticClearedAtByChat({});
      return;
    }
    const storageKey = `whatsapp_chat_last_read_${uid}`;
    const stored = parseLastReadMap(window.localStorage.getItem(storageKey));
    setLastReadAtByChat(stored);
  }, [uid]);

  // Update last-read timestamp when viewing an active chat on the Chats tab
  useEffect(() => {
    if (!uid || navTab !== 'chats' || !activeChatId) return;
    const chat = chats.find((c) => c.id === activeChatId);
    if (!chat) return;
    setLastReadAtByChat((prev) => {
      const nextTs = computeNextLastReadTimestamp(chat, Date.now(), prev[activeChatId] || 0);
      if (nextTs === (prev[activeChatId] || 0)) return prev;
      const next = { ...prev, [activeChatId]: nextTs };
      window.localStorage.setItem(`whatsapp_chat_last_read_${uid}`, JSON.stringify(next));
      return next;
    });
  }, [uid, navTab, activeChatId, chats, messagesByChat]);

  // Handle ?join=<inviteCode> URL
  useEffect(() => {
    if (!uid || !isVerified) return;
    const params = new URLSearchParams(window.location.search);
    const joinCode = params.get('join');
    if (!joinCode) return;

    const joinViaCode = async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'chats'), where('inviteCode', '==', joinCode), limit(1))
        );
        if (!snap.empty) {
          const chatDoc = snap.docs[0];
          const chatData = chatDoc.data() as Chat;
          if (!chatData.participantIds.includes(uid)) {
            await updateDoc(chatDoc.ref, {
              participantIds: arrayUnion(uid),
              updatedAt: serverTimestamp(),
            });
          }
          setActiveChatId(chatData.id);
        }
      } catch {
        // Ignore invalid invite code
      } finally {
        window.history.replaceState({}, '', window.location.pathname);
      }
    };
    void joinViaCode();
  }, [uid, isVerified]);

  const handleCompleteProfile = async (data: {
    displayName: string;
    username: string;
    about: string;
    phone: string;
    avatarUrl: string;
  }) => {
    if (!firebaseUser) return;
    const userId = firebaseUser.uid;
    const now = serverTimestamp();

    const normalizedEmail = normalizeInviteEmail(firebaseUser.email || '');
    const publicDoc: Record<string, unknown> = {
      uid: userId,
      displayName: data.displayName,
      username: data.username,
      ...(normalizedEmail ? { email: normalizedEmail } : {}),
      about: data.about,
      avatarUrl: data.avatarUrl || '',
      isOnline: true,
      lastSeen: now,
      privacyLastSeen: 'everyone',
      privacyOnline: 'everyone',
      privacyPhoto: 'everyone',
      privacyReadReceipts: true,
      createdAt: now,
      updatedAt: now,
    };

    const privateDoc: Record<string, unknown> = {
      uid: userId,
      email: firebaseUser.email || '',
      phone: data.phone || firebaseUser.phoneNumber || '',
      twoFactorEnabled: false,
      twoFactorPinHash: '',
      blockedUserIds: [],
      archivedChatIds: [],
      pinnedChatIds: [],
      mutedChatIds: [],
      theme: 'light',
      wallpaper: 'default',
      language: 'en',
      notificationsEnabled: true,
      soundEnabled: true,
      desktopNotifications: false,
      seededDemo: true,
      updatedAt: now,
    };

    try {
      const batch = writeBatch(db);
      const isAdminAccount = normalizedEmail === ADMIN_EMAIL;

      let inviteIdToAccept: string | undefined;
      let inviterUid: string | undefined;
      let inviterNameFallback = 'Workspace Admin';
      if (!isAdminAccount) {
        if (
          !resolvedInvite ||
          resolvedInvite.status !== 'pending' ||
          normalizeInviteEmail(resolvedInvite.invitedEmail) !== normalizedEmail
        ) {
          throw new Error('A valid Gmail invite link is required to join this workspace.');
        }
        inviteIdToAccept = resolvedInvite.id;
        inviterUid = resolvedInvite.invitedBy;
        inviterNameFallback = resolvedInvite.invitedByName || 'Workspace Admin';
        publicDoc.inviteCode = inviteIdToAccept;
      }

      batch.set(doc(db, 'users', userId), publicDoc);
      batch.set(doc(db, 'users', userId, 'private', 'account'), privateDoc);
      if (inviteIdToAccept) {
        batch.update(doc(db, 'invites', inviteIdToAccept), {
          status: 'accepted',
          acceptedBy: userId,
          updatedAt: now,
        });
      }

      await batch.commit();
      window.sessionStorage.removeItem('whatsapp_pending_invite_code');
      setPendingInviteCode(null);
      setResolvedInvite(null);

      // Connect the new Gmail member directly with their inviter (contact + direct chat)
      if (!isAdminAccount && inviterUid && inviterUid !== userId) {
        try {
          const inviterSnap = await getDoc(doc(db, 'users', inviterUid));
          const inviterData = inviterSnap.exists() ? (inviterSnap.data() as UserPublic) : null;
          const inviterName = (inviterData?.displayName || inviterNameFallback).slice(0, 80);
          const inviterUsername = (
            inviterData?.username ||
            inviterName.toLowerCase().replace(/[^a-z0-9_]/g, '_') ||
            'admin'
          ).slice(0, 40);
          const inviterEmail = inviterData?.email ? normalizeInviteEmail(inviterData.email) : ADMIN_EMAIL;
          const inviterAvatar = safeAvatarValue(inviterData?.avatarUrl);
          const inviterAbout = (inviterData?.about || 'Available').slice(0, 200);

          const inviterContactId = buildConnectedContactId(inviterUid);
          await setDoc(doc(db, 'users', userId, 'contacts', inviterContactId), {
            id: inviterContactId,
            ownerId: userId,
            contactUid: inviterUid,
            displayName: inviterName,
            username: inviterUsername,
            email: inviterEmail,
            avatarUrl: inviterAvatar,
            about: inviterAbout,
            isBlocked: false,
            createdAt: serverTimestamp(),
          });

          const existingDirect = await getDocs(
            query(collection(db, 'chats'), where('participantIds', 'array-contains', userId), limit(15))
          );
          const alreadyHasDirect = existingDirect.docs.some((d) => {
            const c = d.data() as Chat;
            return c.type === 'direct' && c.participantIds.includes(inviterUid!);
          });
          if (!alreadyHasDirect) {
            const directChatId = createId('chat');
            const chatNow = serverTimestamp();
            await setDoc(doc(db, 'chats', directChatId), {
              id: directChatId,
              type: 'direct',
              title: inviterName,
              avatarUrl: inviterAvatar,
              createdBy: userId,
              participantIds: [userId, inviterUid],
              adminIds: [userId],
              disappearingSeconds: 0,
              lastMessageText: 'Connected via Gmail invite',
              lastMessageSenderId: userId,
              lastMessageAt: chatNow,
              createdAt: chatNow,
              updatedAt: chatNow,
            });
            setActiveChatId(directChatId);
          }
        } catch (linkErr) {
          console.error('Error auto-connecting inviter contact:', linkErr);
        }
      }

      const snap = await getDoc(doc(db, 'users', userId));
      if (snap.exists()) setCurrentUser(snap.data() as UserPublic);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}`);
    }
  };

  // Actions
  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  const handleSendMessage = async (
    targetChatId: string,
    payload: {
      type: MessageType;
      text?: string;
      mediaUrl?: string;
      fileName?: string;
      fileSize?: number;
      mimeType?: string;
      durationSec?: number;
      replyTo?: { id: string; text: string; sender: string };
      mentions?: string[];
      forwarded?: boolean;
    }
  ) => {
    if (!currentUser) return;
    if (!isAdminUser && payload.text) {
      const violation = findBlockedContentViolation(payload.text, adminConfig);
      if (violation) {
        throw new Error(violation);
      }
    }
    const msgId = createId('msg');
    const now = serverTimestamp();

    const messagePayload: Record<string, unknown> = {
      id: msgId,
      chatId: targetChatId,
      senderId: currentUser.uid,
      senderName: currentUser.displayName,
      type: payload.type,
      forwarded: Boolean(payload.forwarded),
      edited: false,
      deleted: false,
      starredBy: [],
      readBy: [currentUser.uid],
      deliveredTo: [currentUser.uid],
      reactions: {},
      createdAt: now,
      updatedAt: now,
    };

    if (payload.text) messagePayload.text = payload.text.slice(0, 4000);
    if (payload.mediaUrl) messagePayload.mediaUrl = payload.mediaUrl.slice(0, 2000);
    if (payload.fileName) messagePayload.fileName = payload.fileName.slice(0, 200);
    if (payload.fileSize !== undefined) messagePayload.fileSize = payload.fileSize;
    if (payload.mimeType) messagePayload.mimeType = payload.mimeType.slice(0, 100);
    if (payload.durationSec !== undefined) messagePayload.durationSec = payload.durationSec;
    if (payload.replyTo) {
      messagePayload.replyToId = payload.replyTo.id;
      messagePayload.replyToText = payload.replyTo.text.slice(0, 300);
      messagePayload.replyToSender = payload.replyTo.sender.slice(0, 80);
    }
    if (payload.mentions && payload.mentions.length > 0) {
      messagePayload.mentions = payload.mentions.slice(0, 20);
    }

    const summary =
      payload.text ||
      (payload.type === 'image'
        ? 'Photo'
        : payload.type === 'video'
        ? 'Video'
        : payload.type === 'voice'
        ? 'Voice message'
        : payload.type === 'file'
        ? payload.fileName || 'Document'
        : payload.type === 'gif'
        ? 'GIF'
        : payload.type === 'sticker'
        ? 'Sticker'
        : 'Message');

    try {
      await setDoc(doc(db, 'chats', targetChatId, 'messages', msgId), messagePayload);
      await updateDoc(doc(db, 'chats', targetChatId), {
        lastMessageText: summary.slice(0, 500),
        lastMessageSenderId: currentUser.uid,
        lastMessageAt: now,
        updatedAt: now,
      });
      playMessageSentSound(userPrivate?.soundEnabled !== false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `chats/${targetChatId}/messages/${msgId}`);
    }
  };

  const handleTogglePrivateList = async (
    field: 'pinnedChatIds' | 'archivedChatIds' | 'mutedChatIds' | 'blockedUserIds',
    value: string
  ) => {
    if (!uid || !userPrivate) return;
    const current = userPrivate[field] || [];
    const exists = current.includes(value);
    try {
      await updateDoc(doc(db, 'users', uid, 'private', 'account'), {
        [field]: exists ? arrayRemove(value) : arrayUnion(value),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/account`);
    }
  };

  const handleStartDirectChat = async (
    targetUid: string,
    targetName: string,
    targetAvatar?: string
  ): Promise<string | null> => {
    if (!currentUser) return null;
    const existing = chats.find(
      (c) =>
        c.type === 'direct' &&
        c.participantIds.includes(currentUser.uid) &&
        c.participantIds.includes(targetUid)
    );
    if (existing) {
      setActiveChatId(existing.id);
      setNavTab('chats');
      return existing.id;
    }

    const chatId = createId('chat');
    const now = serverTimestamp();
    try {
      await setDoc(doc(db, 'chats', chatId), {
        id: chatId,
        type: 'direct',
        title: targetName,
        avatarUrl: targetAvatar || '',
        createdBy: currentUser.uid,
        participantIds: [currentUser.uid, targetUid],
        adminIds: [currentUser.uid],
        disappearingSeconds: 0,
        lastMessageText: 'Started a conversation',
        lastMessageSenderId: currentUser.uid,
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      });
      setActiveChatId(chatId);
      setNavTab('chats');
      return chatId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chats/${chatId}`);
      return null;
    }
  };

  const handleDeleteContact = async (params: {
    contactId?: string;
    targetUid?: string;
    email?: string;
    chatId?: string;
  }) => {
    if (!currentUser) return;
    const { contactId, targetUid, email, chatId } = params;
    const uidSelf = currentUser.uid;

    const resolvedEmail =
      email ||
      (targetUid ? userDirectory[targetUid]?.email : undefined) ||
      contacts.find((c) => c.id === contactId || c.contactUid === targetUid)?.email;

    const contactIdsToDelete = new Set<string>(
      findMatchingContactIdsToDelete(contacts, targetUid, resolvedEmail)
    );
    if (contactId && contacts.some((c) => c.id === contactId)) {
      contactIdsToDelete.add(contactId);
    }

    await Promise.all(
      Array.from(contactIdsToDelete).map((cid) =>
        deleteDoc(doc(db, 'users', uidSelf, 'contacts', cid)).catch((err) =>
          handleFirestoreError(err, OperationType.DELETE, `users/${uidSelf}/contacts/${cid}`)
        )
      )
    );

    const chatsToRemove = chats.filter((c) => {
      if (chatId && c.id === chatId) return true;
      if (c.type !== 'direct') return false;
      return Boolean(targetUid && c.participantIds.includes(targetUid));
    });

    for (const targetChat of chatsToRemove) {
      if (targetChat.createdBy === uidSelf) {
        await deleteDoc(doc(db, 'chats', targetChat.id)).catch((err) =>
          handleFirestoreError(err, OperationType.DELETE, `chats/${targetChat.id}`)
        );
      } else if (targetChat.type === 'direct' && targetChat.participantIds.includes(uidSelf)) {
        await updateDoc(doc(db, 'chats', targetChat.id), {
          participantIds: arrayRemove(uidSelf),
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `chats/${targetChat.id}`)
        );
      }
      if (activeChatId === targetChat.id) {
        setActiveChatId(null);
        setShowInfoPanel(false);
      }
    }

    if (userPrivate) {
      const privatePatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (targetUid && targetUid !== uidSelf && !targetUid.startsWith('cnt_')) {
        privatePatch.deletedContactUids = arrayUnion(targetUid);
      }
      if (chatsToRemove.length > 0) {
        const removedIds = new Set(chatsToRemove.map((c) => c.id));
        if (userPrivate.pinnedChatIds?.some((id) => removedIds.has(id))) {
          privatePatch.pinnedChatIds = userPrivate.pinnedChatIds.filter((id) => !removedIds.has(id));
        }
        if (userPrivate.archivedChatIds?.some((id) => removedIds.has(id))) {
          privatePatch.archivedChatIds = userPrivate.archivedChatIds.filter((id) => !removedIds.has(id));
        }
        if (userPrivate.mutedChatIds?.some((id) => removedIds.has(id))) {
          privatePatch.mutedChatIds = userPrivate.mutedChatIds.filter((id) => !removedIds.has(id));
        }
      }
      if (Object.keys(privatePatch).length > 1) {
        await updateDoc(doc(db, 'users', uidSelf, 'private', 'account'), privatePatch).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `users/${uidSelf}/private/account`)
        );
      }
    }
  };

  const cleanupPrivateChatLists = async (removedChatIds: string[]) => {
    if (!currentUser || !userPrivate || removedChatIds.length === 0) return;
    const nextPinned = removeChatIdsFromList(userPrivate.pinnedChatIds, removedChatIds);
    const nextArchived = removeChatIdsFromList(userPrivate.archivedChatIds, removedChatIds);
    const nextMuted = removeChatIdsFromList(userPrivate.mutedChatIds, removedChatIds);
    if (!nextPinned && !nextArchived && !nextMuted) return;

    const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (nextPinned) patch.pinnedChatIds = nextPinned;
    if (nextArchived) patch.archivedChatIds = nextArchived;
    if (nextMuted) patch.mutedChatIds = nextMuted;

    await updateDoc(doc(db, 'users', currentUser.uid, 'private', 'account'), patch).catch((err) =>
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}/private/account`)
    );
  };

  const handleDeleteOrLeaveGroup = async (chat: Chat) => {
    if (!currentUser || chat.type === 'direct') return;
    const plan = computeGroupDeletePlan({
      chat,
      currentUid: currentUser.uid,
      isAppAdmin: isAdminUser,
      communities,
    });

    if (plan.action === 'delete') {
      await deleteDoc(doc(db, 'chats', plan.chatId)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `chats/${plan.chatId}`)
      );
      await Promise.all(
        plan.communityIdsToUnlink.map((commId) =>
          updateDoc(doc(db, 'communities', commId), {
            groupChatIds: arrayRemove(plan.chatId),
            updatedAt: serverTimestamp(),
          }).catch((err) =>
            handleFirestoreError(err, OperationType.UPDATE, `communities/${commId}`)
          )
        )
      );
    } else {
      await updateDoc(doc(db, 'chats', plan.chatId), {
        participantIds: arrayRemove(currentUser.uid),
        adminIds: arrayRemove(currentUser.uid),
        updatedAt: serverTimestamp(),
      }).catch((err) =>
        handleFirestoreError(err, OperationType.UPDATE, `chats/${plan.chatId}`)
      );
    }

    if (activeChatId === plan.chatId) {
      setActiveChatId(null);
      setShowInfoPanel(false);
    }
    await cleanupPrivateChatLists([plan.chatId]);
  };

  const handleDeleteOrLeaveCommunity = async (community: Community) => {
    if (!currentUser) return;
    const plan = computeCommunityDeletePlan({
      community,
      chats,
      currentUid: currentUser.uid,
      isAppAdmin: isAdminUser,
    });

    if (plan.action === 'delete') {
      await deleteDoc(doc(db, 'communities', plan.communityId)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `communities/${plan.communityId}`)
      );
    } else {
      await updateDoc(doc(db, 'communities', plan.communityId), {
        memberIds: arrayRemove(currentUser.uid),
        updatedAt: serverTimestamp(),
      }).catch((err) =>
        handleFirestoreError(err, OperationType.UPDATE, `communities/${plan.communityId}`)
      );
    }

    await Promise.all([
      ...plan.chatIdsToDelete.map((cid) =>
        deleteDoc(doc(db, 'chats', cid)).catch((err) =>
          handleFirestoreError(err, OperationType.DELETE, `chats/${cid}`)
        )
      ),
      ...plan.chatIdsToLeave.map((cid) =>
        updateDoc(doc(db, 'chats', cid), {
          participantIds: arrayRemove(currentUser.uid),
          adminIds: arrayRemove(currentUser.uid),
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `chats/${cid}`)
        )
      ),
    ]);

    const affectedChatIds = [...plan.chatIdsToDelete, ...plan.chatIdsToLeave];
    if (activeChatId && affectedChatIds.includes(activeChatId)) {
      setActiveChatId(null);
      setShowInfoPanel(false);
    }
    await cleanupPrivateChatLists(affectedChatIds);
  };

  const handleDeleteChannel = async (channel: Channel) => {
    if (!currentUser) return;
    await deleteDoc(doc(db, 'channels', channel.id)).catch((err) =>
      handleFirestoreError(err, OperationType.DELETE, `channels/${channel.id}`)
    );
  };

  const clearedAtByChat = useMemo(
    () => buildClearedAtMap(userPrivate?.clearedChatAt, optimisticClearedAtByChat),
    [userPrivate?.clearedChatAt, optimisticClearedAtByChat]
  );

  const visibleMessagesByChat = useMemo(() => {
    const out: Record<string, ChatMessage[]> = {};
    for (const [cid, list] of Object.entries(messagesByChat)) {
      out[cid] = filterClearedMessages(list, clearedAtByChat[cid] || 0);
    }
    return out;
  }, [messagesByChat, clearedAtByChat]);

  const handleClearChat = async (chatId: string) => {
    if (!currentUser) return;
    const chat = chats.find((c) => c.id === chatId);
    const msgs = messagesByChat[chatId] || [];
    const maxMessageMs = msgs.reduce((max, m) => {
      const ms = m.createdAt?.toMillis?.();
      return typeof ms === 'number' && Number.isFinite(ms) ? Math.max(max, ms) : max;
    }, 0);
    const chatLastMs = chat ? getChatLastMessageMs(chat) : 0;
    const clearFloorMs = Math.max(maxMessageMs, chatLastMs, Date.now());

    setOptimisticClearedAtByChat((prev) => ({
      ...prev,
      [chatId]: Math.max(prev[chatId] || 0, clearFloorMs),
    }));

    if (chat) {
      setLastReadAtByChat((prev) => {
        const nextTs = computeNextLastReadTimestamp(chat, clearFloorMs, prev[chatId] || 0);
        if (nextTs === (prev[chatId] || 0)) return prev;
        const next = { ...prev, [chatId]: nextTs };
        window.localStorage.setItem(`whatsapp_chat_last_read_${currentUser.uid}`, JSON.stringify(next));
        return next;
      });
    }

    try {
      await updateDoc(doc(db, 'users', currentUser.uid, 'private', 'account'), {
        [`clearedChatAt.${chatId}`]: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}/private/account`);
    }
  };

  const handleSendInviteViaGmail = async (params: {
    recipientEmail: string;
    inviteUrl: string;
  }) => {
    if (!currentUser) throw new Error('You must be signed in to send emails.');
    const token =
      getGmailAccessToken() ||
      (await connectGmailAccount(firebaseUser?.email || currentUser.email || ADMIN_EMAIL));

    await sendInviteEmailViaGmail({
      accessToken: token,
      recipientEmail: params.recipientEmail,
      inviteUrl: params.inviteUrl,
      inviterName: currentUser.displayName,
      senderEmail: firebaseUser?.email || currentUser.email,
    });
  };

  const handleStartCall = async (
    peerUid: string,
    peerName: string,
    peerAvatar: string | undefined,
    callType: 'voice' | 'video'
  ) => {
    if (!currentUser) return;
    const callId = createId('call');
    const now = serverTimestamp();
    try {
      await setDoc(doc(db, 'calls', callId), {
        id: callId,
        callerId: currentUser.uid,
        callerName: currentUser.displayName.slice(0, 80),
        callerAvatar: safeAvatarValue(currentUser.avatarUrl),
        calleeId: peerUid,
        calleeName: (peerName || 'Contact').slice(0, 80),
        calleeAvatar: safeAvatarValue(peerAvatar),
        participantIds: [currentUser.uid, peerUid],
        callType,
        status: 'ringing',
        durationSec: 0,
        createdAt: now,
        updatedAt: now,
      });
      setActiveCall({
        callId,
        peerUid,
        peerName,
        peerAvatar,
        callType,
        direction: 'outgoing',
        status: 'ringing',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `calls/${callId}`);
    }
  };

  // Channel updates listener when user opens a channel
  const openChannelFeed = (channelId: string) => {
    if (channelUnsubsRef.current[channelId]) return;
    channelUnsubsRef.current[channelId] = onSnapshot(
      query(collection(db, 'channels', channelId, 'updates'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setChannelUpdates((prev) => ({
          ...prev,
          [channelId]: snap.docs.map((d) => d.data() as ChannelUpdate),
        }));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `channels/${channelId}/updates`)
    );
  };

  useEffect(() => {
    return () => {
      Object.values(channelUnsubsRef.current).forEach((unsub) => unsub());
    };
  }, []);

  const accessGate = evaluateAccessGate({
    authReady,
    profileLoaded: profileLoaded && !inviteCheckLoading,
    hasFirebaseUser: Boolean(firebaseUser),
    firebaseUserEmail: firebaseUser?.email,
    isVerified,
    isGoogleProvider,
    hasUserProfile: Boolean(currentUser),
    pendingInvite: resolvedInvite
      ? { status: resolvedInvite.status, invitedEmail: resolvedInvite.invitedEmail }
      : null,
  });

  const handleCompleteEmailLinkSignIn = async (email: string) => {
    if (!pendingEmailSignInHref) return;
    const cleanEmail = normalizeInviteEmail(email);
    setCompletingEmailSignIn(true);
    setEmailLinkError(null);
    try {
      await signInWithEmailLink(auth, cleanEmail, pendingEmailSignInHref);
      window.localStorage.removeItem(EMAIL_FOR_SIGN_IN_STORAGE_KEY);
      setPendingEmailSignInHref(null);
    } catch (err) {
      const msg = formatEmailLinkAuthError(err);
      setEmailLinkError(msg);
      throw new Error(msg);
    } finally {
      setCompletingEmailSignIn(false);
    }
  };

  const activeBroadcast = useMemo(() => {
    return (
      broadcasts.find((b) => {
        if (dismissedBroadcastIds.includes(b.id)) return false;
        if (b.cohort === 'admins' && !isAdminUser) return false;
        if (b.cohort === 'verified' && !currentUser?.isVerified && !isAdminUser) return false;
        return true;
      }) || null
    );
  }, [broadcasts, dismissedBroadcastIds, isAdminUser, currentUser?.isVerified]);

  // Loading Screen
  if (accessGate === 'loading' || completingEmailSignIn) {
    return (
      <div className="min-h-dvh bg-[#f0f2f5] dark:bg-[#0b141a] flex flex-col items-center justify-center p-6">
        <div className="w-16 h-16 rounded-2xl bg-[#00a884] text-white flex items-center justify-center shadow-lg mb-4 animate-pulse">
          <MessageSquare className="w-8 h-8" />
        </div>
        <h1 className="text-lg font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
          jcode
        </h1>
        <p className="text-xs text-neutral-500 dark:text-[#8696a0] mt-1 flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5" />
          {completingEmailSignIn ? 'Signing in with Gmail link...' : 'Verifying private access...'}
        </p>
      </div>
    );
  }

  // Auth / Invite Gate / Profile Setup Screen
  if (accessGate !== 'allowed' || !currentUser) {
    return (
      <AuthScreen
        currentUser={firebaseUser}
        needsProfileSetup={accessGate === 'needs_profile_setup'}
        accessBlocked={accessGate === 'blocked_invite_required'}
        pendingInviteCode={pendingInviteCode}
        inviteCheckLoading={inviteCheckLoading}
        inviteCheckFailed={inviteCheckFailed}
        hasPendingEmailSignIn={Boolean(pendingEmailSignInHref)}
        emailLinkError={emailLinkError}
        googleBlockedNotice={googleBlockedNotice}
        darkMode={darkMode}
        onClearGoogleBlockedNotice={() => setGoogleBlockedNotice(null)}
        onCompleteEmailLinkSignIn={handleCompleteEmailLinkSignIn}
        onCancelEmailLinkSignIn={() => {
          setPendingEmailSignInHref(null);
          setEmailLinkError(null);
        }}
        onToggleDark={() => {
          if (currentUser?.uid && userPrivate) {
            void updateDoc(doc(db, 'users', currentUser.uid, 'private', 'account'), {
              theme: darkMode ? 'light' : 'dark',
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          } else {
            setGuestTheme((prev) => {
              const next = prev === 'dark' ? 'light' : 'dark';
              window.localStorage.setItem('whatsapp_guest_theme', next);
              return next;
            });
          }
        }}
        onApplyInviteInput={(raw) => {
          const code = extractInviteCodeFromInput(raw);
          if (!code) return false;
          window.sessionStorage.setItem('whatsapp_pending_invite_code', code);
          setInviteCheckFailed(false);
          setPendingInviteCode(code);
          return true;
        }}
        onClearInvite={() => {
          window.sessionStorage.removeItem('whatsapp_pending_invite_code');
          setPendingInviteCode(null);
          setResolvedInvite(null);
          setInviteCheckFailed(false);
        }}
        onCompleteProfile={handleCompleteProfile}
      />
    );
  }

  // Suspended or banned user lockout screen (enforced by Firestore rules as well)
  if (isSuspendedUser) {
    const isBanned = Boolean(currentUser.isBanned);
    return (
      <div className="min-h-dvh bg-[#0b141a] flex items-center justify-center p-4">
        <div className="max-w-sm w-full bg-[#202c33] border border-red-900/50 rounded-2xl p-6 text-center space-y-4 text-white">
          <div className="w-12 h-12 rounded-full bg-red-500/15 text-red-400 flex items-center justify-center mx-auto">
            <Ban className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-semibold font-display">
            {isBanned ? 'Account Permanently Banned' : 'Account Suspended'}
          </h2>
          <p className="text-xs text-neutral-300 leading-relaxed">
            {isBanned
              ? `Your account (${currentUser.email || `@${currentUser.username}`}) has been permanently banned by the administrator.`
              : `Your account (${currentUser.email || `@${currentUser.username}`}) has been suspended by the administrator${
                  currentUser.suspendedUntil
                    ? ` until ${formatShortDateTime(currentUser.suspendedUntil)}`
                    : ''
                }. Please contact the admin if you believe this is a mistake.`}
          </p>
          <button
            type="button"
            onClick={async () => {
              clearGmailAccessToken();
              await auth.signOut();
            }}
            className="w-full py-2.5 rounded-xl bg-neutral-700 hover:bg-neutral-600 font-medium text-sm transition-colors"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  // 2FA PIN Lock Screen if enabled
  if (userPrivate?.twoFactorEnabled && userPrivate.twoFactorPinHash && pinLocked) {
    return (
      <div className="min-h-dvh bg-[#0b141a] flex items-center justify-center p-4">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pinEntry));
            const hash = Array.from(new Uint8Array(buf))
              .map((b) => b.toString(16).padStart(2, '0'))
              .join('');
            if (hash === userPrivate.twoFactorPinHash) {
              setPinLocked(false);
              setPinEntry('');
              setPinError('');
            } else {
              setPinError('Incorrect 6-digit PIN');
            }
          }}
          className="max-w-sm w-full bg-[#202c33] border border-neutral-800 rounded-2xl p-6 text-center space-y-4 text-white"
        >
          <Lock className="w-8 h-8 text-[#00a884] mx-auto" />
          <h2 className="text-lg font-semibold font-display">Two-Step Verification</h2>
          <p className="text-xs text-neutral-400">Enter your 6-digit PIN to unlock jcode.</p>
          <input
            type="password"
            maxLength={6}
            value={pinEntry}
            onChange={(e) => setPinEntry(e.target.value.replace(/\D/g, ''))}
            placeholder="••••••"
            className="w-full px-4 py-3 rounded-xl bg-[#2a3942] text-center font-mono tracking-[0.4em] text-lg focus:outline-none"
          />
          {pinError && <p className="text-xs text-red-400">{pinError}</p>}
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-[#00a884] font-medium text-sm hover:bg-[#008f72]"
          >
            Unlock
          </button>
        </form>
      </div>
    );
  }

  const navItems: { id: MainNavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'chats', label: 'Chats', icon: <MessageSquare className="w-5 h-5" /> },
    { id: 'updates', label: 'Updates', icon: <CircleDashed className="w-5 h-5" /> },
    { id: 'calls', label: 'Calls', icon: <Phone className="w-5 h-5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-5 h-5" /> },
  ];
  const mobileNavItems: { id: MainNavTab; label: string; icon: React.ReactNode }[] = isAdminUser
    ? [
        ...navItems,
        { id: 'admin', label: 'Admin', icon: <Shield className="w-5 h-5" /> },
      ]
    : navItems;

  const paneVis = getWorkspacePaneVisibility({
    navTab,
    activeChatId,
    showInfoPanel,
  });

  const unreadPeerUids = getUnreadPeerUids({
    chats,
    messagesByChat: visibleMessagesByChat,
    currentUid: currentUser.uid,
    lastReadAtByChat,
    clearedAtByChat,
  });

  const totalUnreadChats = chats.filter(
    (c) =>
      getChatUnreadInfo({
        chat: c,
        messages: visibleMessagesByChat[c.id],
        currentUid: currentUser.uid,
        lastReadAtMs: lastReadAtByChat[c.id] || 0,
        clearedAtMs: clearedAtByChat[c.id] || 0,
      }).hasUnread
  ).length;

  const writeAuditLog = async (params: {
    action: string;
    targetType: AuditTargetType;
    targetId: string;
    targetLabel?: string;
    details?: string;
  }) => {
    if (!isAdminUser || !currentUser) return;
    const logId = createId('log');
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      adminUid: currentUser.uid,
      adminEmail: (firebaseUser?.email || currentUser.email || ADMIN_EMAIL).toLowerCase().slice(0, 200),
      action: params.action.slice(0, 80),
      targetType: params.targetType,
      targetId: params.targetId.slice(0, 128),
      ...(params.targetLabel ? { targetLabel: params.targetLabel.slice(0, 160) } : {}),
      ...(params.details ? { details: params.details.slice(0, 500) } : {}),
      createdAt: serverTimestamp(),
    }).catch(() => {});
  };

  const handleMeasurePing = async () => {
    setPingLoading(true);
    const start = performance.now();
    try {
      await getDoc(doc(db, 'test', 'connection'));
      setFirestorePingMs(Math.round(performance.now() - start));
    } catch {
      setFirestorePingMs(null);
    } finally {
      setPingLoading(false);
    }
  };

  const handleSuspendUserWithTimer = async (targetUser: UserPublic, durationHours: number | null) => {
    if (!isAdminUser) return;
    if (targetUser.uid === currentUser.uid) return;
    if (normalizeInviteEmail(targetUser.email || '') === ADMIN_EMAIL) return;
    const patch: Record<string, unknown> = {
      isSuspended: true,
      suspendedAt: serverTimestamp(),
      suspendedUntil: durationHours
        ? Timestamp.fromMillis(Date.now() + durationHours * 60 * 60 * 1000)
        : deleteField(),
      updatedAt: serverTimestamp(),
    };
    await updateDoc(doc(db, 'users', targetUser.uid), patch);
    await writeAuditLog({
      action: 'suspend_user',
      targetType: 'user',
      targetId: targetUser.uid,
      targetLabel: targetUser.displayName,
      details: durationHours ? `Temporary suspension for ${durationHours}h` : 'Indefinite suspension',
    });
  };

  const handleRestoreUser = async (targetUser: UserPublic) => {
    if (!isAdminUser) return;
    await updateDoc(doc(db, 'users', targetUser.uid), {
      isSuspended: false,
      suspendedAt: deleteField(),
      suspendedUntil: deleteField(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'restore_user',
      targetType: 'user',
      targetId: targetUser.uid,
      targetLabel: targetUser.displayName,
    });
  };

  const handleBanUser = async (targetUser: UserPublic, ban: boolean) => {
    if (!isAdminUser) return;
    if (targetUser.uid === currentUser.uid) return;
    if (normalizeInviteEmail(targetUser.email || '') === ADMIN_EMAIL) return;
    await updateDoc(doc(db, 'users', targetUser.uid), {
      isBanned: ban,
      isSuspended: ban,
      suspendedAt: ban ? serverTimestamp() : deleteField(),
      suspendedUntil: deleteField(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: ban ? 'ban_user' : 'unban_user',
      targetType: 'user',
      targetId: targetUser.uid,
      targetLabel: targetUser.displayName,
    });
  };

  const handleForceLogoutUser = async (targetUser: UserPublic) => {
    if (!isAdminUser) return;
    if (targetUser.uid === currentUser.uid) return;
    await updateDoc(doc(db, 'users', targetUser.uid), {
      forceLogoutAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'force_logout_user',
      targetType: 'user',
      targetId: targetUser.uid,
      targetLabel: targetUser.displayName,
      details: 'Forced sign-out on all active devices',
    });
  };

  const handleToggleVerifyUser = async (targetUser: UserPublic, verified: boolean) => {
    if (!isAdminUser) return;
    await updateDoc(doc(db, 'users', targetUser.uid), {
      isVerified: verified,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: verified ? 'verify_user' : 'unverify_user',
      targetType: 'user',
      targetId: targetUser.uid,
      targetLabel: targetUser.displayName,
    });
  };

  const handleAssignRole = async (targetUser: UserPublic, role: AdminRole) => {
    if (!isAdminUser) return;
    if (targetUser.uid === currentUser.uid) return;
    if (normalizeInviteEmail(targetUser.email || '') === ADMIN_EMAIL) return;
    await updateDoc(doc(db, 'users', targetUser.uid), {
      adminRole: role,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'assign_admin_role',
      targetType: 'role',
      targetId: targetUser.uid,
      targetLabel: targetUser.displayName,
      details: `Assigned role: ${role}`,
    });
  };

  const handleToggleFreezeGroup = async (chat: Chat, freeze: boolean) => {
    if (!isAdminUser) return;
    await updateDoc(doc(db, 'chats', chat.id), {
      isFrozen: freeze,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: freeze ? 'freeze_group' : 'unfreeze_group',
      targetType: 'group',
      targetId: chat.id,
      targetLabel: chat.title || chat.id,
    });
  };

  const handleDissolveGroup = async (chat: Chat) => {
    if (!isAdminUser) return;
    await deleteDoc(doc(db, 'chats', chat.id));
    if (activeChatId === chat.id) setActiveChatId(null);
    await writeAuditLog({
      action: 'dissolve_group',
      targetType: 'group',
      targetId: chat.id,
      targetLabel: chat.title || chat.id,
    });
  };

  const handleDemoteGroupAdmin = async (chat: Chat, memberUid: string) => {
    if (!isAdminUser) return;
    const nextAdmins = (chat.adminIds || []).filter((id) => id !== memberUid);
    await updateDoc(doc(db, 'chats', chat.id), {
      adminIds: nextAdmins,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'demote_group_admin',
      targetType: 'group',
      targetId: chat.id,
      targetLabel: chat.title || chat.id,
      details: `Demoted member ${userDirectory[memberUid]?.displayName || memberUid}`,
    });
  };

  const handleUpdateReportStatus = async (report: Report, status: 'open' | 'resolved' | 'dismissed') => {
    if (!isAdminUser) return;
    await updateDoc(doc(db, 'reports', report.id), { status });
    await writeAuditLog({
      action: 'update_report_status',
      targetType: 'report',
      targetId: report.id,
      targetLabel: userDirectory[report.targetUserId]?.displayName || report.targetUserId,
      details: `Status set to ${status}`,
    });
  };

  const handleSaveAdminConfig = async (patch: Partial<AdminConfig>, summary: string) => {
    if (!isAdminUser) return;
    await setDoc(
      doc(db, 'adminConfig', 'settings'),
      {
        ...adminConfig,
        ...patch,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await writeAuditLog({
      action: 'update_config',
      targetType: 'config',
      targetId: 'settings',
      targetLabel: 'Workspace Config',
      details: summary,
    });
  };

  const handlePublishBroadcast = async (payload: {
    title: string;
    body: string;
    cohort: BroadcastCohort;
    severity: BroadcastSeverity;
  }) => {
    if (!isAdminUser) return;
    const bId = createId('bc');
    await setDoc(doc(db, 'broadcasts', bId), {
      id: bId,
      title: payload.title,
      body: payload.body,
      cohort: payload.cohort,
      severity: payload.severity,
      createdBy: currentUser.uid,
      createdByName: currentUser.displayName,
      createdAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'publish_broadcast',
      targetType: 'broadcast',
      targetId: bId,
      targetLabel: payload.title,
      details: `Cohort: ${payload.cohort}, Severity: ${payload.severity}`,
    });
  };

  const handleDeleteBroadcast = async (b: SystemBroadcast) => {
    if (!isAdminUser) return;
    await deleteDoc(doc(db, 'broadcasts', b.id));
    await writeAuditLog({
      action: 'delete_broadcast',
      targetType: 'broadcast',
      targetId: b.id,
      targetLabel: b.title,
    });
  };

  return (
    <div className="h-dvh w-full overflow-hidden bg-neutral-100 dark:bg-[#0b141a] flex flex-col md:flex-row">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex flex-col items-center justify-between w-16 py-3 bg-[#f0f2f5] dark:bg-[#202c33] border-r border-neutral-200 dark:border-neutral-800 shrink-0">
        <div className="flex flex-col items-center gap-2">
          {navItems
            .filter((item) => item.id !== 'settings')
            .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setNavTab(item.id);
                  setShowInfoPanel(false);
                }}
                aria-label={item.label}
                title={item.label}
                className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                  navTab === item.id
                    ? 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]'
                    : 'text-neutral-600 dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {item.icon}
                {item.id === 'chats' && totalUnreadChats > 0 && navTab !== 'chats' && (
                  <span
                    aria-label="Unread messages"
                    className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-[#2563eb] dark:bg-[#3b82f6] ring-2 ring-[#f0f2f5] dark:ring-[#202c33]"
                  />
                )}
              </button>
            ))}
        </div>

        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setNavTab('settings');
              setShowInfoPanel(false);
            }}
            aria-label="Settings"
            title="Settings"
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
              navTab === 'settings'
                ? 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]'
                : 'text-neutral-600 dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            <Settings className="w-5 h-5" />
          </button>

          {isAdminUser && (
            <button
              type="button"
              onClick={() => {
                setNavTab('admin');
                setShowInfoPanel(false);
              }}
              aria-label="Admin Console"
              title="Admin Console"
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors border ${
                navTab === 'admin'
                  ? 'bg-[#00a884] text-white border-[#00a884] shadow-sm'
                  : 'bg-[#00a884]/10 text-[#008069] dark:text-[#25d366] border-[#00a884]/30 hover:bg-[#00a884]/20'
              }`}
            >
              <Shield className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setNavTab('settings');
              setShowInfoPanel(false);
            }}
            aria-label={`Profile: ${currentUser.displayName}`}
            className="mt-1 rounded-full min-h-[40px] min-w-[40px] flex items-center justify-center"
            title={currentUser.displayName}
          >
            <Avatar
              src={currentUser.avatarUrl}
              name={currentUser.displayName}
              size="sm"
              isOnline={isUserOnline({
                uid: currentUser.uid,
                onlineIds,
                user: currentUser,
                isSelf: true,
              })}
            />
          </button>
        </div>
      </aside>

      {/* Left Sidebar Panel — hidden on desktop/mobile when full-pane Admin Dashboard is open */}
      <section
        className={`${
          navTab === 'admin' && isAdminUser
            ? 'flex-1 min-w-0 flex flex-col h-full min-h-0'
            : `w-full md:w-[340px] lg:w-[380px] xl:w-[400px] shrink-0 h-full min-h-0 flex-col ${
                paneVis.showSidebarOnMobile ? 'flex' : 'hidden md:flex'
              }`
        }`}
      >
        {activeBroadcast && (
          <div
            className={`px-3.5 py-2 border-b text-xs flex items-center justify-between gap-2 shrink-0 ${
              activeBroadcast.severity === 'critical'
                ? 'bg-red-600 text-white border-red-700'
                : activeBroadcast.severity === 'warning'
                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/30'
                : 'bg-[#00a884]/12 text-[#006e58] dark:text-[#7eead2] border-[#00a884]/25'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                <strong className="font-semibold">{activeBroadcast.title}:</strong> {activeBroadcast.body}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedBroadcastIds((prev) => [...prev, activeBroadcast.id])}
              aria-label="Dismiss announcement"
              className="p-0.5 rounded hover:bg-black/10 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <div className="flex-1 min-h-0">
          {navTab === 'chats' && (
            <ChatListSidebar
              currentUser={currentUser}
              userPrivate={userPrivate}
              chats={chats}
              messagesByChat={visibleMessagesByChat}
              lastReadAtByChat={lastReadAtByChat}
              clearedAtByChat={clearedAtByChat}
              contacts={contacts}
              userDirectory={userDirectory}
              onlineIds={onlineIds}
              typingByChat={typingByChat}
              activeChatId={activeChatId}
              darkMode={darkMode}
              isAppAdmin={isAdminUser}
              onToggleDark={() =>
                void updateDoc(doc(db, 'users', currentUser.uid, 'private', 'account'), {
                  theme: darkMode ? 'light' : 'dark',
                  updatedAt: serverTimestamp(),
                })
              }
              onSelectChat={(id) => {
                setActiveChatId(id);
                setShowInfoPanel(false);
              }}
              onOpenNewChat={() => setContactsModalMode('chat')}
              onOpenNewGroup={() => setContactsModalMode('group')}
              onOpenProfile={() => setNavTab('settings')}
              onTogglePin={(id) => void handleTogglePrivateList('pinnedChatIds', id)}
              onToggleArchive={(id) => void handleTogglePrivateList('archivedChatIds', id)}
              onToggleMute={(id) => void handleTogglePrivateList('mutedChatIds', id)}
              onClearChat={(chat) => handleClearChat(chat.id)}
              onDeleteContact={async ({ chat, peerUid }) => {
                await handleDeleteContact({
                  targetUid: peerUid,
                  chatId: chat.id,
                });
              }}
              onDeleteGroup={handleDeleteOrLeaveGroup}
              onOpenGeminiAI={() => setShowGeminiModal(true)}
            />
          )}

          {navTab === 'updates' && (
            <UpdatesView
              currentUser={currentUser}
              statuses={statuses}
              channels={channels}
              channelUpdates={channelUpdates}
              userDirectory={userDirectory}
              onlineIds={onlineIds}
              maxUploadSizeMb={adminConfig.maxUploadSizeMb}
              featureStatuses={adminConfig.featureStatuses}
              featureChannels={adminConfig.featureChannels}
              onCreateStatus={async (payload) => {
                const statusId = createId('status');
                await setDoc(doc(db, 'statuses', statusId), {
                  id: statusId,
                  ownerId: currentUser.uid,
                  authorId: currentUser.uid,
                  authorName: currentUser.displayName.slice(0, 80),
                  authorAvatar: safeAvatarValue(currentUser.avatarUrl),
                  type: payload.type,
                  content: payload.content.slice(0, 700),
                  mediaUrl: (payload.mediaUrl || '').slice(0, 2000),
                  bgColor: (payload.bgColor || '#008069').slice(0, 32),
                  privacy: payload.privacy,
                  viewerIds: [],
                  reactions: {},
                  expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
                  createdAt: serverTimestamp(),
                });
              }}
              onViewStatus={async (st) => {
                await updateDoc(doc(db, 'statuses', st.id), {
                  viewerIds: arrayUnion(currentUser.uid),
                });
              }}
              onReactStatus={async (st, emoji) => {
                await updateDoc(doc(db, 'statuses', st.id), {
                  [`reactions.${currentUser.uid}`]: emoji,
                });
              }}
              onReplyStatus={async (st, text) => {
                const targetChatId = await handleStartDirectChat(
                  st.authorId,
                  st.authorName || 'Contact',
                  st.authorAvatar
                );
                if (targetChatId) {
                  await handleSendMessage(targetChatId, {
                    type: 'text',
                    text: `Replied to status: ${text}`,
                  });
                }
              }}
              onDeleteStatus={async (id) => {
                await deleteDoc(doc(db, 'statuses', id));
              }}
              onCreateChannel={async (name, description) => {
                const id = createId('ch');
                const now = serverTimestamp();
                await setDoc(doc(db, 'channels', id), {
                  id,
                  name: name.slice(0, 100),
                  description: description.slice(0, 500),
                  avatarUrl: safeAvatarValue(currentUser.avatarUrl),
                  verified: false,
                  createdBy: currentUser.uid,
                  followerIds: [currentUser.uid],
                  followerCount: 1,
                  createdAt: now,
                  updatedAt: now,
                });
              }}
              onToggleFollowChannel={async (ch) => {
                const { isFollowing, nextFollowerCount } = computeChannelFollowState(
                  ch,
                  currentUser.uid
                );
                await updateDoc(doc(db, 'channels', ch.id), {
                  followerIds: isFollowing ? arrayRemove(currentUser.uid) : arrayUnion(currentUser.uid),
                  followerCount: nextFollowerCount,
                  updatedAt: serverTimestamp(),
                });
              }}
              onPostChannelUpdate={async (channelId, text, mediaUrl) => {
                const updId = createId('upd');
                const payload: Record<string, unknown> = {
                  id: updId,
                  channelId,
                  authorId: currentUser.uid,
                  text: text.slice(0, 2000),
                  reactions: { '❤️': 0, '👍': 0, '🔥': 0 },
                  createdAt: serverTimestamp(),
                };
                if (mediaUrl) {
                  payload.mediaUrl = mediaUrl.slice(0, 2000);
                }
                await setDoc(doc(db, 'channels', channelId, 'updates', updId), payload);
              }}
              onReactChannelUpdate={async (channelId, upd, emoji) => {
                const ref = doc(db, 'channels', channelId, 'updates', upd.id);
                await runTransaction(db, async (tx) => {
                  const snap = await tx.get(ref);
                  if (!snap.exists()) return;
                  const data = snap.data() as ChannelUpdate;
                  const next = computeChannelReactionUpdate({
                    reactions: data.reactions,
                    reactedBy: data.reactedBy,
                    currentUid: currentUser.uid,
                    emoji,
                  });
                  tx.update(ref, {
                    reactions: next.reactions,
                    reactedBy: next.reactedBy,
                  });
                });
              }}
              onOpenChannelFeed={openChannelFeed}
              onDeleteChannel={handleDeleteChannel}
              isAppAdmin={isAdminUser}
            />
          )}

          {navTab === 'admin' && isAdminUser && (
            <AdminConsoleView
              currentUser={currentUser}
              userDirectory={userDirectory}
              allContacts={adminAllContacts.length > 0 ? adminAllContacts : contacts}
              invites={invites}
              reports={adminReports}
              channels={channels}
              allChats={adminAllChats}
              allCalls={adminAllCalls}
              allFiles={adminAllFiles}
              adminConfig={adminConfig}
              broadcasts={broadcasts}
              auditLogs={auditLogs}
              onlineIds={onlineIds}
              wsConnected={wsConnected}
              firestorePingMs={firestorePingMs}
              pingLoading={pingLoading}
              onMeasurePing={() => void handleMeasurePing()}
              onSuspendUser={handleSuspendUserWithTimer}
              onRestoreUser={handleRestoreUser}
              onBanUser={handleBanUser}
              onForceLogoutUser={handleForceLogoutUser}
              onToggleVerifyUser={handleToggleVerifyUser}
              onAssignRole={handleAssignRole}
              onToggleFreezeGroup={handleToggleFreezeGroup}
              onDissolveGroup={handleDissolveGroup}
              onDemoteGroupAdmin={handleDemoteGroupAdmin}
              onUpdateReportStatus={handleUpdateReportStatus}
              onSaveConfig={handleSaveAdminConfig}
              onPublishBroadcast={handlePublishBroadcast}
              onDeleteBroadcast={handleDeleteBroadcast}
              onMessageUser={async (targetUser) => {
                setNavTab('chats');
                await handleStartDirectChat(
                  targetUser.uid,
                  targetUser.displayName,
                  targetUser.avatarUrl
                );
              }}
              onRevokeInvite={async (inviteId) => {
                await updateDoc(doc(db, 'invites', inviteId), {
                  status: 'revoked',
                  updatedAt: serverTimestamp(),
                });
                await writeAuditLog({
                  action: 'revoke_invite',
                  targetType: 'invite',
                  targetId: inviteId,
                });
              }}
              onDeleteInvite={async (inviteId) => {
                await deleteDoc(doc(db, 'invites', inviteId));
                await writeAuditLog({
                  action: 'delete_invite',
                  targetType: 'invite',
                  targetId: inviteId,
                });
              }}
              onDismissReport={async (reportId) => {
                await deleteDoc(doc(db, 'reports', reportId));
                await writeAuditLog({
                  action: 'delete_report',
                  targetType: 'report',
                  targetId: reportId,
                });
              }}
              onToggleVerifyChannel={async (channel) => {
                await updateDoc(doc(db, 'channels', channel.id), {
                  verified: !channel.verified,
                  updatedAt: serverTimestamp(),
                });
                await writeAuditLog({
                  action: !channel.verified ? 'verify_channel' : 'unverify_channel',
                  targetType: 'channel',
                  targetId: channel.id,
                  targetLabel: channel.name,
                });
              }}
              onDeleteChannel={async (channel) => {
                await handleDeleteChannel(channel);
                await writeAuditLog({
                  action: 'delete_channel',
                  targetType: 'channel',
                  targetId: channel.id,
                  targetLabel: channel.name,
                });
              }}
            />
          )}

          {navTab === 'calls' && (
            <CallsView
              currentUser={currentUser}
              calls={calls}
              contacts={contacts}
              userDirectory={userDirectory}
              onlineIds={onlineIds}
              deletedContactUids={userPrivate?.deletedContactUids || []}
              onStartCall={handleStartCall}
              onDeleteCall={async (callId) => {
                await deleteDoc(doc(db, 'calls', callId)).catch((err) => {
                  handleFirestoreError(err, OperationType.DELETE, `calls/${callId}`);
                  throw err;
                });
              }}
              onClearCallHistory={async () => {
                const batch = writeBatch(db);
                calls.forEach((c) => batch.delete(doc(db, 'calls', c.id)));
                await batch.commit().catch((err) => {
                  handleFirestoreError(err, OperationType.DELETE, 'calls/clear');
                  throw err;
                });
              }}
            />
          )}

          {navTab === 'settings' && (
            <SettingsView
              currentUser={currentUser}
              userPrivate={userPrivate}
              chats={chats}
              messagesByChat={visibleMessagesByChat}
              userDirectory={userDirectory}
              isAdmin={isAdminUser}
              invites={invites}
              onCreateInvite={async (gmail) => {
                const inviteId = createId('inv');
                const normalized = normalizeInviteEmail(gmail);
                const now = serverTimestamp();
                await setDoc(doc(db, 'invites', inviteId), {
                  id: inviteId,
                  invitedEmail: normalized,
                  invitedBy: currentUser.uid,
                  invitedByName: currentUser.displayName,
                  status: 'pending',
                  createdAt: now,
                  updatedAt: now,
                });
                return {
                  id: inviteId,
                  invitedEmail: normalized,
                  invitedBy: currentUser.uid,
                  invitedByName: currentUser.displayName,
                  status: 'pending',
                  createdAt: Timestamp.now(),
                  updatedAt: Timestamp.now(),
                };
              }}
              onRevokeInvite={async (inviteId) => {
                await updateDoc(doc(db, 'invites', inviteId), {
                  status: 'revoked',
                  updatedAt: serverTimestamp(),
                });
              }}
              onUpdateProfile={async (patch) => {
                await updateDoc(doc(db, 'users', currentUser.uid), {
                  ...patch,
                  updatedAt: serverTimestamp(),
                });
              }}
              onUpdatePrivate={async (patch) => {
                await updateDoc(doc(db, 'users', currentUser.uid, 'private', 'account'), {
                  ...patch,
                  updatedAt: serverTimestamp(),
                });
              }}
              onUnblockUser={(id) => handleTogglePrivateList('blockedUserIds', id)}
              onSendInviteViaGmail={handleSendInviteViaGmail}
              canSendDirectGmail={isGoogleProvider}
              cloudFiles={cloudFiles}
              maxUploadSizeMb={adminConfig.maxUploadSizeMb}
              onAddCloudFile={async (fileData) => {
                const fileId = createId('file');
                const payload: Record<string, unknown> = {
                  id: fileId,
                  ownerId: currentUser.uid,
                  name: fileData.name.slice(0, 200),
                  url: fileData.url.slice(0, 2000),
                  size: fileData.size,
                  mimeType: fileData.mimeType.slice(0, 120),
                  category: fileData.category,
                  provider: fileData.provider,
                  createdAt: serverTimestamp(),
                };
                if (fileData.storagePath) {
                  payload.storagePath = fileData.storagePath.slice(0, 400);
                }
                await setDoc(doc(db, 'users', currentUser.uid, 'files', fileId), payload).catch(
                  (err) => {
                    handleFirestoreError(err, OperationType.CREATE, `users/${currentUser.uid}/files/${fileId}`);
                    throw err;
                  }
                );
              }}
              onDeleteCloudFile={async (file) => {
                await deleteUploadedMedia({
                  provider: file.provider,
                  storagePath: file.storagePath,
                  url: file.url,
                });
                await deleteDoc(doc(db, 'users', currentUser.uid, 'files', file.id)).catch((err) => {
                  handleFirestoreError(err, OperationType.DELETE, `users/${currentUser.uid}/files/${file.id}`);
                  throw err;
                });
              }}
              onSendFileToChat={
                activeChatId
                  ? async (file) => {
                      const msgType: MessageType =
                        file.category === 'image'
                          ? 'image'
                          : file.category === 'video'
                          ? 'video'
                          : file.category === 'audio'
                          ? 'audio'
                          : 'file';
                      await handleSendMessage(activeChatId, {
                        type: msgType,
                        mediaUrl: file.url,
                        fileName: file.name,
                        fileSize: file.size,
                        mimeType: file.mimeType,
                      });
                      setNavTab('chats');
                    }
                  : undefined
              }
              canSendToChat={Boolean(activeChatId)}
              onLogout={async () => {
                clearGmailAccessToken();
                await updateDoc(doc(db, 'users', currentUser.uid), {
                  isOnline: false,
                  lastSeen: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                }).catch(() => {});
                await auth.signOut();
              }}
            />
          )}
        </div>

        {/* Mobile Bottom Tab Navigation (<= 15% viewport height, with safe area) */}
        {paneVis.showMobileBottomNav && (
          <nav
            aria-label="Primary navigation"
            className={`md:hidden grid ${
              isAdminUser ? 'grid-cols-5' : 'grid-cols-4'
            } min-h-[60px] pb-safe bg-white/95 dark:bg-[#202c33]/95 backdrop-blur-md border-t border-neutral-200 dark:border-neutral-800 shrink-0`}
          >
            {mobileNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setNavTab(item.id);
                  setShowInfoPanel(false);
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] py-1.5 text-[10px] font-medium whitespace-nowrap ${
                  navTab === item.id
                    ? 'text-[#00a884]'
                    : 'text-neutral-500 dark:text-[#8696a0]'
                }`}
              >
                <span className="relative">
                  {item.icon}
                  {item.id === 'chats' && totalUnreadChats > 0 && navTab !== 'chats' && (
                    <span
                      aria-label="Unread messages"
                      className="absolute -top-0.5 -right-1 w-2.5 h-2.5 rounded-full bg-[#2563eb] dark:bg-[#3b82f6] ring-2 ring-white dark:ring-[#202c33]"
                    />
                  )}
                </span>
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        )}
      </section>

      {/* Center Panel: Active Conversation — hidden when full-pane Admin Dashboard is active */}
      {!(navTab === 'admin' && isAdminUser) && (
      <main
        className={`flex-1 h-full min-h-0 min-w-0 ${
          paneVis.showChatMainOnMobile ? 'flex flex-col' : 'hidden md:flex md:flex-col'
        }`}
      >
        {activeChat ? (
          <ChatWindow
            currentUser={currentUser}
            userPrivate={userPrivate}
            chat={activeChat}
            allChats={chats}
            messages={visibleMessagesByChat[activeChat.id] || []}
            userDirectory={userDirectory}
            peerPhone={
              activeChat.type === 'direct'
                ? (() => {
                    const pUid = activeChat.participantIds.find((id) => id !== currentUser.uid);
                    return pUid
                      ? contacts.find((c) => c.contactUid === pUid || c.id === pUid)?.phone
                      : undefined;
                  })()
                : undefined
            }
            isPeerContact={
              activeChat.type === 'direct'
                ? (() => {
                    const pUid = activeChat.participantIds.find((id) => id !== currentUser.uid);
                    return pUid
                      ? contacts.some((c) => c.contactUid === pUid || c.id === pUid)
                      : false;
                  })()
                : false
            }
            onlineIds={onlineIds}
            typingUsers={typingByChat[activeChat.id] || []}
            wallpaper={userPrivate?.wallpaper || 'default'}
            maxUploadSizeMb={adminConfig.maxUploadSizeMb}
            featureVideoCalls={adminConfig.featureVideoCalls}
            featureVoiceNotes={adminConfig.featureVoiceNotes}
            onBackMobile={() => {
              setActiveChatId(null);
              setShowInfoPanel(false);
            }}
            onToggleInfo={() => setShowInfoPanel((s) => !s)}
            onSendMessage={(payload) => handleSendMessage(activeChat.id, payload)}
            onEditMessage={async (messageId, newText) => {
              await updateDoc(doc(db, 'chats', activeChat.id, 'messages', messageId), {
                text: newText.slice(0, 4000),
                edited: true,
                updatedAt: serverTimestamp(),
              });
            }}
            onDeleteMessage={async (messageId) => {
              await updateDoc(doc(db, 'chats', activeChat.id, 'messages', messageId), {
                deleted: true,
                text: '',
                updatedAt: serverTimestamp(),
              });
            }}
            onToggleStar={async (msg) => {
              const starred = (msg.starredBy || []).includes(currentUser.uid);
              await updateDoc(doc(db, 'chats', activeChat.id, 'messages', msg.id), {
                starredBy: starred ? arrayRemove(currentUser.uid) : arrayUnion(currentUser.uid),
                updatedAt: serverTimestamp(),
              });
            }}
            onReactMessage={async (msg, emoji) => {
              const currentEmoji = msg.reactions?.[currentUser.uid];
              const nextReactions = { ...(msg.reactions || {}) };
              if (currentEmoji === emoji) {
                delete nextReactions[currentUser.uid];
              } else {
                nextReactions[currentUser.uid] = emoji;
              }
              await updateDoc(doc(db, 'chats', activeChat.id, 'messages', msg.id), {
                reactions: nextReactions,
                updatedAt: serverTimestamp(),
              });
            }}
            onForwardMessage={async (msg, targetChatId) => {
              await handleSendMessage(targetChatId, {
                type: msg.type,
                text: msg.text,
                mediaUrl: msg.mediaUrl,
                fileName: msg.fileName,
                fileSize: msg.fileSize,
                mimeType: msg.mimeType,
                forwarded: true,
              });
            }}
            onStartCall={(callType) => {
              const peerUid = activeChat.participantIds.find((id) => id !== currentUser.uid);
              if (!peerUid) return;
              const peer = userDirectory[peerUid];
              void handleStartCall(
                peerUid,
                peer?.displayName || activeChat.title || 'Contact',
                peer?.avatarUrl || activeChat.avatarUrl,
                callType
              );
            }}
            onTypingChange={(isTyping) => {
              sendTyping(activeChat.id, activeChat.participantIds, isTyping);
            }}
            onUnblockPeer={(peerUid) => handleTogglePrivateList('blockedUserIds', peerUid)}
            onClearChat={() => handleClearChat(activeChat.id)}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#f0f2f5] dark:bg-[#222e35] border-b-[6px] border-[#00a884]">
            <div className="w-20 h-20 rounded-full bg-[#00a884]/15 text-[#00a884] flex items-center justify-center mb-5">
              <MessageSquare className="w-10 h-10" />
            </div>
            <h2 className="text-2xl font-semibold font-display text-neutral-900 dark:text-[#e9edef]">
              jcode for Web
            </h2>
            <p className="text-sm text-neutral-600 dark:text-[#8696a0] max-w-md mt-2 leading-relaxed">
              Send and receive real-time messages, share photos and documents, record voice notes, and place peer-to-peer WebRTC voice and video calls.
            </p>
            <div className="mt-6 flex items-center gap-2 text-xs text-neutral-500 dark:text-[#8696a0]">
              <Lock className="w-3.5 h-3.5" />
              <span>Your personal messages and calls are end-to-end encrypted</span>
            </div>
          </div>
        )}
      </main>
      )}

      {/* Right Panel: Contact / Group Info */}
      {paneVis.showInfoPanel && activeChat && (
        <aside className="fixed inset-0 z-40 lg:static lg:w-[340px] xl:w-[360px] shrink-0 h-full">
          <ContactInfoPanel
            currentUser={currentUser}
            userPrivate={userPrivate}
            chat={activeChat}
            messages={visibleMessagesByChat[activeChat.id] || []}
            contacts={contacts}
            userDirectory={userDirectory}
            onlineIds={onlineIds}
            onClose={() => setShowInfoPanel(false)}
            onToggleMute={(id) => void handleTogglePrivateList('mutedChatIds', id)}
            onToggleBlock={(targetUid) => handleTogglePrivateList('blockedUserIds', targetUid)}
            onReportUser={async (targetUid, reason) => {
              const reportId = createId('rep');
              const category = inferReportCategory(reason);
              const priority = inferReportPriority(category);
              await setDoc(doc(db, 'reports', reportId), {
                id: reportId,
                reporterId: currentUser.uid,
                targetUserId: targetUid,
                reason,
                category,
                priority,
                status: 'open',
                createdAt: serverTimestamp(),
              });
            }}
            onUpdateDisappearing={async (chatId, seconds) => {
              await updateDoc(doc(db, 'chats', chatId), {
                disappearingSeconds: seconds,
                updatedAt: serverTimestamp(),
              });
            }}
            onUpdateGroupInfo={async (chatId, patch) => {
              await updateDoc(doc(db, 'chats', chatId), {
                ...patch,
                updatedAt: serverTimestamp(),
              });
            }}
            onAddGroupMember={async (chatId, memberUid) => {
              await updateDoc(doc(db, 'chats', chatId), {
                participantIds: arrayUnion(memberUid),
                updatedAt: serverTimestamp(),
              });
            }}
            onRemoveGroupMember={async (chatId, memberUid) => {
              if (memberUid === currentUser.uid && activeChat.participantIds.length <= 1) {
                await handleDeleteOrLeaveGroup(activeChat);
                return;
              }
              await updateDoc(doc(db, 'chats', chatId), {
                participantIds: arrayRemove(memberUid),
                adminIds: arrayRemove(memberUid),
                updatedAt: serverTimestamp(),
              });
              if (memberUid === currentUser.uid) {
                setActiveChatId(null);
                setShowInfoPanel(false);
              }
            }}
            onToggleGroupAdmin={async (chatId, memberUid) => {
              const isMemAdmin = (activeChat.adminIds || []).includes(memberUid);
              await updateDoc(doc(db, 'chats', chatId), {
                adminIds: isMemAdmin ? arrayRemove(memberUid) : arrayUnion(memberUid),
                updatedAt: serverTimestamp(),
              });
            }}
            onGenerateInviteCode={async (chatId) => {
              const code = `inv_${Math.random().toString(36).slice(2, 10)}`;
              await updateDoc(doc(db, 'chats', chatId), {
                inviteCode: code,
                updatedAt: serverTimestamp(),
              });
              return code;
            }}
            onClearChat={handleClearChat}
            onDeleteGroup={handleDeleteOrLeaveGroup}
            isAppAdmin={isAdminUser}
          />
        </aside>
      )}

      {/* Contacts / New Chat / New Group Modal */}
      {contactsModalMode && (
        <ContactsModal
          mode={contactsModalMode}
          currentUser={currentUser}
          userPrivate={userPrivate}
          contacts={contacts}
          userDirectory={userDirectory}
          onlineIds={onlineIds}
          unreadPeerUids={unreadPeerUids}
          onClose={() => setContactsModalMode(null)}
          onStartDirectChat={handleStartDirectChat}
          onSendInviteViaGmail={handleSendInviteViaGmail}
          canSendDirectGmail={isGoogleProvider}
          onDeleteContact={async ({ contactId, targetUid, email }) => {
            await handleDeleteContact({
              contactId,
              targetUid,
              email,
            });
          }}
          onAddContact={async (data) => {
            const cleanEmail = normalizeInviteEmail(data.email);
            const matchedUser = cleanEmail ? findWorkspaceUserByGmail(userDirectory, cleanEmail) : null;
            const acceptedUid = cleanEmail ? findAcceptedInviteUidByGmail(invites, cleanEmail) : null;
            const candidateUid = matchedUser?.uid || acceptedUid || undefined;
            const targetUid = candidateUid && candidateUid !== currentUser.uid ? candidateUid : undefined;

            if (targetUid && userPrivate?.deletedContactUids?.includes(targetUid)) {
              await updateDoc(doc(db, 'users', currentUser.uid, 'private', 'account'), {
                deletedContactUids: arrayRemove(targetUid),
                updatedAt: serverTimestamp(),
              }).catch(() => {});
            }

            const existingContact = cleanEmail
              ? contacts.find((c) => c.email && normalizeInviteEmail(c.email) === cleanEmail)
              : undefined;

            const contactName = (
              data.displayName ||
              matchedUser?.displayName ||
              (cleanEmail ? cleanEmail.split('@')[0] : 'Contact')
            ).slice(0, 80);
            const contactUsername = (
              data.username ||
              matchedUser?.username ||
              contactName.toLowerCase().replace(/[^a-z0-9_]/g, '_') ||
              'contact'
            ).slice(0, 40);
            const contactAvatar = safeAvatarValue(matchedUser?.avatarUrl || existingContact?.avatarUrl);
            const contactAbout = (matchedUser?.about || existingContact?.about || 'Available').slice(0, 200);
            const contactPhone = (data.phone || '').trim().slice(0, 32);

            if (existingContact) {
              const patch: Record<string, unknown> = {
                displayName: contactName,
                username: contactUsername,
                email: cleanEmail,
                about: contactAbout,
              };
              if (contactPhone) patch.phone = contactPhone;
              if (targetUid) patch.contactUid = targetUid;
              if (contactAvatar) patch.avatarUrl = contactAvatar;
              await updateDoc(doc(db, 'users', currentUser.uid, 'contacts', existingContact.id), patch);
            } else {
              const contactId = targetUid ? buildConnectedContactId(targetUid) : createId('cnt');
              const contactDoc: Record<string, unknown> = {
                id: contactId,
                ownerId: currentUser.uid,
                contactUid: targetUid || contactId,
                displayName: contactName,
                username: contactUsername,
                email: cleanEmail,
                avatarUrl: contactAvatar,
                about: contactAbout,
                isBlocked: false,
                createdAt: serverTimestamp(),
              };
              if (contactPhone) contactDoc.phone = contactPhone;
              await setDoc(doc(db, 'users', currentUser.uid, 'contacts', contactId), contactDoc);
            }

            if (!cleanEmail || !isValidInviteEmail(cleanEmail)) {
              return {
                linkSent: false,
                message: 'Contact saved.',
              };
            }

            if (targetUid) {
              const existingDirectChat = chats.find(
                (c) =>
                  c.type === 'direct' &&
                  c.participantIds.includes(currentUser.uid) &&
                  c.participantIds.includes(targetUid)
              );
              if (!existingDirectChat) {
                const chatId = createId('chat');
                const now = serverTimestamp();
                await setDoc(doc(db, 'chats', chatId), {
                  id: chatId,
                  type: 'direct',
                  title: matchedUser?.displayName || contactName,
                  avatarUrl: contactAvatar,
                  createdBy: currentUser.uid,
                  participantIds: [currentUser.uid, targetUid],
                  adminIds: [currentUser.uid],
                  disappearingSeconds: 0,
                  lastMessageText: 'Connected via Gmail',
                  lastMessageSenderId: currentUser.uid,
                  lastMessageAt: now,
                  createdAt: now,
                  updatedAt: now,
                });
              }

              const connectedLabel = matchedUser?.displayName || contactName;
              return {
                invitedEmail: cleanEmail,
                connected: true,
                connectedUid: targetUid,
                connectedName: connectedLabel,
                connectedAvatar: contactAvatar,
                linkSent: true,
                message: `Connected with ${connectedLabel} (${cleanEmail})! Both Gmail accounts are linked as contacts.`,
              };
            }

            let inviteId = findReusablePendingInviteId(invites, cleanEmail);
            if (!inviteId) {
              inviteId = createId('inv');
              const now = serverTimestamp();
              await setDoc(doc(db, 'invites', inviteId), {
                id: inviteId,
                invitedEmail: cleanEmail,
                invitedBy: currentUser.uid,
                invitedByName: currentUser.displayName,
                status: 'pending',
                createdAt: now,
                updatedAt: now,
              });
            }

            const inviteUrl = buildInviteLink(window.location.origin, inviteId);
            return {
              invitedEmail: cleanEmail,
              inviteUrl,
              linkSent: true,
              message: isGoogleProvider
                ? `Contact saved. Confirm below to send the invite link directly through Gmail to ${cleanEmail}:`
                : `Contact saved! Share this invite link with ${cleanEmail} via Gmail, Mail App, or Copy Link:`,
            };
          }}
          onCreateGroup={async (title, description, memberIds) => {
            const chatId = createId('grp');
            const now = serverTimestamp();
            const participants = Array.from(new Set([currentUser.uid, ...memberIds])).slice(0, 50);
            await setDoc(doc(db, 'chats', chatId), {
              id: chatId,
              type: 'group',
              title,
              description,
              createdBy: currentUser.uid,
              participantIds: participants,
              adminIds: [currentUser.uid],
              inviteCode: `grp_${Math.random().toString(36).slice(2, 8)}`,
              disappearingSeconds: 0,
              lastMessageText: `${currentUser.displayName} created group "${title}"`,
              lastMessageSenderId: currentUser.uid,
              lastMessageAt: now,
              createdAt: now,
              updatedAt: now,
            });
            setActiveChatId(chatId);
            setNavTab('chats');
          }}
          onUnblockUser={(id) => handleTogglePrivateList('blockedUserIds', id)}
        />
      )}

      {/* Active WebRTC Call Modal */}
      {activeCall && (
        <CallModal
          session={activeCall}
          soundEnabled={userPrivate?.soundEnabled !== false}
          sendSignal={sendSignal}
          incomingSignal={lastSignal}
          onAcceptIncoming={() => {
            setActiveCall((prev) => (prev ? { ...prev, status: 'connecting' } : null));
            void updateDoc(doc(db, 'calls', activeCall.callId), {
              status: 'active',
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }}
          onRejectIncoming={() => {
            dismissedCallIdsRef.current.add(activeCall.callId);
            sendSignal({
              type: 'webrtc:reject',
              targetUid: activeCall.peerUid,
              callId: activeCall.callId,
            });
            void updateDoc(doc(db, 'calls', activeCall.callId), {
              status: 'declined',
              updatedAt: serverTimestamp(),
            }).catch(() => {});
            setActiveCall(null);
          }}
          onEndCall={(durationSec) => {
            const callSnapshot = activeCall;
            dismissedCallIdsRef.current.add(callSnapshot.callId);
            const existingCallDoc = calls.find((c) => c.id === callSnapshot.callId);
            const alreadyTerminal =
              existingCallDoc &&
              (existingCallDoc.status === 'ended' ||
                existingCallDoc.status === 'missed' ||
                existingCallDoc.status === 'declined');

            const finalStatus = durationSec > 0 ? 'ended' : 'missed';
            if (!alreadyTerminal) {
              void updateDoc(doc(db, 'calls', callSnapshot.callId), {
                status: finalStatus,
                durationSec,
                updatedAt: serverTimestamp(),
              }).catch(() => {});
            }

            if (!alreadyTerminal && !loggedCallMsgIdsRef.current.has(callSnapshot.callId)) {
              loggedCallMsgIdsRef.current.add(callSnapshot.callId);
              const directChat = chats.find(
                (c) =>
                  c.type === 'direct' &&
                  c.participantIds.includes(currentUser.uid) &&
                  c.participantIds.includes(callSnapshot.peerUid)
              );
              if (directChat) {
                void handleSendMessage(directChat.id, {
                  type: 'call',
                  text: `${callSnapshot.callType === 'video' ? 'Video' : 'Voice'} call · ${
                    durationSec > 0 ? `${durationSec}s` : 'Missed'
                  }`,
                });
              }
            }
            setActiveCall(null);
          }}
        />
      )}
      <GeminiAssistantModal open={showGeminiModal} onClose={() => setShowGeminiModal(false)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WhatsAppWorkspace />
    </ErrorBoundary>
  );
}
