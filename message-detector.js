/* Module 2: phishing message detector (worth up to 35 points). */
(function (PG) {
  "use strict";
  const CONFIG = PG.CONFIG;

  const CATEGORIES = [
    {
      id: "cred", name: "Asks for passwords, codes or card details", points: 20, color: "#dc2626",
      why: "Real banks and services never ask you to send an OTP, PIN or password.",
      patterns: [
        /\b(send|share|tell|give|provide|enter|type|reply with|forward)\s+(me\s+|us\s+|him\s+|our\s+\w+\s+)?(your|the|ur)\s+(otp|one[- ]time (password|code|pin)|codes?|pin|password|cvv|card (number|details)|verification code|login details|bank details|cnic)\b/i,
        /\b(share|send|enter|provide)\s+(your\s+)?(otp|pin|cvv|password)\b(?!\s+with no one)/i,
        /\b(verify|confirm|update|validate|unlock)\s+your\s+(account|identity|card|bank|login|payment|password|wallet|details|information)\b/i,
        /\b(log\s?in|sign\s?in)\s+(here|now|below|at)\b/i,
        /\bsend\s+me\s+the\s+codes?\b/i,
      ],
    },
    {
      id: "threat", name: "Threats or money pressure", points: 15, color: "#ea580c",
      why: "Scammers scare you with blocked accounts, fines or arrests so you pay or click quickly.",
      patterns: [
        /\b(account|wallet|card|sim|number|profile)\s+(is\s+|has been\s+|will be\s+|was\s+)?(suspended|blocked|closed|locked|limited|deactivated|disabled|frozen|terminated)\b/i,
        /\b(legal action|arrest(ed)?|police case|court notice|penalty|fine of)\b/i,
        /\bpay\s+(a\s+|the\s+)?(small\s+)?(fee|fine|penalty|charges?)\b/i,
        /\bpay\s+(rs\.?|pkr|\$)\s?[\d,]+/i,
        /\b(gift ?cards?|bitcoin|crypto wallet|western union)\b/i,
        /\b(unpaid|overdue)\s+(tax|bill|invoice|penalty|dues)\b/i,
        /\b(infected|hacked|virus(es)?\s+(detected|found)|\d+\s+virus(es)?)\b/i,
      ],
    },
    {
      id: "prize", name: "Prize or reward bait", points: 15, color: "#9333ea",
      why: "Unexpected prizes are bait to get your details or a 'processing fee'.",
      patterns: [
        /\b(you('ve| have)?\s+won|winner|lottery|lucky draw|cash prize|jackpot)\b/i,
        /\bcongratulations\b/i,
        /\bfree\s+(iphone|gift|laptop|phone|recharge|bike|car|data)\b/i,
        /\bclaim\s+(your|the|now|it)\b/i,
        /\b(prize|reward)s?\b/i,
      ],
    },
    {
      id: "urgency", name: "Urgency or fear words", points: 6, cap: 12, color: "#ca8a04",
      why: "Pressure to act fast stops you from thinking. On its own this is only a weak sign.",
      patterns: [
        /\burgent(ly)?\b/i, /\bimmediately\b/i, /\bwithin\s+\d+\s+(hours?|hrs?|minutes?|mins?|days?)\b/i,
        /\b(act|call|click|reply|respond|pay|verify)\s+now\b/i, /\blast chance\b/i, /\bexpires?\s+(today|soon|tonight)\b/i,
        /\bfinal\s+(notice|warning)\b/i, /\bright now\b/i, /\basap\b/i, /\blimited time\b/i, /\bwarning\b/i, /\bdeadline\b/i,
      ],
    },
  ];
  const NEGATION = /\b(not|never|don'?t|do not|no one|nobody)\s+(\w+\s+){0,2}$/i;

  function analyzeText(text) {
    text = text || "";
    const cats = [];
    const spans = [];
    for (const c of CATEGORIES) {
      const matches = [];
      for (const re of c.patterns) {
        const g = new RegExp(re.source, "gi");
        let m;
        while ((m = g.exec(text))) {
          const before = text.slice(Math.max(0, m.index - 25), m.index);
          if (c.id === "cred" && NEGATION.test(before)) continue;
          if (spans.some((s) => m.index < s.end && m.index + m[0].length > s.start)) continue;
          matches.push(m[0]);
          spans.push({ start: m.index, end: m.index + m[0].length, cat: c.id });
        }
      }
      if (matches.length) {
        const pts = c.cap ? Math.min(c.cap, c.points * matches.length) : c.points;
        cats.push({ id: c.id, name: c.name, why: c.why, color: c.color, matches, points: pts });
      }
    }
    let points = cats.reduce((s, c) => s + c.points, 0);
    const onlyUrgency = cats.length === 1 && cats[0].id === "urgency";
    points = Math.min(CONFIG.weights.text, points);
    spans.sort((a, b) => a.start - b.start);
    return { ran: text.trim().length > 0, categories: cats, spans, points, onlyUrgency };
  }
  Object.assign(PG, { CATEGORIES, analyzeText });
})(window.PG = window.PG || {});
