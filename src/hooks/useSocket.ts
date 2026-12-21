import { useCallback, useEffect, useRef, useState } from 'react';

export interface TypingUser {
  uid: string;
  name: string;
}

export interface WebRtcSignalEvent {
  type:
    | 'webrtc:ring'
    | 'webrtc:offer'
    | 'webrtc:answer'
    | 'webrtc:ice'
    | 'webrtc:accept'
    | 'webrtc:reject'
    | 'webrtc:hangup';
  fromUid: string;
  fromName?: string;
  targetUid: string;
  callId: string;
  callType?: 'voice' | 'video';
  callerAvatar?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export function useSocket(
  uid: string | undefined,
  displayName: string | undefined,
  onWebRtcSignal?: (signal: WebRtcSignalEvent) => void
) {
  const wsRef = useRef<WebSocket | null>(null);
  const pendingFramesRef = useRef<string[]>([]);
  const onSignalRef = useRef(onWebRtcSignal);
  onSignalRef.current = onWebRtcSignal;

  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [connected, setConnected] = useState(false);
  const [typingByChat, setTypingByChat] = useState<Record<string, TypingUser[]>>({});
  const typingTimeoutsRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!uid) {
      setOnlineIds(new Set());
      setConnected(false);
      return;
    }

    let closedByCleanup = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        ws.send(JSON.stringify({ type: 'auth', uid, displayName: displayName || 'User' }));
        if (pendingFramesRef.current.length > 0) {
          const queued = pendingFramesRef.current.splice(0, pendingFramesRef.current.length);
          for (const frame of queued) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(frame);
            }
          }
        }
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string) as Record<string, unknown>;
          const type = String(data.type || '');

          if (type === 'presence:list' && Array.isArray(data.onlineIds)) {
            setOnlineIds(new Set(data.onlineIds.filter((x): x is string => typeof x === 'string')));
            return;
          }

          if (type === 'typing:start' && typeof data.chatId === 'string' && typeof data.senderId === 'string') {
            const chatId = data.chatId;
            const senderId = data.senderId;
            const senderName = typeof data.senderName === 'string' ? data.senderName : 'Someone';
            setTypingByChat((prev) => {
              const current = prev[chatId] || [];
              if (current.some((u) => u.uid === senderId)) return prev;
              return { ...prev, [chatId]: [...current, { uid: senderId, name: senderName }] };
            });

            const timerKey = `${chatId}:${senderId}`;
            if (typingTimeoutsRef.current[timerKey]) {
              window.clearTimeout(typingTimeoutsRef.current[timerKey]);
            }
            typingTimeoutsRef.current[timerKey] = window.setTimeout(() => {
              setTypingByChat((prev) => ({
                ...prev,
                [chatId]: (prev[chatId] || []).filter((u) => u.uid !== senderId),
              }));
            }, 3500);
            return;
          }

          if (type === 'typing:stop' && typeof data.chatId === 'string' && typeof data.senderId === 'string') {
            const chatId = data.chatId;
            const senderId = data.senderId;
            setTypingByChat((prev) => ({
              ...prev,
              [chatId]: (prev[chatId] || []).filter((u) => u.uid !== senderId),
            }));
            return;
          }

          if (type.startsWith('webrtc:')) {
            onSignalRef.current?.(data as unknown as WebRtcSignalEvent);
          }
        } catch {
          // Ignore invalid socket frame
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!closedByCleanup) {
          setOnlineIds(new Set());
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      setConnected(false);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      Object.values(typingTimeoutsRef.current).forEach((t) => window.clearTimeout(t));
      pendingFramesRef.current = [];
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [uid, displayName]);

  const sendFrame = useCallback((payload: unknown, queueIfConnecting: boolean) => {
    const raw = JSON.stringify(payload);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(raw);
      return;
    }
    if (queueIfConnecting && pendingFramesRef.current.length < 60) {
      pendingFramesRef.current.push(raw);
    }
  }, []);

  const sendTyping = useCallback(
    (chatId: string, targetIds: string[], isTyping: boolean) => {
      sendFrame(
        {
          type: isTyping ? 'typing:start' : 'typing:stop',
          chatId,
          targetIds,
        },
        false
      );
    },
    [sendFrame]
  );

  const sendSignal = useCallback(
    (payload: Omit<WebRtcSignalEvent, 'fromUid' | 'fromName'>) => {
      sendFrame(payload, true);
    },
    [sendFrame]
  );

  return { onlineIds, connected, typingByChat, sendTyping, sendSignal };
}
