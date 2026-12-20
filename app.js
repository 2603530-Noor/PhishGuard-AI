/* PhishGuard interface: navigation, scan workflow, result rendering, history, audio input, test lab. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const COLORS = { Safe: "#16A34A", Suspicious: "#D97706", Dangerous: "#DC2626" };

  const state = { history: [], ageCache: {}, live: false };

  // ---------------- navigation ----------------
  const I = {
    home: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    scan: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    voice: '<path d="M2 12h2M6 8v8M10 5v14M14 8v8M18 10v4"/>',
    hist: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    test: '<path d="M9 3h6M10 3v6L4.5 18.5A2 2 0 0 0 6.3 21h11.4a2 2 0 0 0 1.8-2.5L14 9V3"/><path d="M7 15h10"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  };
  const NAV = [
    ["overview", "Overview", "home"], ["#", "Scanners"], ["fullscan", "Full scan", "scan"], ["link", "Website link checker", "link"],
    ["message", "Phishing message detector", "msg"], ["voice", "Fake voice detector", "voice"], ["#", "Results"],
    ["history", "Scan history", "hist"], ["tests", "Test lab", "test"], ["#", "Project"], ["about", "About", "info"],
  ];
  $("#nav").innerHTML = NAV.map(([id, t, ic]) => id === "#" ? `<div class="grp">${t}</div>` :
    `<button data-go="${id}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${I[ic]}</svg>${t}${id === "history" ? '<span class="count" id="histCount">0</span>' : ""}</button>`).join("");
  function go(id) {
    $$(".page").forEach((p) => p.classList.toggle("on", p.id === "p-" + id));
    $$("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.go === id));
    if (id === "history") renderHistory();
    if (id === "overview") renderOverviewStats();
    if (id === "voice") { const a = vcAudio.get(); drawWave($("#vcWave"), a && a.samples); if (!a) drawPitch($("#vcPitch"), null); }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) go(b.dataset.go); });
  $("#liveWhois").addEventListener("change", (e) => { state.live = e.target.checked; toast(state.live ? "Live lookup on: needs internet" : "Using built-in sample data"); });

  function toast(t) { const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); }

  // ---------------- domain age ----------------
  async function rdap(reg) {
    if (reg in state.ageCache) return state.ageCache[reg];
    let res = null;
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch("https://rdap.org/domain/" + encodeURIComponent(reg), { signal: ctl.signal });
      clearTimeout(timer);
      if (r.ok) {
        const j = await r.json();
        const ev = (j.events || []).find((e) => e.eventAction === "registration");
        if (ev) {
          const created = ev.eventDate.slice(0, 10);
          res = { days: Math.floor((Date.now() - new Date(ev.eventDate)) / 86400000), created, source: "Live registry lookup (RDAP)" };
        }
      }
    } catch (e) { res = null; }
    state.ageCache[reg] = res;
    return res;
  }
  async function agesFor(text, forceDemo = false) {
    const map = {};
    for (const l of PG.extractLinks(text)) {
      const reg = PG.parseHost(l.host).registered;
      if (reg in map) continue;
      map[reg] = PG.demoAge(reg) || (!forceDemo && state.live && !PG.parseHost(l.host).isIP ? await rdap(reg) : null);
    }
    return (reg) => map[reg] || null;
  }

  // ---------------- workflow strip ----------------
  const STEPS = [
    ["input", "Input", "message / voice"], ["url", "Link check", "up to 35"], ["text", "Message check", "up to 35"],
    ["voice", "Voice check", "up to 30"], ["score", "Risk scorer", "adds the points"], ["result", "Result", "label & advice"],
  ];
  function flow(el) {
    el.innerHTML = STEPS.map(([id, t, s], i) => `${i ? '<div class="farrow">➜</div>' : ""}<div class="fstep" data-s="${id}"><div class="n">${i + 1}</div><b>${t}</b><span>${s}</span><em></em></div>`).join("");
    return {
      reset() { $$(".fstep", el).forEach((s) => { s.className = "fstep"; $("em", s).textContent = ""; }); },
      set(id, cls, txt = "") { const s = $(`[data-s="${id}"]`, el); s.className = "fstep " + cls; $("em", s).textContent = txt; },
    };
  }
  const ov = flow($("#ovFlow"));
  (async function loop() {
    const ids = STEPS.map((s) => s[0]);
    for (;;) {
      for (let i = 0; i < ids.length; i++) {
        if (!$("#p-overview").classList.contains("on")) { await sleep(800); i--; continue; }
        ids.forEach((id, k) => ov.set(id, k < i ? "done" : k === i ? "active" : ""));
        await sleep(900);
      }
      ids.forEach((id) => ov.set(id, "done"));
      await sleep(1400);
    }
  })();

  // ---------------- result rendering ----------------
  function gaugeSVG(total, label) {
    const col = COLORS[label];
    const arc = (a0, a1, c, w = 16, cls = "") => {
      const p = (a) => [130 + 100 * Math.cos(Math.PI * (1 - a)), 130 - 100 * Math.sin(Math.PI * (1 - a))];
      const [x0, y0] = p(a0), [x1, y1] = p(a1);
      return `<path class="${cls}" d="M${x0} ${y0} A100 100 0 0 1 ${x1} ${y1}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
    };
    return `<svg viewBox="0 0 260 150">
      ${arc(0, 0.29, "#D7F0DF", 16)}${arc(0.30, 0.65, "#FBE6C4", 16)}${arc(0.66, 1, "#F8D3D3", 16)}
      <path class="gval" d="M30 130 A100 100 0 0 1 230 130" fill="none" stroke="${col}" stroke-width="16" stroke-linecap="round" stroke-dasharray="314.2" stroke-dashoffset="314.2" style="transition:stroke-dashoffset 1.2s cubic-bezier(.2,.8,.2,1)" data-v="${total}"/>
      <text x="22" y="148" font-size="11" fill="#5B6476">0</text><text x="226" y="148" font-size="11" fill="#5B6476">100</text>
    </svg>`;
  }
  function animateResult(el) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      $$(".gval", el).forEach((g) => (g.style.strokeDashoffset = 314.2 * (1 - g.dataset.v / 100)));
      $$(".brk .bar i", el).forEach((b) => (b.style.width = b.dataset.w + "%"));
      $$(".meter i", el).forEach((m) => (m.style.left = `calc(${m.dataset.v}% - 2px)`));
      $$(".count-up", el).forEach((n) => {
        const target = +n.dataset.v, t0 = performance.now();
        const step = (t) => { const k = Math.min(1, (t - t0) / 1100); n.textContent = Math.round(target * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
        requestAnimationFrame(step);
      });
    }));
  }

  function findingsHTML({ url, text, voice }) {
    const rows = [];
    const dot = { bad: "!", warn: "!", good: "✓", info: "i" };
    if (url && url.ran) url.links.forEach((l) => l.findings.forEach((f) => rows.push({ ...f, src: l.parsed.registered })));
    if (text && text.ran) {
      text.categories.forEach((c) => rows.push({ level: c.id === "urgency" ? "warn" : "bad", title: c.name, points: c.points, src: "message",
        detail: `${c.why} Found: ${c.matches.map((m) => "“" + m + "”").join(", ")}.` }));
      if (text.onlyUrgency) rows.push({ level: "info", title: "Urgency only", points: 0, src: "message", detail: "Only rushing words were found, so they are capped at 12 points. Real reminders often sound urgent too." });
      if (!text.categories.length) rows.push({ level: "good", title: "No pressure tactics found", points: 0, src: "message", detail: "No requests for codes, threats, prize bait or rushing words." });
    }
    if (voice && voice.ran) {
      rows.push({ level: voice.synthetic ? "bad" : "good", title: `Voice: ${voice.label} (${Math.round(voice.confidence * 100)}% confidence)`, points: voice.points, src: "voice",
        detail: voice.synthetic ? "Several sound clues match computer-generated speech." : "The sound clues look like a natural human voice." });
    }
    rows.sort((a, b) => b.points - a.points);
    if (!rows.length) return '<div class="muted">Nothing to report.</div>';
    return rows.map((f, i) => `<div class="find" style="animation-delay:${i * 60}ms"><div class="dot d-${f.level}">${dot[f.level]}</div>
      <div><div class="t">${esc(f.title)} <span class="muted small">· ${esc(f.src)}</span></div><div class="x">${esc(f.detail)}</div></div>
      <div class="p" style="color:${f.points ? (f.points >= 15 ? "#DC2626" : "#D97706") : "#16A34A"}">${f.points ? "+" + f.points : "0"}</div></div>`).join("");
  }

  function resultHTML(mods, title = "Result") {
    const sc = PG.score(mods);
    const W = PG.CONFIG.weights;
    const bar = (name, key, max, color) => {
      const ran = sc.ran[key];
      return `<div><div class="top"><b>${name}</b><span>${ran ? `${sc.parts[key]} / ${max}` : '<span class="muted">not used</span>'}</span></div>
        <div class="bar"><i style="background:${color}" data-w="${ran ? (sc.parts[key] / max) * 100 : 0}"></i></div></div>`;
    };
    const used = ["url", "text", "voice"].filter((k) => sc.ran[k]);
    const names = { url: "links", text: "message", voice: "voice" };
    const sum = used.map((k) => `${names[k]} ${sc.parts[k]}`).join(" + ");
    const recs = PG.recommendations(sc.label, mods);
    return {
      sc, html: `<div class="result">
      <div class="card res-top">
        <div class="gauge">${gaugeSVG(sc.total, sc.label)}<div class="num count-up" data-v="${sc.total}" style="color:${COLORS[sc.label]}">0</div><div class="of">risk score out of 100</div>
          <span class="badge b-${sc.label}">${sc.label}</span></div>
        <div>
          <h2>${esc(title)}</h2>
          <div class="brk">${bar("Website links", "url", W.url, "#4F46E5")}${bar("Message wording", "text", W.text, "#DC2626")}${bar("Voice", "voice", W.voice, "#0891B2")}</div>
          <div class="explain"><b>How the score was made:</b> ${sum || "nothing"} = <b>${sc.total}</b>${sc.total === 100 ? " (capped at 100)" : ""}, which falls in the <b style="color:${COLORS[sc.label]}">${sc.label}</b> band (${sc.label === "Safe" ? "0–29" : sc.label === "Suspicious" ? "30–65" : "66–100"}).${used.length === 1 ? ` Only one check was used here, so the highest possible score is ${W[used[0]]}. Use <b>Full scan</b> to combine all three checks.` : ""}</div>
        </div>
      </div>
      <div class="grid g2" style="margin-top:18px">
        <div class="card"><h2>Why? Warning signs found</h2>${findingsHTML(mods)}</div>
        <div class="card"><h2>What you should do</h2><ul class="recs">${recs.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
          <div class="small muted" style="margin-top:12px">PhishGuard is a helper, not a guarantee. A Safe score does not prove a message is genuine.</div></div>
      </div></div>`,
    };
  }

  function anatomyHTML(l) {
    const p = l.parsed, raw = l.item.raw;
    let scheme = "", rest = raw;
    const m = raw.match(/^(https?:\/\/)(.*)$/i);
    if (m) { scheme = m[1]; rest = m[2]; }
    let user = "";
    if (l.item.type === "email") { user = raw.slice(0, raw.indexOf("@") + 1); rest = raw.slice(raw.indexOf("@") + 1); }
    else if (rest.includes("@") && rest.indexOf("@") < (rest.indexOf("/") + 1 || 1e9)) { user = rest.slice(0, rest.indexOf("@") + 1); rest = rest.slice(rest.indexOf("@") + 1); }
    const hostLen = p.host.length;
    const path = rest.slice(hostLen);
    const seg = (cls, txt, lab) => txt ? `<div class="${cls}"><span>${esc(txt)}</span><small>${lab || "&nbsp;"}</small></div>` : "";
    if (p.isIP) return `<div class="anat">${seg("a-sch", scheme, "")}${seg("a-name", p.host, "IP address")}${seg("a-path", path, "path")}</div>`;
    return `<div class="anat">${seg("a-sch", scheme, "")}${seg("a-sch", user, l.item.type === "email" ? "email user" : "ignored")}${seg("a-sub", p.subdomain ? p.subdomain + "." : "", "subdomain")}${seg("a-name", p.name, "real website name")}${seg("a-suf", "." + p.suffix, "ending")}${seg("a-path", path, "path")}</div>`;
  }
  function linksDetailHTML(url) {
    if (!url.ran) return "";
    return `<div class="card" style="margin-top:18px"><h2>Every link, taken apart</h2>
      <div class="small muted">The highlighted blue part plus the ending is who really owns the website. The strongest link decides the module score (${url.points}/35).</div>
      ${url.links.map((l) => {
        const lv = l.points >= 20 ? ["#FDECEC", "#DC2626"] : l.points >= 8 ? ["#FEF4E2", "#D97706"] : ["#E8F7EE", "#16A34A"];
        return `<div class="linkcard"><div class="linkhead"><div class="small muted">${l.item.type === "email" ? "Email address" : "Link"}</div>
          <span class="mini" style="background:${lv[0]};color:${lv[1]}">${l.points} pts</span></div>${anatomyHTML(l)}
          ${l.findings.map((f) => `<div class="find"><div class="dot d-${f.level}">${{ bad: "!", warn: "!", good: "✓", info: "i" }[f.level]}</div><div><div class="t">${esc(f.title)}</div><div class="x">${esc(f.detail)}</div></div><div class="p">${f.points ? "+" + f.points : "0"}</div></div>`).join("")}</div>`;
      }).join("")}</div>`;
  }

  function highlightHTML(text, spans) {
    let out = "", i = 0;
    for (const s of spans) { out += esc(text.slice(i, s.start)) + `<mark class="${s.cat}">${esc(text.slice(s.start, s.end))}</mark>`; i = s.end; }
    return out + esc(text.slice(i));
  }
  function textDetailHTML(text, raw) {
    if (!text.ran) return "";
    return `<div class="card" style="margin-top:18px"><h2>The message, with warning phrases marked</h2><div class="hl">${highlightHTML(raw, text.spans)}</div>
      ${text.categories.map((c) => `<div class="catcard"><div class="bar4" style="background:${c.color}"></div><div style="flex:1"><div class="row" style="justify-content:space-between"><b>${esc(c.name)}</b><span class="mini" style="background:#F1F3F8">+${c.points}</span></div>
      <div class="small muted">${esc(c.why)}</div></div></div>`).join("")}</div>`;
  }
  function voiceDetailHTML(v) {
    if (!v || !v.ran) return "";
    return `<div class="card" style="margin-top:18px"><h2>Voice clues</h2>
      <div class="small muted">Each marker shows how much that clue points towards a generated voice (left = human-like, right = machine-like). The clues are combined into one probability.</div>
      ${v.feat.clues.map((c) => `<div class="clue"><div class="top"><b>${c.name} <span class="muted small">(weight ${Math.round(c.weight * 100)}%)</span></b><span class="muted">${esc(c.value)}</span></div>
        <div class="meter"><i data-v="${Math.round(c.syn * 100)}"></i></div><div class="meterlbl"><span>human-like</span><span>machine-like</span></div>
        <div class="small muted">${esc(c.hint)}</div></div>`).join("")}
      <div class="explain"><b>Combined:</b> ${Math.round(v.feat.probSynthetic * 100)}% chance of AI-generated speech → <b>${v.label}</b>. ${v.synthetic ? `Points = 30 × ${v.feat.probSynthetic.toFixed(2)} = ${v.points}.` : "A human result adds 0 points."}</div></div>`;
  }

  // ---------------- history ----------------
  function addHistory(type, input, mods) {
    const sc = PG.score(mods);
    const lite = { ...mods };
    if (lite.voice && lite.voice.ran) lite.voice = { ...lite.voice, feat: { clues: lite.voice.feat.clues, probSynthetic: lite.voice.feat.probSynthetic } };
    state.history.unshift({ id: state.history.length + 1, time: new Date(), type, input, total: sc.total, label: sc.label, mods: lite, raw: input });
    $("#histCount").textContent = state.history.length;
  }
  let histFilter = "All";
  function statsHTML(items) {
    return items.map(([n, l, c]) => `<div class="card stat"><b style="color:${c || "var(--ink)"}">${n}</b><span>${l}</span></div>`).join("");
  }
  function renderOverviewStats() {
    const h = state.history, c = (l) => h.filter((x) => x.label === l).length;
    $("#ovStats").innerHTML = [[h.length, "scans"], [c("Safe"), "safe", COLORS.Safe], [c("Suspicious"), "suspicious", COLORS.Suspicious], [c("Dangerous"), "dangerous", COLORS.Dangerous]]
      .map(([n, l, col]) => `<div class="stat"><b style="color:${col || "var(--ink)"}">${n}</b><span>${l}</span></div>`).join("");
  }
  function renderHistory() {
    const h = state.history, c = (l) => h.filter((x) => x.label === l).length;
    $("#hsStats").innerHTML = statsHTML([[h.length, "total scans"], [c("Safe"), "Safe", COLORS.Safe], [c("Suspicious"), "Suspicious", COLORS.Suspicious], [c("Dangerous"), "Dangerous", COLORS.Dangerous]]);
    $("#hsFilter").innerHTML = ["All", "Safe", "Suspicious", "Dangerous"].map((f) => `<button class="chip" data-f="${f}" style="${f === histFilter ? "border-color:var(--acc);color:var(--acc);font-weight:600" : ""}">${f}</button>`).join("");
    const rows = h.filter((x) => histFilter === "All" || x.label === histFilter);
    $("#hsTable").innerHTML = rows.length ? `<table><tr><th>Time</th><th>Scan type</th><th>Input</th><th>Score</th><th>Label</th></tr>
      ${rows.map((r) => `<tr class="click" data-id="${r.id}"><td class="muted">${r.time.toLocaleTimeString()}</td><td>${r.type}</td><td>${esc(r.input.length > 70 ? r.input.slice(0, 70) + "…" : r.input)}</td><td><b>${r.total}</b></td><td><span class="mini b-${r.label}">${r.label}</span></td></tr>`).join("")}</table>`
      : `<div class="empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">${I.hist}</svg><div>No scans yet. Run a scan and it will appear here.</div></div>`;
  }
  $("#hsFilter").addEventListener("click", (e) => { const b = e.target.closest("[data-f]"); if (b) { histFilter = b.dataset.f; renderHistory(); } });
  $("#hsTable").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-id]"); if (!tr) return;
    const r = state.history.find((x) => x.id == tr.dataset.id);
    const res = resultHTML(r.mods, `${r.type} · ${r.time.toLocaleTimeString()}`);
    const m = document.createElement("div");
    m.className = "modal";
    m.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><div class="lbl" style="margin:0">Saved scan</div><button class="btn ghost" data-close>Close</button></div>
      <div class="hl" style="margin-top:10px">${esc(r.input)}</div>${res.html}</div>`;
    m.addEventListener("click", (ev) => { if (ev.target === m || ev.target.closest("[data-close]")) m.remove(); });
    document.body.appendChild(m);
    animateResult(m);
  });
  $("#hsClear").addEventListener("click", () => { state.history = []; $("#histCount").textContent = 0; renderHistory(); toast("History cleared"); });
  $("#hsCsv").addEventListener("click", () => {
    if (!state.history.length) return toast("No scans to download yet");
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const csv = ["time,type,input,score,label", ...state.history.map((r) => [r.time.toISOString(), r.type, r.input, r.total, r.label].map(q).join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "phishguard-history.csv";
    a.click();
  });

  // ---------------- audio input component ----------------
  function wavBlob(x, sr) {
    const buf = new ArrayBuffer(44 + x.length * 2), v = new DataView(buf);
    const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, "RIFF"); v.setUint32(4, 36 + x.length * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, x.length * 2, true);
    for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
    return new Blob([buf], { type: "audio/wav" });
  }
  async function toMono16k(arrayBuf) {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    let decoded;
    try { decoded = await ac.decodeAudioData(arrayBuf.slice(0)); }
    catch (e) { throw new Error("This file could not be decoded. Try a WAV, MP3, M4A or OGG voice note."); }
    finally { ac.close && ac.close(); }
    const sr = PG.CONFIG.sampleRate;
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * sr)), sr);
    const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
    const out = await off.startRendering();
    return out.getChannelData(0);
  }

  function audioInput(host, onChange) {
    host.innerHTML = `
      <div class="drop"><input type="file" accept="audio/*" class="hide">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>
        <div><b>Drop a voice note here</b> or click to choose a file</div><div class="small muted">WAV, MP3, M4A or OGG · max ${PG.CONFIG.maxAudioMB} MB</div></div>
      <div class="row" style="margin-top:12px">
        <button class="btn ghost" data-rec><svg viewBox="0 0 24 24" fill="currentColor" class="rec"><circle cx="12" cy="12" r="6"/></svg><span>Record</span></button>
        <button class="btn ghost" data-demo="robot">Robotic demo voice</button>
        <button class="btn ghost" data-demo="human">Natural demo voice</button>
      </div>
      <div class="loaded hide" style="margin-top:14px"><div class="row" style="justify-content:space-between"><b class="fname"></b><button class="btn ghost" data-remove style="padding:6px 12px">Remove</button></div>
        <audio controls style="width:100%;margin-top:8px"></audio><div class="small muted finfo"></div></div>
      <label class="consent"><input type="checkbox"> <span>I have permission from the person speaking to analyse this recording.</span></label>
      <div class="err hide"></div>`;
    const drop = $(".drop", host), file = $("input[type=file]", host), errEl = $(".err", host);
    let cur = null, rec = null;
    const err = (m) => { errEl.textContent = m; errEl.classList.toggle("hide", !m); };
    const set = (samples, name, info, blob) => {
      cur = samples ? { samples, sr: PG.CONFIG.sampleRate, name } : null;
      $(".loaded", host).classList.toggle("hide", !cur);
      if (cur) { $(".fname", host).textContent = name; $(".finfo", host).textContent = info; $("audio", host).src = URL.createObjectURL(blob); }
      onChange && onChange(cur);
    };
    async function loadBlob(blob, name) {
      err("");
      if (blob.size > PG.CONFIG.maxAudioMB * 1048576) return err(`File too large (${(blob.size / 1048576).toFixed(1)} MB). The limit is ${PG.CONFIG.maxAudioMB} MB.`);
      try {
        const x = await toMono16k(await blob.arrayBuffer());
        set(x, name, `${(x.length / PG.CONFIG.sampleRate).toFixed(1)} s · converted to mono 16 kHz`, blob);
      } catch (e) { set(null); err(e.message); }
    }
    drop.addEventListener("click", () => file.click());
    file.addEventListener("change", () => file.files[0] && loadBlob(file.files[0], file.files[0].name));
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) loadBlob(f, f.name); });
    $$("[data-demo]", host).forEach((b) => b.addEventListener("click", () => {
      err("");
      const x = PG.demoVoice(b.dataset.demo);
      set(x, b.dataset.demo === "robot" ? "Robotic demo voice.wav" : "Natural demo voice.wav", "6.0 s · demo test signal made by the app (not a real recording)", wavBlob(x, PG.CONFIG.sampleRate));
      $(".consent input", host).checked = true;
    }));
    $("[data-remove]", host).addEventListener("click", () => { set(null); file.value = ""; });
    const recBtn = $("[data-rec]", host);
    recBtn.addEventListener("click", async () => {
      err("");
      if (rec) { rec.stop(); return; }
      if (!navigator.mediaDevices || !window.MediaRecorder) return err("Recording is not supported in this browser. Upload a file instead.");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const chunks = [];
        rec = new MediaRecorder(stream);
        rec.ondataavailable = (e) => chunks.push(e.data);
        rec.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          $("span", recBtn).textContent = "Record"; recBtn.classList.remove("recording"); rec = null;
          await loadBlob(new Blob(chunks, { type: chunks[0] ? chunks[0].type : "audio/webm" }), "My recording");
          $(".consent input", host).checked = true;
        };
        rec.start();
        $("span", recBtn).textContent = "Stop recording"; recBtn.classList.add("recording");
        setTimeout(() => rec && rec.state === "recording" && rec.stop(), 30000);
      } catch (e) { err("Microphone access was blocked. Allow the microphone or upload a file instead."); }
    });
    return {
      get: () => cur,
      consent: () => $(".consent input", host).checked,
      error: err,
      clear: () => { set(null); file.value = ""; $(".consent input", host).checked = false; err(""); },
    };
  }

  function analyseVoice(a) {
    const feat = PG.voiceFeatures(a.samples, a.sr);
    return PG.voiceResult(feat);
  }

  // ---------------- canvases ----------------
  function setupCanvas(c) {
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth || 500, h = +c.getAttribute("height");
    c.width = w * dpr; c.height = h * dpr; c.style.height = h + "px";
    const g = c.getContext("2d"); g.scale(dpr, dpr); return [g, w, h];
  }
  function drawWave(c, x) {
    const [g, w, h] = setupCanvas(c);
    g.fillStyle = "#0E1A36"; g.fillRect(0, 0, w, h);
    if (!x) { g.fillStyle = "#4C5D86"; g.font = "13px Segoe UI, sans-serif"; g.fillText("No audio loaded", 14, h / 2 + 4); return; }
    const step = Math.max(1, Math.floor(x.length / w));
    const grad = g.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, "#22D3EE"); grad.addColorStop(1, "#818CF8");
    g.fillStyle = grad;
    for (let i = 0; i < w; i++) {
      let mn = 1, mx = -1;
      for (let k = i * step; k < Math.min(x.length, (i + 1) * step); k++) { if (x[k] < mn) mn = x[k]; if (x[k] > mx) mx = x[k]; }
      g.fillRect(i, h / 2 - mx * h * 0.45, 1, Math.max(1, (mx - mn) * h * 0.45));
    }
  }
  function drawPitch(c, pitch) {
    const [g, w, h] = setupCanvas(c);
    g.fillStyle = "#0E1A36"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#1F2E55"; g.lineWidth = 1;
    g.fillStyle = "#6F80A6"; g.font = "11px Segoe UI, sans-serif";
    [100, 200, 300].forEach((f) => { const y = h - ((f - 60) / 300) * h; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.fillText(f + " Hz", 6, y - 3); });
    if (!pitch) return;
    g.strokeStyle = "#FBBF24"; g.lineWidth = 2.2; g.beginPath();
    let pen = false;
    pitch.forEach((p, i) => {
      const xx = (i / pitch.length) * w;
      if (p) { const y = h - ((p - 60) / 300) * h; pen ? g.lineTo(xx, y) : g.moveTo(xx, y); pen = true; } else pen = false;
    });
    g.stroke();
  }

  // ---------------- samples ----------------
  const pick = (ids) => CASES.filter((c) => ids.includes(c.id));
  function chips(el, list, onPick) {
    el.innerHTML = '<span class="small muted" style="align-self:center">Try:</span>' + list.map((s, i) => `<button class="chip ${s.kind === "Phishing" ? "bad" : "good"}" data-i="${i}">${esc(s.label)}</button>`).join("");
    el.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) onPick(list[b.dataset.i]); });
  }
  const label = (c, l) => ({ ...c, label: l });

  // ---------------- FULL SCAN ----------------
  const fsFlow = flow($("#fsFlow"));
  const fsAudio = audioInput($("#fsAudio"));
  chips($("#fsSamples"), [label(CASES[10], "Fake PayPal"), label(CASES[14], "JazzCash wallet"), label(CASES[12], "Bank OTP request"), label(CASES[1], "Real deadline"), label(CASES[5], "Real Google alert")], (s) => ($("#fsText").value = s.text));
  $("#fsClear").addEventListener("click", () => { $("#fsText").value = ""; fsAudio.clear(); $("#fsOut").innerHTML = ""; fsFlow.reset(); });
  $("#fsRun").addEventListener("click", async () => {
    const raw = $("#fsText").value.trim(), audio = fsAudio.get();
    fsAudio.error("");
    if (!raw && !audio) { toast("Paste a message or add a voice note first"); return; }
    if (audio && !fsAudio.consent()) { fsAudio.error("Please tick the permission box before analysing a voice recording."); return; }
    const btn = $("#fsRun"); btn.disabled = true; $("#fsOut").innerHTML = "";
    fsFlow.reset();
    fsFlow.set("input", "active"); await sleep(450); fsFlow.set("input", "done", raw ? `${raw.length} chars` : "voice only");
    let url = { ran: false, points: 0 }, text = { ran: false, points: 0 }, voice = null;
    fsFlow.set("url", "active", state.live ? "looking up…" : "");
    if (raw) { url = PG.analyzeLinks(raw, await agesFor(raw)); }
    await sleep(450);
    fsFlow.set("url", url.ran ? "done" : "skip", url.ran ? `+${url.points}` : "no links");
    fsFlow.set("text", "active"); await sleep(450);
    if (raw) text = PG.analyzeText(raw);
    fsFlow.set("text", text.ran ? "done" : "skip", text.ran ? `+${text.points}` : "no text");
    fsFlow.set("voice", "active"); await sleep(300);
    try { if (audio) voice = analyseVoice(audio); } catch (e) { fsAudio.error(e.message); }
    fsFlow.set("voice", voice ? "done" : "skip", voice ? `+${voice.points}` : "no audio");
    const mods = { url, text, voice };
    fsFlow.set("score", "active"); await sleep(450);
    const res = resultHTML(mods, "Full scan result");
    fsFlow.set("score", "done", `= ${res.sc.total}`);
    fsFlow.set("result", "done", res.sc.label);
    $("#fsOut").innerHTML = res.html + linksDetailHTML(url) + textDetailHTML(text, raw) + voiceDetailHTML(voice);
    animateResult($("#fsOut"));
    addHistory("Full scan", raw || (audio && audio.name) || "", mods);
    btn.disabled = false;
    $("#fsOut").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  // ---------------- LINK CHECKER ----------------
  const linkSamples = [
    { label: "paypa1.com", text: "http://paypa1.com/secure", kind: "Phishing" },
    { label: "Brand in subdomain", text: "https://jazzcash.com.pk.verify-user.top/login", kind: "Phishing" },
    { label: "Brand stuffing", text: "https://microsoft-365-login-verify.xyz", kind: "Phishing" },
    { label: "IP address", text: "http://192.168.10.5/fbr-pay", kind: "Phishing" },
    { label: "Fake sender email", text: "From: support@netf1ix-billing.com", kind: "Phishing" },
    { label: "Real Google", text: "https://myaccount.google.com/security", kind: "Legitimate" },
    { label: "Real Daraz", text: "https://www.daraz.pk/orders", kind: "Legitimate" },
  ];
  chips($("#lkSamples"), linkSamples, (s) => { $("#lkIn").value = s.text; runLink(); });
  $("#lkRun").addEventListener("click", runLink);
  $("#lkIn").addEventListener("keydown", (e) => e.key === "Enter" && runLink());
  async function runLink() {
    const raw = $("#lkIn").value.trim();
    if (!raw) return toast("Type or paste a link first");
    $("#lkOut").innerHTML = `<div class="card" style="margin-top:18px">${state.live ? "Checking links and looking up domain age…" : "Checking links…"}</div>`;
    const url = PG.analyzeLinks(raw, await agesFor(raw));
    if (!url.ran) { $("#lkOut").innerHTML = `<div class="err">No web address or email address was found. Try something like <b>example.com</b> or <b>https://…</b></div>`; return; }
    const res = resultHTML({ url }, "Link check result");
    $("#lkOut").innerHTML = linksDetailHTML(url) + res.html;
    animateResult($("#lkOut"));
    addHistory("Link check", raw, { url });
  }

  // ---------------- MESSAGE ----------------
  chips($("#msSamples"), [label(CASES[12], "Bank OTP scam"), label(CASES[17], "Boss gift cards"), label(CASES[11], "Free iPhone"), label(CASES[1], "Real deadline"), label(CASES[3], "Real OTP SMS")],
    (s) => { $("#msIn").value = s.text; live(); });
  let lt;
  const live = () => {
    const t = $("#msIn").value;
    const a = PG.analyzeText(t);
    $("#msLive").innerHTML = t.trim() ? highlightHTML(t, a.spans) + `<div class="small muted" style="margin-top:8px">Live points: <b>${a.points}</b> / 35</div>` : '<span class="muted">Highlighted phrases will appear here.</span>';
  };
  $("#msIn").addEventListener("input", () => { clearTimeout(lt); lt = setTimeout(live, 120); });
  $("#msRun").addEventListener("click", () => {
    const raw = $("#msIn").value.trim();
    if (!raw) return toast("Paste a message first");
    const text = PG.analyzeText(raw);
    const res = resultHTML({ text }, "Message check result");
    $("#msOut").innerHTML = res.html + textDetailHTML(text, raw);
    animateResult($("#msOut"));
    addHistory("Message check", raw, { text });
  });

  // ---------------- VOICE ----------------
  const vcAudio = audioInput($("#vcAudio"), (a) => { drawWave($("#vcWave"), a && a.samples); drawPitch($("#vcPitch"), null); $("#vcOut").innerHTML = ""; });
  const vbtn = document.createElement("div");
  vbtn.className = "row"; vbtn.style.marginTop = "14px";
  vbtn.innerHTML = '<button class="btn pri" id="vcRun">Analyse voice</button>';
  $("#vcAudio").appendChild(vbtn);
  $("#vcRun").addEventListener("click", async () => {
    const a = vcAudio.get();
    vcAudio.error("");
    if (!a) return vcAudio.error("Please upload, record or choose a demo voice first.");
    if (!vcAudio.consent()) return vcAudio.error("Please tick the permission box before analysing a voice recording.");
    $("#vcRun").disabled = true; $("#vcRun").textContent = "Analysing…";
    await sleep(60);
    try {
      const voice = analyseVoice(a);
      drawPitch($("#vcPitch"), voice.feat.pitch);
      const res = resultHTML({ voice }, "Voice check result");
      $("#vcOut").innerHTML = voiceDetailHTML(voice) + res.html;
      animateResult($("#vcOut"));
      addHistory("Voice check", a.name, { voice });
    } catch (e) { vcAudio.error(e.message); }
    $("#vcRun").disabled = false; $("#vcRun").textContent = "Analyse voice";
  });

  // ---------------- TEST LAB ----------------
  let tsResults = {};
  function renderTests() {
    const done = Object.values(tsResults), passN = done.filter((r) => r.pass).length;
    $("#tsStats").innerHTML = statsHTML([[done.length ? `${passN}/${CASES.length}` : "–", "passed", COLORS.Safe], [done.length ? done.length - passN : "–", "failed", COLORS.Dangerous], [10, "real messages"], [10, "scam messages"]]);
    $("#tsTable").innerHTML = `<table><tr><th>#</th><th>Type</th><th>Message</th><th>Expected</th><th>Score</th><th>Got</th><th>Result</th><th></th></tr>
      ${CASES.map((c) => { const r = tsResults[c.id];
        return `<tr id="tc${c.id}"><td>${c.id}</td><td><span class="mini" style="background:${c.kind === "Phishing" ? "#FDECEC;color:#DC2626" : "#E8F7EE;color:#16A34A"}">${c.kind}</span></td>
          <td class="small">${esc(c.text)}</td><td class="small">${c.expect.join(" or ")}</td><td><b>${r ? r.total : ""}</b></td><td>${r ? `<span class="mini b-${r.label}">${r.label}</span>` : ""}</td>
          <td>${r ? (r.pass ? '<span class="pass">PASS</span>' : '<span class="fail">FAIL</span>') : '<span class="muted">–</span>'}</td>
          <td><button class="chip" data-open="${c.id}">Open</button></td></tr>`; }).join("")}</table>`;
  }
  renderTests();
  $("#tsTable").addEventListener("click", (e) => {
    const b = e.target.closest("[data-open]"); if (!b) return;
    $("#fsText").value = CASES.find((c) => c.id == b.dataset.open).text; go("fullscan");
  });
  $("#tsRun").addEventListener("click", async () => {
    const btn = $("#tsRun"); btn.disabled = true; tsResults = {}; renderTests();
    for (const c of CASES) {
      const ageFor = await agesFor(c.text, true);
      const url = PG.analyzeLinks(c.text, ageFor), text = PG.analyzeText(c.text);
      const sc = PG.score({ url, text });
      tsResults[c.id] = { total: sc.total, label: sc.label, pass: c.expect.includes(sc.label) };
      renderTests();
      const row = $("#tc" + c.id); row.style.background = "#F3F4FF";
      await sleep(140);
    }
    const passN = Object.values(tsResults).filter((r) => r.pass).length;
    toast(`${passN} of ${CASES.length} tests passed`);
    btn.disabled = false;
  });

  // ---------------- start ----------------
  drawWave($("#vcWave"), null); drawPitch($("#vcPitch"), null);
  renderOverviewStats();
  go("overview");
})();
