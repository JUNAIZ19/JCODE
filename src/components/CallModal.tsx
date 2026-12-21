import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, Volume2 } from 'lucide-react';
import { ActiveCallSession } from '../types/chat';
import { Avatar } from './Avatar';
import { formatDuration } from '../lib/uploadMedia';
import { startRingtone, stopRingtone } from '../lib/sounds';
import { WebRtcSignalEvent } from '../hooks/useSocket';

interface CallModalProps {
  session: ActiveCallSession;
  soundEnabled: boolean;
  sendSignal: (payload: Omit<WebRtcSignalEvent, 'fromUid' | 'fromName'>) => void;
  incomingSignal: WebRtcSignalEvent | null;
  onAcceptIncoming: () => void;
  onRejectIncoming: () => void;
  onEndCall: (durationSec: number) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function CallModal({
  session,
  soundEnabled,
  sendSignal,
  incomingSignal,
  onAcceptIncoming,
  onRejectIncoming,
  onEndCall,
}: CallModalProps) {
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(session.callType === 'voice');
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [connectionLabel, setConnectionLabel] = useState(
    session.direction === 'incoming' ? 'Incoming call...' : 'Calling...'
  );

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const remoteDescSetRef = useRef(false);
  const answerSentRef = useRef(false);
  const endedRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);

  const isSamplePeer = session.peerUid.startsWith('sample_');

  const cleanupStreams = () => {
    stopRingtone();
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    pcRef.current?.close();
    pcRef.current = null;
    remoteDescSetRef.current = false;
    answerSentRef.current = false;
    pendingIceRef.current = [];
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
    remoteStreamRef.current = null;
  };

  const finishCallOnce = () => {
    if (endedRef.current) return;
    endedRef.current = true;
    const duration = elapsedRef.current;
    cleanupStreams();
    onEndCall(duration);
  };

  const startCallTimer = () => {
    if (timerRef.current) return;
    setConnectionLabel('Connected');
    timerRef.current = window.setInterval(() => {
      elapsedRef.current += 1;
      setElapsedSec(elapsedRef.current);
    }, 1000);
  };

  const flushPendingIce = async (pc: RTCPeerConnection) => {
    if (!remoteDescSetRef.current || pendingIceRef.current.length === 0) return;
    const queued = pendingIceRef.current.splice(0, pendingIceRef.current.length);
    for (const candidate of queued) {
      await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
    }
  };

  const answerOffer = async (pc: RTCPeerConnection, offer: RTCSessionDescriptionInit) => {
    if (answerSentRef.current) return;
    answerSentRef.current = true;
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    remoteDescSetRef.current = true;
    await flushPendingIce(pc);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    sendSignal({
      type: 'webrtc:answer',
      targetUid: session.peerUid,
      callId: session.callId,
      sdp: answer,
    });
    startCallTimer();
  };

