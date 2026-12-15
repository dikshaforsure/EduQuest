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
}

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
