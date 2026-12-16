# Pilot guide

How to run an EduQuest pilot with one school: what to agree first, how to set the school up, what to teach staff and students, how feedback flows, and how to end it. Phase 3.5, December 2026.

A good first pilot is one school, two or three classes of the same grade, their subject teachers, and 8 to 10 weeks of term. That gives enough quiz answers to calibrate questions (Phase 1.3) and enough weeks for the parent summaries and at-risk list to mean something.

## Before the pilot

**Agreements**
- [ ] A written agreement with the school: the school is the data fiduciary and EduQuest's operator processes data for it, for the pilot's purpose only. Name the people on both sides, the pilot dates, and what happens to the data at the end (see "Ending the pilot").
- [ ] The school's legal adviser has read [PRIVACY.md](PRIVACY.md).
- [ ] The school has chosen its AI settings with you (below), and the consent form says which.
- [ ] Signed parent consent forms for every student who will have an account (template at the end). Students without a form do not get an account; the teacher includes them in class some other way.

**The server**
- [ ] Every item in the release checklist in [SECURITY.md](SECURITY.md) is done.
- [ ] The load test has been rerun on the pilot server, and the results are in [PERFORMANCE.md](PERFORMANCE.md).
- [ ] Nightly backups run, and `npm run db:backup-drill` has passed on that server ([OPERATIONS.md](OPERATIONS.md)).
- [ ] The worker runs (`npm run start:worker -w apps/api`) with Redis, so reminders, summaries and the nightly retention job happen on schedule.
- [ ] An uptime check watches `/api/health/ready`.

## The school's AI settings

Decide these with the principal before the consent form goes out, because the form describes them. They are on the admin's Classes & Subjects page, under "AI and privacy".

| Question | Setting |
|---|---|
| May questions and notes go to Google or Anthropic for better answers? | Use outside AI services. Off keeps everything on EduQuest's servers, with simpler answers. |
| Should students use Ask and the coach from day one? | Students can use Ask and the Study Coach. A cautious school starts with it off, lets teachers try Ask for two weeks, then turns it on. |
| How much AI per day? | Daily AI tokens. Leave the default unless the school pays for its own use. |
| How long to keep what students ask the AI? | 90 days covers a term's review. Shorter is fine. |

## Setting up the school (about an hour)

1. Register the school at `/register` with the admin's own email. The admin accepts the privacy notice at first sign-in, like everyone.
2. **AI and privacy:** set the switches agreed above.
3. **Classes & Subjects:** add the pilot classes, then their subjects.
4. **People:**
   - add the teachers and assign each to their subjects;
   - add students with consent, each in their class;
   - add parents, each linked to their children.

   Give out the initial passwords on paper, by hand. Each person changes theirs with "Change password" in the sidebar. For a forgotten one, the admin uses People → Reset password, which also signs that person out everywhere.
5. Each teacher uploads the chapter notes or syllabus PDFs for the first weeks (Documents), then drafts or writes 10 to 20 questions and approves them (Questions & Quizzes).
6. Each teacher builds one short quiz and assigns it with a due date, to check the whole loop before the first lesson.

The People page marks anyone who has not yet accepted the privacy notice. Check it after the first week.

## Training

**Teachers, 45 minutes**
- Sign in, accept the notice, change the initial password, switch language.
- Upload a PDF and wait for "Ready".
- Draft questions with the AI copilot, edit them, approve them. AI drafts are a starting point: approve only what you would put in a paper yourself.
- Build and assign a quiz.
- Read the class heatmap and the at-risk list. The list is a prompt to look, not a verdict. Never show it to students.
- Ask the syllabus a question; open a citation.
- Send feedback from the sidebar.

**Students, 15 minutes in class**
- Sign in, read the notice together, accept it, and change the initial password.
- Find the assignment, take the quiz, read the results.
- If student AI is on: ask a question from the notes and check the cited page. The coach plans revision; it does not do homework.

