// Types shared by the API and the web app.
export const ROLES = ["ADMIN", "TEACHER", "STUDENT", "PARENT"] as const;
export type Role = (typeof ROLES)[number];

export const BOARDS = ["CBSE", "TN"] as const;
export type Board = (typeof BOARDS)[number];

export const DOC_TYPES = ["SYLLABUS", "NOTES", "QUESTION_PAPER", "OTHER"] as const;
export type DocType = (typeof DOC_TYPES)[number];

export interface Me {
  id: string;
  name: string;
  email: string;
  role: Role;
  schoolId: string;
  schoolName: string;
  classId: string | null;
  locale: "en" | "ta";
  emailNotifications: boolean;
  /** Has accepted the current privacy notice (Phase 3.5). Until then the app shows only the notice. */
  privacyAccepted: boolean;
  /** Whether the school lets students use Ask and the Coach. */
  studentAi: boolean;
}

/**
 * The privacy notice users accept (Phase 3.5). Change it when the notice changes in a way people
 * should see again; everyone is then asked to read and accept the new one at their next visit.
 */
export const PRIVACY_VERSION = "2026-12-16";

/** A school's AI and retention settings (Phase 3.5), edited by its admin. */
export interface SchoolSettings {
  llmEnabled: boolean;
  studentAiEnabled: boolean;
  /** null: the server default. */
  aiDailyTokens: number | null;
  aiLogDays: number;
}

export const FEEDBACK_KINDS = ["problem", "idea", "praise"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const FEEDBACK_STATUSES = ["new", "seen", "done"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

/** Which engine produced an AI result. */
export type AiMode = "claude" | "gemini" | "offline";

export interface Citation {
  chunkId: string;
  /** Opens the PDF at this page. Missing on answers cached before Phase 2.4. */
  documentId?: string;
  documentTitle: string;
  page: number;
}

export interface AskResponse {
  answer: string;
  grounded: boolean;
  citations: Citation[];
  mode: AiMode;
  /** true when served from the semantic answer cache (no LLM call). */
  cached?: boolean;
  /** Set when a guardrail answered instead of the AI (Phase 3.2): the question was unsafe. */
  blocked?: "unsafe";
  /** id of the AI trace, used to send 👍/👎 feedback. */
  traceId?: string;
}
