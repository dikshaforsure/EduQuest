# Design decisions and trade-offs (Phases 0 and 1)

The *why* behind each choice, with the alternative and when we'd switch.

## Architecture
| Decision | Why | Alternative / when to switch |
|---|---|---|
| Single Node API (TypeScript) for school logic, RAG and BKT | One language and one deployable for Phase 0; BKT and retrieval are light enough for Node | A Python ML service in Phase 2, for DKT (PyTorch) and XGBoost |
| Postgres + pgvector instead of a separate vector DB | Joins and tenant filters in the same SQL query as the vector search; one backup; HNSW index | A dedicated vector DB only at millions of chunks or with heavy filtering needs |
| API serves the built SPA | Same origin, so the httpOnly cookie needs no CORS or SameSite=None | A CDN for static assets if traffic grows |
| Ingestion runs in-process (`void ingestDocument()`) | Simplest working version; the UI polls status | A BullMQ worker (Phase 2) when uploads are large or frequent; a crash mid-ingest leaves status PROCESSING (the Retry button re-runs it) |

## Security
- **The server never trusts the client for identity or scope.** `requireAuth` reloads the user from the database on every request. `scope.ts` decides subject and class access: admin gets the whole school, a teacher gets only assigned subjects, a student gets only their own class.
- **Session:** one 7-day signed JWT in an httpOnly, SameSite=Lax cookie. Simpler than an access + refresh pair; the trade-off is no server-side revocation (a `tokenVersion` column is planned for Phase 3).
- **Passwords:** argon2 hashing; rate-limited login.
- **Wordwall:** a URL allowlist (https, exact host, `/embed/<id>`, no credentials, port or fragment). Only the `src` is taken from a pasted iframe snippet. A fixed iframe with a sandbox, plus a CSP `frame-src` that allows only Wordwall.
- **Uploads:** 15 MB limit; magic-byte check for `%PDF-`; stored under random UUID names.
- **Answer keys** are never sent to students before submission; grading is server-side.

## RAG
- **Chunking:** about 300 words with a 40-word overlap, keeping the page number so answers can cite it.
- **Embeddings:** multilingual-e5-small, 384 dimensions, run locally. It needs the `query:` / `passage:` prefixes, and it is multilingual, so a Tamil question retrieves English notes (measured cosine 0.82).
- **Relevance gates.** Measured on the sample PDF:

  | Question type | Cosine score |
  |---|---|
  | On-topic | 0.81–0.88 |
  | Unrelated | 0.70–0.79 |
  | Same subject, not in the notes ("photosynthesis") | 0.83 |

  One threshold therefore can't separate them. Gate 1 (0.80) stops clearly unrelated questions before any LLM call. Gate 2 is Claude's `answerable` flag (word overlap in offline mode).
- **Why not fine-tune instead of RAG?** Each school's material differs and changes weekly. RAG updates instantly and can cite sources; fine-tuning can do neither.

## LLM use
- **Structured output** (`messages.parse` + Zod) rather than "please return JSON", so the output is typed and validated.
- **Two layers of validation:** the schema, then business rules (4 distinct options, valid answer index, no duplicates). Invalid drafts are dropped and counted.
- **Human-in-the-loop:** AI questions stay `DRAFT` until approved, because the teacher is accountable for what students see.
- **Cost:**
  - local embeddings, so retrieval is free;
  - the LLM is skipped when nothing relevant is found;
  - `effort: low` for Q&A, `medium` for generation;
  - `max_tokens` caps and a rate limit of 30 calls per user per 10 minutes;
  - per-call token and cost logging (`AiUsage`).
- **Provider chain:** Claude (primary) → Gemini (secondary) → offline engine. Only providers with a key are in the chain. Both get the same prompt and must pass the same Zod schema, so routes don't know which one answered. Fall-through happens on unavailable, rate-limited, truncated or invalid output; a refusal is final. Gemini is called over REST (no extra SDK) with a JSON schema generated from the Zod schema.
- **Offline fallback:** with no keys, or if every provider fails, extractive answers and cloze questions (frequency-based key terms) keep the app working.

