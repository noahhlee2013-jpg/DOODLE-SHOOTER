// Frame-rate keeper. The look is one fat full-screen post pass, so the cost of a frame is mostly
// pixels: in Auto the render resolution floats between 50% and 100% of the screen to hold the
// display's own refresh rate (60, 120, 144, 240 Hz all work), and only drops when the GPU is the
// thing holding a frame back. The presets pin it instead.
export const QUALITY = {
  auto: { label: 'Auto', dpr: 1.5, min: 0.5, max: 1, detail: 1 },
  high: { label: 'High', dpr: 2, min: 1, max: 1, detail: 1 },
  balanced: { label: 'Balanced', dpr: 1.25, min: 0.85, max: 0.85, detail: 0.85 },
  performance: { label: 'Performance', dpr: 1, min: 0.65, max: 0.65, detail: 0.6 },
};

export class PerfGovernor {
  constructor(renderer, effects) {
    this.R = renderer; this.effects = effects;
    this.preset = QUALITY.auto; this.key = 'auto'; this.scale = 1;
    this.win = []; this.cpuWin = []; this.deltas = new Float32Array(120); this.di = 0; this.filled = 0;
    this.refreshMs = 16.7; this.cool = 1.5; this.goodT = 0; this.backoff = 2.5; this.probe = null;
    this.fps = 0; this.ms = 0; this.cpu = 0; this._acc = 0; this._n = 0; this._cpuAcc = 0; this._outT = 0;
    this.uncapped = false; this.displayMs = 16.7;
  }
  // the monitor's own frame interval, from requestAnimationFrame; with V-Sync off this is the target,
  // since the loop itself runs faster than the screen
  display(ms) { if (ms > 2 && ms < 60) this.displayMs += (ms - this.displayMs) * 0.05; }
  setPreset(key) {
    this.key = QUALITY[key] ? key : 'auto'; this.preset = QUALITY[this.key];
    this.R.setMaxPixelRatio(this.preset.dpr);
    this.scale = this.key === 'auto' ? Math.min(this.scale || 1, this.preset.max) : this.preset.max;
    this.R.setScale(this.scale); if (this.effects) this.effects.detail = this.preset.detail;
    this.cool = 1; this.probe = null; this.goodT = 0;
  }
  // dt: real seconds since the last frame; cpuMs: time our own step took (update + draw submission)
  frame(dt, cpuMs) {
    const ms = dt * 1000; if (!(ms > 0) || ms > 250) return;
    this.deltas[this.di] = ms; this.di = (this.di + 1) % this.deltas.length; this.filled = Math.min(this.filled + 1, this.deltas.length);
    this._acc += ms; this._cpuAcc += cpuMs; this._n++;
    // the display's own frame interval: the fast end of recent frames
    if ((this.di & 15) === 0 && this.filled >= 60) {
      const a = Array.from(this.deltas.subarray(0, this.filled)).sort((x, y) => x - y);
      this.refreshMs = this.uncapped ? this.displayMs : Math.max(3.9, Math.min(34, a[Math.floor(a.length * 0.1)]));
    }
    this._outT += dt;
    if (this._outT >= 0.5) {
      const avg = this._acc / this._n, cpu = this._cpuAcc / this._n;
      this.fps = 1000 / avg; this.ms = avg; this.cpu = cpu; this._acc = 0; this._cpuAcc = 0; this._n = 0; const span = this._outT; this._outT = 0;
      if (this.key === 'auto') this._adapt(avg, cpu, span);
    }
  }
  _adapt(avg, cpu, span) {
    this.cool -= span; const budget = this.refreshMs;
    const slow = avg > budget * 1.18, fine = avg < budget * 1.06;
    // when our own JS eats the frame, fewer pixels will not buy it back
    const gpuBound = avg - cpu > budget * 0.2 || cpu < avg * 0.65;
    if (this.probe) {
      // just stepped up: if that cost us frames, step straight back and wait longer before trying again
      this.probe.t -= span;
      if (slow) { this._set(this.probe.from); this.backoff = Math.min(30, this.backoff * 2); this.cool = this.backoff; this.probe = null; return; }
      if (this.probe.t <= 0) { this.probe = null; this.backoff = Math.max(2.5, this.backoff * 0.75); }
      return;
    }
    if (this.cool > 0) return;
    if (slow && gpuBound && this.scale > this.preset.min) { this._set(this.scale * (avg > budget * 1.6 ? 0.8 : 0.9)); this.cool = 0.75; this.goodT = 0; return; }
    if (fine) this.goodT += span; else this.goodT = 0;
    if (this.goodT >= 2.5 && this.scale < this.preset.max) { const from = this.scale; this._set(this.scale * 1.08); this.probe = { from, t: 1.5 }; this.goodT = 0; }
  }
  _set(s) {
    s = Math.max(this.preset.min, Math.min(this.preset.max, Math.round(s * 20) / 20));
    if (s === this.scale) return; this.scale = s; this.R.setScale(s);
  }
  get label() { return `${Math.round(this.fps)} fps · ${this.ms.toFixed(1)} ms · ${Math.round(this.scale * 100)}%`; }
}
