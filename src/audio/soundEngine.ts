import type { AudioCueType, AudioMode } from '../types/vision';

interface ToneStep {
  frequency: number;
  offsetSec: number;
  durationSec: number;
  gain: number;
  type: OscillatorType;
  harmonicRatio?: number;
  harmonicGain?: number;
}

const DEFAULT_VOICE_TEXT: Record<AudioCueType, string> = {
  close: '轻轻闭眼',
  squeeze: '轻夹一下',
  open: '缓慢睁眼',
  far: '看向远处',
  near: '回到屏幕',
  move: '跟随切换',
  tick: '',
  complete: '本轮护眼训练已完成',
};

/**
 * All frequencies stay strictly inside the warm, low-fatigue 260-520Hz range.
 * Only sine and soft triangle waves with smooth attack/decay envelopes are used.
 */
const CUE_PATTERNS: Record<AudioCueType, ToneStep[]> = {
  close: [
    {
      frequency: 392,
      offsetSec: 0,
      durationSec: 0.42,
      gain: 0.14,
      type: 'sine',
    },
    {
      frequency: 294,
      offsetSec: 0.22,
      durationSec: 0.58,
      gain: 0.13,
      type: 'sine',
    },
  ],
  squeeze: [
    {
      frequency: 264,
      offsetSec: 0,
      durationSec: 0.48,
      gain: 0.13,
      type: 'sine',
      harmonicRatio: 1.25,
      harmonicGain: 0.04,
    },
  ],
  open: [
    {
      frequency: 330,
      offsetSec: 0,
      durationSec: 0.36,
      gain: 0.13,
      type: 'sine',
    },
    {
      frequency: 440,
      offsetSec: 0.18,
      durationSec: 0.54,
      gain: 0.14,
      type: 'triangle',
    },
  ],
  far: [
    {
      frequency: 330,
      offsetSec: 0,
      durationSec: 0.38,
      gain: 0.13,
      type: 'sine',
    },
    {
      frequency: 494,
      offsetSec: 0.2,
      durationSec: 0.65,
      gain: 0.12,
      type: 'sine',
      harmonicRatio: 0.75,
      harmonicGain: 0.04,
    },
  ],
  near: [
    {
      frequency: 440,
      offsetSec: 0,
      durationSec: 0.35,
      gain: 0.12,
      type: 'sine',
    },
    {
      frequency: 330,
      offsetSec: 0.19,
      durationSec: 0.52,
      gain: 0.13,
      type: 'sine',
    },
  ],
  move: [
    {
      frequency: 370,
      offsetSec: 0,
      durationSec: 0.22,
      gain: 0.1,
      type: 'sine',
    },
  ],
  tick: [
    {
      frequency: 294,
      offsetSec: 0,
      durationSec: 0.13,
      gain: 0.075,
      type: 'sine',
    },
  ],
  complete: [
    {
      frequency: 262,
      offsetSec: 0,
      durationSec: 0.5,
      gain: 0.12,
      type: 'sine',
    },
    {
      frequency: 330,
      offsetSec: 0.16,
      durationSec: 0.56,
      gain: 0.12,
      type: 'sine',
    },
    {
      frequency: 392,
      offsetSec: 0.32,
      durationSec: 0.65,
      gain: 0.13,
      type: 'triangle',
    },
    {
      frequency: 494,
      offsetSec: 0.48,
      durationSec: 0.85,
      gain: 0.11,
      type: 'sine',
    },
  ],
};

