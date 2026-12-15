export type { Me, AskResponse, Citation, Role, Board, DocType } from "@eduquest/shared";

export interface ClassRow {
  id: string;
  name: string;
  grade: number;
  board: "CBSE" | "TN";
  _count?: { students: number; subjects: number };
}

export interface Subject {
  id: string;
  name: string;
  classId: string;
  class: ClassRow;
}

export interface Game {
  id: string;
  schoolId: string | null;
  board: "CBSE" | "TN";
  grade: number;
  subject: string;
  chapter: string;
  title: string;
  embedUrl: string;
  sourceUrl: string | null;
  outcomes?: OutcomeTag[];
  /** Made for the other board, offered here because it teaches an outcome of this board. */
  crossBoard?: boolean;
}

export interface OutcomeTag {
  board: "CBSE" | "TN";
  outcomeId: string;
  grade: number;
  topic: string;
  descriptor: string;
  score: number;
}

export interface Question {
  id: string;
  subjectId: string;
  chapter: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  status: "DRAFT" | "APPROVED" | "REJECTED";
  origin: "MANUAL" | "AI";
  irtA: number | null;
  irtB: number | null;
  irtN: number;
  sourceChunkIds: string[];
  outcomes?: OutcomeTag[];
}

export interface Quiz {
  id: string;
  title: string;
  subjectId: string;
  _count: { questions: number };
}

export interface DocumentRow {
  id: string;
  title: string;
  type: string;
  status: "PROCESSING" | "READY" | "FAILED";
  error: string | null;
  pages: number;
  ocrPages: number;
  createdAt: string;
  _count: { chunks: number };
}
