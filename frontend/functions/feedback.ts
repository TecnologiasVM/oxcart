/*
 * POST /feedback: a visitor's mark on an answer, stored as one row. A Cloudflare Pages Function: the host
 * of the static page runs it on the page's own origin, so a mark works while the backend sleeps and the
 * backend keeps no question. It needs one binding, a D1 database under the name FEEDBACK_DB, whose table is
 * scripts/feedback-schema.sql. Without the binding it answers 503 and stores nothing.
 *
 * What a row holds, and nothing else: the question, the answer as it was shown (its sentences, each with
 * the ids of its sources, and what each id names), its mode, its writer, its language, whether it was a
 * stored example, whether the question followed another in its conversation (yes or no, and no text of the
 * other), the mark, the reasons ticked, the note, the day (UTC) and the page's commit. Its key is a
 * random value the page made for that one answer, so that a changed mark replaces the first: it names an
 * answer, not a visitor, and two answers' keys have nothing in common.
 *
 * What it never reads or stores: an address, a cookie, a session, a header that describes the browser.
 * It writes no log line.
 * E-mail addresses in every stored text are replaced by "[e-mail]" first.
 *
 * The limits, with no secret: the request must come from the page's own origin; the body and each of its
 * parts have a size; a day has a number of new rows and so has the table. They bound what the store can be
 * made to hold. They do not prove a person sent a mark: a program that names the origin can send one.
 *
 * The note is a stranger's text: nothing here shows it, and the page never reads a row back.
 *
 * No import: the file is what the host bundles. The page's copy of the rules (lib/feedback.ts) is compared
 * with this one by a test.
 */

type Row = Record<string, unknown>;
type D1Result = { success?: boolean; meta?: { changes?: number } };
type D1Statement = { bind: (...values: unknown[]) => D1Statement; run: () => Promise<D1Result>; first: <T = Row>() => Promise<T | null> };
export type D1 = { prepare: (sql: string) => D1Statement };
type Context = { request: Request; env: { FEEDBACK_DB?: D1 } };

export const BINDING = "FEEDBACK_DB";
export const MARKS = ["up", "down"] as const;
export const REASONS = ["fact_wrong", "source_does_not_say", "missing", "picture_wrong", "not_asked", "other"] as const;
export const KINDS = ["issue", "passage", "web"] as const;
/** Sizes in characters (the body in bytes), and how many new rows a day and the table take. */
export const LIMITS = {
  body: 32_000, question: 600, note: 500, sentences: 120, sentence: 2_000, sources: 60, cites: 30, id: 12, ref: 400,
  writer: 80, rowsADay: 300, rows: 5_000,
} as const;
export const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
export const NO_EMAIL = "[e-mail]";

const KEY_RULE = /^[0-9a-f]{32}$/;
const COMMIT_RULE = /^[0-9a-f]{40}$/;
const ID_RULE = /^[A-Za-z0-9]{1,12}$/;
const DAY_RULE = /^\d{4}-\d{2}-\d{2}$/;

const reply = (status: number, body: Row, more: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    // the host's _headers file does not reach a function's response: these are its own
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...more },
  });
const refuse = (status: number, error: string, more?: Record<string, string>) => reply(status, { ok: false, error }, more);

const isRecord = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const clean = (v: string) => v.replace(EMAIL, NO_EMAIL);

/** The body's text, or null when it is longer than the limit: read piece by piece, so a long one is not held. */
async function bodyText(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.byteLength;
  }
  return new TextDecoder().decode(all);
}

export type Stored = {
  key: string; mark: string; reasons: string; note: string; question: string; lang: string; mode: string; writer: string;
  stored: number; stored_day: string; answer: string; page_commit: string; follow_up: number;
};

/**
 * A request's body as it is stored, or the word for what is wrong with it. Only what is named here is kept:
 * a field the page does not send is dropped, and every text has its e-mail addresses replaced.
 */
