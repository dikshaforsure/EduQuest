# Phase 0 findings: EduQuest web UI (before the redesign)

Recorded 2026-12-16 from the source in `apps/web/src` and a screenshot sweep of every route at 375px and 1280px (`docs/redesign/before/`, with `metrics.json`). The sweep ran against the e2e database with a little extra data (two quizzes, two game assignments, one quiz attempt) added through the API. Ranked by impact on students first, then parents, teachers and admins.

Paths are relative to `apps/web/src`.

## Critical: blocks or misleads students

1. **No mobile layout. Every signed-in page is broken on a phone.** The 240px sidebar never collapses, so at 375px the content column is 135px wide and pages overflow sideways by up to 198px. Assignment titles wrap one word per line, and the quiz overflows by 44px. Fix: a bottom nav or collapsible nav for students, a top bar for the rest. `components/Layout.tsx:24`, `:72`
2. **A failed request looks like "nothing to do".** Student Home, Progress and Parent Home check `isLoading` but never `isError`, so on a dropped connection they fall through to the empty state ("No assignments yet. Check back later!"). Teacher Insights, Quality and Copilot do the same, with no loading state at all. `pages/student/Home.tsx:80-83`, `pages/student/Progress.tsx:17,39`, `pages/parent/Home.tsx:38-39,67`, `pages/teacher/Insights.tsx:91`, `pages/teacher/Quality.tsx:91`, `pages/teacher/Copilot.tsx:52`
3. **The quiz is hard to use on a phone and by keyboard.** Answer options are 14px text. The `radiogroup` has no label and no arrow-key handling. The progress bar has no text alternative and tracks answered questions, not position. Answers vanish if the page reloads. "Back" and "Next" are 36px tall. `pages/student/Quiz.tsx:47-49`, `:53-70`, `:72-82`
4. **The Wordwall game has no loading or failed state.** A slow or blocked iframe shows a blank grey box with no message and no retry. "I finished this game" sits below a 16:9 frame that is only 190px tall on a phone. Progress also loads a full game iframe on page load just to suggest it, which is heavy on mobile data. `components/GameFrame.tsx:9-17`, `pages/student/Home.tsx:64-72`, `pages/student/Progress.tsx:27-33`
5. **Nobody hears what changed.** The app has no `aria-live`, `role="status"` or `role="alert"` anywhere. Quiz submit errors, AI answers, Coach plans, "Saved", "Thanks" and every `ErrorText` are silent to screen readers. `components/ui.tsx:79-82` (and every page that renders results)
6. **Tap targets are below 44px almost everywhere.** Buttons are about 36px tall, inputs about 38px, and the sign-out, feedback, change-password and language links are about 16 to 24px. On Student Home, 17 of 19 controls are under 44px at 375px. `components/ui.tsx:15`, `:26`, `components/Layout.tsx:52-68`, `components/LanguageSwitch.tsx:21`

## High: hurts students every day

