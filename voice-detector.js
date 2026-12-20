/* Module 3: fake voice check using acoustic clues (worth up to 30 points). */
(function (PG) {
  "use strict";
  const CONFIG = PG.CONFIG;

  function voiceFeatures(x, sr) {
    // x: Float32Array mono at sr (16 kHz). Analyse up to 30 s.
    const N = Math.min(x.length, sr * 30);
    const frame = Math.round(sr * 0.04), hop = Math.round(sr * 0.02);
    const rms = [];
    for (let i = 0; i + frame <= N; i += hop) {
      let s = 0;
      for (let k = 0; k < frame; k++) s += x[i + k] * x[i + k];
      rms.push(Math.sqrt(s / frame));
    }
    if (rms.length < 25) throw new Error("The clip is too short. Please use at least 1 second of speech.");
    const db = rms.map((r) => 20 * Math.log10(r + 1e-9));
    const sortedDb = [...db].sort((a, b) => a - b);
    const noiseFloor = Math.max(-100, sortedDb[Math.floor(sortedDb.length * 0.1)]);
    const peak = Math.max(...rms);
    if (peak < 0.003) throw new Error("The clip is almost silent. Please use a clearer recording.");
    const thresh = Math.max(peak * 0.08, Math.pow(10, noiseFloor / 20) * 3);
    const voiced = rms.map((r) => r > thresh);

    // pitch by autocorrelation on 8 kHz copy
    const ds = 2, sr2 = sr / ds;
    const y = new Float32Array(Math.floor(N / ds));
    for (let i = 0; i < y.length; i++) y[i] = (x[i * ds] + x[i * ds + 1]) / 2;
    const f2 = Math.round(frame / ds), h2 = Math.round(hop / ds);
    const minLag = Math.floor(sr2 / 400), maxLag = Math.ceil(sr2 / 70);
    const pitch = [];
    for (let fi = 0, i = 0; i + f2 + maxLag <= y.length && fi < voiced.length; fi++, i += h2) {
      if (!voiced[fi]) { pitch.push(null); continue; }
      let e0 = 0;
      for (let k = 0; k < f2; k++) e0 += y[i + k] * y[i + k];
      let best = 0, bestLag = 0; const rs = [];
      for (let lag = minLag; lag <= maxLag; lag++) {
        let s = 0, e1 = 0;
        for (let k = 0; k < f2; k++) { s += y[i + k] * y[i + k + lag]; e1 += y[i + k + lag] * y[i + k + lag]; }
        const r = s / Math.sqrt(e0 * e1 + 1e-12);
        rs[lag] = r;
        if (r > best) { best = r; bestLag = lag; }
      }
      for (let lag = minLag + 1; lag < bestLag; lag++) {
        if (rs[lag] >= 0.9 * best && rs[lag] >= rs[lag - 1] && rs[lag] >= rs[lag + 1]) { bestLag = lag; break; }
      }
      pitch.push(best > 0.5 ? sr2 / bestLag : null);
    }
    // 3-point median smoothing to remove single-frame jumps
    for (let i = 1; i < pitch.length - 1; i++) {
      if (pitch[i - 1] && pitch[i] && pitch[i + 1]) {
        const s = [pitch[i - 1], pitch[i], pitch[i + 1]].sort((a, b) => a - b);
        pitch[i] = s[1];
      }
    }
    const f0 = pitch.filter((v) => v);
    const semis = f0.map((v) => 12 * Math.log2(v / 100));
    const pitchStd = semis.length > 5 ? std(semis) : 0;

    const vr = rms.filter((_, i) => voiced[i]);
    const energyCV = vr.length > 5 ? std(vr) / mean(vr) : 0;

    // pauses: runs of unvoiced frames >= 100 ms between speech
    const pauses = [];
    let run = 0, started = false;
    voiced.forEach((v) => {
      if (v) { if (started && run * 0.02 >= 0.1) pauses.push(run * 0.02); run = 0; started = true; } else run++;
    });
    const pauseCV = pauses.length >= 2 ? std(pauses) / mean(pauses) : null;

    const clamp = (v) => Math.max(0, Math.min(1, v));
    const clues = [
      { id: "pitch", name: "Pitch movement", value: `${pitchStd.toFixed(1)} semitones`, syn: clamp((2.5 - pitchStd) / 2.0), weight: 0.35,
        hint: "Human voices rise and fall a lot. A flat, steady pitch sounds machine-made." },
      { id: "noise", name: "Background noise", value: `${noiseFloor.toFixed(0)} dB`, syn: clamp((-45 - noiseFloor) / 25), weight: 0.25,
        hint: "Real phone recordings carry room or line noise. Perfect digital silence is a clue for generated audio." },
      { id: "energy", name: "Loudness changes", value: `${(energyCV * 100).toFixed(0)}% variation`, syn: clamp((0.6 - energyCV) / 0.4), weight: 0.2,
        hint: "People speak louder and softer naturally. Very even loudness is unusual." },
      { id: "pause", name: "Pause rhythm", value: pauseCV == null ? "not enough pauses" : `${(pauseCV * 100).toFixed(0)}% variation`,
        syn: pauseCV == null ? 0.5 : clamp((0.5 - pauseCV) / 0.4), weight: 0.2,
        hint: "Humans pause irregularly. Pauses of exactly the same length suggest generated speech." },
    ];
    const p = 0.05 + 0.9 * clues.reduce((s, c) => s + c.syn * c.weight, 0); // never claim 0% or 100%
    return { clues, probSynthetic: p, pitch, rms, voicedRatio: vr.length / rms.length, duration: N / sr };
  }

  function voiceResult(feat) {
    const synthetic = feat.probSynthetic >= 0.5;
    const conf = synthetic ? feat.probSynthetic : 1 - feat.probSynthetic;
    const points = synthetic ? Math.round(CONFIG.weights.voice * feat.probSynthetic) : 0;
    return { ran: true, synthetic, label: synthetic ? "Likely AI-generated" : "Likely human", confidence: conf, points, feat };
  }

// ---------- helpers ----------
  function mean(a) { return a.reduce((s, v) => s + v, 0) / a.length; }
  function std(a) { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); }
  Object.assign(PG, { voiceFeatures, voiceResult });
})(window.PG = window.PG || {});
