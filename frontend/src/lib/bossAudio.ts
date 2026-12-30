/**
 * Boss audio engine:
 * - Plays the user-supplied Megalovania MP3 (/audio/megalovania.mp3), slightly slowed & gently lowered
 *   for Phase 1 (green) and sped up into Phase 2 Overdrive (red), with Web Audio SFX punch layered on top.
 * - Falls back silently to Web Audio loop only if the MP3 cannot load.
 */

export class BossAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bgAudio: HTMLAudioElement | null = null;
  private mp3Ready = false;
  private phase: 1 | 2 = 1;
  private muted = false;
  private playing = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.24;
      this.masterGain.connect(this.ctx.destination);

      const len = Math.floor(this.ctx.sampleRate * 0.25);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureBgAudio(): HTMLAudioElement | null {
    if (typeof window === "undefined") return null;
    if (!this.bgAudio) {
      const el = new Audio("/audio/megalovania.mp3");
      el.loop = true;
      el.preload = "auto";
      el.preservesPitch = true;
      // Slightly muffled / lower volume so SFX stand out cleanly
      el.volume = this.muted ? 0 : this.phase === 2 ? 0.32 : 0.24;
      el.playbackRate = this.phase === 2 ? 1.03 : 0.93;
      el.addEventListener("canplaythrough", () => {
        this.mp3Ready = true;
      });
      el.addEventListener("error", () => {
        this.mp3Ready = false;
      });
      this.bgAudio = el;
    }
    return this.bgAudio;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.bgAudio) {
      this.bgAudio.muted = mute;
      this.bgAudio.volume = mute ? 0 : this.phase === 2 ? 0.32 : 0.24;
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.24, this.ctx.currentTime, 0.02);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public setPhase(phase: 1 | 2): void {
    this.phase = phase;
    if (this.bgAudio) {
      this.bgAudio.playbackRate = phase === 2 ? 1.03 : 0.93;
      if (!this.muted) {
        this.bgAudio.volume = phase === 2 ? 0.32 : 0.24;
      }
    }
  }

  public startMusic(fromStart = false): void {
    this.ensureContext();
    const el = this.ensureBgAudio();
    this.playing = true;
    if (el) {
      el.muted = this.muted;
      el.playbackRate = this.phase === 2 ? 1.03 : 0.93;
      el.volume = this.muted ? 0 : this.phase === 2 ? 0.32 : 0.24;
      if (fromStart) {
        try {
          el.currentTime = 0;
        } catch {
          // ignore if metadata not loaded yet
        }
      }
      if (el.paused || fromStart) {
        el.play().catch(() => {
          // Browser autoplay may wait until next click/keydown — ensureMusicPlaying handles retry
        });
      }
    }
  }

  public ensureMusicPlaying(): void {
    if (!this.playing) return;
    this.ensureContext();
    if (this.bgAudio && this.bgAudio.paused && this.mp3Ready !== false) {
      this.bgAudio.play().catch(() => {});
    }
  }

  public stopMusic(): void {
    this.playing = false;
    if (this.bgAudio) {
      this.bgAudio.pause();
    }
  }

  public dispose(): void {
    this.stopMusic();
    if (this.bgAudio) {
      this.bgAudio.src = "";
      this.bgAudio = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    slideTo?: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || this.muted || freq <= 0) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo && slideTo > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    }
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, highpass = 1800): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = highpass;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  /* ---- SFX ---- */
  public playSelect(): void {
    this.ensureMusicPlaying();
    this.tone(660, 0.05, "square", 0.14, 880);
  }

  public playWarning(): void {
    this.ensureContext();
    this.tone(920, 0.09, "square", 0.13, 1180);
  }

  public playLaser(): void {
    this.ensureContext();
    this.tone(720, 0.24, "sawtooth", 0.22, 140);
    this.noise(0.18, 0.14, 1200);
  }

  public playColorBeam(): void {
    this.ensureContext();
    this.tone(540, 0.16, "triangle", 0.2, 840);
  }

  public playHit(): void {
    this.ensureContext();
    this.tone(240, 0.19, "sawtooth", 0.3, 65);
    this.noise(0.16, 0.25, 600);
  }

  public playSlam(): void {
    this.ensureContext();
    // Heavy Sans-style wall slam impact thud!
    this.tone(150, 0.22, "square", 0.36, 42);
    this.noise(0.2, 0.32, 420);
  }

  public playTelekinesis(): void {
    this.ensureContext();
    this.tone(420, 0.18, "sine", 0.22, 760);
  }

  public playHeal(): void {
    this.ensureContext();
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      window.setTimeout(() => this.tone(f, 0.14, "square", 0.16), i * 65);
    });
  }

  public playSlash(): void {
    this.ensureContext();
    this.noise(0.14, 0.24, 2200);
    this.tone(520, 0.11, "sawtooth", 0.18, 180);
  }

  public playCrit(): void {
    this.ensureContext();
    this.noise(0.2, 0.3, 1800);
    this.tone(880, 0.18, "square", 0.24, 1320);
    window.setTimeout(() => this.tone(1174.66, 0.22, "square", 0.22), 70);
  }

  public playDodge(): void {
    this.ensureContext();
    // Crisp Sans-style airy sidestep whoosh!
    this.tone(520, 0.16, "triangle", 0.16, 180);
    this.noise(0.14, 0.12, 2600);
  }

  public playPhaseShift(): void {
    this.ensureContext();
    this.tone(180, 0.65, "sawtooth", 0.3, 48);
    this.noise(0.45, 0.2, 400);
    window.setTimeout(() => this.tone(440, 0.45, "square", 0.2, 880), 180);
  }

  public playVictory(): void {
    this.stopMusic();
    this.ensureContext();
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      window.setTimeout(() => this.tone(f, 0.24, "square", 0.22), i * 110);
    });
  }

  public playDefeat(): void {
    this.stopMusic();
    this.ensureContext();
    [392, 349.23, 311.13, 261.63].forEach((f, i) => {
      window.setTimeout(() => this.tone(f, 0.28, "triangle", 0.24), i * 160);
    });
  }

  public playCharge(): void {
    this.ensureContext();
    this.tone(280, 0.22, "triangle", 0.14, 720);
  }

  public playDagger(): void {
    this.ensureContext();
    this.tone(1100, 0.09, "square", 0.16, 460);
    this.noise(0.06, 0.1, 3200);
  }

  public playRewind(): void {
    this.ensureContext();
    this.tone(160, 0.18, "sawtooth", 0.22, 920);
    window.setTimeout(() => this.tone(920, 0.22, "square", 0.18, 220), 120);
    window.setTimeout(() => this.tone(240, 0.24, "sawtooth", 0.22, 1280), 260);
    this.noise(0.32, 0.14, 2400);
  }
}
