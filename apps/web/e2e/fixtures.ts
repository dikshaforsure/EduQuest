import { expect, request, type Page } from "@playwright/test";
import { E2E } from "./env";

export const USERS = {
  admin: "admin@demo.school",
  teacher: "teacher@demo.school",
  student: "arjun@demo.school",
  parent: "parent@demo.school",
} as const;

/** Fills in and sends the real login form. */
export async function submitLogin(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Signs in and waits until the app has left the login page, so the session cookie is set. */
export async function login(page: Page, email: string, password = E2E.password) {
  await submitLogin(page, email, password);
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** An API client signed in as someone, for setting up data a test is not about. */
export async function apiAs(email: string) {
  const ctx = await request.newContext({ baseURL: E2E.apiUrl });
  const res = await ctx.post("/api/auth/login", { data: { email, password: E2E.password } });
  expect(res.ok()).toBeTruthy();
  return ctx;
}
