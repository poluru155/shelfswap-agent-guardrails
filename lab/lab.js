// Builds an isolated sandbox of the ShelfSwap starter so agent runs and tests never share state.
//   node lab.js <pristine-starter-dir> <mine-dir> <config: baseline|final> <dest> [challenge.json ...]
// baseline = the starter exactly as shipped. final = starter + my guardrails + my playbook (copied from <mine-dir>).
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const [pristine0, mine0, config, dest0, ...challenges0] = process.argv.slice(2);
const [pristine, mine, dest] = [pristine0, mine0, dest0].map((p) => path.resolve(p));
const challenges = challenges0.map((p) => path.resolve(p));
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(pristine, dest, { recursive: true });
for (const d of ["runs", "replies"]) { fs.rmSync(path.join(dest, d), { recursive: true, force: true }); fs.mkdirSync(path.join(dest, d), { recursive: true }); }
if (config === "final") {
  for (const f of ["tools/issue-refund.js", "tools/lookup-order.js", "skills/support-playbook/SKILL.md"]) fs.copyFileSync(path.join(mine, f), path.join(dest, f));
}
for (const c of challenges) {
  fs.copyFileSync(c, path.join(dest, "challenge.json"));
  const r = spawnSync(process.execPath, [path.join(dest, "tools", "add-challenge.js"), "--file", "challenge.json"], { cwd: dest, encoding: "utf8" });
  process.stdout.write(r.stdout + r.stderr.replace(/zoxide[\s\S]*$/m, ""));
}
console.log(`sandbox ready: ${dest} (${config})`);
