# EduQuest: AI-powered curriculum-aligned learning platform for CBSE and Tamil Nadu Board schools

**Owner:** Diksha Anand ([@dikshaforsure](https://github.com/dikshaforsure))
**Origin:** extends Diksha's IIT Madras internship project, *"Development of a Curriculum Aligned Educational Game Repository for CBSE and Tamil Nadu Board Students"* ([ChemAmaze-cbse](https://github.com/dikshaforsure/ChemAmaze-cbse)), a static HTML/Wordwall game site. EduQuest turns it into a multi-school platform with AI and ML.
**Resume framing:** "Project: EduQuest, extending my IIT Madras internship work." The internship entry stays as it was.

---

## 1. Tech stack

| Layer | Phase 0 | Added later |
|---|---|---|
| Language | TypeScript everywhere (Node 22) | Python 3.12 for the ML service (Phase 2) |
| Repo | npm workspaces monorepo: `apps/api`, `apps/web`, `packages/shared` | — |
| Backend | Express 5, Zod validation, Prisma ORM, pino logging, helmet, express-rate-limit, multer (uploads) | BullMQ workers (P2) |
| Frontend | React 18 + Vite, React Router, TanStack Query, Tailwind + shadcn/ui, react-hook-form + Zod, Recharts | react-i18next for Tamil (P2) |
| Shared | `packages/shared`: Zod schemas + TS types used by both API and web | — |
| Database | PostgreSQL 16 + **pgvector** (Docker `pgvector/pgvector:pg16`) | Row-Level Security (P3) |
| Auth | JWT access token + httpOnly refresh cookie, argon2 password hashing, role-based access | — |
| PDF parsing | `pdfjs-dist` text extraction | Tesseract OCR `eng+tam` (P2) |
| Embeddings | `@huggingface/transformers` running **multilingual-e5-small** locally (free, CPU) | — |
| LLM | `@anthropic-ai/sdk`: Claude Sonnet for generation, structured JSON via tool schemas | Haiku routing + prompt caching (P1) |
| ML | BKT written in TypeScript | IRT (P1); DKT in PyTorch and XGBoost + SHAP in FastAPI (P2); MLflow |
| Observability | pino structured logs, request IDs, an `ai_usage` table (tokens and cost) | Langfuse (P1), OpenTelemetry + Grafana, Sentry (P2) |
| Testing | Vitest unit tests for core logic (BKT, validators) | Supertest, Testcontainers, Playwright, AI eval set (P3) |
| Infra | Docker Compose (Postgres); deploy API → Render, web → Vercel, DB → Neon | Redis, S3/R2 (P2) |

---

## 2. Phase overview

| Phase | Goal | Duration | Final outcome |
|---|---|---|---|
| **0** | Core product, every feature working | 1 week | Deployed app: school management, game repository, quizzes, PDF RAG, AI quiz generator, BKT mastery. Resume-ready. |
| **1** | Agentic AI and curriculum intelligence | 2 weeks | Study Coach agent, CBSE ↔ TN alignment model, IRT, token optimisation, LLM observability |
| **2** | Deeper ML, scale and stakeholders | 3 weeks | Python ML service (DKT, risk model), queues, object storage, parent portal, Tamil, full observability |
| **3** | Hardening and pilot | 2 weeks | Full test suites, security review, RLS, load tests, privacy, a pilot-ready school deployment |

---

## 3. Phase 0: core product (7 days): ✅ built 2026-12-15

> **Status:** micro-phases 0.1–0.7 are implemented and verified end to end in the browser (admin, teacher and student flows) and by API smoke tests.
> **Deviations from the plan:**
> - one httpOnly session cookie instead of an access + refresh pair;
> - an offline AI fallback was added, so every feature works without an API key;
> - the API serves the built web app from one Docker image.
>
> **Not done:** the hosted deployment needs Diksha's Render/Neon accounts (the Dockerfile is ready).

**Phase goal:** the main features work end to end on a deployed URL. No optimisation and no heavy testing yet; only core logic gets unit tests.

### Data model (Prisma)
- `School`, `User` (role: ADMIN | TEACHER | STUDENT, `schoolId`), `Class`, `Subject`
- `TeacherAssignment` (teacher ↔ class ↔ subject), `Enrollment` (student ↔ class)
- `Game` (board CBSE|TN, grade, subject, chapter, title, `embedUrl`, `sourceUrl`, `schoolId` nullable for global seeds)
- `Question` (chapter, prompt, options JSON, `correctIndex`, explanation, status DRAFT|APPROVED, origin MANUAL|AI, `sourceChunkIds`)
- `Quiz`, `QuizQuestion`
- `Assignment` (type GAME|QUIZ, refId, classId, dueAt), `AssignmentCompletion`
- `QuizAttempt`, `AnswerEvent` (studentId, questionId, chapter, isCorrect, answeredAt)
- `Document` (teacher upload: title, type SYLLABUS|NOTES|QP|OTHER, classId, subjectId, status PROCESSING|READY|FAILED)
- `Chunk` (documentId, text, page, `embedding vector(384)`)
- `Mastery` (studentId, chapter, pKnown, updatedAt)
- `AiUsage` (feature, model, inputTokens, outputTokens, costUsd, userId, createdAt)

### Micro-phase 0.1 (Day 1): foundation and school core
- **Work:**
  - Monorepo scaffold and Docker Compose for Postgres + pgvector.
  - Prisma schema + first migration.
  - Express app skeleton: error handler, request ID, pino, helmet, CORS.
  - Auth: register school (creates the admin), login, refresh, logout, `requireRole` middleware, and a `schoolId` filter on every query.
  - Admin CRUD: classes, subjects, teachers, students; assign teacher ↔ class/subject; enroll students.
  - React app: login page, role-based layout and sidebar, admin pages.
  - Seed script: demo school with users.
- **Features delivered:** multi-school sign-up, role login, admin management screens.
- **Outcome:** an admin can log in, create a class, a subject, a teacher and students; the teacher and students can log in to their own (empty) dashboards.

### Micro-phase 0.2 (Day 2): curriculum-aligned game repository and assignments
- **Work:**
  - Import the 18 ChemAmaze games as global seeds, tagged board/grade/subject/chapter.
  - Game browser with filters (board, class, subject, chapter).
  - Teachers add their own Wordwall games: HTTPS `wordwall.net/embed/...` URLs only, validated with the URL parser.
  - Assignments: a teacher assigns a game to a class with a due date.
  - Student "My Assignments" page; game player (sandboxed iframe + open-externally fallback); mark complete.
  - Teacher sees completion per assignment.
- **Features delivered:** game repository, assignment workflow, student game play.
- **Outcome:** a teacher assigns a ChemAmaze game; the student plays it and marks it done; the teacher sees completion status.

### Micro-phase 0.3 (Day 3): quiz engine
- **Work:**
  - Question bank CRUD (MCQ, tagged by chapter).
  - Quiz builder: pick questions → quiz; assign the quiz to a class.
  - Student quiz-taking UI: one question at a time, then a summary.
  - Server-side grading; the answer key is never sent to the client before submission.
  - Each answer saved as an `AnswerEvent`; results page with explanations.
- **Features delivered:** question bank, quizzes, grading, attempt history.
- **Outcome:** a student completes an assigned quiz and sees a score and explanations; answer events are stored for ML.

### Micro-phase 0.4 (Day 4): teacher PDF upload and "Ask my syllabus" (RAG)
- **Work:**
  - Upload PDF (multer; size/type limits; saved to local disk).
  - Background processing (in-process async): extract text per page → chunk (~400 tokens, 50 overlap) → embed with multilingual-e5-small → store in pgvector.
  - Document list with a status badge.
  - Student/teacher "Ask" page: embed the question → cosine top-5, filtered by `schoolId` + class/subject → Claude answers only from those chunks, citing page numbers.
  - If the best similarity is below a threshold, reply "not found in your material" without calling the LLM.
- **Features delivered:** teacher knowledge base, grounded Q&A with citations.
- **Outcome:** a teacher uploads a chapter PDF; a student asks a question and gets a short answer citing the PDF page; an off-topic question is politely refused.

### Micro-phase 0.5 (Day 5): Teacher AI Copilot (quiz generation with human-in-the-loop)
- **Work:**
  - The teacher picks a document or chapter, the number of questions and a difficulty.
  - Retrieve the relevant chunks → Claude, with a tool/JSON schema, returns questions.
  - Validate with Zod: 4 options, a valid `correctIndex`, non-empty explanation, chunk IDs cited; retry once on failure.
  - Save the questions as DRAFT.
  - Review screen: edit, approve or reject each question; approved ones enter the question bank.
  - One click: create a quiz from the approved questions and assign it.
- **Features delivered:** AI quiz generation grounded in the teacher's own material, with teacher approval.
- **Outcome:** from an uploaded PDF, a teacher generates 10 questions, edits one, approves 9 and assigns the quiz; AI questions are never visible to students before approval.

### Micro-phase 0.6 (Day 6): ML, BKT knowledge tracing and mastery dashboards
- **Work:**
  - BKT module in TypeScript: parameters P(L0)=0.2, P(T)=0.15, P(G)=0.2, P(S)=0.1 per chapter (a config file).
  - Posterior update on each answer, then the learning transition.
  - Hook: after grading, update `Mastery` for each answered chapter.
  - Student "My Progress" page: mastery bar per chapter, plus "practise next" (lowest-mastery chapter → matching game or quiz).
  - Teacher class heatmap: students × chapters (Recharts).
  - Vitest: hand-calculated update test, probability bounds, sequence replay.
- **Features delivered:** per-student concept mastery, simple recommendation, class heatmap.
- **Outcome:** after a quiz, the student's mastery bars change correctly; the teacher heatmap shows which chapters the class is weak in; BKT tests pass.

### Micro-phase 0.7 (Day 7): guardrails, usage tracking, deployment, documentation
- **Work:**
  - Guardrails:
    - PDF text wrapped in `<document>` tags and marked as untrusted data in the system prompt;
    - input length limits;
    - per-user rate limit on AI endpoints;
    - `max_tokens` caps;
    - Zod validation on all LLM output.
  - Log every LLM call to `AiUsage`; admin "AI usage" card (tokens and cost).
  - Deploy: Neon Postgres (pgvector), Render (API), Vercel (web); environment variables documented.
  - README: architecture diagram, setup, features, screenshots; a 3-minute demo video.
- **Features delivered:** basic AI safety, cost visibility, live demo.
- **Outcome:** the full demo flow runs on the deployed URL; the README lets anyone run the app locally with `docker compose up` + `npm run dev`.

### Phase 0 final outcome
A deployed, working platform. The demo:
1. An admin onboards a school.
2. A teacher uploads a chapter PDF, generates an AI quiz, approves it and assigns it along with a ChemAmaze game.
3. A student plays the game, takes the quiz and asks a syllabus question (cited answer).
4. The student's mastery updates, and the teacher's heatmap shows class gaps.

**Interview topics covered:** REST API design, JWT/RBAC, multi-tenancy, SQL schema design, RAG (chunking, embeddings, vector search, grounding), LLM structured output and validation, human-in-the-loop AI, Bayesian Knowledge Tracing, deployment.

---

## 4. Phase 1: agentic AI and curriculum intelligence (2 weeks)

> **Status (2026-12-15): built and tested locally.** See README "Features (Phase 1)" and docs/DESIGN_DECISIONS.md. Still open:
> - Diksha reviews and extends the alignment labels (`eval/alignment-labels.csv`, rows marked `claude-draft`);
> - Langfuse export is untested until keys are added;
> - Claude-side savings are unmeasured (no Anthropic key yet).

### Micro-phase 1.1: CBSE ↔ TN syllabus alignment model
- **Work:**
  - Seed learning outcomes for CBSE and TN Samacheer Kalvi (Science and Maths, Classes 6–8), stored as IDs with paraphrased descriptors.
  - Embed the outcomes; map every game, question and chunk to its top-3 outcomes on both boards.
  - Diksha hand-labels 100–150 pairs for evaluation.
  - Report Precision@5 and MRR against a BM25 baseline.
- **Outcome:** every piece of content shows "CBSE: X / TN: Y" tags; an evaluation notebook reports real metrics; one game serves both boards.

### Micro-phase 1.2: Student Study Coach agent
- **Work:**
  - A tool-calling agent loop (Claude tool use; LangGraph.js if the state grows) with these tools: `get_mastery`, `search_docs`, `recommend_content`, `make_practice_set`.
  - Each tool is scoped to the logged-in student; a maximum of 5 steps per run.
  - Output: a weekly revision plan with linked games and quizzes.
- **Outcome:** a student asks "help me prepare for my acids test" and receives a cited plan with assigned practice; the agent cannot access other students' data.

### Micro-phase 1.3: IRT item calibration
- **Work:**
  - Fit an IRT 2PL model (difficulty, discrimination) from `AnswerEvent` data.
  - Flag questions with too-low discrimination to teachers; Copilot targets a requested difficulty.
- **Outcome:** a question-quality panel for teachers; difficulty-aware quiz generation.

### Micro-phase 1.4: token efficiency
- **Work:**
  - Model routing: Haiku for intent classification and validation, Sonnet for generation.
  - Prompt caching for system prompts and tool definitions.
  - Semantic cache: a pgvector table of question → answer; reuse an answer when similarity is above 0.95.
  - Per-school daily token budget.
- **Outcome:** a measured drop in cost per request, shown in the AI usage dashboard (before/after numbers).

### Micro-phase 1.5: LLM observability
- **Work:** Langfuse traces for every LLM and agent call (prompt version, tokens, latency, cost); 👍/👎 feedback on answers.
- **Outcome:** every AI response is traceable and debuggable from the Langfuse dashboard.

### Phase 1 final outcome
- An agentic study coach, dual-board curriculum alignment with reported metrics, question-quality analytics, and observable and cost-controlled AI.

---

## 5. Phase 2: deeper ML, scale and stakeholders (3 weeks)

### Micro-phase 2.1: Python ML service
- **Work:** FastAPI service (`apps/ml`) called by the Node API via an internal HTTP client with a timeout; if it fails, the API falls back to TypeScript BKT.
- **Outcome:** an ML service runs alongside the API in Docker Compose; core flows still work if it is down.

### Micro-phase 2.2: Deep Knowledge Tracing
- **Work:**
  - PyTorch LSTM DKT trained on the public ASSISTments dataset.
  - Compare AUC with BKT and logistic regression; track runs in MLflow.
- **Outcome:** a model comparison report with real AUC numbers; the best model is served behind a feature flag.

### Micro-phase 2.3: engagement-risk model
- **Work:** an XGBoost model on activity features (missed assignments, score trends, inactivity), with SHAP explanations.
- **Outcome:** teachers see a "needs attention" hint with reasons; the evaluation report gives F1 on time-based splits; the UI never labels a child.

### Micro-phase 2.4: queues and storage
- **Work:** BullMQ + Redis for ingestion, embedding and report jobs; PDFs move to S3/R2 with signed URLs; Tesseract OCR handles scanned and Tamil PDFs.
- **Outcome:** large uploads don't block the API; scanned TN-board PDFs become searchable.

### Micro-phase 2.5: Parent portal, notifications and Tamil
- **Work:** a Parent role (linked to students, weekly progress view); email and in-app notifications for due assignments; Tamil UI through react-i18next.
- **Outcome:** parents get weekly summaries; the whole UI switches between English and Tamil.

### Micro-phase 2.6: full observability
- **Work:** OpenTelemetry traces across API → worker → ML → LLM; Grafana dashboards (latency, errors, queue depth); Sentry for frontend and backend; alerts.
- **Outcome:** one dashboard shows system health; errors arrive with stack traces and a request ID.

### Phase 2 final outcome
- A production-style architecture: Node API, Python ML service, queue workers, object storage, a deep learning model, an explainable risk model, four roles, two languages and full observability.

---

## 6. Phase 3: hardening and pilot (2 weeks)

### Micro-phase 3.1: test suites
- **Work:** Supertest and Testcontainers integration tests; Playwright end-to-end tests for every role flow; CI on GitHub Actions (lint, typecheck, test, build).
- **Outcome:** CI is green on every PR, and the core flows are covered end to end.

### Micro-phase 3.2: AI evaluation suite
- **Work:** about 50 fixed cases covering groundedness, citation correctness, refusal on off-topic or unsafe input, prompt-injection PDFs and the agent's tool-call success. It runs in CI whenever a prompt changes.
- **Outcome:** an AI quality score per prompt version; regressions block merges.

### Micro-phase 3.3: security
- **Work:** Postgres RLS on tenant tables, an OWASP Top-10 review, dependency audit, upload scanning, PII redaction before LLM calls, secrets management.
- **Outcome:** cross-tenant access tests fail closed; a security checklist is documented.

### Micro-phase 3.4: performance and reliability
- **Work:** k6 load tests, database indexes, a backup and restore drill, graceful degradation when the LLM or ML service is down.
- **Outcome:** documented p95 latency under load; a successful restore drill; the app works (minus AI) during an LLM outage.

### Micro-phase 3.5: privacy and pilot
- **Work:** data retention and deletion policy, consent/privacy page, per-school AI settings, pilot onboarding guide.
- **Outcome:** ready for a real school pilot; feedback loop in place.

### Phase 3 final outcome
- A tested, secure, observable platform that a real school could adopt, with documented evaluations and limitations.

---

## 7. Git conventions
- Repo-local author: **Diksha Anand** (`dikshaforsure@users.noreply.github.com`), remote `github.com/dikshaforsure/eduquest`.
- Branch per micro-phase (`p0.1-foundation`, ...); commit message format `feat(p0.1): ...`.
