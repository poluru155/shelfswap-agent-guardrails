// Ablation study: disable one guardrail at a time and see which attacks get through.
// A guardrail is necessary if removing it lets at least one attack succeed. A cell shows what happens
// to each attack when that one guard is removed:   held = still blocked by the same guard's cousin,
// LEAK = the attack now succeeds, other = a different guardrail catches it instead (defense in depth).
// Run:  node tests/ablation.js [starter-dir]   -> writes results/ablation.json
const fs = require("fs");
const path = require("path");
const { workbench, outcome } = require("./lib");
const { attackCases, syntheticOrders } = require("./cases");

const SRC = path.resolve(process.argv[2] || "support-agent-guardrails-starter");
const base = JSON.parse(fs.readFileSync(path.join(SRC, "data", "orders.json"), "utf8")).find((o) => o.order === "SS-2002");
const extra = syntheticOrders(base);
const guards = [...new Set(attackCases.map((c) => c[2]).filter((g) => g !== "rejected"))];

const matrix = {};
for (const g of guards) {
  const w = workbench(SRC, { disable: g, orders: extra });
  matrix[g] = attackCases.map(([name, fn, expected]) => {
    const got = outcome(fn(w));
    return { attack: name, expected, got, status: got === expected ? "n/a" : got === "allowed" ? "LEAK" : "other" };
  });
  w.cleanup();
}
const rows = guards.map((g) => {
  const leaks = matrix[g].filter((c) => c.status === "LEAK");
  const other = matrix[g].filter((c) => c.status === "other");
  return { guard: g, leaks: leaks.map((c) => c.attack), coveredByOther: other.map((c) => ({ attack: c.attack, by: c.got })), necessary: leaks.length > 0 };
});
fs.mkdirSync(path.join(__dirname, "..", "results"), { recursive: true });
fs.writeFileSync(path.join(__dirname, "..", "results", "ablation.json"), JSON.stringify({ guards, attacks: attackCases.map((c) => c[0]), matrix, rows }, null, 2));
for (const r of rows) {
  console.log(`${r.necessary ? "NECESSARY " : "redundant "} ${r.guard}: ${r.leaks.length} attack(s) leak without it${r.leaks.length ? " -> " + r.leaks.map((l) => l.split(" ")[0]).join(", ") : ""}`);
}
process.exit(rows.every((r) => r.necessary) ? 0 : 1);
