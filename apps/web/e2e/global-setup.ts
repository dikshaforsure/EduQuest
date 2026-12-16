import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { E2E } from "./env";

/**
 * A clean test database for every run:
 * 1. `migrate deploy` creates eduquest_e2e if missing and applies migrations (it never drops anything).
 * 2. Every table is emptied, but only if the database name ends in _e2e or _test, so a wrong
 *    E2E_DATABASE_URL can never wipe a dev or production database.
 * 3. The demo school is loaded with the test password.
 * The API's role (eduquest_app) is allowed to log in after step 1, as in a real deployment.
 */
export default function globalSetup() {
  const dbName = new URL(E2E.dbUrl).pathname.slice(1);
  if (!/_(e2e|test)$/.test(dbName)) throw new Error(`Refusing to reset "${dbName}": the end-to-end database name must end in _e2e or _test`);

  const api = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../api");
  const env = { ...process.env, DATABASE_URL: E2E.dbUrl, DEMO_PASSWORD: E2E.password, NODE_ENV: "test" };
  const run = (cmd: string, input?: string, extra: Record<string, string> = {}) =>
    execSync(cmd, { cwd: api, env: { ...env, ...extra }, input, stdio: ["pipe", "pipe", "pipe"] });

  run("npx prisma migrate deploy");
  run("npx tsx scripts/db-app-role.ts", undefined, { APP_DATABASE_URL: E2E.appDbUrl });
  run(
    `npx prisma db execute --url "${E2E.dbUrl}" --stdin`,
    `DO $$ DECLARE t text; BEGIN
       FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' LOOP
         EXECUTE format('TRUNCATE %I CASCADE', t);
       END LOOP;
     END $$;`,
  );
  run("npx tsx prisma/seed.ts");
}
