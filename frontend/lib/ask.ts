/*
 * Client for the question path (POST /api/ask) and what surrounds it:
 * the light health check, the human-check session, and the stored examples
 * that ship with the page.
 *
 * Nothing here stores a question on a server. The conversation is kept by the
 * page in this browser's local storage (see lib/conversation.ts).
 */
import { API_BASE, stripVectors } from "./api";
import type { DescribedPicture, Figure } from "./figures";
import { keepDescribed, keepFigures } from "./figures";
import type { WebTicket } from "./web";

export type Mode = {
  embedding: "ok" | "failed" | "not configured" | string;
  catalogue: "vector index" | "full-text index" | "unavailable" | string;
  literature: "vector" | "keyword" | "unavailable" | string;
  /** Only when the search for pictures by description had not answered in its wait: the reply then holds none. */
  pictures?: "late" | string;
};

export type Passage = {
  doc_id: string | null;
  page: number | null;
  chunk_type?: string | null;
  text: string;
  clipped: boolean;
  read_chars?: number; // set when the model that writes was given more of the passage than `text` shows: how many characters
  score: number | null;
  lang?: "es" | "en" | null; // the passage's own language, told by its words; only when both languages were searched
  found?: string[]; // which of the two searches returned it: "question", "translation" or both
  figures?: Figure[]; // the figures the passage's page carries, by id (lib/figures.ts); only when the backend names some
};

export type CardStamp = {
  catalog_no?: string | null;
  value?: string | number | null;
  unit?: string | null;
  color?: string | null;
  quantity?: string | number | null;
};

export type IssueCard = {
  issue_id?: string;
  title?: string | null;
  section?: string | null;
  perforation?: string | null;
  printers?: string[];
  acts?: { type?: string | null; id?: string | null; date?: string | null }[];
  dates?: Record<string, string | null>;
  stamps?: CardStamp[];
};

export type Issue = {
  issue_id: string;
  title: string | null;
  score: number;
  matched_by: string[];
  card: IssueCard | null;
};

/** One of the two texts the literature was searched with: the question, then the question in the other language. */
export type Search = { question: string; lang: "es" | "en"; state: "ok" | "unavailable" };

export type AskAnswer = {
  question: string;
  mode: Mode;
  issues: Issue[];
  passages: Passage[];
  searches?: Search[]; // both texts, when the literature was searched in both languages
  // pictures found by comparing the question with a model's description of each picture; only when the
  // backend's FIGURE_SEARCH setting is on and some were found. The model that writes is given nothing of them
  pictures_by_description?: DescribedPicture[];
  // true when more pictures passed than are shown: read from what that one search returned, with no count
  pictures_by_description_more?: boolean;
  timings: Record<string, number>;
};

/** One sentence of a written answer, with the numbers of the sources it cites. */
export type AnswerSentence = { text: string; cites: number[] };
/**
 * A card or passage of the evidence that the answer cites, and the text it was cited for. A structured
 * answer's source also has its id: "C1" the first card, "L3" the third passage, as the evidence lists them.
 * With the web inside the answer (the backend's ASK_WEB) a source can be a web page a search returned: "W1".
 * It is not in the evidence, so it carries what the page shows of it: its host, its address, its site's tier
 * when the site is a known one, and the text the model was given, which is the text its quotes were looked for in.
 */
export type WebTier = "specialist" | "listing";
export type AnswerSource = {
  n: number; id?: string; kind: "issue" | "passage" | "web"; index: number; title: string; quotes: string[];
  host?: string; url?: string; tier?: WebTier; text?: string;
};
/**
 * What the web search did for a question (the backend's `answer.web_search`): which search ran ("perplexity", or
 * Tavily's "advanced" or "basic"; null when none), how many pages it returned and how many the model was given,
 * how many were dropped and for what, and why no page was read when none was; when a second service was asked,
 * which one was asked first. Counts and fixed words: no query, no page.
 */