## ML: Bayesian Knowledge Tracing
- **Why BKT first:** it is interpretable (four probabilities a teacher can understand), works from the first answer with no training data, and is the standard baseline in learning analytics.
- **Limits:**
  - default parameters, not fitted;
  - each chapter is independent (no prerequisite links);
  - it ignores forgetting over time;
  - answering the same quiz twice inflates mastery.
- **Next steps (Phase 1/2):**
  - fit parameters per chapter with EM or a grid search;
  - compare on next-answer prediction AUC against a majority baseline, logistic regression and DKT;
  - add a prerequisite graph for recommendations.

## ML: Item Response Theory (Phase 1.3)
- **Why IRT next to BKT:** BKT estimates what a student knows; it assumes every question is equally good. IRT tests that assumption. It shows which questions are too easy, too hard, or don't separate strong from weak students. A wrong answer key shows up as negative discrimination.
- **Why 2PL, not 1PL/3PL:** 1PL (Rasch) cannot flag poor discrimination, which is the main point. 3PL adds a guessing parameter that needs far more data than a class produces.
- **Why marginal, not joint estimation:** joint MAP (estimate every student's θ alongside the items) was tried first. On a 5-question quiz it returned `a ≈ 3.3` for a true `1.4`, the known joint-ML bias on short tests. Marginal EM integrates θ out and recovered `a ≈ 1.5–1.9`. A unit test guards this.
- **Why first attempts only:** retakes after seeing feedback make questions look easier than they are. This is the same rule BKT uses.
- **Why simulated demo data:** IRT needs dozens of students per question. The simulator is labelled in every name, uses known parameters, and the fit is checked against them. It is not presented as real class data.
- **Limits:**
  - one ability per subject (unidimensional), although chapters differ;
  - calibration runs on demand, not on a schedule;
  - generated questions have no data until students answer them. The Copilot uses calibrated questions from the same subject as difficulty examples, but cannot measure its own output until a class has answered it.
  - A miskeyed question at an extreme difficulty can settle at a small positive `a`. It is still flagged as too easy or too hard.

## Agentic AI: Study Coach (Phase 1.2)
- **Why a hand-written loop, not LangGraph:** the state is one message list and the graph is a single loop. Writing it myself (about 150 lines) keeps the step cap, tool scoping and provider fallback visible and testable. LangGraph earns its place once there are branches, human approval mid-run or long-lived state.
- **Why one adapter for two providers:** Claude tool use and Gemini function calling have different shapes. A small adapter (`turn`, `addToolResults`, `nudge`) lets the same loop and tests run on either. The raw model message is appended unchanged, which keeps Claude thinking blocks and Gemini thought signatures valid.
- **Safety by construction, not by prompt:**
  - the student comes from the session; no tool takes a student id;
  - every subject id is checked with `assertSubjectAccess`;
  - ids and citations in the final plan must have come from a tool in this run;
  - at most 2 practice quizzes per run, 5 model steps, 10 runs per 10 minutes per student.
- **Intent check first:** a cheap fast-model call turns away off-topic requests ("write me a rap song") before the expensive loop starts.
- **Offline planner:** with no key, over budget, or all providers down, the same tools run in a fixed order and a template plan is filled in. The feature degrades instead of failing.
- **Measured (Gemini 3.5 Flash-Lite, demo data):** a coach run took about 14 s, ~2,700 input and ~300 output tokens. It used all four tools, cited 3 pages of the notes, and created a 5-question practice quiz.
- **Limits:**
  - plans are not saved (the trace keeps them);
  - the coach can't create assignments for the class, only private practice;
  - no eval set for plan quality yet; that is the next step (LLM-as-judge on a fixed set of student requests).

## Curriculum alignment (Phase 1.1)
- **Data:** 92 learning outcomes, CBSE and TN, Science and Maths, Classes 6–8.
  - Descriptors are paraphrased, and the IDs are this project's own, not official codes.
  - TN grade placements are approximate and need checking against the current TN textbooks.
- **Model:** multilingual-e5-small, the same local model as RAG, so it costs no API tokens and Tamil text works later. Outcomes are ranked within the same subject on each board; the top 3 per board are stored.
- **Pivot through metadata:** ChemAmaze games already know their CBSE chapter, so their CBSE tags are exact. Their TN tags use the CBSE outcomes' descriptors as the query text. With bare titles, "Power Play" matched TN "Numbers" and "The Invisible Living World" matched "Matter around us". With the pivot, all 18 games map to sensible TN outcomes.
- **Evaluation:** see `eval/alignment-report.md`. Embeddings beat BM25 on both boards, narrowly: TN MRR 0.693 vs 0.687 and Top-1 0.61 vs 0.59; CBSE MRR 0.852 vs 0.826. Rank fusion didn't help, so the simpler ranker ships.
  - **Caveat:** the 54 labelled items are a draft written by the AI assistant, which also wrote the outcome text. Shared wording flatters BM25. The numbers are preliminary until a person reviews the labels and adds independent items (target 100–150).
- **Serving across boards:** a game is offered to the other board's class when its best outcome there scores ≥ 0.86. Real ChemAmaze games score 0.87–0.92; unrelated test games score about 0.81.

## Cost controls (Phase 1.4)
- **Semantic cache:** reuses an answer when a new question is ≥ 0.95 cosine-similar to a cached one in the same subject.
  - The threshold was measured, not guessed (`scripts/measure-cache-threshold.ts`). Rephrasings score 0.977–0.989. Different questions on the same chapter reach 0.933 ("litmus in an acid" vs "in a base"), so lower thresholds would serve wrong answers.
  - The cache is cleared when the subject's documents change, with a 7-day TTL.
  - **Measured per hit:** an LLM answer averaged 258 input + 43 output tokens and 2.9 s; a cache hit used 0 tokens and took 0.15 s.
- **Model routing:** short grounded answers and intent checks use the fast tier (Claude Haiku); generation and the agent use the main tier. With Gemini both tiers default to Flash-Lite, so the routing saving shows up only when Claude keys are used.
- **Daily budget per school:** checked before every LLM call. Past it, the request falls back to the offline engine instead of failing.
- **Prompt caching:** automatic caching on Claude requests. In the agent loop the tools and system prompt repeat on every step. Short single-shot prompts are below Claude's minimum cacheable length, so they gain nothing; that is expected.
- **Not measured yet:** the Claude-side savings. No Anthropic key has been used in development so far.

## Observability (Phase 1.5)
- **Why traces live in Postgres first:** every AI request becomes an `AiTrace` row, and its LLM calls are `AiUsage` rows linked through AsyncLocalStorage, so no trace id is threaded through function signatures. The admin AI Traces page needs no extra service, and nothing leaves the school's database by default.
- **Langfuse:** optional export over OTLP/HTTP when keys are set. Langfuse retired its legacy `/api/public/ingestion` endpoint for traces on 2026-11-16, so the exporter targets `/api/public/otel/v1/traces`. It is **untested** because no Langfuse keys have been used.
- **Feedback:** 👍/👎 is stored on the trace and only the requester can rate it. The admin can filter traces to 👎 to find bad answers.
- **Prompt versions** (`ask@2`, `gen@2`, `coach@1`, `intent@1`) are recorded on every trace, so a quality change can be traced to a prompt change.
- **Privacy:** traces store the question and a clipped answer (2,000 characters) for debugging. A real deployment needs a retention policy, which is a Phase 3 item.

## Known gaps (next phases)
- No server-side session revocation, no password reset, no email verification.
- No OCR for scanned PDFs; Tamil UI not built yet.
- Testing: unit tests cover core logic only. API integration and Playwright end-to-end suites come in Phase 3.
