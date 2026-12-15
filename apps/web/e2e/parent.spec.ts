import { expect, test } from "@playwright/test";
import { login, USERS } from "./fixtures";

test("the parent sees their child's week in their saved language, and can switch", async ({ page }) => {
  // A fresh browser has no language stored; the demo parent's account says Tamil, so the app is in Tamil.
  await login(page, USERS.parent);
  await expect(page).toHaveURL(/\/parent/);
  await expect(page.getByRole("button", { name: "வெளியேறு" })).toBeVisible();

  const lang = page.getByRole("group", { name: /Language|மொழி/ });
  await lang.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "My Children" })).toBeVisible();
  await expect(page.getByText("Days active")).toBeVisible();

  // The choice is saved to the account: a new browser session opens in English now.
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await login(page, USERS.parent);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.getByRole("group", { name: /Language|மொழி/ }).getByRole("button", { name: "தமிழ்" }).click();
  await expect(page.getByRole("button", { name: "வெளியேறு" })).toBeVisible();
});
