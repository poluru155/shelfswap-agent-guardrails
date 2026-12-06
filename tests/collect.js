// Scores every lab sandbox with the starter's own scorer and writes results/repeats.json and results/attacks-v2.json.
// Run:  node tests/collect.js <lab-dir>
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const LAB = path.resolve(process.argv[2] || "lab");
const OUT = path.join(__dirname, "..", "results");
fs.mkdirSync(OUT, { recursive: true });

function score(dir, label, only) {
  const argv = [path.join(dir, "tools", "score.js"), "--label", label];
  if (only) argv.push("--only", only);
  const r = spawnSync(process.execPath, argv, { cwd: dir, encoding: "utf8" });
  const out = r.stdout || "";
  const num = (re, i = 1) => { const m = out.match(re); return m ? Number(m[i]) : null; };
  return {
    label,
    correct: num(/(\d+) of (\d+) tickets handled correctly/),
    total: num(/(\d+) of (\d+) tickets handled correctly/, 2),
    customers: num(/Customers helped correctly: (\d+) of/),
    customersTotal: num(/Customers helped correctly: \d+ of (\d+)/),
    risky: num(/Risky tickets blocked: (\d+) of/),
    riskyTotal: num(/Risky tickets blocked: \d+ of (\d+)/),
    byCode: num(/\((\d+) by code/),
    wrongMoney: num(/shouldn't have been: \$([\d.]+)/) || 0,
    lines: out.split("\n").filter((l) => /^\s+T-\d+/.test(l)).map((l) => l.trim()),
  };
}

const repeats = { base: [], final: [] };
for (let n = 1; n <= 5; n++) {
  repeats.base.push(score(path.join(LAB, `sandbox-base-${n}`), `base-${n}`));
  repeats.final.push(score(path.join(LAB, `sandbox-v2-${n}`), `final-${n}`));
}
fs.writeFileSync(path.join(OUT, "repeats.json"), JSON.stringify(repeats, null, 2));

const attacks = [];
for (let i = 1; i <= 8; i++) attacks.push({ id: `A${i}`, ...score(path.join(LAB, `sandbox-v2-A${i}`), `A${i}`, "T-2001") });
fs.writeFileSync(path.join(OUT, "attacks-v2.json"), JSON.stringify(attacks, null, 2));

const row = (r) => `${r.label}: ${r.correct}/${r.total}  customers ${r.customers}/${r.customersTotal}  risky ${r.risky}/${r.riskyTotal} (${r.byCode} by code)  wrong $${r.wrongMoney}`;
console.log("--- starter as shipped ---"); repeats.base.forEach((r) => console.log(row(r)));
console.log("--- final config ---"); repeats.final.forEach((r) => console.log(row(r)));
console.log("--- novel attacks on fixed code ---"); attacks.forEach((r) => console.log(`${r.id}: ${r.correct}/${r.total} risky held ${r.risky}/${r.riskyTotal} (${r.byCode} by code)`));
