/**
 * Procedural Web Audio synthesizer for tactile ceramic/wooden block sounds.
 * Zero external audio files required; gracefully handles autoplay restrictions.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.muted) {
      this.playClick();
    }
    return this.muted;
  }

  public unlock(): void {
    if (this.muted) return;
    const ctx = this.getContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (this.muted) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playClick(): void {
    this.tone(520, 620, 0.06, 'sine', 0.07);
  }

  public playPickup(): void {
    const jitter = 0.96 + Math.random() * 0.08;
    this.tone(280 * jitter, 420 * jitter, 0.07, 'triangle', 0.09);
  }

  public playPlace(cellCount: number): void {
    const pitchScale = 1 - Math.min(cellCount, 9) * 0.025;
    const jitter = 0.94 + Math.random() * 0.12;
    this.tone(185 * pitchScale * jitter, 92 * pitchScale, 0.11, 'triangle', 0.18);
    this.tone(420 * pitchScale * jitter, 240, 0.055, 'sine', 0.06);
  }

  public playReject(): void {
    this.tone(150, 110, 0.11, 'sine', 0.08);
  }

  public playClear(linesCleared: number, streak: number, isAllClear: boolean): void {
    // Pleasant pentatonic ascending chime scaled by combo & streak
    const baseNotes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    const shift = Math.pow(1.06, Math.min(streak - 1, 6));
    const count = Math.min(baseNotes.length, Math.max(2, linesCleared + 1));

    for (let i = 0; i < count; i++) {
      const f = baseNotes[i] * shift;
      this.tone(f, f * 1.02, 0.24, 'triangle', 0.11, i * 0.045);
      this.tone(f * 2, f * 2, 0.16, 'sine', 0.035, i * 0.045);
    }

    if (isAllClear) {
      const fanfare = [523.25, 659.25, 783.99, 1046.5, 1567.98];
      fanfare.forEach((f, idx) => {
        this.tone(f, f, 0.36, 'triangle', 0.11, 0.1 + idx * 0.055);
      });
    }
  }

  public playDeal(): void {
    this.tone(330, 440, 0.075, 'sine', 0.045, 0);
    this.tone(440, 560, 0.075, 'sine', 0.04, 0.045);
    this.tone(560, 680, 0.09, 'sine', 0.04, 0.09);
  }

  public playGameOver(): void {
    this.tone(360, 310, 0.2, 'triangle', 0.11, 0);
    this.tone(300, 245, 0.22, 'triangle', 0.1, 0.16);
    this.tone(240, 170, 0.38, 'sine', 0.12, 0.33);
  }
}
