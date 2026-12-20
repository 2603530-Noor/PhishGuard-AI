/* Shared settings for the PhishGuard engine. Loaded first; every other engine file adds to window.PG. */
window.PG = window.PG || {};
PG.CONFIG = {
  weights: { url: 35, text: 35, voice: 30 },
  safeMax: 29,        // 0–29 Safe
  suspiciousMax: 65,  // 30–65 Suspicious, 66–100 Dangerous
  veryNewDays: 30,
  newDays: 180,
  maxAudioMB: 25,
  sampleRate: 16000,
};
