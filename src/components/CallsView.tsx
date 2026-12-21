import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Phone,
  PhoneMissed,
  Search,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { CallRecord, Contact, UserPublic } from '../types/chat';
import { Avatar } from './Avatar';
import { formatDuration } from '../lib/uploadMedia';
import { isUserOnline } from '../lib/presence';
import { SAMPLE_PROFILES } from '../lib/seedData';

interface CallsViewProps {
  currentUser: UserPublic;
  calls: CallRecord[];
  contacts: Contact[];
  userDirectory: Record<string, UserPublic>;
  onlineIds: Set<string>;
  deletedContactUids?: string[];
  onStartCall: (peerUid: string, peerName: string, peerAvatar: string | undefined, callType: 'voice' | 'video') => void;
  onDeleteCall?: (callId: string) => Promise<void>;
  onClearCallHistory?: () => Promise<void>;
}

export function CallsView({
  currentUser,
  calls,
  userDirectory,
  onlineIds,
  onStartCall,
  onDeleteCall,
  onClearCallHistory,
}: CallsViewProps) {
  const [search, setSearch] = useState('');
  const [deletingCallId, setDeletingCallId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredCalls = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return calls;
    return calls.filter((c) => {
      const isOutgoing = c.callerId === currentUser.uid;
      const peerName = (isOutgoing ? c.calleeName : c.callerName) || 'Contact';
      return peerName.toLowerCase().includes(q);
    });
  }, [calls, currentUser.uid, search]);

  const handleDeleteOne = async (callId: string) => {
    if (!onDeleteCall || deletingCallId) return;
    setErrorMsg(null);
    setDeletingCallId(callId);
    try {
      await onDeleteCall(callId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete call record.');
    } finally {
      setDeletingCallId(null);
    }
  };

  const handleConfirmClearAll = async () => {
    if (!onClearCallHistory || clearingAll) return;
    setErrorMsg(null);
    setClearingAll(true);
    try {
      await onClearCallHistory();
      setConfirmClearAll(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not clear call history.');
    } finally {
      setClearingAll(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111b21]">
      <div className="px-4 py-3.5 border-b border-neutral-200 dark:border-neutral-800 space-y-2.5">
        <div>
          <h1 className="text-xl font-bold font-display text-neutral-900 dark:text-[#e9edef]">Calls</h1>
          <p className="text-xs text-neutral-500 dark:text-[#8696a0] mt-0.5">
            View and manage your recent call history
          </p>
        </div>
        <div className="relative">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search call history..."
            className="w-full pl-9 pr-8 py-2 rounded-xl bg-neutral-100 dark:bg-[#202c33] text-sm text-neutral-900 dark:text-[#e9edef] placeholder:text-neutral-500 dark:placeholder:text-[#8696a0] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="mx-4 mt-2.5 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} aria-label="Dismiss error">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/60">
        {/* Recent Call History */}
        <div className="py-2">
          <div className="px-4 py-1.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-[#8696a0]">
              Recent
            </span>
            {calls.length > 0 && onClearCallHistory && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400 hover:underline"
              >
                <Trash2 className="w-3 h-3" />
                Clear all
              </button>
            )}
          </div>
          {filteredCalls.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-neutral-500 dark:text-[#8696a0]">
              No recent calls yet.
            </div>
          ) : (
            filteredCalls.map((c) => {
              const isOutgoing = c.callerId === currentUser.uid;
              const peerUid = isOutgoing ? c.calleeId : c.callerId;
              const peerUser = userDirectory[peerUid] || SAMPLE_PROFILES[peerUid];
              const peerName = peerUser?.displayName || (isOutgoing ? c.calleeName : c.callerName) || 'Contact';
              const peerAvatar = peerUser?.avatarUrl || (isOutgoing ? c.calleeAvatar : c.callerAvatar);
              const isMissed = c.status === 'missed' || c.status === 'declined';
              const peerOnline = isUserOnline({ uid: peerUid, onlineIds, user: peerUser });

              return (
                <div
                  key={c.id}
                  className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-neutral-50 dark:hover:bg-[#202c33]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={peerAvatar} name={peerName} size="md" isOnline={peerOnline} />
                    <div className="min-w-0">
                      <div
                        className={`text-sm font-medium truncate ${
                          isMissed
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-neutral-900 dark:text-[#e9edef]'
                        }`}
                      >
                        {peerName}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-[#8696a0] mt-0.5 tabular-nums">
                        {isMissed ? (
                          <PhoneMissed className="w-3.5 h-3.5 text-red-500" />
                        ) : isOutgoing ? (
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#00a884]" />
                        ) : (
                          <ArrowDownLeft className="w-3.5 h-3.5 text-[#00a884]" />
                        )}
                        <span>
                          {c.createdAt?.toDate
                            ? c.createdAt.toDate().toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Just now'}
                        </span>
                        {!!c.durationSec && c.durationSec > 0 && (
                          <>
                            <span>·</span>
                            <span>{formatDuration(c.durationSec)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onStartCall(peerUid, peerName, peerAvatar, 'voice')}
                      className="min-h-[38px] min-w-[38px] rounded-full hover:bg-neutral-100 dark:hover:bg-[#2a3942] text-[#00a884] flex items-center justify-center"
                      title="Voice call"
                      aria-label={`Voice call ${peerName}`}
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(peerUid, peerName, peerAvatar, 'video')}
                      className="min-h-[38px] min-w-[38px] rounded-full hover:bg-neutral-100 dark:hover:bg-[#2a3942] text-[#00a884] flex items-center justify-center"
                      title="Video call"
                      aria-label={`Video call ${peerName}`}
                    >
                      <Video className="w-4 h-4" />
                    </button>
                    {onDeleteCall && (
                      <button
                        type="button"
                        disabled={deletingCallId === c.id}
                        onClick={() => void handleDeleteOne(c.id)}
                        className="min-h-[38px] min-w-[38px] rounded-full hover:bg-red-50 dark:hover:bg-red-950/30 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 flex items-center justify-center disabled:opacity-50"
                        title="Delete call log"
                        aria-label={`Delete call with ${peerName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Clear All Confirmation Modal */}
      {confirmClearAll && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-calls-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="space-y-1.5">
              <h3
                id="clear-calls-title"
                className="text-base font-semibold font-display text-neutral-900 dark:text-[#e9edef]"
              >
                Clear call history?
              </h3>
              <p className="text-xs text-neutral-600 dark:text-[#aebac1] leading-relaxed">
                This will permanently remove all {calls.length} call record{calls.length === 1 ? '' : 's'} from your history.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={clearingAll}
                onClick={() => setConfirmClearAll(false)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-[#e9edef] hover:bg-neutral-100 dark:hover:bg-[#2a3942]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingAll}
                onClick={() => void handleConfirmClearAll()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {clearingAll ? 'Clearing...' : 'Clear all'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