export type WebService = "perplexity" | "tavily";
export type WebSearchNote = {
  search: "perplexity" | "advanced" | "basic" | null;
  why: string | null;
  returned: number;
  read: number;
  dropped: { unusable: number; site: number; gate: number; repeated: number; per_site: number };
  fallback_from?: WebService; // the service asked first, which could not answer
  searches?: number; // a deep answer only: how many web searches ran
  opened?: number; // a deep answer only: how many pages were opened whole
  providers?: WebService[]; // a deep answer only: the services that searched
};
/**
 * The two modes a question can be asked in. "quick" is the answer of every version; "deep" (the backend's
 * DEEP_MODE, and this build's NEXT_PUBLIC_DEEP) plans the question, searches each part of it in the catalogue,
 * the literature and the web, opens the best pages whole, and writes a longer answer under the same checks.
 */
export type AskMode = "quick" | "deep";
/** Whether this build offers the deep mode: the choice is drawn only then, and no request names a mode without it. */
export const DEEP = ["1", "true", "yes", "on"].includes((process.env.NEXT_PUBLIC_DEEP ?? "").trim().toLowerCase());
/** The steps the chat route names while an answer is made, in the order a deep question takes them. */
export const STEPS = ["plan", "corpus", "web", "reading", "writing", "checking"] as const;
export type Step = (typeof STEPS)[number];
/** One line of progress: a step started or ended, so many seconds after the question arrived. */
export type Progress = { step: Step; state: "start" | "done"; seconds: number };
/**
 * What the deep steps did for an answer (the backend's `answer.deep`): the names the plan gave the parts of the
 * question (text a model wrote: drawn as text), and counts. `plan` and `grader` are "ok" or a fixed word for
 * why there was none. `floor`: how many sources of the question's own search went to the writer without
 * being graded (the ones a quick answer is written from); `graded` and `kept` count the others. An answer
 * kept from before the floor has none.
 */
export type DeepNote = {
  plan: string; facets: string[]; rounds: number; corpus_searches: number; opened: number;
  graded: number; kept: number; to_writer: number; grader?: string; floor?: number;
};
/**
 * How a structured answer arranges its sentences: every number is an index into the answer's `sentences`.
 * A table row is one of them too (its text there is "column: cell; column: cell"); the row's cells are here.
 */
export type CalloutKind = "contradiction" | "caution" | "open_question";
export type AnswerBlock =
  | { type: "paragraph"; sentences: number[] }
  | { type: "list"; items: number[] }
  | { type: "table"; columns: string[]; rows: { cells: string[]; sentence: number }[] }
  | { type: "callout"; kind: CalloutKind; sentences: number[] };
export type AnswerSection = { heading: string; blocks: AnswerBlock[] };
export type AnswerLayout = { summary: number[]; sections: AnswerSection[]; not_found: string[] };
/**
 * The written answer. `state` is "ok" (with sentences and sources), "not_covered" (the
 * evidence does not answer the question), "out_of_scope" (with the backend's ASK_WEB: the
 * question is outside what Oxcart covers), or the reason nothing was written. A structured answer
 * (the backend's ANSWER_FORMAT) also has `layout`; without one the sentences are one paragraph. Its second
 * check (a model reads each sentence beside its quotes) says how it ended in `stated_check`: "ok", or the
 * reason the answer is shown with the check of the quotes alone. When the backend has two writers in order
 * (a model of another provider first, the usual one behind it), `writer` says which one wrote this answer.
 */
export type WrittenAnswer = {
  state: string;
  sentences?: AnswerSentence[];
  sources?: AnswerSource[];
  layout?: AnswerLayout;
  counts?: AnswerCounts;
  stated_check?: string;
  writer?: AnswerWriter;
  covers?: "all" | "part"; // with the backend's ASK_WEB: whether the answer covers all of the question or part
  web?: WebTicket; // with the backend's WEB_BOX: the ticket for the web part (lib/web.ts); never kept
  web_search?: WebSearchNote; // with the web inside the answer: what the web search did
  mode?: "deep"; // the answer of a question asked in the deep mode
  deep?: DeepNote; // and what its steps did
};
/**
 * What the check of the citations found: sentences written and removed, citations given and not holding.
 * A structured answer's check also says how many it removed for being in another language than the
 * question's and for repeating an earlier one (list items and table rows count as sentences), and its
 * second check how many it removed because their quotes did not state them in full.
 */
