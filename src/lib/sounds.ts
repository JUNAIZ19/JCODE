let audioCtx: AudioContext | null = null;
let ringtoneTimer: number | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, durationMs: number, volume = 0.08, type: OscillatorType = 'sine', delayMs = 0) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delayMs / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationMs / 1000 + 0.02);
  } catch {
    // Ignore audio context autoplay errors
  }
}

export function playMessageSentSound(enabled = true) {
  if (!enabled) return;
  playTone(620, 75, 0.05, 'sine', 0);
  playTone(880, 90, 0.05, 'sine', 45);
}

export function playMessageReceivedSound(enabled = true) {
  if (!enabled) return;
  playTone(740, 110, 0.07, 'triangle', 0);
  playTone(987, 150, 0.07, 'triangle', 95);
}

export function startRingtone(enabled = true) {
  stopRingtone();
  if (!enabled) return;
  const playPulse = () => {
    playTone(523.25, 220, 0.08, 'sine', 0);
    playTone(659.25, 220, 0.08, 'sine', 240);
    playTone(783.99, 320, 0.08, 'sine', 480);
  };
  playPulse();
  ringtoneTimer = window.setInterval(playPulse, 2400);
}

export function stopRingtone() {
  if (ringtoneTimer !== null) {
    window.clearInterval(ringtoneTimer);
    ringtoneTimer = null;
  }
}
