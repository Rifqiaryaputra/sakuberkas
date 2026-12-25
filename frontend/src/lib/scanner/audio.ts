let shutterAudioCtx: AudioContext | null = null;

function ensureAudioContext(): AudioContext | null {
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    if (!shutterAudioCtx) {
      shutterAudioCtx = new AudioCtor();
    }
    if (shutterAudioCtx.state === 'suspended') {
      void shutterAudioCtx.resume();
    }
    return shutterAudioCtx;
  } catch {
    return null;
  }
}

export function playShutterSound(): void {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(18);
    } catch {
      // Abaikan jika getaran tidak didukung
    }
  }

  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const t0 = ctx.currentTime + 0.008;
    const sampleRate = ctx.sampleRate;

    const masterLowpass = ctx.createBiquadFilter();
    masterLowpass.type = 'lowpass';
    masterLowpass.frequency.setValueAtTime(5800, t0);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.75, t0);
    masterLowpass.connect(masterGain);
    masterGain.connect(ctx.destination);

    const triggerMechanicalTick = (
      startTime: number,
      durationSec: number,
      centerFreq: number,
      qVal: number,
      peakGain: number,
    ) => {
      const length = Math.max(1, Math.floor(sampleRate * durationSec));
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      const attackSamples = Math.max(1, Math.floor(sampleRate * 0.0015));

      for (let i = 0; i < length; i++) {
        const envAttack = i < attackSamples ? i / attackSamples : 1;
        const envDecay = Math.exp(-(i - attackSamples) / (length * 0.22));
        const env = i < attackSamples ? envAttack : envDecay;
        const softNoise = Math.random() + Math.random() - 1;
        data[i] = softNoise * env;
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(centerFreq, startTime);
      bp.Q.setValueAtTime(qVal, startTime);

      const g = ctx.createGain();
      g.gain.setValueAtTime(peakGain, startTime);

      src.connect(bp);
      bp.connect(g);
      g.connect(masterLowpass);
      src.start(startTime);
    };

    const triggerSoftBodyTap = (
      startTime: number,
      freqStart: number,
      freqEnd: number,
      durationSec: number,
      peakGain: number,
    ) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqStart, startTime);
      osc.frequency.exponentialRampToValueAtTime(freqEnd, startTime + durationSec);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(peakGain, startTime + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

      osc.connect(g);
      g.connect(masterLowpass);
      osc.start(startTime);
      osc.stop(startTime + durationSec + 0.004);
    };

    triggerSoftBodyTap(t0, 440, 130, 0.02, 0.24);
    triggerMechanicalTick(t0, 0.015, 2900, 1.8, 0.38);

    const t1 = t0 + 0.042;
    triggerSoftBodyTap(t1, 280, 92, 0.024, 0.2);
    triggerMechanicalTick(t1, 0.018, 4100, 2.2, 0.44);
  } catch {
    // Abaikan jika pemutaran audio diblokir oleh perangkat
  }
}
