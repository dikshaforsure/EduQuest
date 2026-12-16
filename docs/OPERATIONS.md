# Operations

Running EduQuest for a school: health checks, what happens when a part is down, shutting down, and backups. Phase 3.4, December 2026. Load test results are in [PERFORMANCE.md](PERFORMANCE.md).

## Health checks

| Endpoint | Use it for | Answers |
|---|---|---|
| `GET /api/health` | liveness: is the process up? | always `200 {"ok":true}`; touches nothing |
| `GET /api/health/ready` | readiness: should traffic go here? | `200` with `ok` or `degraded`, or `503` when the database is down |

Readiness checks four things:

```json
{ "status": "degraded", "checks": { "database": "ok", "queue": "degraded", "ml": "ok", "ai": "ok" } }
```

| Check | Values | Meaning |
|---|---|---|
| `database` | `ok`, `down` | `SELECT 1` within 2 s |
| `queue` | `ok`, `degraded`, `inline` | Redis answers a ping within 1 s; `inline` when no Redis is configured |
| `ml` | `ok`, `degraded`, `off` | `degraded` for 30 s after a failed call to the ML service |
| `ai` | `ok`, `degraded`, `offline` | `degraded` when every configured LLM provider failed in the last 5 minutes; `offline` when none is configured |

Only the database makes the API unready. Everything else has a fallback (below), so a load balancer should keep sending traffic, and someone should look at the warning.

## When a part is down

| Down | What users notice | What the app does |
|---|---|---|
| Postgres | everything fails; readiness returns 503 | nothing to fall back to |
| LLM provider (Gemini or Claude) | answers are shorter and quoted straight from the notes; question drafts are fill-in-the-blank | tries the next provider, then the offline engine; logs a warning |
| ML service | nothing; predictions come from the built-in model | skips the service for 30 s after a failure, then tries again |
| Redis | uploads take about 3 s longer to accept; reminder and weekly-summary schedules pause | runs each job in the API process instead of the queue |
| Object storage | uploads and file downloads fail | none; it holds the files |
| SMTP | no emails | in-app notifications still arrive |

`apps/api/test/integration/degradation.test.ts` checks the LLM, ML and Redis rows. It starts the API with all three configured and unreachable, then uploads notes, asks a question, drafts questions, takes a quiz and reads mastery. It also checks the readiness answers, including the 503.

## Shutting down

On SIGTERM or SIGINT the API stops accepting connections and lets the requests already in flight finish. It then closes the database pool and exits. If that takes more than 15 seconds, it exits anyway. Give the container at least 20 s to stop (`stop_grace_period` in compose, `terminationGracePeriodSeconds` in Kubernetes).

## Backups

Take a nightly `pg_dump` in custom format, and keep at least 7 daily and 4 weekly copies somewhere other than the database server. The dumps hold children's data: encrypt them at rest, and limit who can read them as tightly as the database itself.

```powershell
docker compose exec db pg_dump -U eduquest -d eduquest -Fc -f /tmp/eduquest.dump
docker compose cp db:/tmp/eduquest.dump ./eduquest.dump
```

The dump is written inside the container and copied out, because shell redirection can mangle binary output on Windows.

Uploaded files live in object storage, not in the database. Back up the bucket with the storage provider's own versioning or replication.

### Restore drill

A backup counts only once it has been restored. Run the drill after any change to the schema or the backup job, and at least once a term:

```powershell
npm run db:backup-drill
npm run db:backup-drill -- eduquest_load --keep
```

`scripts/backup-drill.mjs` dumps the database into `backups/` (gitignored) and restores it into a new database, `<name>_restore_drill`. It then checks the copy:

- the same tables;
- the same row count in every table;
- row-level security still on;
- every index there, the vector index included.

It drops the drill database at the end; `--keep` leaves it for a look. It never drops a database whose name does not end in `_restore_drill`. Run it while the app is quiet: rows written during the drill make the counts differ.

Last run, on the load-test database:

```
dump     2.4 s, 3.5 MB
restore  3.7 s
verify   24 tables, 164452 rows, 21 with RLS, 48 indexes
OK: the backup restores to an identical copy in 6.1 s.
```

### Restoring for real

1. Stop the API and worker, so nothing writes during the restore.
2. Restore into a new database, never over the live one:
   ```powershell
   docker compose exec db createdb -U eduquest eduquest_restored
   docker compose cp ./eduquest.dump db:/tmp/eduquest.dump
   docker compose exec db pg_restore -U eduquest -d eduquest_restored --no-owner --exit-on-error /tmp/eduquest.dump
   ```
3. Run the drill's checks by hand, or point a staging API at it, and sign in.
4. Rename the databases (`ALTER DATABASE eduquest RENAME TO eduquest_old`, then `eduquest_restored` to `eduquest`), or point `DATABASE_URL` and `APP_DATABASE_URL` at the new name.
5. Run `npm run db:deploy` in case the dump predates a migration. Then run `npm run db:app-role`, start the API, and check `/api/health/ready`.
6. Keep `eduquest_old` until the school confirms nothing is missing.
