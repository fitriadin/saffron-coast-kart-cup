// Generated sound only — no audio files. A little WebAudio band plays an
// original sunny loop (bass, plucked arpeggio, hats), the kart engine
// tracks speed, and every race event has its own blip. Audio starts on
// the first user gesture, as browsers require; M mutes.

const NOTE = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// Original 8-bar loop in C major: I–vi–IV–V with a bouncing bass line.
const CHORDS = [
  [48, 52, 55, 60], [45, 48, 52, 57], [41, 45, 48, 53], [43, 47, 50, 55],
  [48, 52, 55, 60], [45, 48, 52, 57], [41, 45, 48, 53], [43, 47, 50, 59],
];
const ARP_PATTERN = [0, 1, 2, 3, 2, 1, 2, 3];
const BASS_PATTERN = [0, 0, 12, 0, 0, 0, 12, 7];

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = null;
    this.nextNoteAt = 0;
    this.step = 0;
    this.engine = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.32;
    this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.9;
    this.sfxGain.connect(this.master);
    this.startEngine();
    this.startMusic();
    return true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.85;
    return this.muted;
  }

  startEngine() {
    const ctx = this.ctx;
    const saw = ctx.createOscillator();
    saw.type = 'sawtooth';
    saw.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2.2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    saw.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    saw.start();
    sub.start();
    this.engine = { saw, sub, filter, gain };
  }

  // Called every frame with the player's speed fraction and race phase.
  updateEngine(speedPct, racing, drifting) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    const target = racing ? 0.05 + speedPct * 0.075 : 0;
    this.engine.gain.gain.setTargetAtTime(target, t, 0.09);
    const wobble = drifting ? Math.sin(t * 31) * 9 : 0;
    const freq = 52 + speedPct * 215 + wobble;
    this.engine.saw.frequency.setTargetAtTime(freq, t, 0.05);
    this.engine.sub.frequency.setTargetAtTime(freq / 2, t, 0.05);
    this.engine.filter.frequency.setTargetAtTime(360 + speedPct * 1900, t, 0.08);
  }

  startMusic() {
    this.nextNoteAt = this.ctx.currentTime + 0.08;
    this.step = 0;
    const tick = () => {
      if (!this.ctx) return;
      const stepSeconds = 60 / 138 / 2; // eighth notes at 138 bpm
      while (this.nextNoteAt < this.ctx.currentTime + 0.22) {
        this.scheduleStep(this.step, this.nextNoteAt);
        this.nextNoteAt += stepSeconds;
        this.step += 1;
      }
      this.musicTimer = setTimeout(tick, 90);
    };
    tick();
  }

  scheduleStep(step, at) {
    const bar = Math.floor(step / 8) % CHORDS.length;
    const chord = CHORDS[bar];
    const within = step % 8;
    // Plucked arpeggio an octave up.
    const arpNote = chord[ARP_PATTERN[within]] + 12;
    this.pluck(NOTE(arpNote), at, 0.16, 'triangle', 0.16);
    if (within % 2 === 0) {
      this.pluck(NOTE(chord[0] + BASS_PATTERN[within]), at, 0.24, 'sine', 0.34);
    }
    if (within % 2 === 1) this.hat(at, 0.035);
    if (within === 0) this.kick(at);
    if (within === 4) this.kick(at);
  }

  pluck(freq, at, seconds, type, volume) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(at);
    osc.stop(at + seconds + 0.02);
  }

  hat(at, volume) {
    const ctx = this.ctx;
    const buffer = this.noiseBuffer();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    source.start(at, Math.random() * 0.4);
    source.stop(at + 0.07);
  }

  kick(at) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, at);
    osc.frequency.exponentialRampToValueAtTime(44, at + 0.13);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(at);
    osc.stop(at + 0.18);
  }

  noiseBuffer() {
    if (this.cachedNoise) return this.cachedNoise;
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    this.cachedNoise = buffer;
    return buffer;
  }

  tone(freq, seconds, { type = 'sine', volume = 0.22, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + seconds);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(at);
    osc.stop(at + seconds + 0.02);
  }

  noise(seconds, { volume = 0.2, from = 400, to = 2400, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const at = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer();
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    source.start(at);
    source.stop(at + seconds + 0.02);
  }

  // Maps simulation events (world.js) to sounds.
  playEvent(event) {
    if (!this.ctx) return;
    switch (event.type) {
      case 'countBeep': this.tone(440, 0.22, { type: 'square', volume: 0.16 }); break;
      case 'go': this.tone(880, 0.55, { type: 'square', volume: 0.2 }); break;
      case 'pickup':
        this.tone(NOTE(76), 0.12, { type: 'triangle', volume: 0.24 });
        this.tone(NOTE(83), 0.18, { type: 'triangle', volume: 0.24, delay: 0.09 });
        break;
      case 'useItem':
        if (event.item === 'chili') this.noise(0.7, { volume: 0.3, from: 300, to: 3200 });
        else if (event.item === 'shield') this.tone(620, 0.4, { slideTo: 980, volume: 0.16 });
        else if (event.item === 'pearl') this.tone(520, 0.16, { slideTo: 240, volume: 0.18 });
        else this.tone(300, 0.5, { type: 'sawtooth', slideTo: 900, volume: 0.1 });
        break;
      case 'pad': this.noise(0.45, { volume: 0.22, from: 500, to: 2600 }); break;
      case 'driftBoost': this.noise(0.55, { volume: 0.24, from: 400, to: 2800 }); break;
      case 'bump': this.tone(90, 0.18, { type: 'sine', volume: 0.34, slideTo: 48 }); break;
      case 'spin': this.tone(700, 0.7, { type: 'triangle', slideTo: 140, volume: 0.2 }); break;
      case 'shieldBlock': this.tone(980, 0.3, { type: 'triangle', slideTo: 660, volume: 0.2 }); break;
      case 'lap':
        [72, 76, 79].forEach((note, i) => this.tone(NOTE(note), 0.22, { type: 'triangle', volume: 0.22, delay: i * 0.11 }));
        break;
      case 'finish':
        [72, 76, 79, 84, 79, 84].forEach((note, i) => this.tone(NOTE(note), 0.34, { type: 'triangle', volume: 0.26, delay: i * 0.14 }));
        break;
      case 'click': this.tone(660, 0.07, { type: 'triangle', volume: 0.14 }); break;
      default: break;
    }
  }
}
