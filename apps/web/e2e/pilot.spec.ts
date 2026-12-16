import { expect, test } from "@playwright/test";
import { apiAs, login, USERS } from "./fixtures";

// Phase 3.5: the privacy page, pilot feedback, and the school's student-AI switch.

test("anyone can read the privacy notice without an account", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Privacy notice" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { name: "Privacy notice" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How long it is kept" })).toBeVisible();
});

test("a teacher's feedback reaches the admin, who marks it done", async ({ page }) => {
  await login(page, USERS.teacher);
  await page.getByRole("button", { name: "Send feedback" }).click();
  const dialog = page.getByRole("dialog", { name: "Tell us what you think" });
  await dialog.getByLabel("What kind of note").selectOption("idea");
  await dialog.getByLabel("Your note").fill("Let me copy a quiz to another class");
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(dialog.getByText("Thank you! Your note has been sent.")).toBeVisible();
  await dialog.getByRole("button", { name: "OK" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();

  await login(page, USERS.admin);
  await page.getByRole("link", { name: "Feedback" }).click();
  const note = page.locator("div", { hasText: "Let me copy a quiz to another class" }).last();
  await expect(note).toBeVisible();
  await expect(page.getByText(/Meena Teacher \(Teacher\) on \/teacher/)).toBeVisible();
  await page.getByRole("button", { name: "Mark done" }).first().click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByText("Let me copy a quiz to another class")).toBeVisible();
});

test("when the admin turns student AI off, students no longer see Ask or the coach", async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto("/admin/school");
  await page.getByLabel("Students can use Ask and the Study Coach").uncheck();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  try {
    await login(page, USERS.student);
    await expect(page.getByRole("link", { name: "My Assignments" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ask the Syllabus" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Study Coach" })).toHaveCount(0);
  } finally {
    // Later tests expect the default.
    const admin = await apiAs(USERS.admin);
    await admin.patch("/api/school/settings", { data: { studentAiEnabled: true } });
  }
});
