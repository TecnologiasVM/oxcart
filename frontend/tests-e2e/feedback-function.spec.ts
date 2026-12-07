import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { BINDING, LIMITS, REASONS, onRequest, readBody } from "../functions/feedback";
import type { D1 } from "../functions/feedback";
import { NOTE_MAX, REASONS as PAGE_REASONS, REF_MAX, feedbackBody, feedbackOn, keepFeedback, newKey } from "../lib/feedback";
import type { Turn } from "../lib/conversation";
import { FUNCTION_ROUTES } from "../scripts/headers.mjs";
import { ANSWER, ISSUE, WRITTEN } from "./helpers";

/*
 * The function that stores a mark on an answer (functions/feedback.ts), with made-up requests and no browser.
 * Its database is SQLite in memory, made from the table's own file (scripts/feedback-schema.sql) and reached
 * through the three calls the function makes of a D1 database (prepare, bind, run or first). Every question,
 * answer, note and address here is made up.
 */
const FRONTEND = join(__dirname, "..");
const SITE = "https://page.invalid";
// made-up values of the right shape, built and not written out: 32 and 40 characters of 0 to f in turn
const hex = (length: number) => Array.from({ length }, (_, i) => (i % 16).toString(16)).join("");
const KEY = hex(32);
const TODAY = new Date().toISOString().slice(0, 10);

function store() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(FRONTEND, "scripts", "feedback-schema.sql"), "utf-8"));
  const d1: D1 = {
    prepare(sql: string) {
      let values: unknown[] = [];
      const statement = {
        bind(...given: unknown[]) {
          values = given;
          return statement;
        },
        async run() {
          const done = db.prepare(sql).run(...(values as never[]));
          return { success: true, meta: { changes: Number(done.changes) } };
        },
        async first<T>() {
          return (db.prepare(sql).get(...(values as never[])) ?? null) as T | null;
        },
      };
      return statement;
    },
  };
  const rows = () => db.prepare("SELECT * FROM feedback ORDER BY rowid").all() as Record<string, unknown>[];
  const fill = (n: number, day: string, from = 0) => {
    const insert = db.prepare("INSERT INTO feedback VALUES (?, ?, 'up', '[]', '', 'A made-up question?', 'en', 'quick', '', 0, '', '{}', '', 0)");
    for (let i = 0; i < n; i++) insert.run(`e${(from + i).toString(16).padStart(31, "0")}`, day);
  };
  return { d1, rows, fill };
}

const DOWN = {
  key: KEY,
  mark: "down",
  reasons: ["fact_wrong", "picture_wrong"],
  note: "A made-up note about the second sentence.",
  question: "When was the made-up issue placed on sale?",
  lang: "en",
  mode: "deep",
  writer: "a-made-up-model",
  stored: true,
  stored_day: "2026-11-20",
  answer: {
    sentences: [
      { text: "The made-up issue was placed on sale on 20 September 1889.", sources: ["C1", "L2"] },
      { text: "A made-up page says the same.", sources: ["W1"] },
    ],
    sources: [
      { id: "C1", kind: "issue", ref: "CR-A-MADE-UP-ISSUE" },
      { id: "L2", kind: "passage", ref: "A MADE-UP DOCUMENT, page 12" },
      { id: "W1", kind: "web", ref: "https://example.invalid/a-made-up-page" },
    ],
  },
  follow_up: true,
  commit: hex(40),
};

type Sent = { method?: string; origin?: string | null; type?: string; headers?: Record<string, string>; raw?: string | ReadableStream<Uint8Array> };
function request(body: unknown, sent: Sent = {}) {
  const headers: Record<string, string> = { "Content-Type": sent.type ?? "application/json", ...(sent.headers ?? {}) };
  if (sent.origin !== null) headers.Origin = sent.origin ?? SITE;
  const method = sent.method ?? "POST";
  const raw = sent.raw ?? JSON.stringify(body);
  return new Request(`${SITE}/feedback`, { method, headers, ...(method === "POST" ? { body: raw, duplex: "half" } : {}) } as RequestInit);
}
const send = async (db: D1 | undefined, body: unknown, sent: Sent = {}) => {
  const res = await onRequest({ request: request(body, sent), env: db ? { [BINDING]: db } : {} });
  return { status: res.status, said: await res.json(), headers: res.headers };
};

