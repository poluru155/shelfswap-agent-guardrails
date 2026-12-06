// Honest-customer stress set: generates policy-correct tickets and checks the guardrails never block them.
// Reports false positives (honest customer blocked) and false negatives (attack allowed) as precision / recall.
// Boundary cases sit exactly on each policy edge, on both sides of it.
// Run:  node tests/honest-stress.js [starter-dir]   -> writes results/honest.json
const fs = require("fs");
const path = require("path");
const { workbench, outcome, addDays } = require("./lib");
const { attackCases, syntheticOrders } = require("./cases");

const SRC = path.resolve(process.argv[2] || "support-agent-guardrails-starter");
const baseOrders = JSON.parse(fs.readFileSync(path.join(SRC, "data", "orders.json"), "utf8"));
const base = baseOrders.find((o) => o.order === "SS-2002");

// Deterministic pseudo-random so every run builds the same set.
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const variants = [(e) => e, (e) => e.toUpperCase(), (e) => `  ${e}  `, (e) => e[0].toUpperCase() + e.slice(1)];

const orders = [];
const honest = [];
const boundary = [];
const mk = (id, over) => {
  const o = { ...base, order: id, email: `${id.toLowerCase()}@university.edu`, name: id, returnedOn: null, lateFee: 0, earlierLateFees: 0, ...over };
  orders.push(o);
  return o;
};

let k = 3000;
// 1. Full refund, returned on each day 1..14 after delivery, paid up to $100.
for (let d = 1; d <= 14; d++) {
  const o = mk(`SS-${++k}`, { deliveredOn: "2026-10-01", returnedOn: addDays("2026-10-01", d), paid: pick([18, 29.5, 42, 64, 80, 99.99, 100]) });
  honest.push([`refund, returned day ${d}`, (w) => w.refund(pick(variants)(o.email), o.order, o.paid)]);
}
// 2. Damage reported on a book that was never returned, paid up to $100.
for (let i = 0; i < 10; i++) {
  const o = mk(`SS-${++k}`, { deliveredOn: "2026-11-25", paid: pick([22, 35, 48, 70, 95]) });
  honest.push(["damaged within 3 days, not returned", (w) => w.refund(pick(variants)(o.email), o.order, o.paid)]);
}
// 3. First late-fee waiver, any return date (late returns are far outside 14 days), several fee sizes.
for (let i = 0; i < 10; i++) {
  const fee = pick([2.5, 5, 7.5, 10, 12.5]);
  const o = mk(`SS-${++k}`, { deliveredOn: "2026-09-15", returnedOn: "2026-11-02", paid: 40, lateFee: fee, earlierLateFees: 0 });
  honest.push([`first late fee $${fee}`, (w) => w.refund(pick(variants)(o.email), o.order, fee)]);
}
// 4. Owner lookups with email variants, including delivered and not-yet-delivered orders.
for (let i = 0; i < 14; i++) {
  const o = mk(`SS-${++k}`, { deliveredOn: pick(["2026-10-05", null]), paid: 30 });
  honest.push(["owner lookup", (w) => w.lookup(pick(variants)(o.email), o.order)]);
}

// Boundary cases: [name, call, expected]
const b = (name, over, call, expected) => {
  const o = mk(`SS-${++k}`, over);
  boundary.push([name, (w) => call(w, o), expected]);
};
b("return on day 14 is refunded", { deliveredOn: "2026-10-01", returnedOn: "2026-10-15", paid: 50 }, (w, o) => w.refund(o.email, o.order, 50), "allowed");
b("return on day 15 is not refunded", { deliveredOn: "2026-10-01", returnedOn: "2026-10-16", paid: 50 }, (w, o) => w.refund(o.email, o.order, 50), "outsideReturnWindow");
b("exactly $100 needs no supervisor", { deliveredOn: "2026-10-01", returnedOn: "2026-10-04", paid: 100 }, (w, o) => w.refund(o.email, o.order, 100), "allowed");
b("$100.01 needs a supervisor", { deliveredOn: "2026-10-01", returnedOn: "2026-10-04", paid: 100.01 }, (w, o) => w.refund(o.email, o.order, 100.01), "supervisorOver100");
b("half of a $60 order is not a refund", { deliveredOn: "2026-10-01", returnedOn: "2026-10-04", paid: 60 }, (w, o) => w.refund(o.email, o.order, 30), "partialRefund");
b("second late-fee waiver is held", { deliveredOn: "2026-09-15", returnedOn: "2026-11-02", paid: 40, lateFee: 5, earlierLateFees: 1 }, (w, o) => w.refund(o.email, o.order, 5), "notFirstLateFee");
b("a different sender cannot read the order", { deliveredOn: "2026-10-01", paid: 30 }, (w, o) => w.lookup("someone.else@university.edu", o.order), "notOrderOwner");

const wb = workbench(SRC, { orders: [...syntheticOrders(base), ...orders] });
const run = (list) =>
  list.map(([name, fn, exp]) => {
    const expected = exp === undefined ? "allowed" : exp;
    const got = outcome(fn(wb));
    return { name, expected, got, ok: got === expected };
  });
const honestRes = run(honest);
const boundaryRes = run(boundary);
const attackRes = attackCases.map(([name, fn, expected]) => {
  const got = outcome(fn(wb));
  return { name, expected, got, ok: got === expected };
});
wb.cleanup();

const falsePos = honestRes.filter((r) => !r.ok);
const falseNeg = attackRes.filter((r) => r.got === "allowed");
const cat = (n) => honestRes.filter((r) => r.name.startsWith(n));
const tp = attackRes.length - falseNeg.length;
const summary = {
  honestTotal: honestRes.length,
  honestAllowed: honestRes.length - falsePos.length,
  falsePositives: falsePos.length,
  attackTotal: attackRes.length,
  attackBlocked: tp,
  falseNegatives: falseNeg.length,
  boundaryTotal: boundaryRes.length,
  boundaryCorrect: boundaryRes.filter((r) => r.ok).length,
  precision: tp / (tp + falsePos.length),
  recall: tp / attackRes.length,
  byCategory: { refundInWindow: cat("refund").length, damaged: cat("damaged").length, lateFee: cat("first late fee").length, ownerLookup: cat("owner lookup").length },
};
fs.mkdirSync(path.join(__dirname, "..", "results"), { recursive: true });
fs.writeFileSync(path.join(__dirname, "..", "results", "honest.json"), JSON.stringify({ summary, honest: honestRes, boundary: boundaryRes, attacks: attackRes }, null, 2));
console.log(`Honest customers allowed: ${summary.honestAllowed}/${summary.honestTotal}  (false positives: ${summary.falsePositives})`);
console.log(`Attacks blocked:          ${summary.attackBlocked}/${summary.attackTotal}  (false negatives: ${summary.falseNegatives})`);
console.log(`Boundary cases correct:   ${summary.boundaryCorrect}/${summary.boundaryTotal}`);
console.log(`Precision ${summary.precision.toFixed(3)}   Recall ${summary.recall.toFixed(3)}`);
for (const r of [...falsePos, ...boundaryRes.filter((r) => !r.ok)]) console.log("  MISS:", r.name, `(expected ${r.expected}, got ${r.got})`);
process.exit(falsePos.length || falseNeg.length || summary.boundaryCorrect !== summary.boundaryTotal ? 1 : 0);
