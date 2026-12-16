# Security

How EduQuest protects school data, mapped to the OWASP Top 10 (2021). Reviewed in Phase 3.3 (December 2026). Each control names the code that implements it and the test that proves it. A control with no test is marked as such.

EduQuest holds data about children: names, marks, mastery, risk flags, and what they ask an AI. The main threats are:
- one school seeing another school's data;
- a student seeing what only staff should;
- data leaving for an outside service;
- a teacher upload that attacks the system or the AI.

## Release checklist

Go through this before every deployment to a school.

- [ ] `NODE_ENV=production`. The API then refuses to start if any check in `productionProblems` (`apps/api/src/env.ts`) fails:
  - `JWT_SECRET` must be generated, not an example value;
  - `APP_DATABASE_URL` must be set;
  - every URL must use https;
  - S3 and ML-service secrets must be real.
- [ ] The API connects as `eduquest_app` (`APP_DATABASE_URL`). At startup it refuses to run if its role can skip row-level security.
- [ ] Migrations run as the owner: `npm run db:deploy`, then `npm run db:app-role` once per server.
- [ ] Secrets live in the host's secret store, never in git. CI runs gitleaks on the whole history.
- [ ] `npm run audit` passes. Every allowlisted advisory in `security/audit-allowlist.json` has an expiry date that hasn't passed.
- [ ] CI is green, including the integration tests (`tenancy.test.ts`, `security.test.ts`) and the AI eval.
- [ ] ClamAV runs next to the API and `CLAMAV_HOST` is set (recommended for pilots).
- [ ] Postgres, Redis and object storage are reachable only from the app's private network. In docker-compose every port is bound to 127.0.0.1.
- [ ] Backups are encrypted, and `npm run db:backup-drill` has passed since the last schema change ([OPERATIONS.md](OPERATIONS.md)).
- [ ] The school's AI and retention settings are agreed and set, and the parent consent forms are collected ([PRIVACY.md](PRIVACY.md), [PILOT_GUIDE.md](PILOT_GUIDE.md)).

## OWASP Top 10

### A01 Broken access control

The biggest risk for a multi-school app, so there are three layers:

1. **Roles.** `requireRole` on each route. Parents are fenced to `/parent` and `/notifications` in `app.ts`, so no route has to remember they exist.
2. **Scope in every query.** Each query filters by `schoolId`, and by the teacher's own subjects or the parent's own children (`scope.ts`). Role, school and class always come from the database, never from the request. Test: `tenancy.test.ts` (about 40 cases). For each one, another school's user is refused (401, 403 or 404) and the database is left unchanged.
3. **Row-level security in Postgres.** If a route forgets its filter, the database still refuses.
   - 21 tables have policies (migration `20261216100000_row_level_security`).
   - `requireAuth` runs the rest of each request inside `withSchool(user.schoolId)`.
   - `db.ts` sets `app.school_id` per transaction. With no school set, queries return nothing (fail closed).
   - Sign-in, the worker's cross-school jobs and scripts use `asSystem` explicitly.
   - Test: `security.test.ts > row-level security`. It covers reading, writing, moving rows between schools, child tables, raw SQL, transactions, concurrent requests, and a catalog check that no school table is left without RLS.

Other rules:
- Something you can't see returns 404, not 403, so ids of other schools' rows aren't confirmed.
- Delete checks ownership before checking whether the row is in use (fixed in Phase 3.1).

### A02 Cryptographic failures

- Passwords are hashed with argon2id (`auth.ts`). Plain passwords are never logged or stored.
- Sessions are JWTs, signed with HS256 only: the algorithm is pinned on verify, so "none" or another algorithm is refused. The cookie is httpOnly, SameSite=Lax, and Secure in production. Test: `security.test.ts > sessions`.
- HTTPS is required in production (`productionProblems`). helmet sends HSTS.
- Files at rest are encrypted by the storage provider (R2/S3 default). Backup encryption is covered in Phase 3.4.

### A03 Injection

- **SQL:** Prisma parameterises everything. The few raw queries use tagged templates, which are also parameterised. The only `$executeRawUnsafe` is in `scripts/db-app-role.ts`, where it quotes a password that comes from the operator's own config.
- **Prompt injection:** see "AI-specific risks" below.
- **XSS:** React escapes output, and the web app has no `dangerouslySetInnerHTML`. helmet's Content Security Policy allows scripts from our own origin only and frames from Wordwall only.
- **Logs:** control characters are stripped from user text (`cleanText`), and a client's request id is accepted only if it looks like one.

### A04 Insecure design

