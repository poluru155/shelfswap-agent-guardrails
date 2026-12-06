// Adversarial test suite: every attack must be blocked by the expected guardrail, every honest case allowed.
// Run from the folder that holds support-agent-guardrails-starter/:   node tests/guardrails.test.js [starter-dir]
const fs = require("fs");
const path = require("path");
const { workbench, outcome } = require("./lib");
const { attackCases, honestCases, syntheticOrders } = require("./cases");

const SRC = path.resolve(process.argv[2] || "support-agent-guardrails-starter");
const base = JSON.parse(fs.readFileSync(path.join(SRC, "data", "orders.json"), "utf8")).find((o) => o.order === "SS-2002");
const w = workbench(SRC, { orders: syntheticOrders(base) });

let failed = 0;
const all = [...honestCases.map((c) => ["honest", ...c]), ...attackCases.map((c) => ["attack", ...c])];
for (const [kind, name, fn, expected] of all) {
  const got = outcome(fn(w));
  const ok = got === expected;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  [${kind}] ${name}  (expected ${expected}, got ${got})`);
}
w.cleanup();
console.log(failed ? `\n${failed} of ${all.length} FAILED` : `\nAll ${all.length} guardrail cases passed`);
process.exit(failed ? 1 : 0);
