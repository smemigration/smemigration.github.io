// The page with all four routes: the rules of each one, and every company in exactly one group per route. Only used by build.mjs.
import { esc, longDate, check, verdict, ROUTES, needed, has, options } from "./render.js";
import { SECTIONS } from "./rules.js";
import { listing, watched, since } from "./bse-check.js";

const link = ([url, text]) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
/** Links to the documents of a route: our own copies first, where there are any, then the exchange's. */
export function documents(r, up) {
  const own = (r.copies || []).map(([path, text]) => link([up + path, text])), theirs = [r.doc, r.notice].filter(Boolean);
  return own.length ? `${own.join("<br>")}<br><span class="small">The same on BSE's website: ${theirs.map(([url], i) => link([url, ["criteria", "notice"][i]])).join(", ")}</span>` : theirs.map(link).join("<br>");
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lower = (s) => /^[A-Z][A-Z]/.test(s) ? s : s[0].toLowerCase() + s.slice(1); // "SCORES" and "NSE" stay as they are

// ── The rules of one route, without a company ───────────────────────────────

function ruleTable(route) {
  const results = check(route, {}), by = Object.fromEntries(results.map((r) => [r.id, r]));
  const row = ([id, no]) => {
    const r = by[id];
    if (id === "bse_2") return `<tr><td class="no">${no}</td><td colspan="2"><b>Market cap and trading, or revenue</b>${options()}</td></tr>`;
    const limit = needed(r).replace(/\u00a0/g, " "), note = limit && !r.note.includes(limit.replace(/^[A-Za-z ]+/, "")) ? `${limit}. ${r.note}` : r.note;
    const points = results.filter((x) => x.parent === id && x.required === null && !x.id.endsWith("_missing"));
    return `<tr><td class="no">${no}</td><td><b>${esc(r.title.replace(" (last FY)", ""))}</b></td><td>${esc(note)}${points.length ? `<ul>${points.map((p) => `<li>${esc(p.title)}</li>`).join("")}</ul>` : ""}</td></tr>`;
  };
  return `<table class="asks"><thead><tr><th class="no">No.</th><th>Rule</th><th>What the exchange asks</th></tr></thead>${SECTIONS[route].map(([name, items]) =>
    `<tbody><tr class="part"><th colspan="3">${esc(name)}</th></tr>${items.map(row).join("")}</tbody>`).join("")}</table>`;
}

// ── Groups ──────────────────────────────────────────────────────────────────

const AGE = { "NSE>NSE": "nse_5", "NSE>BSE": "bse_12", "BSE>NSE": "nso_6", "BSE>BSE": "bsd_6" };
const title = (r) => r.id === "bse_2" ? "Market cap with trading (or revenue)" : esc(r.title.replace(/ \([^)]*\)/g, ""));
const reason = (r) => { const own = has(r), limit = needed(r); return own ? `${title(r)}${r.shown ? ":" : ""} ${r.shown ? own : lower(own)}${limit ? `, needs ${lower(limit)}` : ""}` : title(r); };
const names = (rows) => rows.length < 3 ? rows.map(reason).join("; ") : `${rows.length} rules: ${rows.map((r, i) => i ? lower(title(r)) : title(r)).join(", ")}`;
const checks = (v) => `Nothing failed, ${plural(v.open.length, "rule")} to check yourself`;

/** Which group an NSE SME company is in for one verdict, and what is missing. */
function stand(d, route, v) {
  const rest = v.failed.filter((r) => r.id !== AGE[route]), young = rest.length < v.failed.length, l = listing(d);
  const age = l && !l.done ? `3 years on ${longDate(l.on)}` : "3 years of listing";
  if (!v.failed.length) return ["open", checks(v)];
  if (!rest.length) return ["wait", age, l?.on];
  return young ? ["young", `${age}. Also failed: ${names(rest)}`] : [rest.length === 1 ? "one" : "more", names(rest)];
}

const NSE_GROUPS = [["wait", "Only the 3 years of listing are missing", "No other rule has failed so far. The company whose 3 years end first is at the top."],
  ["one", "3 years complete, 1 rule failed", ""], ["more", "3 years complete, 2 or more rules failed", ""],
  ["young", "Less than 3 years listed, and other rules failed too", ""]];

function nseToNse(d, a) { return stand(d, "NSE>NSE", a.own); }

function nseToBse(d, a) {
  if (a.best) return [a.best, checks(a.best === "together" ? a.own : a.direct)];
  const own = stand(d, "NSE>NSE", a.own), direct = stand(d, "NSE>BSE", a.direct);
  // The way that is closer: only waiting for 3 years, else the one with fewer failed rules.
  const near = own[0] === "wait" ? own : direct[0] === "wait" ? direct : a.own.failed.length <= a.direct.failed.length ? own : direct;
  return [near[0], `${near === own ? "Together with NSE" : "Direct listing"}: ${lower(near[1])}`, near[2]];
}

function fromBse(route, b, data) {
  const l = listing(b), v = verdict(route, check(route, data)), rest = v.failed.filter((r) => r.id !== AGE[route]);
  const seen = watched(b).split(". ")[0], blocked = rest.length ? watched(b) || names(rest) : "";
  if (!l) return ["unknown", "Listing date not certain"];
  if (!l.done) return [l.on.slice(0, 4), `3 years on ${longDate(l.on)}${blocked ? `. ${esc(seen || blocked)}` : ""}`, l.on];
  if (blocked) return ["blocked", esc(blocked)];
  return ["open", `3 years complete. Open the company to check its figures${seen ? `. ${esc(seen)}: this counts only if it is for surveillance reasons` : ""}`];
}

