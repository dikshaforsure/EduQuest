# EduQuest

**An AI-powered, curriculum-aligned learning platform for CBSE and Tamil Nadu Board schools.**

EduQuest grew out of my IIT Madras internship project, *"Development of a Curriculum Aligned Educational Game Repository for CBSE and Tamil Nadu Board Students"* ([ChemAmaze](https://github.com/dikshaforsure/ChemAmaze-cbse)). That was a static HTML site of Wordwall games. EduQuest turns those games into a multi-school platform:
- teachers assign the games and AI-generated quizzes;
- students learn and practise;
- a knowledge-tracing model tracks what each student has mastered.

> Phase 0 of the roadmap in [PROJECT_PLAN.md](PROJECT_PLAN.md).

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
| Frontend | React 19, Vite, TypeScript, TanStack Query, Tailwind CSS v4, React Router | Fast dev loop, typed, server-state caching |
| Backend | Node.js 22, Express 5, TypeScript (run with `tsx`), Zod | Express 5 handles async errors natively; Zod validates every input |
| Database | PostgreSQL 16 + pgvector (HNSW index), Prisma ORM | One database for relational data and vectors |
| Embeddings | `Xenova/multilingual-e5-small` via `@huggingface/transformers` | Runs locally on CPU, costs nothing per call, handles English and Tamil (a Tamil question retrieves English notes) |
| LLM | Claude primary (`@anthropic-ai/sdk`, `messages.parse` + Zod structured output), Gemini secondary (REST, JSON schema output) | Typed, validated output from either provider; refusal and truncation handling; no lock-in to one vendor |
| ML | Bayesian Knowledge Tracing in TypeScript (`services/bkt.ts`) | Interpretable, unit-tested against hand calculations |
| Security | argon2 passwords, signed httpOnly cookie, helmet (CSP allows only Wordwall frames), rate limits, magic-byte PDF check | |
| Shared | `packages/shared`: types used by both apps | |

## AI guardrails

- **Grounding:** answers come only from retrieved teacher material. Two relevance gates; "not in your material" instead of guessing.
- **Prompt injection:** uploaded text is wrapped in `<source>` tags, closing tags are stripped, and the system prompt marks it as data, not instructions.
- **Output validation:** Zod schemas on every LLM response. Citations are kept only if they point at sources actually sent. Generated questions are validated and de-duplicated before saving.
- **Human in the loop:** AI questions are `DRAFT` until a teacher approves them.
- **Cost control:**
  - `max_tokens` caps and per-user rate limits (30 AI calls / 10 min);
  - local embeddings, so retrieval costs no tokens;
  - the LLM is skipped entirely when retrieval finds nothing relevant;
  - token and cost logging per feature.
- **Graceful degradation:** a provider chain, Claude → Gemini → offline engine. Each provider is used only if its key is set; if one is down, rate-limited or returns invalid output, the next one answers. Both must return the same Zod-validated shape. With no keys, the offline engine (extractive answers, cloze questions) keeps every feature working.
- **Tenant isolation:** every vector search is filtered by `schoolId` and `subjectId`.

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

**Demo data:** the demo school has 3 students, too few for IRT. `npm run db:simulate -w apps/api -- "<subject id>" 80` adds a clearly labelled simulated class (`7-SIM`, "Sim Student NN", no login, no mastery rows) whose answers come from known parameters, then prints the truth to compare against.

## Run it locally

Prerequisites: Node 22+, Docker.

```bash
npm install
npm run db:up                                  # Postgres + pgvector on port 55492
cp apps/api/.env.example apps/api/.env         # then set JWT_SECRET (32+ chars)
npm run db:deploy -w apps/api                  # apply migrations
npm run db:seed -w apps/api                    # 18 ChemAmaze games + demo school
npm run dev                                    # API :4000, web :5173
```

Open http://localhost:5173. The seeded demo accounts all use the password `Demo@12345`:

| Role | Email |
|---|---|
| Admin | admin@demo.school |
| Teacher (Science, 7-A) | teacher@demo.school |
| Students (7-A) | arjun@ / priya@ / karthik@demo.school |

To try the AI features, sign in as the teacher, open **Documents**, upload `samples/acids-bases-notes.pdf`, then use **AI Copilot** and **Ask the Syllabus**. The first upload downloads the embedding model (~120 MB, once). Set `ANTHROPIC_API_KEY` (primary) and/or `GEMINI_API_KEY` (secondary, free key from Google AI Studio) in `apps/api/.env`; with neither, the offline engine is used. The API logs the active chain at startup.

```bash
npm test                     # API unit tests (Vitest)
npm run typecheck
```

## Deploy

One Docker image builds the React app and runs the API, which also serves the app (single origin, so the session cookie works without CORS):

```bash
docker build -t eduquest .
docker run -p 4000:4000 -e DATABASE_URL=... -e JWT_SECRET=... -e ANTHROPIC_API_KEY=... eduquest
```

This works with any Postgres that has pgvector (Neon, Supabase, RDS) and any container host (Render, Railway, Fly, ECS).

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
- **Phase 1:** IRT question calibration (done), LangGraph study-coach agent, CBSE ↔ TN syllabus alignment model, semantic cache, Langfuse.
- **Phase 2:** DKT in PyTorch, engagement-risk model with SHAP, parent portal, Tamil UI, queues.
- **Phase 3:** full test suites, security hardening, pilot.
