/*
 * A visitor's mark on an answer: thumbs up, or thumbs down with reasons to tick and a note. Offered only by a
 * page built with NEXT_PUBLIC_FEEDBACK on (1, true, yes or on); without it the page draws no button, sends
 * nothing and is what it was.
 *
 * A mark is sent only when the visitor sends one, to POST /feedback on the page's own origin: a function of
 * the page's host (functions/feedback.ts) that stores one row. The backend takes no part. What is sent is
 * built here and is all a row holds: the question, the answer as shown (its sentences, each with the ids of
 * its sources, and what each id names), its mode, its writer, its language, whether it is a stored example,
 * whether the question followed another in its conversation (yes or no, and no text of the other),
 * the mark, the reasons, the note, and the commit the page was built from. No address, no session, no cookie
 * (the request is made without credentials), nothing of the conversation around the answer, and no text of
 * the evidence.
 *
 * `key` is a random value made here for one answer and kept with its turn in this browser, so that a changed
 * mark replaces the first. It names an answer, not a visitor: two answers' keys have nothing in common.
 *
 * The rules (reasons, sizes) are the function's too; a test compares the two copies.
 */
import { markOf } from "./ask";
import type { AnswerSource } from "./ask";
import type { Turn } from "./conversation";

/** Whether a build setting's value turns the marks on. */
export const feedbackOn = (raw: string | undefined) => ["1", "true", "yes", "on"].includes((raw ?? "").trim().toLowerCase());
export const FEEDBACK = feedbackOn(process.env.NEXT_PUBLIC_FEEDBACK);
export const FEEDBACK_PATH = "/feedback";
/** The commit the page was built from, when the build knew it (scripts/build-hosted.mjs); "" otherwise. */
export const PAGE_COMMIT = /^[0-9a-f]{40}$/.test(process.env.NEXT_PUBLIC_COMMIT ?? "") ? (process.env.NEXT_PUBLIC_COMMIT as string) : "";

export const REASONS = ["fact_wrong", "source_does_not_say", "missing", "picture_wrong", "not_asked", "other"] as const;
export type Reason = (typeof REASONS)[number];
export type Mark = "up" | "down";
export const NOTE_MAX = 500;
export const REF_MAX = 400;

/** A mark as sent, kept with its turn: what the buttons and the form show again. */
export type TurnFeedback = { key: string; mark: Mark; reasons: Reason[]; note: string };

/** A new key for one answer: 32 hex characters from the browser's random source. */
export function newKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A kept mark read back, when it is of its shape; anything else is no mark. */
export function keepFeedback(value: unknown): TurnFeedback | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const { key, mark, reasons, note } = value as Record<string, unknown>;
  if (typeof key !== "string" || !/^[0-9a-f]{32}$/.test(key) || (mark !== "up" && mark !== "down")) return undefined;
  if (!Array.isArray(reasons) || !reasons.every((r) => REASONS.includes(r as Reason)) || typeof note !== "string") return undefined;
  return { key, mark, reasons: REASONS.filter((r) => reasons.includes(r)), note: note.slice(0, NOTE_MAX) };
}

/** What a source's id names: a card's issue, a passage's document and page, a web page's address. */
function refOf(source: AnswerSource, turn: Turn): string {
  if (source.kind === "issue") return turn.answer?.issues[source.index]?.issue_id ?? "";
  if (source.kind === "passage") {
    const p = turn.answer?.passages[source.index];
    return p ? `${(p.doc_id ?? "?").trim()}, page ${p.page ?? "?"}` : "";
  }
  return source.url ?? source.host ?? "";
}

/** The body of a mark: everything that is stored, and nothing else of the turn. */
export function feedbackBody(turn: Turn, feedback: TurnFeedback) {
  const written = turn.written;
  const sources = written?.sources ?? [];
  const id = (n: number) => {
    const source = sources.find((s) => s.n === n);
    return source ? markOf(source) : String(n);
  };
  return {
    key: feedback.key,
    mark: feedback.mark,
    reasons: feedback.mark === "down" ? feedback.reasons : [],
    note: feedback.mark === "down" ? feedback.note.slice(0, NOTE_MAX) : "",
    question: turn.question,
    lang: turn.lang ?? "",
    mode: written?.mode === "deep" ? "deep" : "quick",
    writer: written?.writer?.model ?? "",
    stored: Boolean(turn.stored),
    stored_day: turn.stored && /^\d{4}-\d{2}-\d{2}$/.test(turn.storedDate ?? "") ? (turn.storedDate as string) : "",
    // a follow-up's row is otherwise misread: yes or no, and nothing of the turns it followed
    follow_up: Boolean(turn.thread?.length),
    answer: {
      sentences: (written?.sentences ?? []).map((sentence) => ({ text: sentence.text, sources: sentence.cites.map(id) })),
      sources: sources.map((source) => ({ id: markOf(source), kind: source.kind, ref: refOf(source, turn).slice(0, REF_MAX) })),
    },
    commit: PAGE_COMMIT,
  };
}

/** How a send ended: stored; the store takes no more today; or it failed, and nothing was stored. */
export type Sent = "ok" | "full" | "failed";

/** Send a mark. Without credentials: no cookie goes with it. */
export async function sendFeedback(turn: Turn, feedback: TurnFeedback): Promise<Sent> {
  try {
    const res = await fetch(FEEDBACK_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(feedbackBody(turn, feedback)),
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
    });
    if (res.status === 429) return "full";
    if (!res.ok) return "failed";
    const said = (await res.json()) as { ok?: unknown };
    return said?.ok === true ? "ok" : "failed";
  } catch {
    return "failed";
  }
}