export type AnswerCounts = {
  sentences: number;
  sentences_without_citation: number;
  citations: number;
  citations_that_do_not_hold: number;
  units_in_another_language?: number;
  units_repeated?: number;
  units_not_stated?: number;
};
/**
 * Who wrote an answer, when the backend has two writers in order: the model's id, and when it was the second
 * one, why the first did not write ("not_available": it could not be asked or its call failed; "daily_count":
 * it had written its answers for the day).
 */
export type AnswerWriter = { model: string; second?: boolean; why?: "not_available" | "daily_count" };
/**
 * One model call made for a question: what it was for, how it ended, its tokens and its seconds. A call of a
 * first writer of another provider also names its model and says how many of its output tokens were reasoning.
 */
export type ModelCall = {
  purpose: string; state: string; input_tokens: number; output_tokens: number; seconds: number;
  model?: string; reasoning_tokens?: number;
};
/** What the chat route resolves to: the written answer and the model calls made for it. */
export type ChatResult = { answer: WrittenAnswer; calls: ModelCall[] };
/** An earlier turn of a conversation, sent with a follow-up. */
export type ThreadTurn = { question: string; answer: string };
export const THREAD_TURNS = 3;
export const THREAD_ANSWER_CHARS = 1200;

export type Example = { lang: "es" | "en"; question: string };
/** How hard an example is, and what it is about: said beside a stored example's answer. */
export const LEVELS = ["basic", "intermediate", "advanced", "expert"] as const;
export const TOPICS = ["thematic", "airmail", "postal_history", "cancellations", "varieties", "forgeries"] as const;
export type Level = (typeof LEVELS)[number];
export type Topic = (typeof TOPICS)[number];
/**
 * An example that ships with the page: its evidence, and when the build had the stored answers' file
 * (scripts/store-examples.mjs), the answer that was written for it once, the day it was asked, its level and
 * its topic.
 */
export type StoredExample = Example & {
  answer: AskAnswer; written?: WrittenAnswer; calls?: ModelCall[]; asked?: string; rewritten?: boolean; level?: Level; topic?: Topic;
};
export type StoredExamples = { generated: string | null; examples: StoredExample[] };

export const MAX_QUESTION_CHARS = 300;

/*
 * How long the page waits, in ms, before it stops waiting and says so. Each is above what the backend itself
 * allows (backend/app/settings.py): its search gives up at 25 s (ASK_TIMEOUT_SECONDS), a rewrite at 5 s and a
 * model call at 12 s (ANSWER_TIMEOUT_SECONDS, no retry), and a service asleep takes about half a minute to wake
 * while its host holds the request.
 *   evidence  from sending a question to its evidence: waking, a rewrite and the search, with room (90 s)
 *   answer    from the evidence to the written answer: the call that writes (a structured answer's is allowed
 *             45 s; with two writers in order, 60 s for the first and at least 25 s for the second) and the
 *             call that reads its sentences again (20 s); the backend then waits 5 s more: 70 s with one
 *             writer and 110 s with two. With the web inside the answer the writer also waits for the web
 *             search, 14 s at most (its 8 s and what may come before it): 124 s, with room (135 s)
 *   request   any other request of the question path: a session, the evidence-only route (90 s)
 * What has arrived when a wait ends is kept: evidence without its answer stays on the page.
 *
 * A deep question has other waits: its evidence comes after its plan, its searches and its reading, and the
 * backend sends a line at least every 10 s while it works (a step, or a heartbeat).
 *   silence   between two lines of a deep question, once the first has come: four missed heartbeats (45 s)
 *   deep      a deep question in all: above the backend's own longest wait for one (every step at its longest:
 *             419 s with one writer, 509 s with two) and the time a service asleep takes to wake (540 s)
 */