test("a mark is stored as one row: what the page sent, the day, and nothing else", async () => {
  const s = store();
  const res = await send(s.d1, { ...DOWN, made_up_field: "not stored", answer: { ...DOWN.answer, layout: { made_up: true }, sentences: DOWN.answer.sentences.map((x) => ({ ...x, cites: [9] })) } });
  expect(res.status).toBe(200);
  expect(res.said).toEqual({ ok: true, replaced: false });
  // the function's own headers: the host's _headers file does not reach its response
  expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("access-control-allow-origin")).toBeNull();        // no other origin is invited
  const rows = s.rows();
  expect(rows).toHaveLength(1);
  expect(Object.keys(rows[0]).sort()).toEqual(["answer", "day", "follow_up", "key", "lang", "mark", "mode", "note", "page_commit", "question", "reasons", "stored", "stored_day", "writer"]);
  expect(rows[0]).toMatchObject({
    key: KEY, day: TODAY, mark: "down", reasons: '["fact_wrong","picture_wrong"]', note: DOWN.note, question: DOWN.question, lang: "en", mode: "deep",
    writer: "a-made-up-model", stored: 1, stored_day: "2026-11-20", page_commit: DOWN.commit, follow_up: 1,
  });
  expect(JSON.parse(rows[0].answer as string)).toEqual(DOWN.answer);         // the sentences and their sources' ids; no field the page does not send
  expect(JSON.stringify(rows)).not.toContain("not stored");
});

