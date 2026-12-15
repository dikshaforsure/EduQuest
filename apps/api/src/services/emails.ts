import { env } from "../env.js";
import type { WeeklySummary } from "./summary.js";

/**
 * Email text in the reader's language (Phase 2.5). Only parents get emails, and only these two kinds.
 * Names and titles are typed by people, so every one is HTML-escaped.
 */
export type Locale = "en" | "ta";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const when = (iso: string, l: Locale) =>
  new Intl.DateTimeFormat(l === "ta" ? "ta-IN" : "en-IN", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(iso));

const T = {
  en: {
    dueSubject: (child: string, title: string) => `Reminder: ${child} has "${title}" due soon`,
    dueBody: (child: string, title: string, at: string) => `${child} has "${title}" due ${at}, and it isn't done yet.`,
    weeklySubject: "This week on EduQuest",
    weeklyIntro: "Here is how the week went.",
    active: (n: number) => `Active on ${n} of the last 7 days`,
    quizzes: (n: number, pct: number | null) => (n ? `${n} quiz${n === 1 ? "" : "zes"} taken, average score ${pct}%` : "No quizzes taken this week"),
    completed: (n: number) => `${n} assignment${n === 1 ? "" : "s"} completed this week`,
    overdue: "Overdue",
    upcoming: "Due in the next 7 days",
    mastered: "Chapters mastered",
    working: "Still practising",
    open: "Open EduQuest",
    footer: "You get these emails because you follow your child's progress on EduQuest. You can turn them off on your EduQuest page.",
  },
  ta: {
    dueSubject: (child: string, title: string) => `நினைவூட்டல்: ${child} "${title}" பணியை விரைவில் முடிக்க வேண்டும்`,
    dueBody: (child: string, title: string, at: string) => `${child} "${title}" பணியை ${at}க்குள் முடிக்க வேண்டும். அது இன்னும் முடிக்கப்படவில்லை.`,
    weeklySubject: "EduQuest: இந்த வாரச் சுருக்கம்",
    weeklyIntro: "இந்த வாரம் எப்படிச் சென்றது என்பது இங்கே.",
    active: (n: number) => `கடந்த 7 நாட்களில் ${n} நாட்கள் கற்றல் செயல்பாடு`,
    quizzes: (n: number, pct: number | null) => (n ? `${n} வினாடி வினாக்கள் எழுதினார், சராசரி மதிப்பெண் ${pct}%` : "இந்த வாரம் வினாடி வினா எதுவும் எழுதவில்லை"),
    completed: (n: number) => `இந்த வாரம் முடித்த பணிகள்: ${n}`,
    overdue: "காலக்கெடு கடந்தவை",
    upcoming: "அடுத்த 7 நாட்களில் முடிக்க வேண்டியவை",
    mastered: "நன்கு கற்றுக்கொண்ட அத்தியாயங்கள்",
    working: "இன்னும் பயிற்சி தேவைப்படும் அத்தியாயங்கள்",
    open: "EduQuest-ஐத் திறக்கவும்",
    footer: "உங்கள் குழந்தையின் முன்னேற்றத்தை EduQuest-இல் பின்தொடர்வதால் இந்த மின்னஞ்சல்கள் உங்களுக்கு வருகின்றன. உங்கள் EduQuest பக்கத்தில் இவற்றை நிறுத்தலாம்.",
  },
} as const;

const shell = (l: Locale, inner: string) =>
  `<div style="font-family:Arial,'Nirmala UI','Noto Sans Tamil',sans-serif;max-width:560px;color:#1e293b">${inner}` +
  `<p><a href="${esc(env.APP_URL)}/parent" style="color:#4f46e5">${T[l].open}</a></p>` +
  `<p style="font-size:12px;color:#64748b">${T[l].footer}</p></div>`;

export function dueEmail(l: Locale, child: string, title: string, dueAt: string) {
  const t = T[l];
  const body = t.dueBody(child, title, when(dueAt, l));
  return {
    subject: t.dueSubject(child, title),
    text: `${body}\n\n${t.open}: ${env.APP_URL}/parent\n\n${t.footer}`,
    html: shell(l, `<p>${esc(body)}</p>`),
  };
}

export function weeklyEmail(l: Locale, kids: WeeklySummary[]) {
  const t = T[l];
  const list = (items: string[]) => (items.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : "");
  const sections = kids.map((k) => {
    const lines = [t.active(k.activeDays), t.quizzes(k.quizzes.count, k.quizzes.averagePct), t.completed(k.completedThisWeek)];
    const blocks: [string, string[]][] = [
      [t.overdue, k.overdue.map((a) => `${a.title} (${when(a.dueAt, l)})`)],
      [t.upcoming, k.upcoming.map((a) => `${a.title} (${when(a.dueAt, l)})`)],
      [t.mastered, k.chapters.filter((c) => c.mastered).map((c) => `${c.subject}: ${c.chapter}`)],
      [t.working, k.chapters.filter((c) => !c.mastered).map((c) => `${c.subject}: ${c.chapter} (${Math.round(c.pKnown * 100)}%)`)],
    ];
    const text = [k.student.name, ...lines.map((x) => `- ${x}`), ...blocks.filter(([, xs]) => xs.length).flatMap(([h, xs]) => [`${h}:`, ...xs.map((x) => `  - ${x}`)])].join("\n");
    const html =
      `<h3 style="margin-bottom:4px">${esc(k.student.name)}</h3>${list(lines)}` +
      blocks.filter(([, xs]) => xs.length).map(([h, xs]) => `<p style="margin-bottom:0"><b>${h}</b></p>${list(xs)}`).join("");
    return { text, html };
  });
  return {
    subject: t.weeklySubject,
    text: `${t.weeklyIntro}\n\n${sections.map((s) => s.text).join("\n\n")}\n\n${t.open}: ${env.APP_URL}/parent\n\n${t.footer}`,
    html: shell(l, `<p>${t.weeklyIntro}</p>${sections.map((s) => s.html).join("")}`),
  };
}