export const DEADLINES = { evidence: 90_000, answer: 135_000, request: 90_000, silence: 45_000, deep: 540_000 };
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

/** A refusal from the backend: a code the page can translate, and a wait when there is one. */
export class AskError extends Error {
  code: string;
  status: number;
  retryAfter: number | null;
  constructor(code: string, message: string, status: number, retryAfter: number | null = null) {
    super(message);
    this.name = "AskError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEADLINES.request);
  try {
    let res: Response;
    try {
      res = await fetch(`${API_BASE}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch {
      throw controller.signal.aborted ? new AskError("timeout", "The request took too long.", 0) : new AskError("unreachable", "The service could not be reached.", 0);
    }
    if (!res.ok) throw await refusal(res);
    try {
      return (await res.json()) as T;
    } catch {
      throw new AskError(controller.signal.aborted ? "timeout" : "unreachable", "The reply did not arrive whole.", 0);
    }
  } finally {
    clearTimeout(timer);
  }
}

/** What a response that is not a success says, as an error the page can translate. */
async function refusal(res: Response): Promise<AskError> {
  let code = "http_error";
  let message = res.statusText;
  try {
    const data = (await res.json()) as { error?: string; message?: string };
    code = data.error || code;
    message = data.message || message;
  } catch {
    /* not JSON: a gateway answered instead of the backend */
  }
  const retry = Number(res.headers.get("Retry-After"));
  return new AskError(code, message, res.status, Number.isFinite(retry) && retry > 0 ? retry : null);
}

/**
 * Defence in depth: drop anything that looks like an embedding from what the stores returned.
 * Only the store data is filtered. The `mode` block has a key named "embedding" that is a
 * label, not a vector, and the page needs it to say which mode answered.
 */
function clean(answer: AskAnswer): AskAnswer {
  const passages = stripVectors(answer.passages ?? []).map((p) => {
    // a passage's figures are kept only when well formed: an id and a pixel size, never an address
    const { figures, ...rest } = p;
    const kept = keepFigures(figures);
    return kept ? { ...rest, figures: kept } : rest;
  });
  const { searches, pictures_by_description, pictures_by_description_more, ...rest } = answer;
  const both = keepSearches(searches);
  // the pictures found by description are kept as the figures are: an id, a size, a class, a document and a page;
  // and the word that more passed than are shown, only when it is true and there are pictures
  const described = keepDescribed(pictures_by_description);
  return {
    ...rest, issues: stripVectors(answer.issues ?? []), passages, ...(both ? { searches: both } : {}),
    ...(described ? { pictures_by_description: described } : {}),
    ...(described && pictures_by_description_more === true ? { pictures_by_description_more: true } : {}),
  };
}

const CALLOUTS: CalloutKind[] = ["contradiction", "caution", "open_question"];
const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/**
 * A structured answer's layout, kept only when the page can draw all of it: every index names one of the
 * answer's `count` sentences, every block is one of the four kinds, every row has one cell per column.
 * Anything else gives null, and the answer is then drawn as its sentences in one paragraph: no text is lost.
 */
export function keepLayout(value: unknown, count: number): AnswerLayout | null {
  const index = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < count;
  const indexes = (v: unknown): v is number[] => Array.isArray(v) && v.every(index);
  if (!isRecord(value) || !indexes(value.summary) || !Array.isArray(value.sections) || !isTexts(value.not_found)) return null;
  const sections: AnswerSection[] = [];
  for (const section of value.sections) {
    if (!isRecord(section) || typeof section.heading !== "string" || !Array.isArray(section.blocks)) return null;
    const blocks: AnswerBlock[] = [];
    for (const block of section.blocks) {
      if (!isRecord(block)) return null;
      if (block.type === "paragraph" && indexes(block.sentences)) blocks.push({ type: "paragraph", sentences: block.sentences });
      else if (block.type === "list" && indexes(block.items)) blocks.push({ type: "list", items: block.items });
      else if (block.type === "callout" && CALLOUTS.includes(block.kind as CalloutKind) && indexes(block.sentences)) blocks.push({ type: "callout", kind: block.kind as CalloutKind, sentences: block.sentences });
      else if (block.type === "table" && isTexts(block.columns) && Array.isArray(block.rows)) {
        const columns = block.columns;
        const rows = block.rows.filter(isRecord).map((row) => ({ cells: row.cells, sentence: row.sentence }));
        if (rows.length !== block.rows.length || !rows.every((row) => isTexts(row.cells) && row.cells.length === columns.length && index(row.sentence))) return null;
        blocks.push({ type: "table", columns, rows: rows as { cells: string[]; sentence: number }[] });
      } else return null;
    }
    sections.push({ heading: section.heading, blocks });
  }
  return { summary: value.summary, sections, not_found: value.not_found };
}

const count = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

/** The web search's note, kept only when it is of its shape: fixed words and counts. */
export function keepWebSearch(value: unknown): WebSearchNote | null {
  if (!isRecord(value) || !isRecord(value.dropped)) return null;
  const { search, why, returned, read, dropped } = value;
  if (search !== null && search !== "perplexity" && search !== "advanced" && search !== "basic") return null;
  if (why !== null && !(typeof why === "string" && /^[a-z_]{1,40}$/.test(why))) return null;
  if (!count(returned) || !count(read) || !count(dropped.unusable) || !count(dropped.site) || !count(dropped.gate)) return null;
  const { searches, opened, fallback_from, providers } = value;
  // a note of before has no count of repeated pages or of pages past a site's share: none were dropped for that
  const repeated = count(dropped.repeated) ? dropped.repeated : 0;
  const per_site = count(dropped.per_site) ? dropped.per_site : 0;
  const services = Array.isArray(providers) ? providers.filter(isService).slice(0, 2) : [];
  return {
    search, why, returned, read,
    dropped: { unusable: dropped.unusable, site: dropped.site, gate: dropped.gate, repeated, per_site },
    ...(isService(fallback_from) ? { fallback_from } : {}),
    ...(count(searches) ? { searches } : {}), ...(count(opened) ? { opened } : {}),
    ...(services.length ? { providers: services } : {}),
  };
}

const isService = (v: unknown): v is WebService => v === "perplexity" || v === "tavily";

const word = (v: unknown): v is string => typeof v === "string" && /^[a-z_]{1,40}$/.test(v);

/** What the deep steps did, kept only when it is of its shape: at most six names of at most 80 characters, and counts. */
export function keepDeep(value: unknown): DeepNote | null {
  if (!isRecord(value)) return null;
  const { plan, facets, rounds, corpus_searches, opened, graded, kept, to_writer, grader, floor } = value;
  if (!word(plan) || !isTexts(facets) || facets.length > 6 || facets.some((name) => name.length > 80)) return null;
  if (![rounds, corpus_searches, opened, graded, kept, to_writer].every(count)) return null;
  return {
    plan, facets, rounds: rounds as number, corpus_searches: corpus_searches as number, opened: opened as number,
    graded: graded as number, kept: kept as number, to_writer: to_writer as number, ...(word(grader) ? { grader } : {}),
    ...(count(floor) ? { floor } : {}),
  };
}

/** A line of progress, kept only when it names one of the steps and a time. */
export function keepProgress(value: unknown): Progress | null {
  if (!isRecord(value)) return null;
  const { step, state, seconds } = value;
  if (!STEPS.includes(step as Step) || (state !== "start" && state !== "done")) return null;
  return { step: step as Step, state, seconds: typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0 ? seconds : 0 };
}

/** What a web page's source carries beside its title, each kept only when it is text of its kind. */
function webFields(source: Record<string, unknown>): Pick<AnswerSource, "host" | "url" | "tier" | "text"> {
  const { host, url, tier, text } = source;
  return {
    ...(typeof host === "string" && /^[a-z0-9.-]{1,253}$/.test(host) ? { host } : {}),
    ...(typeof url === "string" ? { url } : {}),
    ...(tier === "specialist" || tier === "listing" ? { tier } : {}),
    ...(typeof text === "string" ? { text } : {}),
  };
}

/**
 * A written answer as the page keeps it: a layout it cannot draw is left out, and a source's id that is not
 * one; a web page keeps its host, address, tier and text only when each is of its kind, and no other source has
 * them; the web search's note is kept only when it is of its shape, and so are the deep mode's word and note.
 */
export function tidyWritten(written: WrittenAnswer): WrittenAnswer {
  const { layout, web_search, mode, deep, ...rest } = written;
  const kept = layout === undefined ? null : keepLayout(layout, Array.isArray(written.sentences) ? written.sentences.length : 0);
  const sources = Array.isArray(written.sources)
    ? written.sources.map((source) => {
        const { id, host: _h, url: _u, tier: _t, text: _x, ...other } = source;
        const web = source.kind === "web" ? webFields(source as unknown as Record<string, unknown>) : {};
        return typeof id === "string" && /^[CLW]\d{1,2}$/.test(id) ? { ...other, ...web, id } : { ...other, ...web };
      })
    : written.sources;
  const note = web_search === undefined ? null : keepWebSearch(web_search);
  const steps = mode === "deep" && deep !== undefined ? keepDeep(deep) : null;
  return {
    ...rest, ...(sources !== undefined ? { sources } : {}), ...(kept ? { layout: kept } : {}), ...(note ? { web_search: note } : {}),
    ...(mode === "deep" ? { mode } : {}), ...(steps ? { deep: steps } : {}),
  };
}

/** What a source's mark says: its id in a structured answer ("L3"), its number otherwise. */
export const markOf = (source: Pick<AnswerSource, "n" | "id">): string => source.id ?? String(source.n);
/** The same, from a source's number. */
export const markLabel = (sources: AnswerSource[] | undefined, n: number): string => {
  const source = (sources ?? []).find((s) => s.n === n);
  return source ? markOf(source) : String(n);
};

/** The two searched texts, kept only when they are what the backend sends: two entries, each a text and a language. */
function keepSearches(value: unknown): Search[] | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const out: Search[] = [];
  for (const v of value) {
    if (!v || typeof v.question !== "string" || !v.question.trim() || (v.lang !== "es" && v.lang !== "en")) return null;
    out.push({ question: v.question, lang: v.lang, state: v.state === "unavailable" ? "unavailable" : "ok" });
  }
  return out;
}

/**
 * Where the service is, from its health route:
 *
 * - "no answer": nothing came back in time. The service is asleep and waking, or gone.
 * - "connecting": the backend answers, and is still opening its link to the graph, its
 *   literature client or its connection for embeddings.
 * - "ready": none of the three is "connecting" (each is connected, or gave up: the page
 *   then says per answer what could not be reached).
 *
 * Used to tell the visitor what is happening while the service wakes.
 */
export type ServiceState = "no answer" | "connecting" | "ready";

export async function serviceState(timeoutMs = 8000): Promise<ServiceState> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}/api/health`, { signal: controller.signal });
    if (!res.ok) return "no answer";
    const body = (await res.json().catch(() => ({}))) as { graph?: string; literature?: string; embedding?: string };
    return [body.graph, body.literature, body.embedding].includes("connecting") ? "connecting" : "ready";
  } catch {
    return "no answer";
  } finally {
    clearTimeout(timer);
  }
}

/** Trade a passed human check for a session token. */
export function openSession(token: string): Promise<{ session: string; expires_in: number }> {
  return post("/api/session", { token });
}

export async function ask(question: string, session: string | null): Promise<AskAnswer> {
  return clean(await post<AskAnswer>("/api/ask", { question }, session ? { "X-Oxcart-Session": session } : {}));
}

/**
 * One question through the route that also writes an answer. The response is lines of
 * JSON sent as they are ready: the evidence (`onEvidence` is called with it, and with
 * whether a follow-up was rewritten before it was searched; the evidence itself says which two
 * texts were searched, `searches`), then the written answer and
 * the model calls made for it, which is what this resolves to. Between them the route says what it is doing
 * (`onProgress`: a step started or ended) and, while a step is long, that it is still there (a heartbeat).
 * The answer's text comes in one piece, after both checks have read it.
 *
 * `thread` holds the earlier turns of the conversation when the question is a follow-up;
 * it is kept by this browser and is the only memory the conversation has.
 *
 * `mode: "deep"` asks the deep mode. Its steps come before its evidence, so its waits are others (DEADLINES):
 * the first line as any question's evidence, then no silence longer than four heartbeats, and a limit in all.
 * A refusal of the deep mode has a code that starts with "deep_". A deep stream that ends with no evidence
 * throws "deep_cut" (the connection ended: a host can cut a long request) or "deep_failed" (the backend said
 * the answer failed); the page then offers the quick mode.
 *
 * Throws an AskError with code "no_chat_route" when the backend has no such route, so the
 * caller can ask the evidence-only route instead.
 *
 * `stop` is the visitor's own stop: when it aborts, the request is cancelled and this throws "stopped",
 * whatever had arrived. The page shows nothing of a stopped question but the question itself.
 */
export async function chat(
  question: string,
  thread: ThreadTurn[],
  session: string | null,
  onEvidence: (answer: AskAnswer, rewritten: boolean) => void,
  options: { mode?: AskMode; onProgress?: (progress: Progress) => void; stop?: AbortSignal } = {},
): Promise<ChatResult> {
  const deep = options.mode === "deep";
  // one deadline for the evidence, then a new one for the answer; when one passes, the request is cancelled
  const controller = new AbortController();
  // the visitor's stop: the request is cancelled at once, which closes the stream, and the backend sees it closed
  const stopped = () => Boolean(options.stop?.aborted);
  if (stopped()) throw new AskError("stopped", "", 0);
  options.stop?.addEventListener("abort", () => controller.abort(), { once: true });
  let timer = setTimeout(() => controller.abort(), DEADLINES.evidence);
  const cap = deep ? setTimeout(() => controller.abort(), DEADLINES.deep) : undefined;
  const stop = () => {
    clearTimeout(timer);
    clearTimeout(cap);
  };
  const ended = new Promise<null>((resolve) => controller.signal.addEventListener("abort", () => resolve(null), { once: true }));
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(session ? { "X-Oxcart-Session": session } : {}) },
      body: JSON.stringify({ question, thread, ...(deep ? { mode: "deep" } : {}) }),
      signal: controller.signal,
    });
  } catch {
    stop();
    if (stopped()) throw new AskError("stopped", "", 0);
    throw controller.signal.aborted ? new AskError("timeout", "The search took too long.", 0) : new AskError("unreachable", "The service could not be reached.", 0);
  }
  if (res.status === 404 || res.status === 405) {
    stop();
    throw new AskError("no_chat_route", "", res.status);
  }
  if (!res.ok) {
    stop();
    throw await refusal(res);
  }

  let seen = false;
  let written: WrittenAnswer | null = null;
  let calls: ModelCall[] = [];
  let refused: AskError | null = null;
  const take = (line: string) => {
    if (!line.trim()) return;
    const data = JSON.parse(line) as {
      type?: string; evidence?: AskAnswer; rewritten?: boolean; answer?: WrittenAnswer; calls?: ModelCall[]; error?: string; message?: string;
    };
    if (deep) {
      // a deep question: any line says the backend is still at work
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), DEADLINES.silence);
    }
    if (data.type === "evidence" && data.evidence) {
      seen = true;
      if (!deep) {
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort(), DEADLINES.answer);
      }
      onEvidence(clean(data.evidence), Boolean(data.rewritten));
    } else if (data.type === "answer" && data.answer) {
      written = tidyWritten(data.answer);
      calls = Array.isArray(data.calls) ? data.calls : [];
    } else if (data.type === "progress") {
      const progress = keepProgress(data);
      if (progress) options.onProgress?.(progress);
    } else if (data.type === "error") {
      refused = new AskError(typeof data.error === "string" ? data.error : "unreachable", typeof data.message === "string" ? data.message : "", 503);
    }
  };
  try {
    const reader = res.body?.getReader();
    if (!reader) {
      const text = await Promise.race([res.text(), ended]);
      if (text !== null) text.split("\n").forEach(take);
    } else {
      const decoder = new TextDecoder();
      let rest = "";
      for (;;) {
        // a stream that stops sending ends at the deadline, whether or not the request honours the abort
        const step = await Promise.race([reader.read(), ended]);
        if (step === null) {
          reader.cancel().catch(() => {});
          break;
        }
        const { done, value } = step;
        rest += decoder.decode(value ?? new Uint8Array(), { stream: !done });
        const lines = rest.split("\n");
        rest = lines.pop() ?? "";
        lines.forEach(take);
        if (done) break;
      }
      take(rest);
    }
  } catch {
    /* the connection broke: what arrived before it stands */
  } finally {
    stop();
  }
  if (stopped()) throw new AskError("stopped", "", 0);
  if (refused) throw refused;
  if (!seen) {
    if (controller.signal.aborted) throw new AskError("timeout", "The search took too long.", 0);
    // a deep question whose stream ended before its evidence: the backend said it failed, or the connection ended
    if (deep) throw new AskError(written ? "deep_failed" : "deep_cut", "", 200);
    throw new AskError("unreachable", "The service could not be reached.", 0);
  }
  return { answer: written ?? { state: "failed" }, calls };
}

