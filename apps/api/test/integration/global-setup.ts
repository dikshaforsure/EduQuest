import { execSync } from "node:child_process";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

let container: StartedPostgreSqlContainer | undefined;

/** Starts a throwaway Postgres with pgvector (the same image as docker-compose) and applies every migration. */
export async function setup(project: TestProject) {
  // TEST_DATABASE_URL lets CI use a service container instead of starting one here.
  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    container = await new PostgreSqlContainer("pgvector/pgvector:pg16").withDatabase("eduquest_test").start();
    url = container.getConnectionUri();
  }
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  project.provide("databaseUrl", url);
}

export async function teardown() {
  await container?.stop();
}
