import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma, PrismaClient } from "@prisma/client";

/**
 * Tenant isolation in the database (Phase 3.3).
 *
 * Every school-owned table has a Postgres row-level security policy (see the migration
 * 20261216100000_row_level_security). A policy lets a row through only if its school matches
 * `app.school_id`, or if `app.bypass_rls` is on. This file sets those two settings for every query,
 * from the context of the code that runs it:
 *
 * - a signed-in request runs inside withSchool(user.schoolId), set by requireAuth;
 * - sign-in, the worker's cross-school jobs, scripts and tests run inside asSystem;
 * - anything else sets nothing, and the policies return no rows (fail closed).
 *
 * The settings are transaction-local (`set_config(..., true)`), so each query runs in a short
 * transaction with them, and a pooled connection never carries one school's setting into the next
 * query. The route code keeps its own `where: { schoolId }` filters: RLS is the second wall, for the
 * day one of those is forgotten.
 */
type Tenant = { schoolId: string } | { system: true };

const tenant = new AsyncLocalStorage<Tenant>();
const SYSTEM: Tenant = { system: true };

// Prisma queries are lazy: they run when awaited, not when called. So the work is awaited inside
// run(); returning the bare promise would run the query after the context has gone.
export const withSchool = <T>(schoolId: string, fn: () => T | Promise<T>): Promise<T> => tenant.run({ schoolId }, async () => await fn());
export const asSystem = <T>(fn: () => T | Promise<T>): Promise<T> => tenant.run(SYSTEM, async () => await fn());
/** The school the current code runs for, if any. */
export const currentSchool = () => {
  const t = tenant.getStore();
  return t && "schoolId" in t ? t.schoolId : null;
};

// The API connects as a role that RLS applies to (APP_DATABASE_URL). Migrations, the seed and other
// owner tasks use DATABASE_URL. Without APP_DATABASE_URL (old setups) the app uses DATABASE_URL, and
// index.ts warns, or in production refuses to start, if that role skips RLS.
export const base = new PrismaClient({ datasourceUrl: process.env.APP_DATABASE_URL || process.env.DATABASE_URL });

const schoolOf = (t: Tenant) => ("schoolId" in t ? t.schoolId : "");
const bypassOf = (t: Tenant) => ("system" in t ? "on" : "off");

function scoped(getTenant: () => Tenant | undefined) {
  return base.$extends({
    query: {
      async $allOperations({ args, query }) {
        const t = getTenant();
        // No context: run as is, and RLS shows nothing.
        if (!t) return query(args);
        const [, result] = await base.$transaction([
          base.$executeRaw`SELECT set_config('app.school_id', ${schoolOf(t)}, true), set_config('app.bypass_rls', ${bypassOf(t)}, true)`,
          query(args),
        ]);
        return result;
      },
    },
  });
}

/** The client the app uses: scoped to the school of the code that calls it. */
export const prisma = scoped(() => tenant.getStore());

/** Sees every school. Only for scripts, tests and the worker's cross-school jobs. */
export const systemPrisma = scoped(() => SYSTEM);

/**
 * An interactive transaction with the current tenant applied once for the whole transaction.
 * Use this instead of prisma.$transaction: the extended client would open a second, separate
 * transaction for each query.
 */
export function transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>, opts?: { timeout?: number }): Promise<T> {
  const t = tenant.getStore();
  return base.$transaction(
    async (tx) => {
      if (t) await tx.$executeRaw`SELECT set_config('app.school_id', ${schoolOf(t)}, true), set_config('app.bypass_rls', ${bypassOf(t)}, true)`;
      return fn(tx);
    },
    // Prisma's defaults (2 s to get a connection, 5 s to finish) made quiz submissions fail with
    // P2028 when the server was busy in the load test (Phase 3.4). A late submission beats a lost one.
    { maxWait: 10_000, timeout: 15_000, ...opts },
  );
}

/** True if the connected role skips RLS (superuser or BYPASSRLS), so isolation is not enforced. */
export async function rlsBypassedByRole(): Promise<boolean> {
  const [r] = await base.$queryRaw<{ skips: boolean }[]>`SELECT (rolsuper OR rolbypassrls) AS skips FROM pg_roles WHERE rolname = current_user`;
  return !!r?.skips;
}
