# Privacy

What EduQuest collects about students, teachers and parents, where it goes, how long it stays, and how to delete it. Phase 3.5, December 2026. The notice users see is `apps/web/src/components/PrivacyNotice.tsx`, in English and Tamil. It says the same as this page in plainer words.

This page describes what the software does. It is not legal advice. Before a pilot, the school's legal adviser should check it against India's Digital Personal Data Protection Act, 2023 and its rules, and against any state or board requirements.

## Roles

The school decides why and how student data is used, so it is the data fiduciary. Whoever runs EduQuest for the school processes the data on the school's behalf, under a written agreement with the school. Requests from students and parents go to the school. The school's EduQuest admin carries them out with the tools below.

## What is collected

| Data | Whose | Why | Where it lives |
|---|---|---|---|
| Name, email, role, class, language, email preference | everyone | accounts, sign-in, showing the right pages | `User` |
| Which privacy notice was accepted, and when | everyone | the record of agreement | `User.privacyVersion`, `privacyAcceptedAt` |
| Quiz attempts, every answer, scores | students | marking, progress, question quality | `QuizAttempt`, `AnswerEvent` |
| Mastery per chapter | students | progress, practice suggestions, at-risk flags | `Mastery` |
| Questions asked to Ask and the coach, and the answers | students, teachers | answering; the school reviews AI quality | `AiTrace`, `AnswerCache` |
| Token counts and cost per AI call, no text | everyone | the daily budget, invoices | `AiUsage` |
| Notifications | students, parents | reminders and weekly summaries | `Notification` |
| Pilot feedback notes | everyone | improving EduQuest | `Feedback` |
| Uploaded notes and papers | teachers | Ask, question drafts | object storage, `Document`, `Chunk` |

EduQuest collects no date of birth, address, phone number, photo, Aadhaar or other ID number, location, or device fingerprint. Server logs carry request ids, not names. Sign-in failures log a masked email, such as `a***@school.in`. Error reports (Sentry, when the school turns it on) are sent without user names, emails, request bodies or cookies.

### Monitoring a child's progress

The at-risk list (Phase 2.3) estimates which students may be falling behind, from their answers and activity. Only the student's teachers and the admin see it. It is never shown to the student, to other students or to parents, and it is never used for advertising. The parent consent form names it explicitly, so parents agree to it knowingly.

## Where data goes

| Service | When | What it receives |
|---|---|---|
| Google Gemini or Anthropic Claude | only when the school's "Use outside AI services" setting is on and a key is configured | the question and the passages from the class notes it needs. Names of people in the school, emails, phone numbers, Aadhaar, PAN and card numbers are removed first (`services/pii.ts`). |
| Email (SMTP) provider | when email is configured and the user has not turned emails off | the recipient's address, name and the reminder or summary |
| Object storage (S3-compatible) | always, for uploads | the uploaded files |
| Sentry | only with `SENTRY_DSN` set | error details with no personal data |

Nothing is sold or shared for advertising. The school can stop the first row completely by turning outside AI off (below).

## The school's settings

The admin sets these on the Classes & Subjects page, under "AI and privacy" (`PATCH /api/school/settings`):

| Setting | Default | Effect |
|---|---|---|
| Use outside AI services | on | Off: no text is sent to any AI provider. Ask, question drafts and the coach use the offline engines. Enforced in `checkBudget()` (`services/llm.ts`), which every LLM call goes through. |
| Students can use Ask and the Study Coach | on | Off: students get neither (the API returns 403, the links disappear). Teachers keep their tools. For a school that wants teachers to try AI before students do. |
| Daily AI tokens | server default | A lower cap for this school. 0 stops AI calls for the day. |
| Keep AI questions and answers for | 90 days | 7 to 365 days. The database refuses values outside that range. |

## How long data is kept

The retention job (`services/retention.ts`) runs every night at 2:30 am IST in the worker. An admin can run it for their own school with "Delete old records now". Without Redis it runs only when started from that button or `POST /api/jobs/retention`.

| Data | Kept for |
|---|---|
| AI questions and answers (`AiTrace`) | the school's setting, 90 days by default |
| Cached AI answers (`AnswerCache`) | 30 days |
| Notifications | 180 days |
| AI token and cost records (`AiUsage`, no text) | 400 days |
| Feedback marked done | 365 days |
| Learning records, accounts | while the person is at the school; deleted with the account |
| Uploaded files | until the teacher deletes them, or the school leaves |
| Backups | up to 5 weeks (7 daily and 4 weekly copies), then overwritten |

`RETENTION_DAYS` in the code, this table and the notice are checked against each other by `services/retention.test.ts`.

## Requests from students and parents

A parent or guardian makes requests for a child. A student who is 18 or over makes their own.

- **See their data:** the admin opens People, finds the person and clicks "Export data". This downloads a JSON file with everything EduQuest holds about them: account, class, links to parents or children, every attempt and answer, mastery, completions, notifications, AI questions and answers, and feedback. It leaves out only the password hash. Each export is logged.
- **Correct it:** the admin clicks Edit on the People page to fix a name or email. `PATCH /api/users/:id` also moves a student to another class.
- **Delete it:** the admin deletes the account. Since Phase 3.5 the database cascades to every attempt, answer, mastery row, completion, AI log entry, notification and feedback note. `privacy.test.ts` checks that nothing is left behind. Before this phase those rows had no foreign key and stayed behind; the 3.5 migration removed the orphans it found.
- **Withdraw consent:** delete the account. Removing a student from AI features alone is the "Students can use Ask" switch, which applies to the whole school.

Backups still hold deleted data until they are overwritten, at most 5 weeks later. Tell the person so in the reply.

## Consent

- **Parents:** the school collects a signed consent form (template in [PILOT_GUIDE.md](PILOT_GUIDE.md)) before creating a student's account. The school keeps the forms. Create accounts only for students whose parent has agreed.
- **In the app:** every user, students included, sees the privacy notice at first sign-in and cannot use EduQuest until they accept it. The API enforces this (`403 PRIVACY_NOT_ACCEPTED`), not only the screen. The version accepted and the time are stored. When `PRIVACY_VERSION` (`packages/shared`) changes, everyone is asked again.
- **The notice is public** at `/privacy`, so a parent can read it before signing the form.

## When a school leaves

```powershell
npm run school:delete -w apps/api -- <schoolId>
npm run school:delete -w apps/api -- <schoolId> --confirm "<exact school name>"
```

The first command counts what would be deleted. The second deletes it, in one transaction:
- every row in every table with a `schoolId`;
- the school row, which cascades to its users and their records;
- the school's uploaded files.

Run it against the live database only: a restored copy shares the stored files.

## If data leaks

1. Contain it: revoke the leaked secret or account; rotate `JWT_SECRET` to sign everyone out.
2. Find out what was exposed and whose, from the logs, AI traces and the database.
3. Tell the school the same day. The school, as data fiduciary, informs the affected families and the Data Protection Board as the law requires; give it what it needs to do so.
4. Write down what happened and what changed, and add a test for it where possible.
