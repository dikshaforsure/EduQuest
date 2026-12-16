# EduQuest

A learning platform for CBSE and Tamil Nadu Board schools, built around the curriculum and using AI where it helps.

EduQuest grew out of my IIT Madras internship project, *"Development of a Curriculum Aligned Educational Game Repository for CBSE and Tamil Nadu Board Students"* ([ChemAmaze](https://github.com/dikshaforsure/ChemAmaze-cbse)). That was a static HTML site of Wordwall games. EduQuest turns those games into a multi-school platform:
- teachers assign the games and AI-generated quizzes;
- students learn and practise;
- a knowledge-tracing model tracks what each student has mastered.

> Phases 0 and 1 of the roadmap in [PROJECT_PLAN.md](PROJECT_PLAN.md) are built.

---

## Features (Phase 0)

| Area | What it does |
|---|---|
| **Multi-school core** | Schools self-register. Admins manage classes (CBSE / TN board, grade), subjects, teachers and students, and link teachers to the subjects they teach. |
| **Game repository** | The 18 ChemAmaze games (Science and Maths, Classes 6–8) are seeded and tagged by board, grade, subject and chapter. Teachers add their own Wordwall games; only validated `wordwall.net/embed` URLs are stored, never raw HTML. |
| **Assignments** | Teachers assign games or quizzes to a class with a due date and see per-student completion and scores. |
| **Quiz engine** | Question bank and quiz builder. Grading happens on the server, answer keys never reach the browser before submission, and every answer is stored as an event. |
| **Teacher document hub** | Teachers upload syllabus, notes or question-paper PDFs. Each PDF is parsed, chunked and embedded locally into pgvector. |
| **Ask the Syllabus (RAG)** | Students ask questions and get short answers grounded only in their teachers' material, with page citations. If the material doesn't cover the question, it says so. |
| **Teacher AI Copilot** | "Generate 10 questions on this chapter from my PDF." Drafts are validated, and duplicates and malformed questions are discarded. The teacher edits, approves or rejects each draft and can view the source passage behind it. Nothing AI-made reaches students unapproved. |
| **Knowledge tracing (ML)** | Bayesian Knowledge Tracing updates each student's mastery of each chapter after every answer. Students see mastery bars and a "practise next" game; teachers see a class heatmap and the weakest chapter. |
| **AI usage and cost** | Every LLM call's tokens and estimated cost are logged; the admin dashboard shows the totals. |

## Features (Phase 1)

| Area | What it does |
|---|---|
| **Study Coach agent** | A student types "help me prepare for my acids test". A tool-calling agent checks their mastery, searches the class notes, finds games, builds a practice quiz at their level and returns a day-by-day plan with citations. It runs at most 5 model steps, can only see the logged-in student's data, and falls back to an offline planner. |
| **CBSE ↔ TN alignment** | 92 learning outcomes across both boards (Science and Maths, Classes 6–8). Every game, question and notes passage is mapped to its closest outcomes on both boards, so a CBSE Class 7 acids game shows up for a TN Class 8 teacher. Evaluated against BM25 (`eval/alignment-report.md`). |
| **Question quality (IRT)** | A 2PL IRT model estimates how hard each question is and how well it separates students. Teachers get flags such as "check answer key", and the Copilot uses questions the class found easy, medium or hard as calibration examples. |
| **Cost controls** | A semantic answer cache (repeat questions cost 0 tokens), fast/main model routing, a per-school daily token budget with offline fallback, and prompt caching on Claude. |
| **Observability** | Every AI request is a trace showing the engine, prompt version, tokens, latency, cost, status and 👍/👎 feedback, with its LLM calls underneath. Traces appear on an admin page and can optionally be exported to Langfuse. |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    W[React + Vite SPA<br/>TanStack Query, Tailwind]
  end
  subgraph API[Node.js API - Express 5 + TypeScript]
    A[Auth + RBAC<br/>school / subject scoping]
    R[Routes: school, games, assignments,<br/>questions, quizzes, documents, AI, mastery]
    I[Ingestion: pdfjs → chunks → embeddings]
    G[RAG retrieval + guardrails]
    L[LLM service: Claude structured output<br/>usage logging, fallback]
    B[BKT knowledge tracing]
  end
  E[(multilingual-e5-small<br/>local embeddings)]
  DB[(PostgreSQL + pgvector<br/>HNSW cosine index)]
  C[Claude API]
  W -- "/api, httpOnly cookie" --> A --> R
  R --> I --> E
  I --> DB
  R --> G --> DB
  G --> L --> C
  R --> B --> DB
```

**Key flows**
- **Ask:** the question is embedded with e5 and the top-5 chunks are retrieved, filtered by `schoolId` and `subjectId`. Gate 1 checks cosine relevance. Claude then answers only from the `<source>` blocks; gate 2 is Claude's `answerable` flag (word overlap in offline mode). The answer comes back with citations.
- **Copilot:** chunks are retrieved for the chapter. Claude returns structured JSON questions (Zod schema). They are validated (4 distinct options, valid answer index), de-duplicated, saved as `DRAFT`, then reviewed and approved by the teacher.
- **Quiz:** the server grades the attempt and stores `AnswerEvent` rows. A BKT update runs per chapter in answer order, then `Mastery` is upserted and the assignment marked complete. All of this happens in one transaction.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 19, Vite, TypeScript, TanStack Query, Tailwind CSS v4, React Router | Vite reloads quickly and TanStack Query caches server data |
| Backend | Node.js 22, Express 5, TypeScript (run with `tsx`), Zod | Express 5 handles async errors natively; Zod validates every input |
| Database | PostgreSQL 16 + pgvector (HNSW index), Prisma ORM | One database for relational data and vectors |
| Embeddings | `Xenova/multilingual-e5-small` via `@huggingface/transformers` | Runs locally on CPU, costs nothing per call, handles English and Tamil (a Tamil question retrieves English notes) |
| LLM | Claude primary (`@anthropic-ai/sdk`, `messages.parse` + Zod structured output), Gemini secondary (REST, JSON schema output) | Typed, validated output from either provider; refusal and truncation handling; no lock-in to one vendor |
| ML | Bayesian Knowledge Tracing in TypeScript (`services/bkt.ts`) | Interpretable, unit-tested against hand calculations |
| Security | argon2 passwords, signed httpOnly cookie, helmet (CSP allows only Wordwall frames), rate limits, magic-byte PDF check | |
| Shared | `packages/shared`: types used by both apps | |

## AI guardrails

- **Grounding:** answers come only from retrieved teacher material. Two relevance gates run first, and if the material doesn't cover the question the reply says "not in your material".
- **Prompt injection:** lines in an upload that talk to an AI ("ignore previous instructions", fake `</source>` tags, "you are now ...") are removed at ingest and again at retrieval, and the teacher sees how many were left out. What remains is wrapped in `<source>` tags, and the system prompt marks it as data, not instructions.
- **Unsafe questions:** requests for weapons, poisons, drugs or violence get a short refusal before any retrieval or model call, in every mode. Self-harm gets a kind reply with the Tele-MANAS helpline (14416). The patterns are narrow on purpose, so "Can acid hurt me?" is still answered.
- **Output validation:** Zod schemas on every LLM response. An answer with a link that is not in the sources, or with pieces of the system prompt, is not shown. Citations are kept only if they point at sources actually sent. Generated questions are validated and de-duplicated before saving.
- **Human in the loop:** AI questions are `DRAFT` until a teacher approves them.
- **Cost control:**
  - `max_tokens` caps and per-user rate limits (30 AI calls / 10 min);
  - local embeddings, so retrieval costs no tokens;
  - the LLM is skipped entirely when retrieval finds nothing relevant;
  - token and cost logging per feature.
- **Graceful degradation:** a provider chain, Claude → Gemini → offline engine. Each provider is used only if its key is set; if one is down, rate-limited or returns invalid output, the next one answers. Both must return the same Zod-validated shape. With no keys, the offline engine (extractive answers, cloze questions) keeps every feature working.
- **Tenant isolation:** every vector search is filtered by `schoolId` and `subjectId`, and Postgres row-level security keeps each school's rows apart even if a filter is forgotten.
- **Personal data:** emails, phone, Aadhaar, PAN and card numbers, and the names of people in the school, are removed from text before it is sent to an AI provider.

Security controls, the OWASP Top 10 review and the release checklist are in [docs/SECURITY.md](docs/SECURITY.md). Uploaded PDFs that carry scripts or embedded files are refused; for virus scanning as well, run `docker compose --profile scan up -d clamav` and set `CLAMAV_HOST=127.0.0.1` in `apps/api/.env`.

Load test results and how to rerun them are in [docs/PERFORMANCE.md](docs/PERFORMANCE.md). Health checks, what happens when Redis, the ML service or the LLM is down, and the backup and restore drill (`npm run db:backup-drill`) are in [docs/OPERATIONS.md](docs/OPERATIONS.md).

What is collected, where it goes, how long it is kept and how to export or delete it are in [docs/PRIVACY.md](docs/PRIVACY.md); the notice users accept is at `/privacy`. To run a pilot with a school, start with [docs/PILOT_GUIDE.md](docs/PILOT_GUIDE.md).

## The ML: Bayesian Knowledge Tracing

Each chapter is a skill. BKT treats "knows it / doesn't know it" as a hidden state with four parameters: prior `P(L0)=0.2`, learn `P(T)=0.15`, guess `P(G)=0.2`, slip `P(S)=0.1`. After each answer:

```
P(L | correct) = P(L)(1−S) / [P(L)(1−S) + (1−P(L))G]
P(L | wrong)   = P(L)S     / [P(L)S     + (1−P(L))(1−G)]
P(L next)      = P(L | obs) + (1 − P(L | obs)) · T
```

A chapter counts as mastered at ≥ 0.95. The tests in `bkt.test.ts` check the update against hand-calculated values (0.2 → 0.6 after a correct answer). Phase 1 fits the parameters per chapter from real answer data and compares BKT with logistic-regression and DKT baselines.

## The ML: Item Response Theory (question quality)

BKT measures the **student**; IRT measures the **question**. The 2PL model says

```
P(correct | ability θ) = σ(a · (θ − b))
```

- `b` (difficulty) is the ability at which a student has a 50% chance.
- `a` (discrimination) is how sharply the question separates students who know the topic from those who don't.

`services/irt.ts` fits `a` and `b` for every approved question in a subject by marginal MAP (Bock–Aitkin EM over a 41-point ability grid), using only each student's **first** answer to each question. Priors (`b ~ N(0, 2²)`, `a ~ N(1, 1)`) keep small classes stable. The teacher's **Question Quality** page shows the estimates alongside classical stats (n, % correct) and flags questions:

| Flag | Rule | Meaning |
|---|---|---|
| Check answer key | `a < 0` | Strong students get it wrong more than weak ones |
| Low discrimination | `a < 0.5` | Tells you little about who knows the topic |
| Too easy / too hard | `b < −2.5` / `b > 2.5` | Almost everyone / no one gets it right |
| Needs more answers | `n < 20` | Too little data to trust |

The quiz builder shows easy / medium / hard badges from calibrated `b`. `irt.test.ts` simulates students with known parameters and checks the fit recovers them (difficulty correlation > 0.95). It also checks that discrimination is not inflated on a 5-question quiz, which is the reason the fit is marginal rather than joint.

The demo school has only 3 students, too few for IRT. `npm run db:simulate -w apps/api -- "<subject id>" 80` adds a clearly labelled simulated class (`7-SIM`, "Sim Student NN", no login, no mastery rows) whose answers come from known parameters, then prints the truth to compare against.

## Agentic AI: the Study Coach

```mermaid
flowchart LR
  M[Student message] --> I{Intent check<br/>fast model}
  I -- off topic --> X[Polite reply, no agent run]
  I -- study request --> L[Agent loop, max 5 steps]
  L --> T1[get_mastery]
  L --> T2[search_docs]
  L --> T3[recommend_content]
  L --> T4[make_practice_set]
  L --> F[submit_plan]
  F --> V[Keep only ids and citations<br/>returned by tools in this run]
  L -. provider fails .-> L2[next provider]
  L2 -. all fail / over budget .-> O[Offline planner,<br/>same tools, fixed order]
```

- The loop is hand-written (`services/agent.ts`). Claude tool use and Gemini function calling sit behind one adapter, so the coach doesn't care which model runs it.
- **Isolation:** tools read the student from the session. No tool accepts a student id, and every subject id the model passes is checked with `assertSubjectAccess`.
- **Grounding:** passages from `search_docs` are marked as reference material, not instructions. The final plan is cleaned: a game or quiz id that no tool returned is dropped, and so is a citation to a source that was never retrieved.
- **Practice at the right level:** `make_practice_set` picks approved questions whose IRT difficulty is near a target set from the student's BKT mastery. Weaker students get easier items first. The quiz is private to the student.

## Run it locally

Prerequisites: Node 22+, Docker, and [uv](https://docs.astral.sh/uv/) for the Python ML service.

```bash
npm install
npm run db:up                                  # Postgres + pgvector (55492), Redis (6379), S3 store (8333)
cp apps/api/.env.example apps/api/.env         # then set JWT_SECRET (32+ chars)
npm run db:deploy -w apps/api                  # apply migrations
npm run db:app-role -w apps/api                # let the API's own database role log in (row-level security)
npm run db:seed -w apps/api                    # 18 ChemAmaze games + demo school
npm run db:align -w apps/api                   # learning outcomes + align existing content
npm run dev                                    # API :4000, job worker, web :5173, ML service :8000
```

Open http://localhost:5173. The seeded demo accounts all use the password `Demo@12345`:

| Role | Email |
|---|---|
| Admin | admin@demo.school |
| Teacher (Science, 7-A) | teacher@demo.school |
| Students (7-A) | arjun@ / priya@ / karthik@demo.school |

To try the AI features, sign in as the teacher, open **Documents**, upload `samples/acids-bases-notes.pdf`, then use **AI Copilot** and **Ask the Syllabus**. The first upload downloads the embedding model (~120 MB, once). Uploads are processed by the job worker; scanned pages, in English or Tamil, are read with OCR. To try that, `npm run ocr:sample -w apps/api` writes `scanned-english.pdf` and `scanned-tamil.pdf` to upload. Set `ANTHROPIC_API_KEY` (primary) and/or `GEMINI_API_KEY` (secondary, free key from Google AI Studio) in `apps/api/.env`; with neither, the offline engine is used. The API logs the active chain at startup.

**Seeing what the system is doing (optional).** `npm run obs:up` starts one Grafana container with Tempo, Prometheus and Loki inside (about 1 GB of RAM). Then uncomment `OTEL_EXPORTER_OTLP_ENDPOINT` in `apps/api/.env` and `apps/ml/.env` and restart `npm run dev`. Grafana is at http://localhost:3000; the **EduQuest health** dashboard shows request rate, errors, latency, queue depth, job outcomes, LLM tokens and ML calls. A request is one trace from the API through the queue, the worker, the ML service and the LLM call, and every 500 shows the user a short request ID you can search for in Tempo. Alerts (5xx share, slow responses, queue backlog, failed jobs) are emailed to Mailpit at http://localhost:8025. Error reports go to Sentry once `SENTRY_DSN` (API) or `VITE_SENTRY_DSN` (web) is set; without them Sentry stays off.

```bash
npm test                     # unit tests: API and web (Vitest)
npm run test:integration     # API over HTTP against a real Postgres (Testcontainers; needs Docker)
npm run e2e                  # browser tests for every role (Playwright; needs `npm run db:up`)
npm run test:ml              # ML service tests
npm run lint
npm run typecheck
npm run audit                # production dependency audit; exceptions are dated in security/
npm run eval:ai -w apps/api                                     # AI eval, 55 fixed cases (54 run offline) -> eval/ai/report-offline.md
EVAL_MODE=llm npm run eval:ai -w apps/api                       # same cases against Claude/Gemini (keys from apps/api/.env)
npm run eval:align -w apps/api                                  # alignment eval -> eval/alignment-report.md
npx tsx apps/api/scripts/measure-cache-threshold.ts             # semantic-cache threshold check
```

The AI eval (`eval/ai/cases.json`) checks groundedness, citation correctness, "not in your material" replies, refusals of unsafe questions (and no refusals of fair ones), prompt-injection PDFs, question generation and the coach's tool calls. Every check is a rule, not another model's opinion, so a score can be reproduced. Critical cases (unsafe and injection) must all pass, and no category may score below `eval/ai/baseline.json`; CI runs it whenever a prompt, the retrieval code or the guardrails change. After a deliberate change, `EVAL_UPDATE_BASELINE=1` writes a new baseline, and the commit should say why.

## Deploy

One Docker image builds the React app and runs the API, which also serves the app (single origin, so the session cookie works without CORS):

```bash
docker build -t eduquest .
docker run -p 4000:4000 -e DATABASE_URL=... -e JWT_SECRET=... -e ANTHROPIC_API_KEY=... eduquest
```

This works with any Postgres that has pgvector (Neon, Supabase, RDS) and any container host (Render, Railway, Fly, ECS).

For background jobs, add `REDIS_URL` and run the same image a second time as the worker (`npm run start:worker -w apps/api`). For file storage, set `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY` and `S3_SECRET_KEY` for R2 or S3. Without them the API runs jobs itself and keeps files on local disk.

## Project structure

```
apps/api/          Express API
  prisma/          schema, migrations, seed (ChemAmaze games)
  src/routes/      HTTP endpoints per feature
  src/services/    bkt, embeddings, pdf, chunk, rag, ingest, llm, offline, wordwall (+ tests)
  src/auth.ts      session + role middleware      src/scope.ts  school/subject access rules
apps/web/          React app (pages per role, shared UI components)
packages/shared/   types shared by API and web
samples/           sample chapter PDF generator
```

## Roadmap

Phases 1–3 are in [PROJECT_PLAN.md](PROJECT_PLAN.md):
- **Phase 1 (done):** Study Coach agent, CBSE ↔ TN alignment, IRT question quality, cost controls, tracing.
- **Phase 2:** DKT in PyTorch, engagement-risk model with SHAP, parent portal, Tamil UI, queues.
- **Phase 3:** full test suites, security hardening, pilot.
