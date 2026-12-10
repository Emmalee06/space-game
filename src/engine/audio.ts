export type Mood = 'space' | 'bridge' | 'tension' | 'mire' | 'council' | 'crisis' | 'future' | 'silence' | 'dark' | 'strategy';
export type Sfx = 'boom' | 'laser' | 'dock' | 'chord' | 'radio' | 'alarm' | 'glitch' | 'powerdown' | 'whoosh';

/**
 * Procedural audio: every sound is synthesised with WebAudio, so there are no
 * audio files to license or load. Moods are layered drones + sparse events
 * that crossfade; silence is a mood too.
 *
 * Future: swap individual moods for recorded/composed stems by keeping the
 * same Mood names.
 */

const NOTE = (n: number) => 440 * 2 ** ((n - 69) / 12); // MIDI → Hz

interface MoodDef {
  pad: number[]; // MIDI notes
  wave: OscillatorType;
  cutoff: number;
  gain: number;
  pulse?: number; // amplitude LFO Hz (tension)
  sub?: number; // low drone note
  sparkle?: { notes: number[]; every: number }; // plucks
  ambience?: 'frogs' | 'hum' | 'city' | 'heartbeat' | 'wind';
}

const MOODS: Record<Mood, MoodDef | null> = {
  space: { pad: [50, 57, 62, 65, 72], wave: 'triangle', cutoff: 900, gain: 0.05, sparkle: { notes: [74, 77, 81, 84, 86, 89], every: 2.2 } },
  bridge: { pad: [45, 52, 57, 60], wave: 'sawtooth', cutoff: 420, gain: 0.03, sub: 33, ambience: 'hum', sparkle: { notes: [81, 88], every: 4.5 } },
  tension: { pad: [52, 53, 59, 64], wave: 'sawtooth', cutoff: 600, gain: 0.035, pulse: 1.6, sub: 28 },
  mire: { pad: [53, 60, 64, 69, 72], wave: 'triangle', cutoff: 1200, gain: 0.045, ambience: 'frogs', sparkle: { notes: [72, 74, 77, 79, 81], every: 1.8 } },
  council: { pad: [46, 53, 58, 61, 65], wave: 'sawtooth', cutoff: 700, gain: 0.03, sub: 34, ambience: 'city' },
  crisis: { pad: [40, 41, 47, 52, 53], wave: 'sawtooth', cutoff: 900, gain: 0.04, pulse: 3.2, sub: 28, ambience: 'heartbeat' },
  future: { pad: [60, 67, 72, 74, 79], wave: 'triangle', cutoff: 1600, gain: 0.05, sparkle: { notes: [84, 86, 88, 91, 93, 96], every: 1.4 } },
  dark: { pad: [33, 40], wave: 'sine', cutoff: 200, gain: 0.05, ambience: 'wind' },
  strategy: { pad: [45, 52, 57, 59, 64], wave: 'triangle', cutoff: 800, gain: 0.04, sub: 33, sparkle: { notes: [76, 79, 83, 86], every: 3.2 } },
  silence: null,
};

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private verb!: ConvolverNode;
  private current: { gain: GainNode; stop: () => void } | null = null;
  private mood: Mood = 'silence';
  muted = false;

  constructor() {
    try { this.muted = localStorage.getItem('elysium.muted') === '1'; } catch { /* ignore */ }
  }

  /** Must be called from a user gesture (browser autoplay rules). */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(3.2);
    const wet = ctx.createGain(); wet.gain.value = 0.5;
    this.verb.connect(wet).connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 1;
    this.musicBus.connect(this.master); this.musicBus.connect(this.verb);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 0.8;
    this.sfxBus.connect(this.master);
    const sfxVerb = ctx.createGain(); sfxVerb.gain.value = 0.25;
    this.sfxBus.connect(sfxVerb).connect(this.verb);
    const m = this.mood; this.mood = 'silence'; this.setMood(m);
  }

  setMuted(m: boolean) {
    this.muted = m;
    try { localStorage.setItem('elysium.muted', m ? '1' : '0'); } catch { /* ignore */ }
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.1);
  }

  private impulse(sec: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
    }
    return buf;
  }

  private noiseBuf(sec = 1) {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // ---- Music ---------------------------------------------------------------

  setMood(mood: Mood, fade = 2.5) {
    if (mood === this.mood) return;
    this.mood = mood;
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime;
    if (this.current) {
      const old = this.current;
      old.gain.gain.cancelScheduledValues(now);
      old.gain.gain.setTargetAtTime(0, now, fade / 4);
      setTimeout(() => old.stop(), fade * 1500);
      this.current = null;
    }
    const def = MOODS[mood];
    if (!def) return;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.gain.setTargetAtTime(1, now, fade / 3);
    out.connect(this.musicBus);
    const nodes: AudioScheduledSourceNode[] = [];
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = def.cutoff; filter.Q.value = 0.7;
    const padGain = ctx.createGain(); padGain.gain.value = def.gain;
    filter.connect(padGain).connect(out);
    // Slow filter movement keeps drones alive
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = def.cutoff * 0.35;
    lfo.connect(lfoAmt).connect(filter.frequency); lfo.start(); nodes.push(lfo);
    if (def.pulse) {
      const pl = ctx.createOscillator(); pl.type = 'square'; pl.frequency.value = def.pulse;
      const pa = ctx.createGain(); pa.gain.value = def.gain * 0.6;
      pl.connect(pa).connect(padGain.gain); pl.start(); nodes.push(pl);
    }
    for (const n of def.pad) for (const det of [-6, 6]) {
      const o = ctx.createOscillator(); o.type = def.wave; o.frequency.value = NOTE(n); o.detune.value = det + Math.random() * 4;
      o.connect(filter); o.start(); nodes.push(o);
    }
    if (def.sub) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = NOTE(def.sub);
      const g = ctx.createGain(); g.gain.value = 0.09; o.connect(g).connect(out); o.start(); nodes.push(o);
    }
    const timers: number[] = [];
    if (def.sparkle) {
      const sp = def.sparkle;
      timers.push(window.setInterval(() => { if (Math.random() < 0.7) this.pluck(NOTE(sp.notes[Math.floor(Math.random() * sp.notes.length)]), out); }, sp.every * 1000));
    }
    if (def.ambience === 'frogs') timers.push(window.setInterval(() => { if (Math.random() < 0.55) this.croak(out); if (Math.random() < 0.4) this.drip(out); }, 900));
    if (def.ambience === 'heartbeat') timers.push(window.setInterval(() => this.thump(out), 900));
    if (def.ambience === 'hum' || def.ambience === 'city' || def.ambience === 'wind') {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf(2); src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass';
      f.frequency.value = def.ambience === 'hum' ? 120 : def.ambience === 'city' ? 400 : 300; f.Q.value = def.ambience === 'wind' ? 0.6 : 2;
      const g = ctx.createGain(); g.gain.value = def.ambience === 'wind' ? 0.05 : 0.03;
      src.connect(f).connect(g).connect(out); src.start(); nodes.push(src);
      if (def.ambience === 'city') timers.push(window.setInterval(() => { if (Math.random() < 0.3) this.tone(NOTE(76 + Math.floor(Math.random() * 3) * 5), 0.3, 'sine', 0.015, out); }, 1700));
    }
    this.current = { gain: out, stop: () => { nodes.forEach((n) => { try { n.stop(); } catch { /* */ } }); timers.forEach(clearInterval); out.disconnect(); } };
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, dest: AudioNode, slide?: number, attack = 0.005) {
    const ctx = this.ctx!, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  private noise(dur: number, freq: number, q: number, vol: number, dest: AudioNode, type: BiquadFilterType = 'bandpass', slideTo?: number) {
    const ctx = this.ctx!, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf(dur + 0.1);
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest); src.start(t); src.stop(t + dur + 0.1);
  }

  private pluck(f: number, dest: AudioNode) { this.tone(f, 1.6, 'triangle', 0.03, dest); this.tone(f * 2, 0.6, 'sine', 0.01, dest); }
  private croak(dest: AudioNode) {
    const base = 90 + Math.random() * 60;
    for (let i = 0; i < 3; i++) setTimeout(() => this.tone(base, 0.07, 'square', 0.012, dest, base * 0.7), i * 80);
  }
  private drip(dest: AudioNode) { this.tone(900 + Math.random() * 600, 0.15, 'sine', 0.02, dest, 300); }
  private thump(dest: AudioNode) { this.tone(70, 0.25, 'sine', 0.2, dest, 40); setTimeout(() => this.tone(60, 0.2, 'sine', 0.12, dest, 35), 180); }

  // ---- SFX -----------------------------------------------------------------

  sfx(name: Sfx | 'blip' | 'select' | 'confirm' | 'tick' | 'riser' | 'reveal' | 'coin', pitch = 1) {
    if (!this.ctx) return;
    const d = this.sfxBus;
    switch (name) {
      case 'blip': this.tone(520 * pitch, 0.04, 'square', 0.012, d); break;
      case 'select': this.tone(660, 0.05, 'square', 0.02, d); break;
      case 'confirm': this.tone(523, 0.1, 'square', 0.025, d); setTimeout(() => this.tone(784, 0.18, 'square', 0.025, d), 80); break;
      case 'tick': this.tone(1200, 0.03, 'square', 0.02, d); break;
      case 'coin': this.tone(NOTE(88), 0.09, 'square', 0.02, d); setTimeout(() => this.tone(NOTE(95), 0.35, 'square', 0.02, d), 70); break;
      case 'reveal': [0, 4, 7, 12].forEach((n, i) => setTimeout(() => this.tone(NOTE(72 + n), 1.2, 'triangle', 0.03, d), i * 140)); break;
      case 'boom': this.noise(2.5, 600, 0.5, 0.6, d, 'lowpass', 60); this.tone(80, 1.6, 'sine', 0.5, d, 30); break;
      case 'laser': this.tone(1800, 0.35, 'sawtooth', 0.04, d, 120); break;
      case 'dock': [0, 5, 9].forEach((n, i) => setTimeout(() => this.tone(NOTE(76 + n), 0.5, 'sine', 0.04, d), i * 160)); break;
      case 'chord': [53, 57, 60, 64, 67].forEach((n) => this.tone(NOTE(n), 3.5, 'triangle', 0.025, d, undefined, 0.8)); break;
      case 'radio': this.noise(0.35, 2000, 1.5, 0.08, d); this.tone(1400, 0.06, 'square', 0.015, d); break;
      case 'alarm': for (let i = 0; i < 4; i++) setTimeout(() => { this.tone(880, 0.18, 'square', 0.03, d); setTimeout(() => this.tone(660, 0.18, 'square', 0.03, d), 200); }, i * 450); break;
      case 'glitch': for (let i = 0; i < 6; i++) setTimeout(() => this.tone(200 + Math.random() * 2000, 0.03, 'square', 0.025, d), i * 35); break;
      case 'powerdown': this.tone(440, 1.8, 'sawtooth', 0.05, d, 30); this.noise(1.2, 300, 1, 0.08, d, 'lowpass', 40); break;
      case 'whoosh': this.noise(1.2, 400, 1, 0.12, d, 'bandpass', 2400); break;
      case 'riser': this.noise(6, 200, 2, 0.12, d, 'bandpass', 6000); this.tone(110, 6, 'sawtooth', 0.03, d, 880, 3); break;
    }
  }
}

export const audio = new AudioEngine();