**Parents:** a one-page handout with the sign-in address, their child's name, the weekly summary, and how to switch to Tamil or turn emails off.

## During the pilot

**Every week**
- [ ] The admin reads Feedback, marks notes seen, and marks them done once handled.
- [ ] The pilot team collects the week's notes from all schools:
  ```powershell
  npm run feedback:export -w apps/api -- 7 > feedback-week.csv
  ```
  The file masks emails and phone numbers, and leaves out names. Triage it in one meeting: fix now, fix later, or won't fix with a reason. Tell the school what changed.
- [ ] Look at AI usage and the 👍/👎 rate on the admin dashboard, and read a sample of AI traces with poor ratings.
- [ ] Check that reminders and summaries went out (worker logs, Mailpit or the email provider).

**Every two weeks:** a 20-minute call with the lead teacher. What did students use? What did teachers stop using, and why?

**Incidents:** follow "If data leaks" in [PRIVACY.md](PRIVACY.md). If EduQuest is down, readiness tells you which part. Most outages leave the app working without AI ([OPERATIONS.md](OPERATIONS.md)).

## What to measure

From the app, per week:
- students active, and quizzes completed per student;
- assignments completed on time;
- change in mastery per chapter, from the first quiz to the last;
- Ask questions, and the share answered with citations;
- the AI 👍/👎 rate;
- feedback notes by kind, and how many are done.

From people, at the midpoint and the end: a short teacher survey (time saved on question setting, trust in AI drafts, usefulness of the heatmap) and a student survey (was Ask helpful, did the coach plan help).

Agree on the bar for "worth continuing" before the pilot starts, for example: most students complete most quizzes, and teachers say question setting got faster.

## Ending the pilot

Agree on one of these with the school in writing:

- **Continue:** nothing to do. Review the AI settings and retention period for the full rollout.
- **Stop and delete:** offer the school an export of any student's data first (People → Export data). Then:
  ```powershell
  npm run school:delete -w apps/api -- <schoolId>
  npm run school:delete -w apps/api -- <schoolId> --confirm "<exact school name>"
  ```
  Confirm to the school in writing what was deleted, and that backups holding it are overwritten within 5 weeks.

## Parent consent form (template)

Adapt this with the school, and give it in English and Tamil. Keep it to one page. Delete the AI paragraph that does not apply.

> **EduQuest pilot at [School name], [start date] to [end date]**
>
> Our school is trying EduQuest, a learning app, with [classes]. Students use it to take quizzes set by their teachers, see their progress, and practise. Teachers use it to set work and see which topics a class finds hard. You will get a weekly summary of your child's work by email, if you wish.
>
> **What EduQuest keeps about your child:** name, school email or login, class, quiz answers and scores, progress in each chapter, and any questions they ask the app's AI helper. It does not ask for date of birth, address, phone, photo or ID numbers.
>
> **Progress monitoring:** EduQuest estimates which students may need extra help, from their quiz results. Only your child's teachers see this, to support your child. It is never shown to other students or used for advertising.
>
> **AI helpers (if outside AI is on):** when your child asks a question, the question and the relevant class notes are sent to an AI service (Google Gemini or Anthropic Claude) to write an answer. Names, emails, phone numbers and ID numbers are removed first.
>
> **AI helpers (if outside AI is off):** all answers come from the class notes on EduQuest's own servers; nothing is sent to an outside AI service.
>
> **How long:** questions asked to the AI are deleted after [90] days. Learning records are kept while your child is in the pilot and deleted at the end unless the school continues with EduQuest. The full notice is at [address]/privacy.
>
> **Your choices:** you can ask the school at any time to see your child's data, correct it, or delete your child's account. Contact: [name, role, email or phone]. Saying no does not affect your child's marks or place in class.
>
> I agree that my child, [name], class [class], may use EduQuest during the pilot as described above.
>
> Parent or guardian's name: ____________ Signature: ____________ Date: ________
