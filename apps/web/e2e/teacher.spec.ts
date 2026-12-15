import { expect, test } from "@playwright/test";
import { login, USERS } from "./fixtures";

test("the teacher writes a question, builds a quiz and assigns it to 7-A", async ({ page }) => {
  await login(page, USERS.teacher);
  await page.goto("/teacher/questions");

  await page.getByRole("button", { name: "Write a question" }).click();
  await page.getByPlaceholder("Chapter / topic").fill("Photosynthesis");
  await page.getByPlaceholder("Question", { exact: true }).fill("Which gas do plants take in for photosynthesis?");
  for (const [i, text] of ["Carbon dioxide", "Oxygen", "Nitrogen", "Helium"].entries()) {
    await page.getByPlaceholder(`Option ${String.fromCharCode(65 + i)}`).fill(text);
  }
  await page.locator('input[name="correct"]').first().check();
  await page.getByRole("button", { name: "Add to bank" }).click();
  const row = page.getByText("Which gas do plants take in for photosynthesis?");
  await expect(row).toBeVisible();

  await page.getByRole("checkbox", { name: /Which gas do plants take in/ }).check();
  await page.getByLabel("Quiz title").fill("Photosynthesis check");
  await page.getByRole("button", { name: "Create quiz" }).click();
  await expect(page.getByText("Photosynthesis check")).toBeVisible();

  // Open the assign form on this quiz's row, then send it (class 7-A is the only choice).
  const quizRow = page.locator("div").filter({ hasText: /^Photosynthesis check/ }).filter({ has: page.getByRole("button", { name: "Assign" }) }).last();
  await quizRow.getByRole("button", { name: "Assign" }).click();
  await page.locator("form").filter({ has: page.getByLabel("Class") }).getByRole("button", { name: "Assign" }).click();

  await page.goto("/teacher/assignments");
  await expect(page.getByText("Photosynthesis check")).toBeVisible();
});

test("the teacher's insight and quality pages load", async ({ page }) => {
  await login(page, USERS.teacher);
  for (const url of ["/teacher/insights", "/teacher/quality", "/teacher/games", "/teacher/documents"]) {
    await page.goto(url);
    await expect(page.locator("h1")).toBeVisible();
  }
});
