import { expect, test } from "@playwright/test";
import { login, USERS } from "./fixtures";

test("the admin adds a teacher, who can then sign in", async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto("/admin/people");
  await page.getByRole("button", { name: "Teachers" }).click();
  await page.getByLabel("Name").fill("Meena Teacher");
  await page.getByLabel("Email", { exact: true }).fill("meena@demo.school");
  await page.getByLabel("Initial password").fill("meena-pass-1");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("meena@demo.school")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("meena@demo.school");
  await page.getByLabel("Password").fill("meena-pass-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/teacher/);
  // A new account sees the privacy notice first (Phase 3.5), and the app only after accepting it.
  await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await page.getByRole("button", { name: "I have read this and agree" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("the admin dashboard and AI traces pages load", async ({ page }) => {
  await login(page, USERS.admin);
  await expect(page).toHaveURL(/\/admin/);
  await page.goto("/admin/traces");
  await expect(page.locator("h1")).toBeVisible();
});
