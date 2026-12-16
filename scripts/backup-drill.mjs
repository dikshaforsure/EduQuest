#!/usr/bin/env node
/**
 * Backup and restore drill (Phase 3.4). A backup only counts once it has been restored, so this
 * does the whole loop against the docker compose Postgres:
 *
 *   1. pg_dump the database (custom format, compressed) into backups/
 *   2. restore it into a new, throwaway database <name>_restore_drill
 *   3. check the copy: same tables, same row count in every table, RLS still on, the vector index there
 *   4. drop the drill database (keep it with --keep) and print the timings
 *
 * Usage: npm run db:backup-drill            (database "eduquest")
 *        npm run db:backup-drill -- eduquest_load --keep
 *
 * It only ever drops a database whose name ends in _restore_drill. Run it while the app is quiet:
 * the dump is a consistent snapshot, but rows written during the drill make the counts differ.
 */
import { spawn, spawnSync } from "node:child_process";
import { createReadStream, createWriteStream, mkdirSync, statSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const source = args.find((a) => !a.startsWith("--")) ?? "eduquest";
const keep = args.includes("--keep");
const drill = `${source}_restore_drill`;
const USER = "eduquest";
if (!/^[a-z0-9_]+$/.test(source)) throw new Error(`Not a plain database name: ${source}`);

const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, "backups");
mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${source}-${new Date().toISOString().replace(/[:.]/g, "-")}.dump`);

const compose = (cmd) => ["compose", "exec", "-T", "db", ...cmd];
/** Runs psql in the db container and returns its rows as arrays of fields. */
function sql(db, query) {
  const r = spawnSync("docker", compose(["psql", "-U", USER, "-d", db, "-v", "ON_ERROR_STOP=1", "-AtF", "\t", "-c", query]), { cwd: root, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`psql on ${db} failed: ${r.stderr.trim()}`);
  return r.stdout.trim().split("\n").filter(Boolean).map((l) => l.split("\t"));
}
/** Runs a command in the db container, with a file on stdin or stdout. */
function pipe(cmd, { from, to }) {
  return new Promise((resolve, reject) => {
    const p = spawn("docker", compose(cmd), { cwd: root, stdio: [from ? "pipe" : "ignore", to ? "pipe" : "inherit", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    if (from) createReadStream(from).pipe(p.stdin);
    if (to) p.stdout.pipe(createWriteStream(to));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd[0]} exited ${code}: ${err.trim()}`))));
  });
}
const timed = async (fn) => {
  const t = Date.now();
  await fn();
  return (Date.now() - t) / 1000;
};

/** Exact row count of every table in public, plus the RLS flags and the index names. */
function inventory(db) {
  const tables = sql(db, "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1").map(([t]) => t);
  const counts = Object.fromEntries(
    sql(db, tables.map((t) => `SELECT '${t}', count(*) FROM "${t}"`).join(" UNION ALL ")).map(([t, n]) => [t, Number(n)]),
  );
  const rls = sql(db, "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relrowsecurity")[0][0];
  const indexes = sql(db, "SELECT indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1").map(([i]) => i);
  return { counts, rls: Number(rls), indexes };
}

console.log(`Backup drill: ${source} -> ${path.relative(root, file)} -> ${drill}\n`);
const before = inventory(source);

const dumpS = await timed(() => pipe(["pg_dump", "-U", USER, "-d", source, "-Fc"], { to: file }));
const mb = statSync(file).size / 1024 / 1024;
console.log(`dump     ${dumpS.toFixed(1)} s, ${mb.toFixed(1)} MB`);

if (!drill.endsWith("_restore_drill")) throw new Error("refusing to touch a database that is not a drill copy");
sql("postgres", `DROP DATABASE IF EXISTS "${drill}" WITH (FORCE)`);
sql("postgres", `CREATE DATABASE "${drill}"`);
// --no-owner: objects belong to whoever restores. Grants to the app role are kept, so the copy is usable as is.
const restoreS = await timed(() => pipe(["pg_restore", "-U", USER, "-d", drill, "--no-owner", "--exit-on-error"], { from: file }));
console.log(`restore  ${restoreS.toFixed(1)} s`);

const after = inventory(drill);
const problems = [];
for (const [t, n] of Object.entries(before.counts)) {
  if (after.counts[t] !== n) problems.push(`${t}: ${n} rows in ${source}, ${after.counts[t] ?? "missing"} in the copy`);
}
if (after.rls !== before.rls) problems.push(`RLS is on for ${before.rls} tables in ${source} but ${after.rls} in the copy`);
const missing = before.indexes.filter((i) => !after.indexes.includes(i));
if (missing.length) problems.push(`indexes missing in the copy: ${missing.join(", ")}`);

const rows = Object.values(before.counts).reduce((a, b) => a + b, 0);
console.log(`verify   ${Object.keys(before.counts).length} tables, ${rows} rows, ${before.rls} with RLS, ${before.indexes.length} indexes`);

if (!keep) sql("postgres", `DROP DATABASE "${drill}" WITH (FORCE)`);
if (problems.length) {
  console.error(`\nFAILED: the restored copy differs\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`\nOK: the backup restores to an identical copy in ${(dumpS + restoreS).toFixed(1)} s.${keep ? ` Kept ${drill}.` : ""}`);
