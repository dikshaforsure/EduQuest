# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Four roles share one React web app. Each school is its own tenant.

- **Students (primary), aged about 10 to 17, Classes 6 to 8 today.** CBSE and Tamil Nadu State Board. They open the app to see what their teacher set, play a Wordwall game or take a quiz, check their results and progress, and (if the school allows it) ask the syllabus or the Study Coach for help. Many use a low-end Android phone on a patchy mobile connection; others use a shared school computer.
- **Teachers.** They browse and assign games, upload notes and question papers as PDFs, generate quiz drafts with the AI Copilot and approve each one, build quizzes, and check class insights and question quality. Mostly on school PCs or laptops, sometimes on a phone.
- **School admins.** They register the school, set up classes, subjects, teachers, students and parents, control the school's AI settings, and read the AI usage, trace and feedback pages.
- **Parents.** They see one child's week: active days, quizzes, what is due or overdue, and chapter mastery. Many have little experience with apps and read on a phone.

## Product Purpose

EduQuest turns curriculum games into a multi-school platform. Teachers assign games and AI-drafted quizzes, students practise, and a knowledge-tracing model (BKT, with an optional DKT service) tracks what each student has mastered, chapter by chapter. Success means a student always knows what to do next, a teacher spots who is struggling, and a parent understands their child's week at a glance.

## Positioning

- It grew out of Diksha Anand's IIT Madras internship project (the ChemAmaze Wordwall game repository for CBSE and TN Board students). The 18 ChemAmaze games are seeded content.
- Content is aligned across both boards: every game, question and notes passage is mapped to CBSE and TN learning outcomes, so one game can serve both boards.
- AI answers come only from the teacher's own uploaded material, with page citations. A teacher approves every AI-generated question before students see it.
- It keeps working without AI: if every provider fails or the school turns AI off, an offline engine takes over.

## Operating Context

- Students reach it in short sessions on a phone, often during or after school. School PCs are shared, so signing out matters.
- Wordwall games load in a sandboxed iframe from wordwall.net. They are third-party, heavy and slow on weak connections.
- Teachers work with real PDFs (syllabus, notes, question papers), including scanned Tamil pages that go through OCR.
- Email reminders and a weekly parent summary go out from the server.
- A school can turn student AI features off; the Ask and Coach links are then hidden.

## Capabilities and Constraints

- Stack: React 19, Vite, TypeScript, Tailwind CSS v4, TanStack Query, React Router, react-i18next. API: Node 22 + Express 5. No Next.js.
- Routes, API calls, auth and i18n keys are fixed for UI work. Playwright e2e tests (apps/web/e2e) rely on button text and accessible names such as "Sign in", "Start quiz" and "Assign".
- New npm dependencies need the owner's approval.
- Every user must accept the current privacy notice before using the app (a server-side rule; ConsentGate is its face).
- Quiz answer keys never reach the browser before submission; grading happens on the server.
- Terminology: "assignment" (a game or quiz set for a class, with an optional due date), "mastery" (BKT probability per chapter; mastered at 95% or more), "board" (CBSE or TN), "class" (for example 7-A), "Ask the Syllabus", "Study Coach", "AI Copilot".

## Brand Commitments

- Name: **EduQuest**, as text. No logo, colours or fonts must be kept; the redesign may create a wordmark.
- English and Tamil are both supported in every screen. English is what most users will read; Tamil must stay complete and equal in meaning, and Tamil strings often run longer.

## Evidence on Hand

- Status: a portfolio project made ready for a real school pilot. No real school uses it yet. Do not show or imply real schools, usage numbers, testimonials or outcomes.
- Seeded demo data: one demo school, a Science teacher for 7-A, students Arjun, Priya and Karthik, a parent account, and the 18 ChemAmaze games.
- Measured numbers exist only in the docs (eval reports, load tests). The IRT demo class is simulated and labelled as such.
- Screenshot tour of all 25 screens: docs/guide/EduQuest_Guide.pdf, chapter 12 (local, not in git); source images in docs/guide/shots/.

## Product Principles

1. **The next step is obvious.** Every student screen answers "what do I do now?" before anything else.
2. **Honest numbers, no labels on children.** Mastery and risk are shown as plain facts with reasons, never as a judgement of the child.
3. **Teachers stay in charge of AI.** AI drafts, the teacher decides; AI answers cite their source or say they cannot answer.
4. **Works on the weakest device in the class.** A slow phone on a weak connection is the baseline, not the edge case.
5. **Two languages, one product.** Tamil is never an afterthought: equal meaning, room for longer text, a font stack that renders it well.

## Accessibility & Inclusion

- WCAG 2.2 AA. Every action reachable by keyboard with a visible focus ring; tap targets at least 44px.
- Respect prefers-reduced-motion.
- Readers include children aged 10 and up and parents with little app experience, in English and Tamil. Plain language throughout.
- Meaning is never carried by colour alone (mastery, scores, correct or wrong answers).
