/**
 * PII redaction before anything is sent to an LLM provider (Phase 3.3).
 *
 * The providers are outside India and outside our control, so text that could identify a child or
 * a family is replaced with a placeholder before it leaves:
 * - patterns: email addresses, Indian mobile numbers, Aadhaar numbers, PAN, card numbers;
 * - names of people in the same school (students, parents, teachers), taken from our own users.
 *
 * The model still gets the question ("Can [name] and I revise acids together?"), just not who.
 * The original text stays in our own database (the AI trace), under the retention policy.
 */

// A 13-19 digit number is only a card number if its check digit works (Luhn), which keeps
// ordinary long numbers in science notes from being redacted.
function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const RULES: { label: string; re: RegExp; keep?: (m: string) => boolean }[] = [
  { label: "email", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  { label: "card", re: /\b\d(?:[ -]?\d){12,18}\b/g, keep: (m) => !luhn(m.replace(/\D/g, "")) },
  // Aadhaar: 12 digits, never starting with 0 or 1, often written 4-4-4.
  { label: "aadhaar", re: /\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b/g },
  // Indian mobile: 10 digits starting 6-9, with or without +91 / 0.
  { label: "phone", re: /(?<![\w+])(?:(?:\+|00)?91[ -]?|0)?[6-9]\d{4}[ -]?\d{5}\b/g },
  { label: "pan", re: /\b[A-Z]{5}\d{4}[A-Z]\b/g },
];

/** Replaces emails, phone, Aadhaar, PAN and card numbers. Returns the text and what was found. */
export function redactPatterns(text: string): { text: string; found: string[] } {
  const found: string[] = [];
  let out = text;
  for (const { label, re, keep } of RULES) {
    out = out.replace(re, (m) => {
      if (keep?.(m)) return m;
      found.push(label);
      return `[${label}]`;
    });
  }
  return { text: out, found };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Replaces known people's names. A full name matches in any case. A single first or last name
 * matches only when capitalised, so a student called Rose doesn't turn "china rose" into
 * "china [name]".
 */
export function redactNames(text: string, names: string[]): { text: string; found: number } {
  let found = 0;
  const full = [...new Set(names.map((n) => n.trim()).filter((n) => n.includes(" ") && n.length >= 5))];
  const parts = [...new Set(names.flatMap((n) => n.trim().split(/\s+/)).filter((p) => p.length >= 3 && /^\p{L}+$/u.test(p)))];
  const byLength = (a: string, b: string) => b.length - a.length;
  let out = text;
  if (full.length) {
    out = out.replace(new RegExp(`(?<!\\p{L})(?:${full.sort(byLength).map(escape).join("|")})(?!\\p{L})`, "giu"), () => (found++, "[name]"));
  }
  if (parts.length) {
    const capitalised = parts.map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase());
    out = out.replace(new RegExp(`(?<!\\p{L})(?:${capitalised.sort(byLength).map(escape).join("|")})(?!\\p{L})`, "gu"), () => (found++, "[name]"));
  }
  return { text: out, found };
}

/** Both kinds of redaction. */
export function redact(text: string, names: string[] = []): { text: string; found: string[] } {
  const p = redactPatterns(text);
  const n = redactNames(p.text, names);
  return { text: n.text, found: n.found ? [...p.found, ...Array(n.found).fill("name")] : p.found };
}

/** Redacts every string inside a JSON-like value (for agent tool results). */
export function redactDeep<T>(value: T): T {
  if (typeof value === "string") return redactPatterns(value).text as T;
  if (Array.isArray(value)) return value.map(redactDeep) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactDeep(v)])) as T;
  return value;
}
