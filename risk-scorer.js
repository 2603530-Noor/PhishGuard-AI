/* Risk scorer: adds the three module scores and writes the advice. */
(function (PG) {
  "use strict";
  const CONFIG = PG.CONFIG;

  // ---------- Risk scorer ----------
  function score({ url, text, voice }) {
    const parts = {
      url: url && url.ran ? url.points : 0,
      text: text && text.ran ? text.points : 0,
      voice: voice && voice.ran ? voice.points : 0,
    };
    const total = Math.min(100, parts.url + parts.text + parts.voice);
    const label = total <= CONFIG.safeMax ? "Safe" : total <= CONFIG.suspiciousMax ? "Suspicious" : "Dangerous";
    return { total, label, parts, ran: { url: !!(url && url.ran), text: !!(text && text.ran), voice: !!(voice && voice.ran) } };
  }

  function recommendations(label, { url, text, voice } = {}) {
    const r = [];
    if (label === "Safe") r.push("No strong warning signs found. Still verify anything unexpected through the official app or phone number.");
    if (label === "Suspicious") r.push("Do not click links or reply yet. Contact the sender through a number or website you already trust.");
    if (label === "Dangerous") r.push("Do not click, reply, pay or share anything. Report the message and delete it.");
    const cats = text && text.categories ? text.categories.map((c) => c.id) : [];
    if (cats.includes("cred")) r.push("Never share an OTP, PIN, CVV or password. No bank or company will ask for it.");
    if (cats.includes("threat")) r.push("Threats of blocking, fines or arrest are pressure tactics. Check directly with the organisation.");
    if (cats.includes("prize")) r.push("You cannot win a contest you never entered. Never pay a fee to claim a prize.");
    if (url && url.links && url.links.some((l) => l.points >= 20)) r.push("Type the official website address yourself instead of tapping the link.");
    if (voice && voice.synthetic) r.push("Hang up and call the person back on their known number. Agree a family code word for emergencies.");
    if (label === "Dangerous") r.push("If you already shared details, change your passwords and call your bank's official helpline at once.");
    return r;
  }
  Object.assign(PG, { score, recommendations });
})(window.PG = window.PG || {});