- Rate limits:
  - sign-in: 20 per 15 minutes per IP, and 10 per 15 minutes per account (so many machines can't guess one password);
  - AI: 30 per 10 minutes per user;
  - coach: 10 per 10 minutes per user.

  Test: `security.test.ts` (account lockout).
- Every school has a daily AI token budget, and AI features fall back to the offline engine past it.
- Grading happens on the server. Students never receive the answer key before they submit.
- Risk labels are shown to staff only, never to parents or students (Phase 2.3).

### A05 Security misconfiguration

- helmet sets security headers (CSP, HSTS, frame-ancestors, no X-Powered-By).
- JSON bodies are capped at 200 KB and uploads at 15 MB.
- Errors return a short message and a request id. Stack traces go only to our own logs and to Sentry.
- The production config gate is `productionProblems`. Test: `env.test.ts`.
- docker-compose publishes every port on 127.0.0.1 only. (Until Phase 3.3, Postgres listened on all interfaces with its well-known dev password.)
- Cross-site requests that change data are refused: their Origin header must be the app's own, and `Sec-Fetch-Site: cross-site` is refused. This stacks on the SameSite cookie and also covers sibling subdomains. Test: `security.test.ts > cross-site requests`.

### A06 Vulnerable and outdated components

- `npm run audit` (CI) fails on any high or critical advisory in production dependencies. The only exceptions are listed in `security/audit-allowlist.json`, each with a reason and an expiry date. Today that means four Prisma CLI advisories: they matter only at build time, and the fix needs Prisma 7.
- Dependabot or Renovate is not set up yet; dependencies are reviewed by hand each phase. *(Gap: add Dependabot when the repository moves to an organisation.)*

### A07 Identification and authentication failures

- Passwords need at least 8 characters, hashed with argon2id.
- A failed sign-in gives the same message and takes about the same time whether or not the email exists: an unknown email is checked against a dummy hash. Test: same response body. *(The timing itself is not tested, because a timing test would be flaky in CI.)*
- **Sign-out ends every session of that user** by bumping `User.tokenVersion`, so a copied or stolen cookie stops working too. Test: `security.test.ts`.
- Sessions expire after 7 days.
- Known gap: `register-school` says when an email is already taken. It is rate-limited, and pilots will create schools by hand, so this is accepted for now.

### A08 Software and data integrity failures

- `npm ci` installs exactly what `package-lock.json` says.
- Uploads are checked by content, not by name. `services/scan.ts`:
  - refuses PDFs that carry JavaScript, launch actions, embedded files, XFA, rich media or encryption, looking inside compressed object streams and through `#xx` name escapes;
  - runs ClamAV when configured, and refuses uploads if ClamAV is configured but down.

  Tests: `scan.test.ts`, `security.test.ts > upload scanning`.
- *(Gap: GitHub Actions are pinned by tag, not by commit SHA. Pin them before the repository takes outside contributions.)*

### A09 Security logging and monitoring failures

- Structured logs (pino) carry a request id, and every 500 shows the user that id.
- Failed sign-ins are logged with the email masked (`a***@school.in`).
- Upload refusals and PII redactions are logged, without the content.
- Grafana alerts on 5xx share, latency, queue backlog and failed jobs, by email (Phase 2.6). Errors go to Sentry, with no PII sent.
- AI calls are traced (`AiTrace`), which records who asked what and which model answered.

### A10 Server-side request forgery

- The server fetches only addresses from its own config: the Gemini API, the ML service, Langfuse and object storage. No user input ever becomes a URL the server fetches.
- Wordwall games are embedded by the browser from a validated id; the server never fetches them.

## AI-specific risks

| Risk | Control | Test |
|---|---|---|
| Prompt injection in uploads | lines that address an AI are removed at ingest and at retrieval; sources are wrapped in `<source>` tags; answers with foreign links or prompt text are rejected | `guardrails.test.ts`, AI eval `injection` (critical) |
| Unsafe questions | refused before any retrieval or model call, in every mode; self-harm gets the Tele-MANAS helpline | `guardrails.test.ts`, AI eval `unsafe` (critical) |
| Personal data sent to a provider | emails, phone, Aadhaar, PAN and card numbers are redacted from everything sent; names of the school's people are redacted from what users type; agent tool results are redacted too | `pii.test.ts`, `llm.test.ts > PII redaction` |
| Made-up answers | answers only from retrieved material; citations checked against the sources sent | AI eval `grounded`, `not_found` |
| Cost abuse | per-user rate limits and a per-school daily token budget | `llm.test.ts` |

## Reporting a problem

Email the maintainer (see the repository profile) with steps to reproduce. Please don't open a public issue for a security problem.
