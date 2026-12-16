# Performance

How EduQuest behaves under a school-day peak, what we changed after measuring it, and how to repeat the test. Phase 3.4, December 2026.

## The test

`load/k6/pilot.js` models a pilot of 3 schools. For three and a half minutes (30 s ramp, 2 min hold, 15 s down), at a peak of 150 virtual users:

- 150 students open their dashboard, their assignments and a quiz, then submit it;
- 19 teachers load their assignments, the class mastery heatmap and the at-risk list;
- 5 parents and admins open a child's summary or the usage page;
- 10 students use Ask the Syllabus.

Each user waits 1 to 3 seconds between steps, like a person would. The data comes from `apps/api/scripts/load-seed.ts`:

- 3 schools, 30 classes, 1,200 students;
- 40 questions and 8 quizzes per subject;
- about 30,000 past answers, with mastery rows;
- the sample notes indexed in every subject.

That is about 164,000 rows in all, roughly a district pilot.

The thresholds, which k6 checks at the end of a run:

| What | Target |
|---|---|
| failed requests | under 1% |
| page reads, p95 | under 500 ms |
| quiz submit, p95 | under 800 ms |
| Ask, p95 (offline engine) | under 2 s |

Ask runs on the offline engine in the load test. An LLM call takes 1 to 3 seconds at the provider, and that would measure Google, not us.

## How to run it

Run this against its own database and its own API process, never the dev database. The seed refuses any database whose name does not end in `_load`.

```powershell
cd F:\iit_project\apps\api
$env:DATABASE_URL = "postgresql://eduquest:eduquest@localhost:55492/eduquest_load?schema=public"
$env:JWT_SECRET = "load-test-secret-at-least-32-characters-long"
docker compose exec db createdb -U eduquest eduquest_load
npx prisma migrate deploy
npm run db:app-role
npm run load:seed
```

Start the API on port 4200 against that database. Use the same `JWT_SECRET`, connect as `eduquest_app`, and turn off the optional services so that only the API and Postgres are measured:

```powershell
$env:APP_DATABASE_URL = "postgresql://eduquest_app:eduquest_app_dev@localhost:55492/eduquest_load?schema=public"
$env:PORT = "4200"; $env:LOG_LEVEL = "warn"; $env:UPLOAD_DIR = "../../load/uploads"
foreach ($k in "REDIS_URL","S3_BUCKET","GEMINI_API_KEY","ANTHROPIC_API_KEY","ML_SERVICE_URL","SMTP_URL","OTEL_EXPORTER_OTLP_ENDPOINT") { Set-Item "env:$k" "" }
node --import tsx src/index.ts
```

Then run k6 from Docker. It reaches the API on the host through `host.docker.internal`:

```powershell
docker run --rm -v F:/iit_project/load:/load -w /load/k6 -e PEAK=150 -e HOLD=2m grafana/k6:1.4.2 run --summary-export /load/results/run.json pilot.js
```

`PEAK` scales every group of users together. `load/sessions.json` and `load/results/` are gitignored, because the cookies in sessions.json are real for that database.

## Results

All runs were on the development laptop: 8 GB of RAM, with Postgres, the API and k6 sharing it. That matters more than anything else here. Free memory moved between 150 MB and 850 MB during the day, and the same code measured up to 4 times slower when Windows was paging. So two runs only compare when they ran back to back. Each table below is one such pair.

The first baseline, taken on a freshly started machine, with the code as it was before this phase:

| PEAK 150 | req/s | failed | p95 | p99 | read p95 | submit p95 | Ask p95 |
|---|---|---|---|---|---|---|---|
| Phase 3.3 code | 77.2 | 0.11% | 395 ms | 608 ms | 345 ms | 559 ms | 528 ms |

That run passed every threshold. Later the same day, with less free memory, it did not. Both versions then ran back to back at the same peak:

