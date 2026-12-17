/* Tactile synthesized Web Audio SFX (no audio files). window.CDDAudio */
(function () {
  'use strict';
  let ctx = null, master = null, muted = false, noise = null;
  try { muted = localStorage.getItem('cdd-muted') === '1'; } catch (e) {}
  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 4;
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8;
      master.connect(comp); comp.connect(ctx.destination);
      const len = Math.floor(ctx.sampleRate * 0.6);
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  function tone(type, f, t, a, peak, dec) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); env(g, t, a, peak, dec); o.connect(g); g.connect(master); o.start(t); o.stop(t + a + dec + 0.05); return o; }
  function burst(t, { f = 2500, q = 1, type = 'bandpass', vol = 0.6, a = 0.002, dec = 0.05, sweepTo = 0 } = {}) {
    const src = ctx.createBufferSource(); src.buffer = noise;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (sweepTo) fl.frequency.exponentialRampToValueAtTime(sweepTo, t + a + dec);
    const g = ctx.createGain(); env(g, t, a, vol, dec);
    src.connect(fl); fl.connect(g); g.connect(master); src.start(t, Math.random() * 0.2); src.stop(t + a + dec + 0.05);
  }
  const now = () => ctx.currentTime + 0.005;
  const S = {
    unlock() { ensure(); },
    isMuted: () => muted,
    setMuted(m) { muted = !!m; try { localStorage.setItem('cdd-muted', muted ? '1' : '0'); } catch (e) {} if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.02); },
    // a quick riffle of card flicks while dealing
    deal() { if (muted || !ensure()) return; const t = now(); for (let i = 0; i < 18; i++) burst(t + i * 0.034 + Math.random() * 0.01, { f: 2800 + Math.random() * 1600, q: 1.4, vol: 0.32, dec: 0.03 }); },
    tick() { if (muted || !ensure()) return; const t = now(); burst(t, { f: 4200, q: 3, vol: 0.25, dec: 0.018 }); tone('sine', 1900, t, 0.001, 0.07, 0.03); },
    // snappy card slap on the felt
    slap(n) { if (muted || !ensure()) return; const t = now(); n = n || 1;
      for (let i = 0; i < Math.min(n, 5); i++) { const tt = t + i * 0.028; burst(tt, { f: 1700, q: 0.8, vol: 0.75, dec: 0.07 }); burst(tt, { type: 'lowpass', f: 600, vol: 0.5, dec: 0.06 }); }
      const b = tone('sine', 180, t, 0.002, 0.3, 0.09); b.frequency.exponentialRampToValueAtTime(90, t + 0.09); },
    // heavy slam + shimmer for bombs / straight flush / 2♠
    slam() { if (muted || !ensure()) return; const t = now();
      burst(t, { type: 'lowpass', f: 900, vol: 1, dec: 0.22 }); burst(t, { f: 1500, q: 0.7, vol: 0.8, dec: 0.12 });
      const b = tone('sine', 120, t, 0.003, 0.8, 0.35); b.frequency.exponentialRampToValueAtTime(45, t + 0.35);
      [1318.5, 1568, 1975.5, 2637].forEach((f, i) => { tone('sine', f, t + 0.08 + i * 0.05, 0.004, 0.12, 0.6); tone('triangle', f * 2.01, t + 0.08 + i * 0.05, 0.004, 0.03, 0.4); }); },
    pass() { if (muted || !ensure()) return; const t = now(); burst(t, { type: 'bandpass', f: 600, q: 0.7, vol: 0.28, a: 0.06, dec: 0.22, sweepTo: 2400 }); },
    clear() { if (muted || !ensure()) return; const t = now(); burst(t, { type: 'highpass', f: 1500, vol: 0.18, a: 0.03, dec: 0.25, sweepTo: 5000 }); tone('sine', 660, t + 0.05, 0.01, 0.06, 0.25); tone('sine', 990, t + 0.12, 0.01, 0.05, 0.3); },
    turn() { if (muted || !ensure()) return; const t = now(); tone('sine', 880, t, 0.005, 0.08, 0.18); tone('sine', 1320, t + 0.09, 0.005, 0.07, 0.25); },
    error() { if (muted || !ensure()) return; const t = now(); tone('square', 180, t, 0.004, 0.05, 0.12); },
    win() { if (muted || !ensure()) return; const t = now();
      const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5];
      notes.forEach((f, i) => { const tt = t + i * 0.11 + (i > 4 ? 0.08 : 0); tone('triangle', f, tt, 0.008, 0.2, i === notes.length - 1 ? 0.9 : 0.22); tone('sine', f * 2, tt, 0.008, 0.05, 0.2); });
      for (let i = 0; i < 10; i++) tone('sine', 2000 + Math.random() * 2500, t + 0.6 + i * 0.06, 0.004, 0.04, 0.3); },
    // Chaos Mode: sneaky shimmer / whisper chime for Secret Peek
    peek() { if (muted || !ensure()) return; const t = now();
      burst(t, { type: 'bandpass', f: 900, q: 0.6, vol: 0.16, a: 0.12, dec: 0.3, sweepTo: 3200 });
      [1568, 2093, 2637, 3136, 2637].forEach((f, i) => { const tt = t + 0.05 + i * 0.07; tone('sine', f, tt, 0.006, 0.09, 0.35); tone('triangle', f * 1.5, tt, 0.004, 0.02, 0.2); }); },
    // Chaos Mode: comical boing + whoosh-snap for Card Swap
    swap() { if (muted || !ensure()) return; const t = now();
      burst(t, { type: 'bandpass', f: 500, q: 0.8, vol: 0.3, a: 0.05, dec: 0.18, sweepTo: 3500 });
      const o = tone('sine', 180, t + 0.08, 0.01, 0.35, 0.5);
      o.frequency.exponentialRampToValueAtTime(620, t + 0.2); o.frequency.exponentialRampToValueAtTime(240, t + 0.33); o.frequency.exponentialRampToValueAtTime(520, t + 0.45); o.frequency.exponentialRampToValueAtTime(330, t + 0.58);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 14; lg.gain.value = 40; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t + 0.08); lfo.stop(t + 0.62);
      burst(t + 0.26, { f: 3000, q: 1.5, vol: 0.5, dec: 0.04 }); },
    chat() { if (muted || !ensure()) return; const t = now(); tone('sine', 1174.7, t, 0.004, 0.08, 0.12); tone('sine', 1568, t + 0.08, 0.004, 0.07, 0.18); },
    lose() { if (muted || !ensure()) return; const t = now(); [392, 349.2, 311.1].forEach((f, i) => tone('triangle', f, t + i * 0.16, 0.01, 0.13, 0.3)); }
  };
  window.CDDAudio = S;
})();