export function readBody(value: unknown): Stored | string {
  if (!isRecord(value)) return "body";
  const { key, mark, reasons, note, question, lang, mode, writer, stored, stored_day: storedDay, follow_up: followUp, answer, commit } = value;
  if (typeof key !== "string" || !KEY_RULE.test(key)) return "key";
  if (!MARKS.includes(mark as (typeof MARKS)[number])) return "mark";
  if (!Array.isArray(reasons) || reasons.length > REASONS.length || !reasons.every((r) => REASONS.includes(r as (typeof REASONS)[number]))) return "reasons";
  if (mark === "up" && reasons.length) return "reasons";
  if (!text(note, LIMITS.note) || (mark === "up" && note)) return "note";
  if (!text(question, LIMITS.question) || !question.trim()) return "question";
  if (lang !== "es" && lang !== "en" && lang !== "") return "lang";
  if (mode !== "quick" && mode !== "deep") return "mode";
  if (!text(writer, LIMITS.writer)) return "writer";
  if (typeof stored !== "boolean") return "stored";
  if (!(storedDay === "" || (typeof storedDay === "string" && DAY_RULE.test(storedDay)))) return "stored_day";
  if (typeof followUp !== "boolean") return "follow_up";
  if (!(commit === "" || (typeof commit === "string" && COMMIT_RULE.test(commit)))) return "commit";
  if (!isRecord(answer) || !Array.isArray(answer.sentences) || !Array.isArray(answer.sources)) return "answer";
  if (answer.sentences.length === 0 || answer.sentences.length > LIMITS.sentences || answer.sources.length > LIMITS.sources) return "answer";
  const sentences: { text: string; sources: string[] }[] = [];
  for (const s of answer.sentences) {
    if (!isRecord(s) || !text(s.text, LIMITS.sentence) || !Array.isArray(s.sources) || s.sources.length > LIMITS.cites) return "answer";
    if (!s.sources.every((id) => typeof id === "string" && ID_RULE.test(id))) return "answer";
    sentences.push({ text: clean(s.text), sources: s.sources as string[] });
  }
  const sources: { id: string; kind: string; ref: string }[] = [];
  for (const s of answer.sources) {
    if (!isRecord(s) || typeof s.id !== "string" || !ID_RULE.test(s.id) || !KINDS.includes(s.kind as (typeof KINDS)[number]) || !text(s.ref, LIMITS.ref)) return "answer";
    sources.push({ id: s.id, kind: s.kind as string, ref: clean(s.ref) });
  }
  return {
    key, mark: mark as string, reasons: JSON.stringify([...new Set(reasons as string[])]), note: clean(note), question: clean(question),
    lang: lang as string, mode: mode as string, writer: clean(writer), stored: stored ? 1 : 0, stored_day: storedDay as string,
    answer: JSON.stringify({ sentences, sources }), page_commit: commit as string, follow_up: followUp ? 1 : 0,
  };
}

export async function onRequest(context: Context): Promise<Response> {
  const { request, env } = context;
  if (request.method !== "POST") return refuse(405, "method", { Allow: "POST" });
  // the page's own origin only: a browser names it on every POST
  if (request.headers.get("origin") !== new URL(request.url).origin) return refuse(403, "origin");
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return refuse(415, "content_type");
  const raw = await bodyText(request, LIMITS.body);
  if (raw === null) return refuse(413, "too_large");
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return refuse(400, "json");
  }
  const row = readBody(value);
  if (typeof row === "string") return refuse(400, row);
  const db = env?.[BINDING];
  if (!db) return refuse(503, "not_set_up");
  const day = new Date().toISOString().slice(0, 10);
  try {
    // a changed mark replaces the row of its answer
    const changed = await db.prepare(
      "UPDATE feedback SET day = ?1, mark = ?2, reasons = ?3, note = ?4, question = ?5, lang = ?6, mode = ?7, writer = ?8, stored = ?9, stored_day = ?10, answer = ?11, page_commit = ?12, follow_up = ?13 WHERE key = ?14",
    ).bind(day, row.mark, row.reasons, row.note, row.question, row.lang, row.mode, row.writer, row.stored, row.stored_day, row.answer, row.page_commit, row.follow_up, row.key).run();
    if ((changed.meta?.changes ?? 0) > 0) return reply(200, { ok: true, replaced: true });
    // a new row, while the day and the table have room
    const room = await db.prepare("SELECT (SELECT COUNT(*) FROM feedback WHERE day = ?1) AS today, (SELECT COUNT(*) FROM feedback) AS total").bind(day).first<{ today: number; total: number }>();
    if (!room || room.today >= LIMITS.rowsADay || room.total >= LIMITS.rows) return refuse(429, "full");
    await db.prepare(
      "INSERT INTO feedback (key, day, mark, reasons, note, question, lang, mode, writer, stored, stored_day, answer, page_commit, follow_up) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
    ).bind(row.key, day, row.mark, row.reasons, row.note, row.question, row.lang, row.mode, row.writer, row.stored, row.stored_day, row.answer, row.page_commit, row.follow_up).run();
    return reply(200, { ok: true, replaced: false });
  } catch {
    return refuse(503, "store_failed");
  }
}
