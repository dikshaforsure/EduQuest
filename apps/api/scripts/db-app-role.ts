/**
 * Lets the API's database role log in (Phase 3.3): `npm run db:app-role -w apps/api`.
 *
 * The row-level-security migration creates `eduquest_app` without a password. This sets the
 * password from APP_DATABASE_URL, connecting as the owner (DATABASE_URL). Run it once per database
 * server, and again after changing the password. Keeping the password out of the migration means
 * it never lands in git.
 */
import { PrismaClient } from "@prisma/client";

const owner = process.env.DATABASE_URL;
const app = process.env.APP_DATABASE_URL;
if (!owner || !app) {
  console.error("Set DATABASE_URL (owner) and APP_DATABASE_URL (the API's role) first.");
  process.exit(1);
}
const u = new URL(app);
const role = decodeURIComponent(u.username);
const password = decodeURIComponent(u.password);
if (role !== "eduquest_app") {
  console.error(`APP_DATABASE_URL must use the eduquest_app role (it uses "${role}").`);
  process.exit(1);
}
if (password.length < 8) {
  console.error("Give eduquest_app a password of at least 8 characters in APP_DATABASE_URL.");
  process.exit(1);
}
if (process.env.NODE_ENV === "production" && password.length < 20) {
  console.error("In production, use a generated password of at least 20 characters.");
  process.exit(1);
}

const db = new PrismaClient({ datasourceUrl: owner });
// ALTER ROLE takes no bind parameters; the password is quoted as a SQL literal instead.
await db.$executeRawUnsafe(`ALTER ROLE eduquest_app WITH LOGIN PASSWORD '${password.replace(/'/g, "''")}'`);
await db.$disconnect();
console.log("eduquest_app can now log in.");
