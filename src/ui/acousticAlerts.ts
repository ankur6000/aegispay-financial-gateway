type MuteListener = (muted: boolean) => void;

class AcousticAlertEngine {
  private ctx: AudioContext | null = null;
  private activeOscillators: OscillatorNode[] = [];
  private activeTimers: number[] = [];
  private listeners = new Set<MuteListener>();
  private sirenActiveUntilMs = 0;
  private gestureBound = false;

  muted = false; // Armed by default so 3D Hacker Defense 5s alarm always plays cleanly after user interaction

  bindGlobalGestureUnlock(): void {
    if (typeof window === 'undefined' || this.gestureBound) return;
    this.gestureBound = true;
    const unlock = () => {
      if (!this.muted) {
        this.ensureContext();
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  onMuteChange(listener: MuteListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted) {
      this.ensureContext();
    } else {
      this.stopCyberAlert();
    }
    for (const fn of this.listeners) {
      fn(this.muted);
    }
  }

  isSirenPlaying(): boolean {
    return !this.muted && performance.now() < this.sirenActiveUntilMs;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playAlertPing(severity: 'info' | 'warning' | 'critical' = 'critical'): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const trigger = () => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = severity === 'critical' ? 'triangle' : 'sine';
      const baseFreq = severity === 'critical' ? 880 : severity === 'warning' ? 660 : 520;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, now + 0.08);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    };

    if (ctx.state === 'suspended') {
      void ctx.resume().then(trigger).catch(() => {});
    } else {
      trigger();
    }
  }

  playSonarPing(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.34);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.048, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  /**
   * Plays a full 5.0-second multi-stage cyber-fraud alert & Volt Wall lock sequence:
   *  - 0.0s to 4.1s: Alternating security siren pulses (two-tone cyber defense sweep)
   *  - 4.2s to 5.0s: Crisp ascending Vault Lock / Funds Saved confirmation chord
   */
  playCyberAlert5s(fromUserGesture = false): boolean {
    if (fromUserGesture && this.muted) {
      this.setMuted(false);
    }
    if (this.muted) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    this.stopCyberAlert();
    this.sirenActiveUntilMs = performance.now() + 5050;

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (!this.muted) this.scheduleCyberAlert5s(ctx);
        })
        .catch(() => {});
    } else {
      this.scheduleCyberAlert5s(ctx);
    }
    return true;
  }

  private scheduleCyberAlert5s(ctx: AudioContext): void {
    const base = ctx.currentTime + 0.02;

    // 8 crisp warning pulses spanning ~0.0s .. 4.0s (every 0.5s)
    for (let i = 0; i < 8; i++) {
      const start = base + i * 0.5;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';

      const fLow = 620 + (i % 2) * 110;
      const fHigh = 980 + (i % 2) * 140;
      osc.frequency.setValueAtTime(fLow, start);
      osc.frequency.exponentialRampToValueAtTime(fHigh, start + 0.22);
      osc.frequency.exponentialRampToValueAtTime(fLow, start + 0.42);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.045, start + 0.03);
      gain.gain.setValueAtTime(0.04, start + 0.32);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.46);
      this.activeOscillators.push(osc);
    }

    // 4.15s to 5.0s: Ascending "Volt Wall Locked / Rupee Funds Saved" triad chime
    const lockNotes = [523.25, 659.25, 783.99, 1046.5];
    lockNotes.forEach((freq, idx) => {
      const start = base + 4.15 + idx * 0.14;
      const dur = idx === lockNotes.length - 1 ? 0.44 : 0.24;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.055, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
      this.activeOscillators.push(osc);
    });

    const cleanupId = window.setTimeout(() => {
      this.activeOscillators = [];
      this.sirenActiveUntilMs = 0;
    }, 5200);
    this.activeTimers.push(cleanupId);
  }

  /**
   * Plays a crisp ascending harmonic restoration chime when automatic system
   * self-healing restores the partitioned cluster back to 6/6 healthy shards.
   */
  playAutoHealChime(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const trigger = () => {
      const base = ctx.currentTime + 0.02;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const start = base + idx * 0.11;
        const dur = idx === notes.length - 1 ? 0.42 : 0.22;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.055, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      });
    };

    if (ctx.state === 'suspended') {
      void ctx.resume().then(trigger).catch(() => {});
    } else {
      trigger();
    }
  }

  stopCyberAlert(): void {
    this.sirenActiveUntilMs = 0;
    for (const id of this.activeTimers) {
      window.clearTimeout(id);
    }
    this.activeTimers = [];
    for (const osc of this.activeOscillators) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeOscillators = [];
  }
}

export const acousticAlerts = new AcousticAlertEngine();
