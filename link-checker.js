/* Module 1: website link and domain checker (worth up to 35 points). */
(function (PG) {
  "use strict";
  const CONFIG = PG.CONFIG;

  const TLDS = "com|net|org|edu|gov|pk|uk|co|io|info|biz|xyz|top|online|site|club|app|dev|me|tk|ml|ga|cf|gq|ru|cn|in|us|ly|link|live|shop|store|click|support|win|bid|ws|cc|tv|ai|au|ca|de|fr|ae|sa";
  const MULTI_SUFFIX = ["com.pk", "edu.pk", "gov.pk", "org.pk", "net.pk", "co.uk", "org.uk", "ac.uk", "gov.uk", "co.in", "com.au"];
  const SUSPICIOUS_TLDS = ["xyz", "top", "tk", "ml", "ga", "cf", "gq", "click", "info", "online", "site", "win", "bid", "support", "live", "shop"];
  const SHORTENERS = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "cutt.ly", "rb.gy", "ow.ly", "shorturl.at"];
  const BRANDS = {
    paypal: ["paypal.com"], google: ["google.com", "youtube.com", "gmail.com"], microsoft: ["microsoft.com", "live.com", "outlook.com", "office.com"],
    apple: ["apple.com", "icloud.com"], amazon: ["amazon.com"], facebook: ["facebook.com"], instagram: ["instagram.com"],
    netflix: ["netflix.com"], whatsapp: ["whatsapp.com"], linkedin: ["linkedin.com"], daraz: ["daraz.pk"],
    jazzcash: ["jazzcash.com.pk"], easypaisa: ["easypaisa.com.pk"], hbl: ["hbl.com"], meezan: ["meezanbank.com"],
    fbr: ["fbr.gov.pk"], nadra: ["nadra.gov.pk"],
  };
  const NAMES = { paypal: "PayPal", whatsapp: "WhatsApp", linkedin: "LinkedIn", jazzcash: "JazzCash", hbl: "HBL", meezan: "Meezan Bank", fbr: "FBR", nadra: "NADRA" };
  const OFFICIAL = {};
  Object.entries(BRANDS).forEach(([b, ds]) => ds.forEach((d) => (OFFICIAL[d] = b)));

  // Built-in registration data so the demo works offline. Real dates for well-known sites;
  // the scam-looking domains are invented sample domains with sample ages.
  const DEMO_REGISTRY = {
    "google.com": { created: "1997-09-15" }, "paypal.com": { created: "1999-07-15" }, "microsoft.com": { created: "1991-05-02" },
    "amazon.com": { created: "1994-11-01" }, "facebook.com": { created: "1997-03-29" }, "netflix.com": { created: "1997-11-11" },
    "paypa1.com": { days: 4 }, "microsoft-365-login-verify.xyz": { days: 9 }, "verify-user.top": { days: 3 },
    "netf1ix-billing.com": { days: 6 }, "amaz0n-delivery.info": { days: 11 }, "free-virus-cleaner.click": { days: 2 },
    "secure-hbl-update.com": { days: 15 }, "daraz-lucky-draw.online": { days: 21 }, "g00gle-security.com": { days: 120 },
  };

  function demoAge(registered, today = new Date()) {
    const r = DEMO_REGISTRY[registered];
    if (!r) return null;
    if (r.days != null) return { days: r.days, source: "Built-in sample data" };
    const days = Math.floor((today - new Date(r.created)) / 86400000);
    return { days, created: r.created, source: "Built-in sample data" };
  }

  function parseHost(host) {
    host = host.toLowerCase().replace(/\.$/, "");
    const isIP = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
    if (isIP) return { host, isIP, subdomain: "", name: host, suffix: "", registered: host };
    const parts = host.split(".");
    let suffixLen = 1;
    for (const s of MULTI_SUFFIX) if (host === s || host.endsWith("." + s)) suffixLen = 2;
    const suffix = parts.slice(-suffixLen).join(".");
    const name = parts[parts.length - suffixLen - 1] || "";
    const subdomain = parts.slice(0, Math.max(0, parts.length - suffixLen - 1)).join(".");
    return { host, isIP, subdomain, name, suffix, registered: name ? name + "." + suffix : suffix };
  }

  function extractLinks(text) {
    const out = [];
    const seen = new Set();
    const re = new RegExp(String.raw`(https?:\/\/[^\s<>"')]+)|(\b[\w.+-]+@((?:[a-z0-9-]+\.)+(?:${TLDS})))\b|(\b(?:www\.)?(?:[a-z0-9-]+\.)+(?:${TLDS})\b(?:\/[^\s<>"')]*)?)`, "gi");
    let m;
    while ((m = re.exec(text))) {
      let raw, host, type, scheme = "";
      if (m[1]) {
        raw = m[1].replace(/[.,!?;:]+$/, "");
        const hm = raw.match(/^(https?):\/\/(?:[^@\/\s]*@)?([^\/:?#\s]+)/i);
        if (!hm) continue;
        scheme = hm[1].toLowerCase(); host = hm[2]; type = "link";
      } else if (m[2]) {
        raw = m[2]; host = m[3]; type = "email";
      } else {
        raw = m[4].replace(/[.,!?;:]+$/, "");
        host = raw.split("/")[0]; type = "link";
      }
      const key = type + ":" + raw.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ raw, host: host.toLowerCase(), type, scheme, hasAt: type === "link" && /^https?:\/\/[^\/\s]*@/i.test(raw) });
    }
    return out;
  }

  const SUBS = [["0", "o"], ["1", "l"], ["3", "e"], ["4", "a"], ["5", "s"], ["7", "t"], ["8", "b"], ["rn", "m"], ["vv", "w"]];
  function normalise(label, oneAs = "l") {
    let s = label;
    for (const [a, b] of SUBS) s = s.split(a).join(a === "1" ? oneAs : b);
    return s;
  }
  function editDistance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }

  // returns {points, findings, parsed}
  function analyzeLink(item, age) {
    const p = parseHost(item.host);
    const f = [];
    const add = (points, level, title, detail) => f.push({ points, level, title, detail });
    const official = OFFICIAL[p.registered];

    if (official) {
      add(0, "good", `Official ${cap(official)} domain`, `${p.registered} is on the known list of real ${cap(official)} websites.`);
    } else if (!p.isIP) {
      // lookalike spelling: swap look-alike characters back (0->o, 1->l/i, rn->m ...) and compare with brands
      const label = p.name;
      let hit = null;
      for (const oneAs of ["l", "i"]) {
        const n = normalise(label, oneAs);
        for (const brand of Object.keys(BRANDS)) {
          if (n !== label && !label.includes(brand) && (n === brand || n.split("-").includes(brand) || (brand.length >= 6 && n.includes(brand)))) { hit = brand; break; }
          if (brand.length >= 5 && label.length >= 5 && editDistance(label, brand) === 1) { hit = brand; break; }
        }
        if (hit) break;
      }
      const tokenHas = (str, b) => str.split(/[.-]/).includes(b) || (b.length >= 6 && str.includes(b));
      if (hit) {
        add(25, "bad", "Lookalike spelling", `"${p.registered}" imitates ${cap(hit)} by changing letters (for example 0 for o or 1 for l). Real site: ${BRANDS[hit][0]}.`);
      } else {
        const inName = Object.keys(BRANDS).find((b) => label !== b && tokenHas(label, b));
        const inSub = Object.keys(BRANDS).find((b) => tokenHas(p.subdomain, b));
        if (inName) add(20, "bad", "Brand name inside an unofficial domain", `"${p.registered}" contains "${inName}" but is not an official ${cap(inName)} website (${BRANDS[inName][0]}).`);
        else if (inSub) add(20, "bad", "Brand name hidden in the subdomain", `The real website here is "${p.registered}". The "${inSub}" part in front is only a subdomain, put there to look trustworthy.`);
      }
    }

    if (p.isIP) add(15, "bad", "Raw IP address instead of a name", `Real organisations use domain names. A link to ${p.host} hides who owns the server.`);
    if (/^xn--|\.xn--/.test(p.host)) add(15, "bad", "Hidden special characters (punycode)", "The domain uses encoded characters that can look like normal letters.");
    if (item.hasAt) add(12, "bad", "'@' trick in the link", "Everything before the @ is ignored by the browser, so the real destination is hidden.");
    if (SHORTENERS.includes(p.registered) || SHORTENERS.includes(p.host)) add(12, "warn", "Shortened link", "Link shorteners hide the real destination website.");
    if (item.scheme === "http") add(5, "warn", "No HTTPS", "The link uses http://, so data sent to it is not encrypted.");
    if (!official && SUSPICIOUS_TLDS.includes(p.suffix)) add(6, "warn", `Risky ending ".${p.suffix}"`, "This domain ending is cheap and often used for short-lived scam sites.");
    if (p.subdomain.split(".").filter(Boolean).length >= 3) add(5, "warn", "Too many subdomain levels", `"${p.host}" is stacked with extra parts to look official.`);
    if (!official && (p.name.match(/-/g) || []).length >= 2) add(4, "warn", "Long hyphenated name", "Names like secure-login-update are common in phishing domains.");

    // domain age
    if (!p.isIP) {
      if (age && age.days != null) {
        const when = age.created ? ` (registered ${age.created})` : "";
        if (age.days < CONFIG.veryNewDays) add(15, "bad", `Very new domain: ${age.days} days old`, `Brand-new websites are a classic sign of a scam${when}. Source: ${age.source}.`);
        else if (age.days < CONFIG.newDays) add(8, "warn", `New domain: ${age.days} days old`, `Less than 6 months old${when}. Source: ${age.source}.`);
        else add(0, "good", `Established domain: ${fmtAge(age.days)}`, `Older domains are less likely to be throwaway scam sites${when}. Source: ${age.source}.`);
      } else {
        add(0, "info", "Domain age unavailable", "Registration data could not be found. Missing data is not treated as proof of a scam.");
      }
    }
    const points = Math.min(CONFIG.weights.url, f.reduce((s, x) => s + x.points, 0));
    return { item, parsed: p, findings: f, points };
  }

  function analyzeLinks(text, ageFor = (reg) => demoAge(reg)) {
    const links = extractLinks(text || "");
    const results = links.map((l) => analyzeLink(l, ageFor(parseHost(l.host).registered)));
    const top = results.reduce((m, r) => (r.points > m ? r.points : m), 0);
    return { ran: results.length > 0, links: results, points: Math.min(CONFIG.weights.url, top) };
  }

// ---------- helpers ----------
  function cap(s) { return NAMES[s] || s.charAt(0).toUpperCase() + s.slice(1); }
  function fmtAge(d) { return d >= 365 ? `${Math.floor(d / 365)} years old` : `${d} days old`; }
  Object.assign(PG, { BRANDS, DEMO_REGISTRY, demoAge, parseHost, extractLinks, analyzeLink, analyzeLinks, fmtAge });
})(window.PG = window.PG || {});