const REMINDER_PATTERN: ToneStep[] = [
  {
    frequency: 330,
    offsetSec: 0,
    durationSec: 0.5,
    gain: 0.13,
    type: 'sine',
  },
  {
    frequency: 392,
    offsetSec: 0.22,
    durationSec: 0.55,
    gain: 0.13,
    type: 'sine',
  },
  {
    frequency: 494,
    offsetSec: 0.44,
    durationSec: 0.8,
    gain: 0.11,
    type: 'triangle',
  },
];

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') {
      return null;
    }
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
      if (!AudioCtor) {
        return null;
      }
      try {
        this.ctx = new AudioCtor();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.85;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
        this.masterGain = null;
        return null;
      }
    }
    return this.ctx;
  }

  /**
   * Call during any user gesture (click / keydown) so browsers unlock Web Audio safely.
   */
  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore browser autoplay rejection until next gesture
      }
    }
  }

  playCue(cue: AudioCueType, mode: AudioMode, voiceText?: string): void {
    if (mode === 'mute') {
      return;
    }

    const pattern = CUE_PATTERNS[cue];
    if (mode === 'chime') {
      this.schedulePattern(pattern, 1);
      return;
    }

    // Voice mode: pair a subtle soft chime with zh-CN Web Speech synthesis
    const spoken = voiceText !== undefined ? voiceText : DEFAULT_VOICE_TEXT[cue];
    if (spoken.trim().length > 0) {
      this.schedulePattern(pattern, 0.45);
      this.speak(spoken);
    } else {
      this.schedulePattern(pattern, 0.8);
    }
  }

  playReminderChime(mode: AudioMode): void {
    if (mode === 'mute') {
      return;
    }
    if (mode === 'voice') {
      this.schedulePattern(REMINDER_PATTERN, 0.55);
      this.speak('护眼时间到了，让眼睛休息一下吧');
      return;
    }
    this.schedulePattern(REMINDER_PATTERN, 1);
  }

  stopSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech API errors
      }
    }
  }

  private schedulePattern(steps: ToneStep[], volumeScale: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) {
      return;
    }

    const run = () => {
      if (!this.ctx || !this.masterGain) {
        return;
      }
      const now = this.ctx.currentTime + 0.015;
      for (const step of steps) {
        this.playTone(this.ctx, this.masterGain, now, step, volumeScale);
      }
    };

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(run)
        .catch(() => {
          // Silently skip if browser blocks audio before user gesture
        });
      return;
    }

    run();
  }

  private playTone(
    ctx: AudioContext,
    destination: AudioNode,
    baseTime: number,
    step: ToneStep,
    volumeScale: number,
  ): void {
    const start = baseTime + step.offsetSec;
    const end = start + step.durationSec;
    const attack = Math.min(0.045, step.durationSec * 0.25);
    const peakGain = Math.max(0.001, step.gain * volumeScale);

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = step.type;
    osc.frequency.setValueAtTime(step.frequency, start);

    // Gentle low-pass filter removes any upper edge from triangle harmonics
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, start);
    filter.Q.setValueAtTime(0.7, start);

    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peakGain, start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(env);
    env.connect(filter);
    filter.connect(destination);

    osc.start(start);
    osc.stop(end + 0.03);

    if (step.harmonicRatio && step.harmonicGain) {
      const harmOsc = ctx.createOscillator();
      const harmEnv = ctx.createGain();
      const harmFreq = Math.min(520, Math.max(260, step.frequency * step.harmonicRatio));
      harmOsc.type = 'triangle';
      harmOsc.frequency.setValueAtTime(harmFreq, start);

      harmEnv.gain.setValueAtTime(0.0001, start);
      harmEnv.gain.linearRampToValueAtTime(
        Math.max(0.001, step.harmonicGain * volumeScale),
        start + attack,
      );
      harmEnv.gain.exponentialRampToValueAtTime(0.0001, end);

      harmOsc.connect(harmEnv);
      harmEnv.connect(filter);

      harmOsc.start(start);
      harmOsc.stop(end + 0.03);
    }
  }

  private speak(text: string): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      utterance.rate = 0.94;
      utterance.pitch = 1.0;
      utterance.volume = 0.85;

      const voices = synth.getVoices();
      const zhVoice =
        voices.find((v) => v.lang.toLowerCase() === 'zh-cn') ??
        voices.find((v) => v.lang.toLowerCase().startsWith('zh'));
      if (zhVoice) {
        utterance.voice = zhVoice;
      }

      synth.speak(utterance);
    } catch {
      // Ignore synthesis failure on unsupported environments
    }
  }
}

export const soundEngine = new SoundEngine();
