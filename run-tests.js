/* Command-line test runner: node tests/run-tests.js
   Loads the engine files in the same order as index.html and runs the 20 cases in js/test-cases.js. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const files = [
  "js/engine/config.js", "js/engine/link-checker.js", "js/engine/message-detector.js",
  "js/engine/voice-detector.js", "js/engine/risk-scorer.js", "js/engine/demo-audio.js", "js/test-cases.js",
];
const ctx = {};
ctx.window = ctx;
vm.createContext(ctx);
for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
const { PG } = ctx;
const CASES = vm.runInContext("CASES", ctx);

let passed = 0;
for (const c of CASES) {
  // offline: only the built-in sample registry is used for domain age
  const url = PG.analyzeLinks(c.text, (reg) => PG.demoAge(reg));
  const text = PG.analyzeText(c.text);
  const sc = PG.score({ url, text });
  const ok = c.expect.includes(sc.label);
  if (ok) passed++;
  console.log(`${ok ? "PASS" : "FAIL"}  #${String(c.id).padStart(2)}  ${c.kind.padEnd(10)}  score ${String(sc.total).padStart(3)}  ${sc.label}`);
}

// voice: the two demo clips should land on opposite sides
const robot = PG.voiceResult(PG.voiceFeatures(PG.demoVoice("robot"), PG.CONFIG.sampleRate));
const human = PG.voiceResult(PG.voiceFeatures(PG.demoVoice("human"), PG.CONFIG.sampleRate));
console.log(`\nVoice demo clips: robot -> ${robot.label}, human -> ${human.label}`);

console.log(`\n${passed}/${CASES.length} cases passed`);
process.exit(passed === CASES.length ? 0 : 1);
