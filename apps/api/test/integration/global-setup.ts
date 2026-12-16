import { execSync } from "node:child_process";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
    appDatabaseUrl: string;
  }
}

let container: StartedPostgreSqlContainer | undefined;

/**
 * Starts a throwaway Postgres with pgvector (the same image as docker-compose), applies every
 * migration as the owner, and lets the app role log in. The app under test connects as that role,
 * so row-level security applies to the tests exactly as it does in production.
 */
export async function setup(project: TestProject) {
  // TEST_DATABASE_URL lets CI use a service container instead of starting one here.
  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    container = await new PostgreSqlContainer("pgvector/pgvector:pg16").withDatabase("eduquest_test").start();
    url = container.getConnectionUri();
  }
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  const app = new URL(url);
  app.username = "eduquest_app";
  app.password = "eduquest_app_test";
  execSync("npx tsx scripts/db-app-role.ts", { env: { ...process.env, DATABASE_URL: url, APP_DATABASE_URL: app.href, NODE_ENV: "test" }, stdio: "pipe" });
  project.provide("databaseUrl", url);
  project.provide("appDatabaseUrl", app.href);
}

export async function teardown() {
  await container?.stop();
}
