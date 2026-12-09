// Sintetitzador Web Audio tàctic retro-modern per a Operació Àguila de Ferro

class TacticalAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 1.0;
    this.noiseBuffer = null;
    this.spatialGain = 1.0;
    this.spatialMuffled = false;
  }

  setSpatialContext(gain = 1.0, muffled = false) {
    this.spatialGain = Math.max(0.12, Math.min(1.0, gain));
    this.spatialMuffled = Boolean(muffled);
  }

  resetSpatialContext() {
    this.spatialGain = 1.0;
    this.spatialMuffled = false;
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    this.muted = this.volume <= 0;
  }

  ensure() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
      this.noiseBuffer = this._buildNoise();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _buildNoise() {
    const len = this.ctx.sampleRate * 1.2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone(freq, dur, type = 'square', vol = 0.07, delay = 0, endFreq = null) {
    const ctx = this.ensure();
    if (!ctx || this.volume <= 0) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }
    gain.gain.setValueAtTime(Math.max(0.001, vol * this.volume * this.spatialGain), t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.01);
  }

  _noise(dur, freq = 900, vol = 0.12, delay = 0, filterType = 'lowpass') {
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuffer || this.volume <= 0) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = ctx.createBiquadFilter();
    flt.type = this.spatialMuffled ? 'lowpass' : filterType;
    flt.frequency.setValueAtTime(this.spatialMuffled ? Math.min(freq, 520) : freq, t0);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, vol * this.volume * this.spatialGain), t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(flt);
    flt.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.01);
  }

  playSilencedShot() {
    this._noise(0.055, 1800, 0.06, 0, 'bandpass');
    this._tone(320, 0.05, 'triangle', 0.05, 0, 110);
  }

  playSMGShot() {
    this._noise(0.08, 1400, 0.1);
    this._tone(240, 0.06, 'sawtooth', 0.055, 0, 90);
  }

  playShotgun() {
    this._noise(0.18, 850, 0.18);
    this._tone(140, 0.14, 'square', 0.085, 0, 48);
  }

  playHeavyRifle() {
    this._noise(0.12, 1650, 0.13);
    this._tone(420, 0.09, 'sawtooth', 0.075, 0, 85);
  }

  playSniper() {
    this._noise(0.22, 2100, 0.17);
    this._tone(580, 0.16, 'sawtooth', 0.1, 0, 65);
  }

  playFlame() {
    this._noise(0.14, 520, 0.09, 0, 'bandpass');
  }

  playRocket() {
    this._noise(0.26, 620, 0.16);
    this._tone(180, 0.22, 'sawtooth', 0.08, 0, 70);
  }

  playEnemyShot() {
    this._noise(0.07, 1100, 0.075);
    this._tone(190, 0.05, 'square', 0.04, 0, 95);
  }

  playDash() {
    this._noise(0.08, 600, 0.08);
    this._tone(210, 0.08, 'sine', 0.05, 0, 340);
  }

  playBackstab() {
    this._noise(0.09, 2400, 0.14, 0, 'highpass');
    this._tone(480, 0.09, 'triangle', 0.09, 0, 140);
  }

  playHackSuccess() {
    this._tone(520, 0.06, 'sine', 0.07, 0);
    this._tone(780, 0.08, 'sine', 0.08, 0.07);
    this._tone(1040, 0.11, 'triangle', 0.08, 0.14);
  }

  playLockpickTick() {
    this._tone(920, 0.03, 'square', 0.035, 0, 720);
  }

  playMissileLock() {
    this._tone(880, 0.07, 'sawtooth', 0.06, 0, 1100);
  }

  updateMusic(state, frame, enabled = true) {
    if (!enabled || this.muted || this.volume <= 0 || !this.ctx) return;
    // Pulso rítmico adaptativo cada 18 o 12 frames según tensión
    const step = state === 'ALARM' || state === 'BOSS' || state === 'EXTRACT' ? 14 : 28;
    if (frame % step !== 0) return;
    const beat = Math.floor(frame / step) % 8;
    if (state === 'HIDDEN') {
      const notes = [110, 0, 130.8, 0, 98, 0, 110, 0];
      const f = notes[beat];
      if (f > 0) this._tone(f, 0.18, 'sine', 0.018);
    } else if (state === 'SUSPICIOUS') {
      const notes = [130.8, 146.8, 0, 130.8, 164.8, 0, 146.8, 0];
      const f = notes[beat];
      if (f > 0) this._tone(f, 0.14, 'triangle', 0.025);
    } else {
      const bass = [110, 110, 146.8, 130.8, 110, 164.8, 146.8, 130.8];
      this._tone(bass[beat], 0.11, 'sawtooth', 0.028, 0, bass[beat] * 0.92);
      if (beat % 2 === 0) this._noise(0.03, 2800, 0.018, 0, 'highpass');
    }
  }

  playReload() {
    this._tone(520, 0.04, 'square', 0.04, 0);
    this._tone(780, 0.05, 'square', 0.05, 0.08);
  }

  playC4Plant() {
    this._tone(880, 0.05, 'sine', 0.06, 0);
    this._tone(1180, 0.05, 'sine', 0.06, 0.12);
  }

  playC4Beep() {
    this._tone(1320, 0.035, 'square', 0.04, 0);
  }

  playExplosion(big = false) {
    this._noise(big ? 0.55 : 0.34, big ? 480 : 680, big ? 0.24 : 0.17);
    this._tone(big ? 95 : 130, big ? 0.45 : 0.26, 'sawtooth', 0.11, 0, 28);
  }

  playEMP() {
    this._tone(960, 0.28, 'sawtooth', 0.09, 0, 140);
    this._tone(1420, 0.22, 'sine', 0.08, 0.04, 260);
    this._noise(0.2, 2600, 0.08, 0, 'highpass');
  }

  playSmoke() {
    this._noise(0.35, 950, 0.1, 0, 'bandpass');
  }

  playBark() {
    this._tone(340, 0.07, 'sawtooth', 0.07, 0, 180);
    this._tone(390, 0.08, 'sawtooth', 0.07, 0.09, 170);
  }

  playDoor() {
    this._tone(160, 0.22, 'triangle', 0.09, 0, 320);
    this._noise(0.18, 500, 0.08);
  }

  playPickup() {
    this._tone(660, 0.05, 'square', 0.05, 0);
    this._tone(990, 0.07, 'square', 0.05, 0.05);
  }

  playSuspicion() {
    this._tone(540, 0.07, 'triangle', 0.06, 0, 760);
  }

  playAlarmSiren() {
    this._tone(620, 0.22, 'sawtooth', 0.07, 0, 920);
    this._tone(920, 0.22, 'sawtooth', 0.07, 0.23, 580);
  }

  playLootOpen() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((f, i) => this._tone(f, 0.08, 'square', 0.065, i * 0.055));
  }

  playWallBreak() {
    this._noise(0.18, 720, 0.14);
    this._tone(120, 0.12, 'triangle', 0.07, 0, 55);
  }

  playMetalPing() {
    this._tone(1250, 0.045, 'square', 0.05, 0, 820);
  }

  playVictory() {
    const seq = [523, 659, 784, 1046, 784, 1046, 1318];
    seq.forEach((f, i) => this._tone(f, i === 6 ? 0.32 : 0.1, 'square', 0.08, i * 0.095));
  }

  playDefeat() {
    const seq = [392, 349, 311, 261];
    seq.forEach((f, i) => this._tone(f, i === 3 ? 0.38 : 0.16, 'sawtooth', 0.07, i * 0.17));
  }
}

export const sfx = new TacticalAudio();
