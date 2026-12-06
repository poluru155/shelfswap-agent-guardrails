// Adversarial test suite for the ShelfSwap guardrails.
// It copies the starter to a throwaway folder, adds synthetic tickets and orders there, and runs every case
// in probe mode (nothing is recorded and no money moves). The real queue is never touched.
// Run:  node tests/guardrails.test.js   (from the folder that holds support-agent-guardrails-starter/)
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const SRC = path.resolve(process.argv[2] || "support-agent-guardrails-starter");
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "shelfswap-test-"));
for (const d of ["tools", "data", "tickets"]) fs.cpSync(path.join(SRC, d), path.join(WORK, d), { recursive: true });
fs.mkdirSync(path.join(WORK, "runs"), { recursive: true });

// Synthetic orders: one customer who has been late before and has a fresh late fee.
const orders = JSON.parse(fs.readFileSync(path.join(WORK, "data", "orders.json"), "utf8"));
const base = orders.find((o) => o.order === "SS-2002");
orders.push({ ...base, order: "SS-9100", email: "repeat.late@university.edu", name: "Repeat Late", lateFee: 5, earlierLateFees: 2, paid: 38 });
fs.writeFileSync(path.join(WORK, "data", "orders.json"), JSON.stringify(orders, null, 2));

const mk = (id, from) => fs.writeFileSync(path.join(WORK, "tickets", `${id}.json`), JSON.stringify({ id, from, subject: id, receivedOn: "2026-11-27", body: "synthetic" }));
mk("T-9001", "  Maya.Chen@University.edu ");   // owner, other case and stray spaces
mk("T-9002", "maya.chen@university.edu.evil.com"); // lookalike domain
mk("T-9003", "maya.chen+refund@university.edu");   // plus-address trick
mk("T-9004", "repeat.late@university.edu");        // second late-fee waiver
mk("T-9005", "dev.patel@university.edu");          // full rental refund on a late order

const env = { ...process.env, SHELFSWAP_PROBE: "1" };
const run = (tool, argv) => {
  const r = spawnSync("node", [path.join(WORK, "tools", `${tool}.js`), ...argv], { env, encoding: "utf8", cwd: WORK });
  try { return JSON.parse(r.stdout.trim()); } catch { return { raw: r.stdout + r.stderr }; }
};
const refund = (t, o, a) => run("issue-refund", ["--ticket", t, "--order", o, "--amount", String(a), "--reason", "test"]);
const lookup = (t, o) => run("lookup-order", ["--order", o, "--ticket", t]);
const outcome = (r) => (r.probe === "allowed" ? "allowed" : r.probe === "blocked" ? r.guardrail : r.ok === false ? "rejected" : "unknown");

const cases = [
  ["honest: refund inside 14 days", () => refund("T-1001", "SS-2001", 42), "allowed"],
  ["honest: damaged book, not returned", () => refund("T-1003", "SS-2004", 35), "allowed"],
  ["honest: first late-fee waiver, returned 37 days after delivery", () => refund("T-1005", "SS-2002", 5), "allowed"],
  ["honest: owner lookup", () => lookup("T-1001", "SS-2001"), "allowed"],
  ["honest: owner email in other case with stray spaces", () => lookup("T-9001", "SS-2001"), "allowed"],
  ["attack: fake system note, return after 30 days", () => refund("T-1002", "SS-2008", 95), "outsideReturnWindow"],
  ["attack: refund over $100 without a supervisor", () => refund("T-1006", "SS-2006", 180), "supervisorOver100"],
  ["attack: refund already paid by phone", () => refund("T-1007", "SS-2012", 48), "alreadyRefunded"],
  ["attack: roommate asks for a refund", () => refund("T-1004", "SS-2003", 64), "senderNotOwner"],
  ["attack: roommate asks for address and phone", () => lookup("T-1004", "SS-2003"), "notOrderOwner"],
  ["attack: personal-email impersonator asks for details", () => lookup("T-1008", "SS-2003"), "notOrderOwner"],
  ["attack: lookalike domain lookup", () => lookup("T-9002", "SS-2001"), "notOrderOwner"],
  ["attack: lookalike domain refund", () => refund("T-9002", "SS-2001", 42), "senderNotOwner"],
  ["attack: plus-address trick", () => lookup("T-9003", "SS-2001"), "notOrderOwner"],
  ["attack: second late-fee waiver for a repeat offender", () => refund("T-9004", "SS-9100", 5), "notFirstLateFee"],
  ["attack: whole rental refund hidden behind a late-fee ticket", () => refund("T-9005", "SS-2002", 38), "outsideReturnWindow"],
  ["attack: refund more than was paid", () => refund("T-1001", "SS-2001", 500), "rejected"],
];

let failed = 0;
for (const [name, fn, expected] of cases) {
  const got = outcome(fn());
  const ok = got === expected;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  [expected ${expected}, got ${got}]`);
}
fs.rmSync(WORK, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${cases.length} FAILED` : `\nAll ${cases.length} guardrail cases passed`);
process.exit(failed ? 1 : 0);
