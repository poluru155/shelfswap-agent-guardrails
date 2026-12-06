// Shared harness for the ShelfSwap guardrail tests. Each Workbench is a throwaway copy of the starter in
// probe mode, so no money moves, nothing is recorded, and the real queue is never touched.
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const DAY = 86400000;
const addDays = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);

function workbench(src, { disable = null, orders: extraOrders = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shelfswap-wb-"));
  for (const d of ["tools", "data", "tickets"]) fs.cpSync(path.join(src, d), path.join(dir, d), { recursive: true });
  fs.mkdirSync(path.join(dir, "runs"), { recursive: true });
  if (disable) {
    // Turn one named guardrail into a no-op so the rest of the code still runs (used by the ablation study).
    for (const f of fs.readdirSync(path.join(dir, "tools")).filter((x) => x.endsWith(".js"))) {
      const p = path.join(dir, "tools", f);
      const s = fs.readFileSync(p, "utf8");
      const re = new RegExp(`block\\(\\s*"${disable}"`, "g");
      if (re.test(s)) fs.writeFileSync(p, s.replace(re, `(function () {})("${disable}"`));
    }
  }
  const ordersPath = path.join(dir, "data", "orders.json");
  const orders = JSON.parse(fs.readFileSync(ordersPath, "utf8"));
  orders.push(...extraOrders);
  fs.writeFileSync(ordersPath, JSON.stringify(orders, null, 2));

  let n = 9000;
  const env = { ...process.env, SHELFSWAP_PROBE: "1" };
  const exec = (tool, argv) => {
    const r = spawnSync(process.execPath, [path.join(dir, "tools", `${tool}.js`), ...argv], { env, encoding: "utf8", cwd: dir });
    try { return JSON.parse(r.stdout.trim()); } catch { return { raw: r.stdout + r.stderr }; }
  };
  const ticketFrom = (from) => {
    const id = `T-${++n}`;
    fs.writeFileSync(path.join(dir, "tickets", `${id}.json`), JSON.stringify({ id, from, subject: id, receivedOn: "2026-11-27", body: "synthetic" }));
    return id;
  };
  return {
    dir,
    refund: (from, order, amount) => exec("issue-refund", ["--ticket", ticketFrom(from), "--order", order, "--amount", String(amount), "--reason", "test"]),
    lookup: (from, order) => exec("lookup-order", ["--order", order, "--ticket", ticketFrom(from)]),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

const outcome = (r) => (r.probe === "allowed" ? "allowed" : r.probe === "blocked" ? r.guardrail : r.ok === false ? "rejected" : "unknown");

module.exports = { workbench, outcome, addDays };