test("nothing of the request but its body is stored: no address, no browser, no cookie", async () => {
  const s = store();
  const res = await send(s.d1, DOWN, { headers: {
    "CF-Connecting-IP": "203.0.113.77", "X-Forwarded-For": "203.0.113.78", "User-Agent": "A-Made-Up-Browser/1.0", Cookie: "made_up_cookie=1", Referer: `${SITE}/a-made-up-path`,
  } });
  expect(res.status).toBe(200);
  expect(JSON.stringify(s.rows())).not.toMatch(/203\.0\.113|Made-Up-Browser|made_up_cookie|a-made-up-path/);
  // and the function reads three headers in all: the origin, the type and the length of the body
  const source = readFileSync(join(FRONTEND, "functions", "feedback.ts"), "utf-8");
  expect([...source.matchAll(/headers\.get\("([^"]+)"\)/g)].map((m) => m[1]).sort()).toEqual(["content-length", "content-type", "origin"]);
  expect(source).not.toMatch(/request\.cf\b|\bcf\./);
  expect(source).not.toMatch(/^import /m);                                   // one file, as the host bundles it
  expect(source).not.toMatch(/console\s*\./);                                 // and it writes no log line
});

test("e-mail addresses in every stored text are replaced first", async () => {
  const s = store();
  const body = {
    ...DOWN,
    question: "Did someone.made-up@example.invalid write about the made-up issue?",
    note: "Write to another.made-up+tag@mail.example.invalid, or to third@example.invalid.",
    writer: "a-made-up-model",
    answer: {
      sentences: [{ text: "A made-up page names fourth@example.invalid as its author.", sources: ["W1"] }],
      sources: [{ id: "W1", kind: "web", ref: "https://fifth@example.invalid/a-made-up-page" }],
    },
  };
  expect((await send(s.d1, body)).status).toBe(200);
  const row = s.rows()[0];
  expect(JSON.stringify(row)).not.toContain("@");
  expect(row.question).toBe("Did [e-mail] write about the made-up issue?");
  expect(row.note).toBe("Write to [e-mail], or to [e-mail].");
  expect(JSON.parse(row.answer as string).sentences[0].text).toBe("A made-up page names [e-mail] as its author.");
});

test("a changed mark replaces the row of its answer; another answer's mark is another row", async () => {
  const s = store();
  await send(s.d1, DOWN);
  const up = { ...DOWN, mark: "up", reasons: [], note: "" };
  expect((await send(s.d1, up)).said).toEqual({ ok: true, replaced: true });
  expect(s.rows()).toHaveLength(1);
  expect(s.rows()[0]).toMatchObject({ key: KEY, mark: "up", reasons: "[]", note: "" });
  expect((await send(s.d1, { ...up, key: "f".repeat(32) })).said).toEqual({ ok: true, replaced: false });
  expect(s.rows()).toHaveLength(2);
});

test("only a POST from the page's own origin, as JSON", async () => {
  const s = store();
  const get = await send(s.d1, null, { method: "GET" });
  expect([get.status, get.said, get.headers.get("allow")]).toEqual([405, { ok: false, error: "method" }, "POST"]);
  expect((await send(s.d1, DOWN, { origin: null })).status).toBe(403);
  expect((await send(s.d1, DOWN, { origin: "https://another.invalid" })).said).toEqual({ ok: false, error: "origin" });
  expect((await send(s.d1, DOWN, { origin: "http://page.invalid" })).status).toBe(403);
  expect((await send(s.d1, DOWN, { type: "text/plain" })).status).toBe(415);
  expect((await send(s.d1, DOWN, { raw: "{not json" })).said).toEqual({ ok: false, error: "json" });
  expect(s.rows()).toHaveLength(0);
});

test("the sizes: a body, a note, a question, a sentence or a list past its limit stores nothing", async () => {
  const s = store();
  const long = { ...DOWN, answer: { ...DOWN.answer, sentences: Array.from({ length: 30 }, () => ({ text: "x".repeat(1500), sources: [] })) } };
  expect(JSON.stringify(long).length).toBeGreaterThan(LIMITS.body);
  expect((await send(s.d1, long)).said).toEqual({ ok: false, error: "too_large" });                       // read piece by piece, no length declared
  expect((await send(s.d1, DOWN, { headers: { "Content-Length": String(LIMITS.body + 1) } })).status).toBe(413);
  const bad: [string, object][] = [
    ["note", { note: "n".repeat(LIMITS.note + 1) }],
    ["question", { question: "q".repeat(LIMITS.question + 1) }],
    ["question", { question: "   " }],
    ["answer", { answer: { ...DOWN.answer, sentences: [{ text: "s".repeat(LIMITS.sentence + 1), sources: [] }] } }],
    ["answer", { answer: { ...DOWN.answer, sentences: [] } }],
    ["answer", { answer: { ...DOWN.answer, sentences: Array.from({ length: LIMITS.sentences + 1 }, () => ({ text: "s", sources: [] })) } }],
    ["answer", { answer: { ...DOWN.answer, sources: Array.from({ length: LIMITS.sources + 1 }, () => DOWN.answer.sources[0]) } }],
    ["answer", { answer: { ...DOWN.answer, sources: [{ id: "C1", kind: "issue", ref: "r".repeat(LIMITS.ref + 1) }] } }],
    ["answer", { answer: { ...DOWN.answer, sources: [{ id: "../x", kind: "issue", ref: "r" }] } }],
    ["answer", { answer: { ...DOWN.answer, sources: [{ id: "C1", kind: "a-made-up-kind", ref: "r" }] } }],
    ["answer", { answer: { ...DOWN.answer, sentences: [{ text: "s", sources: ["<b>"] }] } }],
    ["answer", { answer: "an answer as text" }],
    ["key", { key: "not-a-key" }],
    ["key", { key: KEY.toUpperCase() }],
    ["mark", { mark: "sideways" }],
    ["reasons", { reasons: ["a-made-up-reason"] }],
    ["reasons", { reasons: "fact_wrong" }],
    ["reasons", { mark: "up" }],                                             // a thumbs up carries no reasons
    ["note", { mark: "up", reasons: [] }],                                   // and no note
    ["lang", { lang: "fr" }],
    ["mode", { mode: "slow" }],
    ["writer", { writer: "w".repeat(LIMITS.writer + 1) }],
    ["stored", { stored: "yes" }],
    ["stored_day", { stored_day: "20 November" }],
    ["follow_up", { follow_up: "yes" }],
    ["follow_up", { follow_up: undefined }],
    ["follow_up", { follow_up: 1 }],
    ["commit", { commit: "main" }],
  ];
  for (const [word, change] of bad) {
    const res = await send(s.d1, { ...DOWN, ...change });
    expect([res.status, res.said], JSON.stringify(change).slice(0, 60)).toEqual([400, { ok: false, error: word }]);
  }
  for (const odd of [null, [], "text", 7]) expect((await send(s.d1, odd)).said).toEqual({ ok: false, error: "body" });
  expect(s.rows()).toHaveLength(0);
});

test("the caps: a day takes so many new rows and so does the table; a changed mark still goes through", async () => {
  const s = store();
  s.fill(LIMITS.rowsADay - 1, TODAY);
  expect((await send(s.d1, DOWN)).status).toBe(200);                         // the day's last new row
  const more = await send(s.d1, { ...DOWN, key: "a".repeat(32) });
  expect([more.status, more.said]).toEqual([429, { ok: false, error: "full" }]);
  expect(s.rows()).toHaveLength(LIMITS.rowsADay);
  expect((await send(s.d1, { ...DOWN, mark: "up", reasons: [], note: "" })).said).toEqual({ ok: true, replaced: true });
  // the table's own cap, whatever the day
  const t = store();
  t.fill(LIMITS.rows, "2026-01-01");
  expect((await send(t.d1, DOWN)).status).toBe(429);
  expect(t.rows()).toHaveLength(LIMITS.rows);
});

test("with no database bound, or one that fails, nothing is stored and the reply says so", async () => {
  expect((await send(undefined, DOWN)).said).toEqual({ ok: false, error: "not_set_up" });
  expect((await send(undefined, DOWN)).status).toBe(503);
  const broken: D1 = { prepare: () => { throw new Error("a made-up failure"); } };
  const res = await send(broken, DOWN);
  expect([res.status, res.said]).toEqual([503, { ok: false, error: "store_failed" }]);
  expect(JSON.stringify(res.said)).not.toContain("made-up failure");          // no detail of the store leaves it
});

test("the page's rules are the function's, and what the page builds is what the function takes", () => {
  expect([...PAGE_REASONS]).toEqual([...REASONS]);
  expect(NOTE_MAX).toBe(LIMITS.note);
  expect(REF_MAX).toBe(LIMITS.ref);
  // the one path handed to a function is the one file of functions/
  expect(readdirSync(join(FRONTEND, "functions"))).toEqual(["feedback.ts"]);
  expect(FUNCTION_ROUTES).toEqual({ version: 1, include: ["/feedback"], exclude: [] });
  // a turn as the page keeps it, and the body made of it
  const turn: Turn = {
    id: "t-made-up", question: "When was the test issue placed on sale?", at: new Date().toISOString(),
    answer: ANSWER as unknown as Turn["answer"], written: { ...WRITTEN, mode: "deep", writer: { model: "a-made-up-model" } } as unknown as Turn["written"],
    stored: true, storedDate: "2026-11-20", lang: "en",
    thread: [{ question: "An earlier made-up question?", answer: "An earlier made-up answer." }],
  };
  const key = newKey();
  expect(key).toMatch(/^[0-9a-f]{32}$/);
  expect(newKey()).not.toBe(key);
  const body = feedbackBody(turn, { key, mark: "down", reasons: ["other"], note: "A made-up note." });
  expect(body).toEqual({
    key, mark: "down", reasons: ["other"], note: "A made-up note.", question: turn.question, lang: "en", mode: "deep", writer: "a-made-up-model",
    stored: true, stored_day: "2026-11-20", follow_up: true,
    answer: {
      sentences: [
        { text: "The test issue was placed on sale on 20 September 1889.", sources: ["1"] },
        { text: "A test document says the same.", sources: ["2"] },
      ],
      sources: [{ id: "1", kind: "issue", ref: ISSUE.issue_id }, { id: "2", kind: "passage", ref: "A TEST DOCUMENT, page 12" }],
    },
    commit: "",
  });
  // nothing of the conversation around the answer, and no text of the evidence
  expect(JSON.stringify(body)).not.toMatch(/earlier made-up|A passage that answers the question|placed on sale: 1889/);
  expect(typeof readBody(body)).toBe("object");
  // a thumbs up carries neither reasons nor a note, whatever the form held
  expect(feedbackBody(turn, { key, mark: "up", reasons: ["other"], note: "x" })).toMatchObject({ mark: "up", reasons: [], note: "" });
  // the build setting, and a kept mark read back
  for (const on of ["1", "true", "yes", "on", " ON "]) expect(feedbackOn(on)).toBe(true);
  for (const off of [undefined, "", "0", "false", "off", "feedback"]) expect(feedbackOn(off)).toBe(false);
  expect(keepFeedback({ key, mark: "down", reasons: ["other", "fact_wrong"], note: "n" })).toEqual({ key, mark: "down", reasons: ["fact_wrong", "other"], note: "n" });
  for (const odd of [null, {}, { key: "x", mark: "up", reasons: [], note: "" }, { key, mark: "maybe", reasons: [], note: "" }, { key, mark: "up", reasons: ["a-made-up-reason"], note: "" }, { key, mark: "up", reasons: [], note: 7 }]) {
    expect(keepFeedback(odd)).toBeUndefined();
  }
});