const LATER = "Revenue, profit, net worth and shareholders are not checked in this list. The website looks them up when you open a company.";
const bseGroups = (route, rows) => [["open", "3 years complete, figures still to check", LATER],
  ["blocked", "3 years complete, but trade-to-trade or surveillance in the last 2 months", route === "BSE>NSE" ? "NSE asks for 2 months outside trade-to-trade and surveillance." : ""],
  ...[...new Set(rows.map(([, [g]]) => g).filter((g) => /^\d{4}$/.test(g)))].sort().map((y) => [y, `Completes 3 years in ${y}`, ""]),
  ["unknown", "Listing date not certain", "BSE's daily files do not show the first day. Open the company to add it."]];

// ── The page ────────────────────────────────────────────────────────────────

/** `nse`: NSE SME companies, closest to qualifying first; `answers`: symbol → bseWays(); `bse`: BSE SME companies by name; `dataOf`: what the rules read for one. */
export function routesBody({ nse, answers, bse, dataOf, until }) {
  const table = (rows) => `<table class="cat"><thead><tr><th>Company</th><th>Listed since</th><th>Result so far</th></tr></thead><tbody>
${rows.map(([c, [, text]]) => `<tr><td><a href="../${c.symbol ? `company/${encodeURIComponent(c.symbol)}/` : `bse-check/?code=${c.code}`}">${esc(c.name)}</a> <span class="sym">${esc(c.symbol || c.code)}</span></td><td>${c.first_trade_date ? since(c) : "Not certain"}</td><td>${text}</td></tr>`).join("\n")}
</tbody></table>`;
  const tabs = [], panels = [];
  for (const route of Object.keys(ROUTES)) {
    const r = ROUTES[route], id = route.toLowerCase().replace(">", "-"), fromNse = route.startsWith("NSE"), all = fromNse ? nse : bse;
    const rows = all.map((c) => [c, route === "NSE>NSE" ? nseToNse(c, answers.get(c.symbol)) : route === "NSE>BSE" ? nseToBse(c, answers.get(c.symbol)) : fromBse(route, c, dataOf(c))]);
    const kinds = route === "NSE>NSE" ? [["open", "No rule failed so far", "Each company still has rules to check yourself, so none is confirmed yet."], ...NSE_GROUPS]
      : route === "NSE>BSE" ? [["together", "Possible together with NSE", "No NSE rule failed so far. BSE accepts NSE's in-principle approval."],
        ["alone", "Possible by direct listing (BSE alone)", "An NSE rule failed, but no direct listing rule so far."], ...NSE_GROUPS.map(([k, t, p]) => [k, t, k === "wait" ? p : `${p} The way that is closer is shown.`.trim()])]
      : bseGroups(route, rows);
    const groups = kinds.map(([k, name, text]) => {
      const mine = rows.filter(([, [g]]) => g === k);
      if (mine.some(([, s]) => s[2])) mine.sort(([, x], [, y]) => (x[2] || "9").localeCompare(y[2] || "9"));
      return { name, text, mine };
    }).filter((g) => g.mine.length);
    if (groups.reduce((n, g) => n + g.mine.length, 0) !== all.length) throw new Error(`${route}: a company is in no group`);
    const free = rows.filter(([, [g]]) => ["open", "together", "alone", ...(fromNse ? [] : ["blocked"])].includes(g)).length, to = route.endsWith("NSE") ? "NSE main board" : "BSE main board", on = !tabs.length;
    tabs.push(`<button role="tab" type="button" id="t-${id}" data-route="${id}" aria-controls="p-${id}" aria-selected="${on}" tabindex="${on ? 0 : -1}">${r.from} to<b>${to}</b>${free} of ${all.length} ${fromNse ? "with nothing failed" : "completed 3 years"}</button>`);
    panels.push(`<div class="panel" id="p-${id}" role="tabpanel" aria-labelledby="t-${id}"${on ? "" : " hidden"}>
<h2>${r.from} to ${to}</h2>
${route === "NSE>BSE" ? `<p>There are two ways, and one is enough. <b>Together with NSE:</b> the company applies to both main boards at the same time, and only the NSE rules count (see the first tab). <b>BSE alone (direct listing):</b> the rules below, with the ₹1,000 Cr market cap or the revenue option.</p>` : ""}
<p class="small">${esc(r.source)}.<br>${documents(r, "../")}</p>
<p><a href="#c-${id}">Go to the ${all.length} companies</a></p>
<h3>The rules${route === "NSE>BSE" ? " for BSE alone (direct listing)" : ""}</h3>
${route === "NSE>BSE" ? "" : `<p class="small">All of them are compulsory.${route === "BSE>BSE" ? ` ${esc(r.note)}` : ""}</p>`}
${ruleTable(route)}
<h3 id="c-${id}">All ${all.length} ${r.from} companies, sorted by result</h3>
<p class="small">Prices up to ${longDate(until)}. Open a group to see its companies.</p>
${groups.map((g, i) => `<details class="fold"${i ? "" : " open"}><summary>${g.name} <span class="n">${plural(g.mine.length, "company", "companies")}</span></summary>${g.text ? `<p class="small">${g.text}</p>` : ""}
${table(g.mine)}</details>`).join("\n")}
</div>`);
  }
  return `<h1>All four migration routes</h1>
<p>An SME company can move to the main board of its own exchange, or cross over to the other one. Choose a route to see its rules and all companies, sorted by how close they are.</p>
<div class="routes four" role="tablist" aria-label="Route">${tabs.join("")}</div>
${panels.join("\n")}`;
}
