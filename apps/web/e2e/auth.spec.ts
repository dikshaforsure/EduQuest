import { expect, test } from "@playwright/test";
import { login, submitLogin, USERS } from "./fixtures";

test("a wrong password shows an error and stays on the login page", async ({ page }) => {
  await submitLogin(page, USERS.teacher, "definitely-wrong");
  await expect(page.getByText("Wrong email or password")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("each role lands on its own home page", async ({ page }) => {
  const homes: [string, RegExp][] = [
    [USERS.admin, /\/admin/],
    [USERS.teacher, /\/teacher/],
    [USERS.student, /\/student/],
    [USERS.parent, /\/parent/],
  ];
  for (const [email, url] of homes) {
    await page.context().clearCookies();
    await login(page, email);
    await expect(page).toHaveURL(url);
  }
});

test("a student who types an admin URL is sent away", async ({ page }) => {
  await login(page, USERS.student);
  await expect(page).toHaveURL(/\/student/);
  await page.goto("/admin/people");
  await expect(page).not.toHaveURL(/\/admin/);
});

test("signing out ends the session", async ({ page }) => {
  await login(page, USERS.teacher);
  await expect(page).toHaveURL(/\/teacher/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/teacher/assignments");
  await expect(page).toHaveURL(/\/login|\/$/);
});

test("signing out without a connection says so, and works once it is back", async ({ page }) => {
  await login(page, USERS.teacher);
  await expect(page).toHaveURL(/\/teacher/);
  await page.route("**/api/auth/logout", (route) => route.abort("internetdisconnected"));
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("alert")).toContainText("you're still signed in");
  await expect(page).toHaveURL(/\/teacher/);

  await page.unroute("**/api/auth/logout");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
});