7. **No "what do I do next".** To-do items sit in one flat list in API order. Due dates aren't ranked, and nothing is overdue, due today or due tomorrow. Games and quizzes look the same apart from a small badge, and nothing shows the subject. `pages/student/Home.tsx:31-33`, `:37-44`, `:86-89`
8. **Links wrap buttons, so each action is a nested interactive element.** That gives two tab stops and confusing screen-reader output (Start quiz, Review, Retake, See my progress, Assign game/quiz). The e2e tests click these as buttons, so changing them needs care. `pages/student/Home.tsx:54-60`, `pages/student/Result.tsx:27-29`, `pages/teacher/Assignments.tsx:44-45`
9. **Results rely on colour and strikethrough.** A wrong answer is rose text with a line through it, a correct one is green with "✓", and an unanswered one isn't marked. The score message doesn't say what to do next (there is only "See my progress"). `pages/student/Result.tsx:32-37`, `:46-54`
10. **Mastery is shown as colour plus jargon.** The bar colour (rose, amber, green) is the only band cue. "Chance you get the next question right: 62%" and "Predictions by the built-in model" are model talk aimed at children. There is no history, so progress over time is invisible. `components/ui.tsx:93-103`, `pages/student/Progress.tsx:52-55`, `:63`
11. **Study Coach and Ask give no feedback while they work.** The button text changes to "Planning…" for about 14 seconds with nothing else. Internal tool names show as badges, and "Planned by Gemini" appears in the UI. The text boxes are labelled only by their placeholder. Ask history uses the array index as its key. `pages/student/Coach.tsx:53-55`, `:76-83`, `pages/Ask.tsx:38-41`, `:47-48`, `:63-66`
12. **Low-contrast text.** `text-slate-400` (#94a3b8 on white, about 2.6:1) is used for the character counter, model credit, timestamps, the parent's email note and the progress footnote. `pages/Ask.tsx:41,63`, `pages/student/Progress.tsx:63`, `pages/parent/Home.tsx:124`, `components/Notifications.tsx:83`, `components/Feedback.tsx:31`
13. **Focus is barely visible.** Inputs use `outline-none` with a 2px indigo-100 ring, about 1.2:1 against white. Buttons rely on the browser default. `components/ui.tsx:26`, `:15`
14. **The sidebar footer is crowded.** Language switch, email setting, name, sign out, feedback and change password are crammed into 12px text, and "Sign out" sits right next to "Send feedback". On a shared school PC, signing out has to be easy to find. `components/Layout.tsx:49-69`

## Medium: dialogs, forms and copy

15. **Hand-built dialogs have no focus management.** There is no focus trap, Escape doesn't close them, focus doesn't return to the opener, a scrim click closes them, and success says "OK". The notifications popover doesn't close on Escape. `components/ChangePassword.tsx:41-62`, `components/FeedbackButton.tsx:45-71`, `components/Notifications.tsx:37-42,56`
16. **Sign-in and register give children no help.** There is no password visibility toggle, the raw server message shows as the error, and the tagline ("Curriculum-aligned learning games and AI for…") is written for adults. The gradient card is the stock look. `pages/Login.tsx:15-26`, `:61-67`, `pages/Register.tsx:57-60`
17. **The consent screen hides the notice in a 55vh scroll box.** "I agree" is the only weighted action and "Sign out" is muted text, which is fine but cramped on a phone. `components/ConsentGate.tsx:46-57`
18. **Empty states are dead ends.** `Empty` is a dashed box of muted text with no next step, for example "No assignments yet. Check back later!" and "Complete a quiz to see your mastery here." `components/ui.tsx:84-86`
19. **Loading is the bare word "Loading…"** with no skeleton, so layout jumps once content arrives. `components/ui.tsx:88-91`
20. **Emoji are used as icons:** 🔔, 📄, 🎮, 📝, 📖, 🔁, 👍/👎, 🎉. They render differently on every Android version and some screen readers read them aloud. `components/Notifications.tsx:53`, `pages/student/Coach.tsx:26,127`, `pages/Ask.tsx:56,59`, `components/Feedback.tsx:24-25`

## Teacher, admin and parent

21. **Destructive actions use the browser's `confirm()`.** That covers removing assignments and deleting documents, questions, people, classes and subjects. There is no undo and the deleted item isn't named in a styled dialog. `pages/teacher/Assignments.tsx:72`, `pages/teacher/Documents.tsx:115`, `pages/teacher/Questions.tsx:122`, `pages/admin/People.tsx:215`, `pages/admin/School.tsx:121,128`
22. **Inputs are labelled only by placeholders.** This covers the question writer (chapter, question, options A to D, explanation), the editor, the Games filters and search, School's class and subject names, and the Copilot chapter. The "correct answer" radios have only a `title`, and the editor's radios have no `name`, so arrow keys don't group them. `pages/teacher/Questions.tsx:78-91`, `pages/teacher/QuestionEditor.tsx:44-51`, `pages/teacher/Games.tsx:81-99`, `pages/admin/School.tsx:51,91`
23. **A Delete button sits inside a `<label>`.** A click near it toggles the checkbox, and the label holds two controls. `pages/teacher/Questions.tsx:104-127`
24. **Class Insights can't be scanned in 5 seconds.** The heatmap is colour-coded, students are not sorted by need, and "Check in with" sits above the heatmap as unsorted plain text. `pages/teacher/Insights.tsx:30-36`, `:77-83`, `:107-118`
25. **Tables are incomplete.** Assignment completions have no header row, and Quality's headers explain themselves only through `title` tooltips. `pages/teacher/Assignments.tsx:77-87`, `pages/teacher/Quality.tsx:99-102`
26. **The parent page is the simplest in the app but reads like a dashboard.** Stats show without context ("3/7"), overdue is an amber pill, and mastery uses the same colour-only bars. `pages/parent/Home.tsx:71-79`, `:87-92`, `:117`
27. **The due date has no visible time.** AssignDialog stores 23:59 local, but the form shows only a date input, and it is called a dialog although it is an inline form. `pages/teacher/AssignDialog.tsx:36`, `:63-65`

## System-wide

28. **No design tokens and no dark mode.** Every colour is a Tailwind default utility written inline (indigo and slate), and `index.css` holds only the import and the Tamil font stack. `index.css:1-6`, `index.html:8`
29. **Reduced motion isn't handled anywhere** (small today, but required once motion is added). There is no `motion-reduce` and no `prefers-reduced-motion`.
30. **Tamil length isn't designed for.** Fixed widths such as `max-w-36`, `w-56` and `w-80`, and 12px meta text, will clip or crowd longer Tamil strings. `pages/teacher/Games.tsx:81-94`, `pages/parent/Home.tsx:56`, `components/Notifications.tsx:57`

## What was not done

- `/impeccable critique`, `/impeccable audit`, UI/UX Behaves `/audit` and `/a11y-check` were not run as separate passes. You asked to move on to Phase 1, so this list comes from a full read of the source plus the measured screenshots. Those passes run per page in Phase 3, as planned.
- No automated axe scan; axe-core is not installed and adding it needs your OK.