| PEAK 150, paired | req/s | failed | p95 | p99 | read p95 | submit p95 | Ask p95 |
|---|---|---|---|---|---|---|---|
| Phase 3.3 code | 50.8 | 0.85% | 2,978 ms | 4,260 ms | 2,399 ms | 4,152 ms | 3,223 ms |
| with the fixes below | 67.7 | 0% | 1,763 ms | 2,548 ms | 1,315 ms | 2,548 ms | 1,829 ms |

At half the peak, before and after the signing-key fix alone:

| PEAK 75, paired | req/s | p95 | read p95 | submit p95 | Ask p95 |
|---|---|---|---|---|---|
| before | 29.3 | 2,527 ms | not kept | not kept | not kept |
| after | 36.2 | 1,215 ms | 1,079 ms | 1,734 ms | 2,486 ms |

What this says: on the same machine, under the same pressure, the changes below carry about a third more requests at about 40% lower p95, and the failed requests are gone. What it does not say is how a real server will do. Rerun the test on the pilot's own hardware before the pilot and record the numbers here. A 2-vCPU, 4 GB host with Postgres on its own disk is the smallest we would try.

## What we found and fixed

**Dropped connections under load.** About 0.4 to 0.9% of requests failed with EOF. Node closes an idle keep-alive connection after 5 seconds. A client that sends its next request at that moment gets a closed socket. `apps/api/src/index.ts` now keeps idle connections for 65 s. That is longer than the idle timeout of k6 or any common load balancer, so the client always closes first. Without this change the paired run had 0.38% failures; with it, none.

**Transactions timing out.** Under load some requests failed with Prisma error P2028: the transaction could not start within 2 seconds. Every query runs inside a short transaction that sets the school for row-level security (Phase 3.3). When all 21 pool connections are busy, the next request waits for one. `transaction()` in `apps/api/src/db.ts` now waits up to 10 s to start and 15 s to finish. The pool itself was not the limit, since Postgres CPU stayed around 22%.

**Signing key work on every request.** A CPU profile of the API under load showed 11% of its time in `createPublicKey`. When jsonwebtoken gets a string secret, it first tries to read it as a PEM public key, which fails, and only then uses it as a shared secret, on every request. `apps/api/src/auth.ts` now builds the key once with `createSecretKey`. After that change the API was idle 68% of the time during the run, against 4% before. What remains is waiting for the database.

**Teacher assignment list.** `_count` on completions made Prisma group every completion row in the database before joining (38 ms at 1,200 students). `apps/api/src/routes/assignments.ts` now counts only the listed assignments with one `groupBy`.

**Missing indexes.** We logged slow plans with Postgres's `auto_explain` during a run and added three indexes. The migration is `20261216120000_load_test_indexes`.

| Index | Query it serves | Before | After |
|---|---|---|---|
| `User(classId, role)` | class roster for the heatmap and the risk list | 8.3 ms (sequential scan) | 1.2 ms |
| `AiTrace(userId, createdAt)` | a user's recent AI history | 7.6 ms | 1.1 ms |
| `Assignment(createdById, createdAt)` | a teacher's own assignments | sequential scan | index scan in the live plan |

The planner skips the third index on 240 rows in a single EXPLAIN, but uses it at load-test sizes.

## Capacity notes

- Each request makes several database round trips: every query is wrapped as BEGIN, `set_config` for the school, the query, COMMIT. This is the price of enforcing tenancy in the database. Fewer, larger queries help more than a bigger pool.
- The row-level security policies on child tables (attempts, answers, mastery) check the parent `User` row. Postgres runs that as a hashed subplan over `User`, so a busy `User` table shows many sequential reads. That is expected at this design and fine at pilot size. Past about 100,000 users, put `schoolId` on those child tables and compare it directly.
- The pool has 21 connections, Prisma's default for this machine. Raise `connection_limit` in `APP_DATABASE_URL` only together with Postgres's `max_connections`.
- Local embeddings (onnxruntime) used about 6% of API CPU during the run, for Ask. A school with heavy Ask use should run the ML service or a second API process.