/** A stored example as the page uses it: the answer only when it is a written one, the labels only when known. */
function keepStored(example: StoredExample): StoredExample {
  const { written, calls, asked, rewritten, level, topic, ...rest } = example;
  const answered = isRecord(written) && written.state === "ok" && Array.isArray(written.sentences) && written.sentences.length > 0;
  return {
    ...rest,
    answer: clean(example.answer),
    ...(answered ? { written: tidyWritten(written as WrittenAnswer), calls: Array.isArray(calls) ? calls : [] } : {}),
    ...(answered && typeof asked === "string" && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? { asked } : {}),
    ...(answered && rewritten === true ? { rewritten: true } : {}),
    ...(LEVELS.includes(level as Level) ? { level } : {}),
    ...(TOPICS.includes(topic as Topic) ? { topic } : {}),
  };
}

/**
 * The examples that ship with the page, each with the evidence it returned when
 * the page was built. Served as a static file beside the page, so a visitor sees
 * real evidence while the service wakes, and when it is asleep or gone.
 */
export async function storedExamples(): Promise<StoredExamples> {
  try {
    const res = await fetch("/stored-examples.json");
    if (!res.ok) return { generated: null, examples: [] };
    const data = (await res.json()) as StoredExamples;
    const examples = Array.isArray(data.examples) ? data.examples : [];
    return { generated: data.generated ?? null, examples: examples.map(keepStored) };
  } catch {
    return { generated: null, examples: [] };
  }
}

/** Example questions from the backend, for when the page was built without stored ones. */
export async function liveExamples(): Promise<Example[]> {
  try {
    const res = await fetch(`${API_BASE}/api/ask/examples`);
    if (!res.ok) return [];
    const data = (await res.json()) as { examples?: Example[] };
    return data.examples ?? [];
  } catch {
    return [];
  }
}
