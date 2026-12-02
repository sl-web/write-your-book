export type Book = {
  id: string;
  title: string;
  subtitle: string | null;
  audience: string | null;
  promise: string | null;
  targetWords: number;
  deadline: string | null;
  createdAt: string;
  updatedAt: string;
  totalWords: number;
  chapterCount: number;
  doneCount: number;
  lastTouch: string | null;
};

export type ChapterStatus = "DRAFT" | "TODO" | "DONE";

export type Chapter = {
  id: string;
  bookId: string;
  parentId: string | null;
  orderKey: string;
  title: string;
  summary: string | null;
  intent: string | null;
  depth: number;
  status: ChapterStatus;
  targetWords: number | null;
  wordCount: number;
};

export type Snapshot = {
  id: string;
  revision: number;
  wordCount: number;
  kind: "AUTO" | "MILESTONE" | "MANUAL" | "PRE_RESTORE";
  label: string | null;
  createdAt: string;
};

export type Stats = {
  totalWords: number;
  targetWords: number;
  chapterCount: number;
  doneCount: number;
  todayWords: number;
};

export type DayStat = { day: string; words_written: number };