  // Start outgoing or accepted incoming media + peer connection
  useEffect(() => {
    let cancelled = false;
    let sampleConnectTimeout: number | null = null;

    const initLocalMediaAndPeer = async () => {
      if (session.direction === 'incoming' && session.status === 'ringing') {
        startRingtone(soundEnabled);
        return;
      }

      stopRingtone();
      setMediaNotice(null);

      let stream: MediaStream | null = null;
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: session.callType === 'video',
          });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (session.callType === 'video') {
              setMediaNotice('Camera unavailable — continuing with audio.');
              setCameraOff(true);
            }
          } catch {
            stream = null;
            setMediaNotice('Microphone unavailable — listening mode.');
          }
        }
      } else {
        setMediaNotice('Media devices unavailable — listening mode.');
      }

      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      if (localVideoRef.current && stream) {
        localVideoRef.current.srcObject = stream;
      }

      if (isSamplePeer) {
        setConnectionLabel('Ringing...');
        sampleConnectTimeout = window.setTimeout(() => {
          if (!cancelled) {
            startCallTimer();
          }
        }, 1600);
        return;
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;
      remoteDescSetRef.current = false;
      answerSentRef.current = false;

      const audioTracks = stream?.getAudioTracks() || [];
      const videoTracks = stream?.getVideoTracks() || [];

      if (audioTracks.length > 0 && stream) {
        audioTracks.forEach((track) => pc.addTrack(track, stream));
      } else {
        pc.addTransceiver('audio', { direction: 'sendrecv' });
      }

      if (session.callType === 'video') {
        if (videoTracks.length > 0 && stream) {
          videoTracks.forEach((track) => pc.addTrack(track, stream));
        } else {
          pc.addTransceiver('video', { direction: 'sendrecv' });
        }
      }

      pc.ontrack = (ev) => {
        const incomingStream = ev.streams[0] || (() => {
          if (!remoteStreamRef.current) remoteStreamRef.current = new MediaStream();
          remoteStreamRef.current.addTrack(ev.track);
          return remoteStreamRef.current;
        })();

        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = incomingStream;
          void remoteAudioRef.current.play().catch(() => {});
        }
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = incomingStream;
          void remoteVideoRef.current.play().catch(() => {});
        }
        startCallTimer();
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendSignal({
            type: 'webrtc:ice',
            targetUid: session.peerUid,
            callId: session.callId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (cancelled) return;
        if (pc.connectionState === 'connected') {
          startCallTimer();
        } else if (pc.connectionState === 'connecting') {
          setConnectionLabel('Connecting...');
        } else if (pc.connectionState === 'disconnected') {
          setConnectionLabel('Reconnecting...');
        } else if (pc.connectionState === 'failed') {
          setConnectionLabel('Connection interrupted');
        }
      };

      if (session.direction === 'outgoing') {
        setConnectionLabel('Ringing...');
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendSignal({
          type: 'webrtc:offer',
          targetUid: session.peerUid,
          callId: session.callId,
          callType: session.callType,
          sdp: offer,
        });
      } else if (session.direction === 'incoming' && session.status === 'connecting') {
        if (session.offer) {
          await answerOffer(pc, session.offer);
        } else {
          setConnectionLabel('Connecting...');
        }
      }
    };

    void initLocalMediaAndPeer();

    return () => {
      cancelled = true;
      if (sampleConnectTimeout !== null) {
        window.clearTimeout(sampleConnectTimeout);
      }
    };
  }, [session.callId, session.status, session.direction]);

  // If incoming session transitioned to 'connecting' before offer arrived via WS, answer once offer arrives
  useEffect(() => {
    const pc = pcRef.current;
    if (
      session.direction === 'incoming' &&
      session.status === 'connecting' &&
      session.offer &&
      pc &&
      !answerSentRef.current
    ) {
      void answerOffer(pc, session.offer);
    }
  }, [session.offer, session.status, session.direction]);

  // Process incoming WebRTC offer-resend / accept / answer / ICE candidates / hangup
  useEffect(() => {
    if (!incomingSignal || incomingSignal.callId !== session.callId) return;
    const pc = pcRef.current;

    if (incomingSignal.type === 'webrtc:accept' && session.direction === 'outgoing' && pc) {
      if (pc.localDescription) {
        sendSignal({
          type: 'webrtc:offer',
          targetUid: session.peerUid,
          callId: session.callId,
          callType: session.callType,
          sdp: pc.localDescription.toJSON(),
        });
      }
    } else if (incomingSignal.type === 'webrtc:answer' && incomingSignal.sdp && pc) {
      void pc
        .setRemoteDescription(new RTCSessionDescription(incomingSignal.sdp))
        .then(async () => {
          remoteDescSetRef.current = true;
          await flushPendingIce(pc);
          startCallTimer();
        })
        .catch(() => {});
    } else if (incomingSignal.type === 'webrtc:ice' && incomingSignal.candidate) {
      if (pc && remoteDescSetRef.current) {
        void pc.addIceCandidate(new RTCIceCandidate(incomingSignal.candidate)).catch(() => {});
      } else {
        pendingIceRef.current.push(incomingSignal.candidate);
      }
    } else if (incomingSignal.type === 'webrtc:hangup' || incomingSignal.type === 'webrtc:reject') {
      finishCallOnce();
    }
  }, [incomingSignal]);

  useEffect(() => {
    return () => cleanupStreams();
  }, []);

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCamera = () => {
    const next = !cameraOff;
    setCameraOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const handleHangup = () => {
    sendSignal({
      type: 'webrtc:hangup',
      targetUid: session.peerUid,
      callId: session.callId,
    });
    finishCallOnce();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0b141a]/95 backdrop-blur-md flex flex-col items-center justify-between p-4 sm:p-6 pb-safe text-white">
      {/* Hidden remote audio element so voice calls always play audio */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Info */}
      <div className="text-center mt-2 sm:mt-4">
        <p className="text-xs uppercase tracking-wider text-[#25d366] font-medium">
          End-to-end encrypted {session.callType} call
        </p>
        <h2 className="text-xl sm:text-2xl font-bold font-display mt-1">{session.peerName}</h2>
        <p className="text-sm text-neutral-400 mt-1 font-mono tabular-nums">
          {elapsedSec > 0 ? formatDuration(elapsedSec) : connectionLabel}
        </p>
        {mediaNotice && (
          <p className="text-[11px] text-amber-300/90 mt-1.5 px-3 py-1 rounded-full bg-amber-500/15 inline-block">
            {mediaNotice}
          </p>
        )}
      </div>

      {/* Video Stage or Avatar */}
      <div className="relative w-full max-w-2xl flex-1 my-4 sm:my-6 rounded-3xl overflow-hidden bg-[#111b21] border border-neutral-800 flex items-center justify-center">
        {session.callType === 'video' ? (
          <>
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            {isSamplePeer && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#111b21]/80">
                <Avatar src={session.peerAvatar} name={session.peerName} size="xl" isOnline />
                <span className="text-sm text-neutral-300">
                  {elapsedSec > 0 ? 'Video call active' : connectionLabel}
                </span>
              </div>
            )}
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className={`absolute bottom-4 right-4 w-32 sm:w-44 aspect-video rounded-xl object-cover border-2 border-neutral-700 shadow-lg bg-black ${
                cameraOff ? 'hidden' : ''
              }`}
            />
          </>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <div className="relative">
              <Avatar src={session.peerAvatar} name={session.peerName} size="xl" isOnline={elapsedSec > 0} />
            </div>
            <div className="flex items-center gap-2 text-sm text-neutral-300">
              {elapsedSec > 0 && <Volume2 className="w-4 h-4 text-[#25d366] animate-pulse" />}
              <span>{elapsedSec > 0 ? 'Voice call active' : connectionLabel}</span>
            </div>
          </div>
        )}
      </div>

      {/* Controls */}
      {session.direction === 'incoming' && session.status === 'ringing' ? (
        <div className="flex items-center gap-8 mb-4">
          <button
            type="button"
            onClick={() => {
              cleanupStreams();
              onRejectIncoming();
            }}
            className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center shadow-lg transition-transform active:scale-95"
            aria-label="Decline call"
          >
            <PhoneOff className="w-7 h-7" />
          </button>
          <button
            type="button"
            onClick={() => {
              stopRingtone();
              sendSignal({
                type: 'webrtc:accept',
                targetUid: session.peerUid,
                callId: session.callId,
              });
              onAcceptIncoming();
            }}
            className="w-16 h-16 rounded-full bg-[#25d366] hover:bg-[#1fb858] text-[#111b21] flex items-center justify-center shadow-lg transition-transform active:scale-95"
            aria-label="Accept call"
          >
            <Phone className="w-7 h-7" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3 sm:gap-4 bg-[#202c33] px-5 sm:px-6 py-3 sm:py-3.5 rounded-full border border-neutral-700/60 mb-2 sm:mb-4">
          <button
            type="button"
            onClick={toggleMic}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
              micMuted ? 'bg-white text-neutral-900' : 'bg-[#2a3942] hover:bg-[#374248] text-white'
            }`}
            title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          {session.callType === 'video' && (
            <button
              type="button"
              onClick={toggleCamera}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                cameraOff ? 'bg-white text-neutral-900' : 'bg-[#2a3942] hover:bg-[#374248] text-white'
              }`}
              title={cameraOff ? 'Turn camera on' : 'Turn camera off'}
              aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}
            >
              {cameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </button>
          )}

          <button
            type="button"
            onClick={handleHangup}
            className="w-14 h-12 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-colors"
            title="End call"
            aria-label="End call"
          >
            <PhoneOff className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
}
