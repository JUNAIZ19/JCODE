import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { formatDuration } from '../lib/uploadMedia';

interface VoiceNotePlayerProps {
  src: string;
  durationSec?: number;
  isOwn: boolean;
}

const WAVE_BARS = [35, 65, 45, 85, 55, 90, 40, 70, 60, 95, 50, 75, 42, 80, 58, 68, 44, 72, 52, 38];

export function VoiceNotePlayer({ src, durationSec, isOwn }: VoiceNotePlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentSec, setCurrentSec] = useState(0);
  const [totalSec, setTotalSec] = useState(durationSec || 0);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => {
      setCurrentSec(audio.currentTime);
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : totalSec;
      if (dur > 0) {
        setTotalSec(dur);
        setProgress(Math.min(100, (audio.currentTime / dur) * 100));
      }
    };
    const onEnded = () => {
      setPlaying(false);
      setProgress(0);
      setCurrentSec(0);
    };
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);
    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
    };
  }, [totalSec]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.playbackRate = speed;
      void audio.play().catch(() => {});
      setPlaying(true);
    }
  };

  const cycleSpeed = () => {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[220px] py-0.5">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button
        type="button"
        onClick={togglePlay}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
          isOwn
            ? 'bg-[#00a884] text-white hover:bg-[#008f72]'
            : 'bg-neutral-200 dark:bg-[#2a3942] text-neutral-700 dark:text-[#e9edef]'
        }`}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 flex flex-col gap-1">
        <div className="flex items-center gap-[2px] h-6">
          {WAVE_BARS.map((height, idx) => {
            const pct = ((idx + 1) / WAVE_BARS.length) * 100;
            const active = pct <= progress;
            return (
              <div
                key={idx}
                className={`w-1 rounded-full transition-colors ${
                  active
                    ? 'bg-[#00a884]'
                    : 'bg-neutral-400/50 dark:bg-neutral-500/50'
                }`}
                style={{ height: `${Math.max(25, height)}%` }}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-[#8696a0] tabular-nums">
          <span>{formatDuration(playing ? currentSec : totalSec)}</span>
          <button
            type="button"
            onClick={cycleSpeed}
            className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[10px] font-medium hover:bg-black/10"
          >
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
}
