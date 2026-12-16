import { expect, test } from "@playwright/test";
import { apiAs, login, USERS } from "./fixtures";

test.beforeAll(async () => {
  // Set up through the API as the teacher: this test is about the student's side.
  const t = await apiAs(USERS.teacher);
  const [subject] = await (await t.get("/api/subjects")).json();
  const ids: string[] = [];
  for (const [prompt, correctIndex] of [
    ["What does an acid turn blue litmus?", 0],
    ["What is the pH of pure water?", 1],
  ] as const) {
    const q = await t.post("/api/questions", {
      data: { subjectId: subject.id, chapter: "Acids, bases and salts", prompt, options: prompt.includes("litmus") ? ["Red", "Green"] : ["1", "7"], correctIndex },
    });
    ids.push((await q.json()).id);
  }
  const quiz = await (await t.post("/api/quizzes", { data: { subjectId: subject.id, title: "Litmus and pH", questionIds: ids } })).json();
  const res = await t.post("/api/assignments", { data: { classId: subject.classId, type: "QUIZ", quizId: quiz.id } });
  expect(res.status()).toBe(201);
});

test("the student takes an assigned quiz and sees the result and progress", async ({ page }) => {
  await login(page, USERS.student);
  await expect(page).toHaveURL(/\/student/);
  const card = page.locator("div").filter({ hasText: "Litmus and pH" }).filter({ has: page.getByRole("link", { name: "Start quiz" }) }).last();
  await card.getByRole("link", { name: "Start quiz" }).click();

  await page.getByRole("radio", { name: /Red/ }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("radio", { name: /7/ }).click();
  await page.getByRole("button", { name: "Submit quiz" }).click();

  await expect(page).toHaveURL(/\/student\/results\//);
  await expect(page.getByText("2 of 2 right")).toBeVisible();
  await page.getByRole("link", { name: "See my progress" }).click();
  await expect(page).toHaveURL(/\/student\/progress/);
  await expect(page.getByText("Acids, bases and salts").first()).toBeVisible();
});
