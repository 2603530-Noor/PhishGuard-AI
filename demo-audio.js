/* Demo audio: synthetic test signals (not real speech) for the two demo voice buttons. */
(function (PG) {
  "use strict";

  function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function demoVoice(kind, sr = 16000) {
    const R = rng(kind === "robot" ? 7 : 42);
    const seconds = 6, x = new Float32Array(sr * seconds);
    const formants = [[730, 1090], [270, 2290], [530, 1840], [300, 870], [660, 1720]];
    let t = 0, syl = 0, phase = 0;
    const res = (f, bw) => { const r = Math.exp(-Math.PI * bw / sr); return { a1: 2 * r * Math.cos(2 * Math.PI * f / sr), a2: -r * r, y1: 0, y2: 0 }; };
    while (t < x.length) {
      const robot = kind === "robot";
      const len = Math.round(sr * (robot ? 0.2 : 0.12 + R() * 0.2));
      const [F1, F2] = formants[syl % formants.length];
      const r1 = res(F1, 90), r2 = res(F2, 110);
      const amp = robot ? 0.3 : 0.15 + R() * 0.25;
      const phrasePos = (syl % 5) / 5;
      const base = robot ? 115 : 185 * Math.pow(2, (3 - phrasePos * 7 + (R() - 0.5) * 3) / 12);
      for (let i = 0; i < len && t < x.length; i++, t++) {
        const f0 = robot ? base : base * (1 + 0.01 * Math.sin(i / 40) + (R() - 0.5) * 0.01);
        phase += f0 / sr; if (phase >= 1) phase -= 1;
        const src = phase < 0.1 ? 1 : -0.1;
        const env = robot ? Math.min(1, i / 160, (len - i) / 160) : Math.sin(Math.PI * i / len);
        let v = src;
        let y = v + r1.a1 * r1.y1 + r1.a2 * r1.y2; r1.y2 = r1.y1; r1.y1 = y;
        let z = y + r2.a1 * r2.y1 + r2.a2 * r2.y2; r2.y2 = r2.y1; r2.y1 = z;
        x[t] = amp * env * (y * 0.04 + z * 0.02);
      }
      syl++;
      const pause = robot ? 0.16 : (syl % 4 === 0 ? 0.15 + R() * 0.5 : 0.02 + R() * 0.06);
      t += Math.round(sr * pause);
    }
    let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
    for (let i = 0; i < x.length; i++) {
      x[i] = (x[i] / peak) * 0.7;
      if (kind !== "robot") x[i] += (R() - 0.5) * 0.02;
    }
    return x;
  }
  Object.assign(PG, { demoVoice });
})(window.PG = window.PG || {});
