// Tiny WebAudio synth (design doc §9). No audio assets — every sound is an oscillator or
// filtered-noise envelope. The context is created lazily on the first user gesture
// (browser autoplay policy), and the master gain reads the save's muted setting, so a kid
// in a classroom starts silent and `M` toggles it.
//
// Rolling, fan and wind are continuous loops whose filters track the run; the discrete
// one-shots are a boing (spring), a three-note chime (success), a wood-block tock (pop),
// and soft clicks for place/rotate/remove.

type Wave = OscillatorType;

const BUFFER_SECONDS = 2;

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private loops: { roll: GainNode | null; fan: GainNode | null; wind: GainNode | null } = {
    roll: null,
    fan: null,
    wind: null,
  };

  muted = false;

  /** Call on the first user gesture. Safe to call many times. */
  unlock(): void {
    this.ensure();
  }

  private ensure(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    }
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.4;
      this.master.connect(this.ctx.destination);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private noise(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (!this.noiseBuf) {
      const len = Math.floor(this.ctx.sampleRate * BUFFER_SECONDS);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    return this.noiseBuf;
  }

  private tone(
    freq: number,
    dur: number,
    opts: { type?: Wave; to?: number; vol?: number; delay?: number } = {},
  ): void {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t0 + dur);
    const vol = opts.vol ?? 0.4;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private burst(
    dur: number,
    opts: { filter?: BiquadFilterType; freq?: number; vol?: number; to?: number; delay?: number } = {},
  ): void {
    if (this.muted) return;
    const ctx = this.ensure();
    const buf = this.noise();
    if (!ctx || !this.master || !buf) return;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filter ?? 'bandpass';
    filter.frequency.setValueAtTime(opts.freq ?? 600, t0);
    if (opts.to !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t0 + dur);
    const gain = ctx.createGain();
    const vol = opts.vol ?? 0.2;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  /** Start/keep a continuous loop through a filter; returns the loop's gain for tuning. */
  private loop(key: 'roll' | 'fan' | 'wind', type: BiquadFilterType, freq: number, vol: number): GainNode | null {
    if (this.loops[key]) return this.loops[key];
    const ctx = this.ensure();
    const buf = this.noise();
    if (!ctx || !this.master || !buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.05);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
    this.loops[key] = gain;
    return gain;
  }

  /** The run is live: keep the roll, fan and wind loops at the requested levels. */
  setMachine(state: { running: boolean; speed: number; fan: boolean; wind: boolean; windForce: number }): void {
    if (this.muted) return;
    if (!state.running) {
      this.stopMachine();
      return;
    }
    const roll = this.loop('roll', 'bandpass', 240, 0.0);
    if (roll) roll.gain.setTargetAtTime(Math.min(0.18, 0.02 + state.speed / 9000), this.ctx!.currentTime, 0.1);
    const fan = state.fan ? this.loop('fan', 'lowpass', 260, 0.0) : null;
    if (fan) fan.gain.setTargetAtTime(0.08, this.ctx!.currentTime, 0.1);
    else if (this.loops.fan) this.loops.fan.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.1);
    const wind = state.wind ? this.loop('wind', 'bandpass', 900, 0.0) : null;
    if (wind) wind.gain.setTargetAtTime(Math.min(0.12, state.windForce / 3000), this.ctx!.currentTime, 0.1);
    else if (this.loops.wind) this.loops.wind.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.1);
  }

  stopMachine(): void {
    if (this.ctx) {
      const now = this.ctx.currentTime;
      for (const key of ['roll', 'fan', 'wind'] as const) {
        const g = this.loops[key];
        if (g) g.gain.setTargetAtTime(0, now, 0.05);
      }
    }
  }

  // ------------------------------------------------------------- one-shots

  /** Spring launch — a boing whose pitch rises with the pop (design doc §9). */
  boing(strength = 1): void {
    const f = 180 + strength * 120;
    this.tone(f, 0.18, { type: 'sine', to: f * 2.6, vol: 0.4 });
  }

  /** Success — a three-note chime. */
  chime(): void {
    [523, 659, 784].forEach((f, i) => this.tone(f, 0.24, { type: 'triangle', vol: 0.28, delay: i * 0.09 }));
  }

  /** Failure — a dry wood-block tock that says "try again", never "wrong" (design doc §9). */
  pop(): void {
    this.burst(0.1, { filter: 'bandpass', freq: 1800, vol: 0.28 });
    this.tone(190, 0.08, { type: 'sine', vol: 0.25 });
  }

  place(): void {
    this.tone(540, 0.06, { type: 'triangle', vol: 0.2 });
  }

  rotate(): void {
    this.tone(420, 0.05, { type: 'triangle', vol: 0.16 });
  }

  remove(): void {
    this.tone(300, 0.09, { type: 'sine', to: 180, vol: 0.2 });
  }

  bloom(): void {
    this.burst(0.5, { filter: 'highpass', freq: 1200, vol: 0.14 });
  }
}

export const audio = new AudioSystem();
