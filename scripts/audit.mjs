// Dependency audit gate (Phase 3.1/3.3). Fails on any high or critical advisory in production
// dependencies, unless the package is in security/audit-allowlist.json with a reason and an
// expiry date that has not passed. Run: npm run audit
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const allow = JSON.parse(readFileSync(new URL("../security/audit-allowlist.json", import.meta.url), "utf8")).packages;
let raw;
try {
  raw = execSync("npm audit --omit=dev --json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
} catch (e) {
  raw = e.stdout; // npm audit exits non-zero when it finds anything
}
const vulns = Object.entries(JSON.parse(raw).vulnerabilities ?? {});
const today = new Date().toISOString().slice(0, 10);
const blocking = [];
for (const [name, v] of vulns) {
  if (v.severity !== "high" && v.severity !== "critical") continue;
  const ok = allow[name];
  if (ok && ok.until >= today) console.log(`allowed  ${v.severity.padEnd(8)} ${name} (until ${ok.until})`);
  else blocking.push(`${v.severity.padEnd(8)} ${name}${ok ? ` (allowlist entry expired ${ok.until})` : ""}`);
}
const others = vulns.filter(([, v]) => v.severity !== "high" && v.severity !== "critical").length;
if (others) console.log(`${others} low/moderate advisories (not blocking; see npm audit)`);
if (blocking.length) {
  console.error(`\nBlocking advisories:\n  ${blocking.join("\n  ")}`);
  process.exit(1);
}
console.log("audit ok");
