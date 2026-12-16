// Load test for a pilot (Phase 3.4). See docs/PERFORMANCE.md for how to run it and the results.
//
// Models a school-day peak across 3 schools: a class period where many students open their work and
// take a quiz at once, while teachers look at dashboards, a few parents check in, and some students
// use Ask the Syllabus. Sessions come from load/sessions.json (npm run load:seed -w apps/api).
import http from "k6/http";
import { check, group, sleep } from "k6";
import { SharedArray } from "k6/data";
import { Trend } from "k6/metrics";

const BASE = __ENV.BASE_URL || "http://host.docker.internal:4200";
const sessions = new SharedArray("sessions", () => JSON.parse(open("../sessions.json")));
const byRole = (r) => sessions.filter((s) => s.role === r);
const students = new SharedArray("students", () => byRole("STUDENT"));
const teachers = new SharedArray("teachers", () => byRole("TEACHER"));
const parents = new SharedArray("parents", () => byRole("PARENT"));
const admins = new SharedArray("admins", () => byRole("ADMIN"));

const submitTime = new Trend("quiz_submit_ms", true);
const askTime = new Trend("ask_ms", true);

const PEAK = Number(__ENV.PEAK || 150);
const stages = (peak) => [
  { duration: "30s", target: peak },
  { duration: __ENV.HOLD || "2m", target: peak },
  { duration: "15s", target: 0 },
];

export const options = {
  scenarios: {
    students: { executor: "ramping-vus", exec: "student", stages: stages(PEAK) },
    teachers: { executor: "ramping-vus", exec: "teacher", stages: stages(Math.ceil(PEAK / 8)) },
    parents: { executor: "ramping-vus", exec: "parent", stages: stages(Math.ceil(PEAK / 30)) },
    ask: { executor: "ramping-vus", exec: "ask", stages: stages(Math.ceil(PEAK / 15)) },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{kind:read}": ["p(95)<500"],
    quiz_submit_ms: ["p(95)<800"],
    ask_ms: ["p(95)<2000"],
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
// Any failure is printed with its status, so a failed run says why.
const report = (name, r) => {
  if (r.status === 0 || r.status >= 400) console.warn(`${name} -> ${r.status} ${r.error || ""} ${String(r.body || "").slice(0, 160)}`);
  return r;
};
const get = (s, path, name) =>
  report(name || path, http.get(`${BASE}${path}`, { headers: { Cookie: s.cookie }, tags: { kind: "read", name: name || path } }));
const post = (s, path, body, name) =>
  report(name, http.post(`${BASE}${path}`, JSON.stringify(body), { headers: { Cookie: s.cookie, "Content-Type": "application/json" }, tags: { kind: "write", name } }));
const think = () => sleep(1 + Math.random() * 2);

export function student() {
  // Each virtual user is one student for its whole run.
  const s = students[(__VU - 1) % students.length];
  group("student", () => {
    check(get(s, "/api/auth/me"), { "me 200": (r) => r.status === 200 });
    check(get(s, "/api/assignments"), { "assignments 200": (r) => r.status === 200 });
    think();
    const quizId = pick(s.quizIds);
    const quiz = get(s, `/api/quizzes/${quizId}`, "/api/quizzes/:id");
    if (!check(quiz, { "quiz 200": (r) => r.status === 200 })) return;
    sleep(3 + Math.random() * 4); // answering
    const answers = quiz.json("questions").map((q) => ({ questionId: q.id, selectedIndex: Math.floor(Math.random() * q.options.length) }));
    const res = post(s, `/api/quizzes/${quizId}/attempts`, { answers }, "/api/quizzes/:id/attempts");
    submitTime.add(res.timings.duration);
    check(res, { "submit 201": (r) => r.status === 201 });
    think();
    check(get(s, "/api/mastery/me"), { "mastery 200": (r) => r.status === 200 });
    check(get(s, "/api/notifications"), { "notifications 200": (r) => r.status === 200 });
    think();
  });
}

export function teacher() {
  const s = teachers[(__VU - 1) % teachers.length];
  const q = `?subjectId=${s.subjectId}`;
  group("teacher", () => {
    check(get(s, "/api/assignments"), { "t assignments 200": (r) => r.status === 200 });
    check(get(s, `/api/mastery/class${q}`, "/api/mastery/class"), { "class mastery 200": (r) => r.status === 200 });
    think();
    check(get(s, `/api/mastery/attention${q}`, "/api/mastery/attention"), { "attention 200": (r) => r.status === 200 });
    check(get(s, `/api/analytics/questions${q}`, "/api/analytics/questions"), { "item analysis 200": (r) => r.status === 200 });
    check(get(s, `/api/questions${q}`, "/api/questions"), { "bank 200": (r) => r.status === 200 });
    think();
  });
}

export function parent() {
  const s = parents[(__VU - 1) % parents.length];
  group("parent", () => {
    check(get(s, "/api/parent/children"), { "children 200": (r) => r.status === 200 });
    check(get(s, `/api/parent/children/${s.childId}/summary`, "/api/parent/children/:id/summary"), { "summary 200": (r) => r.status === 200 });
    think();
  });
  if (__ITER % 5 === 0) check(get(pick(admins), "/api/stats"), { "stats 200": (r) => r.status === 200 });
}

const QUESTIONS = [
  "What colour does blue litmus turn in an acid?",
  "Which acid is found in vinegar?",
  "What is neutralisation?",
  "How can the pain of an ant bite be relieved?",
  "Why do farmers add slaked lime to soil?",
  "What happens to turmeric paper in a basic solution?",
];
export function ask() {
  // A different student each time: the per-user AI limit (30 per 10 minutes) is not under test.
  const s = students[Math.floor(Math.random() * students.length)];
  const res = post(s, "/api/ai/ask", { subjectId: s.subjectId, question: pick(QUESTIONS) }, "/api/ai/ask");
  askTime.add(res.timings.duration);
  check(res, { "ask 200": (r) => r.status === 200 });
  sleep(4 + Math.random() * 4);
}
