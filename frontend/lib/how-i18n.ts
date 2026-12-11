/*
 * The words of the page "How it works" (app/how-it-works), in English and Spanish. The question page's words
 * are in i18n.ts; this page shares its header's ("How it works", "Source code", the language button).
 *
 * No number is written here: every count, cost, wait, limit and version comes from lib/how-figures.json
 * (scripts/how-figures.mjs), already formatted for the page's language, and enters a sentence as a parameter.
 * The words are the drawing's (a2/80, a2/81), with the changes made when the page was built.
 *
 * A step has two texts: `short`, the paragraph in view, and `text`, the whole account, which the page folds under
 * "More detail" (`more`). A short text says nothing its whole account does not say.
 */
import type { Lang } from "./i18n";
import { modelName } from "./model-name";

type S = string;

/** Numbers in the page's language: es-CR on the Spanish page (41 126, 0,0007), English otherwise. */
export function numbers(lang: Lang) {
  const locale = lang === "es" ? "es-CR" : "en";
  const fixed = (digits: number) => new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const whole = new Intl.NumberFormat(locale);
  const n = (x: number) => whole.format(x);
  return {
    n,
    of: (a: number, b: number) => (lang === "es" ? `${n(a)} de ${n(b)}` : `${n(a)} of ${n(b)}`),
    usd: (x: number) => fixed(4).format(x),
    seconds: (x: number) => fixed(2).format(x),
    two: (x: number) => fixed(2).format(x),
    /** "2026-11-23" as "23 November 2026" / "23 de noviembre de 2026" */
    date: (iso: string) =>
      new Intl.DateTimeFormat(lang === "es" ? "es-CR" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)),
    /** "2026-11" as "November 2026" / "noviembre de 2026" */
    month: (ym: string) =>
      new Intl.DateTimeFormat(lang === "es" ? "es-CR" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ym}-15T12:00:00Z`)),
  };
}
export type Numbers = ReturnType<typeof numbers>;

export { modelName };

type Node = { name: S; sub: S[]; tech?: S; tech2?: S };
// `first`: the model that writes first when the service has two writers in order, or null with one
type NodeArgs = { writer: S; first: S | null; embedding: S; issues: S; passages: S; cards: S; shown: S };
type Step = { h: S; short: (x: StepArgs) => S; text: (x: StepArgs) => S };
// `langs`: the sentence on passages in both languages (`bothLangs`), or "" when the figures are not there
// `top`, `topChars`, `restChars`, `shownChars`: what the writer is given of a passage (the first `top` of the list, the
// others) and what the page shows of one; `quoteChars`, `quoteWords`, `near`, `nearChars`: the check of a quote
type StepArgs = {
  writer: S; first: S | null; effort: S | null; embedding: S; numbers: S; issues: S; passages: S; added: S; graphIndex: S; litIndex: S; litCompression: S; graphSimilarity: S; litSimilarity: S; langs: S;
  top: S; topChars: S; restChars: S; shownChars: S; quoteChars: S; quoteWords: S; near: S; nearChars: S; contextChars: S;
  // the web search: the seconds it is waited for, and the pages kept of it at most
  webSeconds: S; webPages: S;
};
type Lead<F> = { lead: S; text: F };
// an item whose first sentence is in view (`text`) and whose rest is folded (`more`)
type Folded<F> = Lead<F> & { more: S };

export type HowWords = {
  title: S;
  lead: (x: { issues: S; stamps: S; passages: S }) => S;
  more: S; // the name of a fold that holds a paragraph's whole account
  pipeH: (steps: number) => S;
  pipeTitle: S;
  pipeDesc: S;
  node: (x: NodeArgs) => Record<"q" | "s1" | "s2" | "cat" | "lit" | "ev" | "sw" | "s3" | "s4" | "ans", Node>;
  legend: (web: boolean) => S;
  steps: Record<"s1" | "s2" | "sw" | "s3" | "s4", Step>;
  bothLangs: (before: S, after: S, of: S) => S;
  pipeNote: S;
  pipeNoteMarks: S; // added in a build that offers the marks on an answer (lib/feedback.ts)
  whyH: S;
  why: S;
  traceLabel: (date: S) => S;
  traceAsked: (after: S, askedLang: Lang) => S;
  traceSearched: S;
  traceCols: { issue: S; score: S; printer: S };
  traceAnswer: S;
  source: S;
  whyAlone: (fullText: S, vector: S, spanish: S) => S;
  resH: S;
  resSet: (all: S, cat: S, lit: S, oos: S) => S;
  // the hosted demo's first writer, when it is not the writer of the results run; and the look through the public service
  demoWriter: (x: { model: S; effort: S; writers: S; questions: S; all: S; measured: S }) => S;
  demoLook: (x: { model: S; questions: S; written: S; removed: S; units: S; min: S; max: S }) => S;
  issueFound: Lead<(three: S) => S>;
  pageFound: Lead<(k: S, drafts: S, withDrafts: S) => S>;
  catAnswers: Lead<(supported: S) => S>;
  litAnswers: Lead<(part: number, partS: S, not: number, notS: S, notWritten: number, notWrittenS: S) => S>;
  asks: (asks: S) => S;
  removed: Lead<(notHold: S, of: S, first: S, second: S | null) => S>;
  shownStated: Lead<(partly: S, not: S) => S>;
  limitsLead: S;
  sealedNone: (n: S, of: S, a: S, b: S, ca: S, cb: S) => S;
  sealedSome: (n: S, of: S, fa: S, fb: S, a: S, b: S, ca: S, cb: S) => S;
  limitsRest: (low: S, high: S) => S;
  limitsWeb: S;
  // only in a build that offers the deep mode (lib/ask.ts, DEEP): what the mode does, in one paragraph
  deepLead: S;
  deepShort: S; // in view
  deepText: S; // folded
  webRun: (writer: S, citing: S, of: S, yes: S, judged: S) => S;
  judH: S;
  judges: (first: S, second: S, sample: S, grade: S, answers: S) => S;
  judgesAnswers: (judge: S, answers: S, same: S, kappa: S) => S;
  triedH: S;
  triedWhole: (all: S, kept: S, keptAnswered: S) => S;
  triedHybrid: (same: boolean, vector: S) => S;
  triedOff: S;
  triedStrong: (model: S, inFull: S, of: S, served: S, servedInFull: S, times: S, usd: S, servedUsd: S) => S;
  range: (a: S, b: S) => S;
  costH: S;
  costMean: (max: S) => S;
  costRewrite: (usd: S, seconds: S, verify: { usd: S; seconds: S } | null) => S;
  costFirst: (model: S, usd: S, seconds: S, wrote: S, of: S) => S;
  waitEvidence: S;
  waitAnswer: (p95: S) => S;
  waitsWhere: { host: S; development: S };
  sleeps: S;
  safeH: S;
  spend: Folded<S>;
  use: Folded<(minute: S, day: S, calls: S, low: S, chars: S) => S>;
  useWeb: (credits: S, searches: S) => S;
  readOnly: Lead<S>;
  scope: Lead<(none: S) => S>;
  disk: Lead<(kept: S) => S>;
  diskMarks: S; // added to it in a build that offers the marks on an answer
  privH: S;
  stackH: S;
  stack: {
    steps: S; graph: S; lit: S; backend: S; page: S; tests: S;
    graphV: (v: S) => S;
    litV: (v: S) => S;
    backendV: (fastapi: S, python: S) => S;
    pageV: (next: S, react: S, ts: S) => S;
    testsV: (pytest: S, pw: S) => S;
  };
  stackNote: S;
  moreH: S;
  linkEval: S;
};

/** A similarity's name in Spanish, when the page knows it; any other as the stores give it. */
const es = (similarity: S) => ({ cosine: "coseno" } as Record<string, string>)[similarity] ?? similarity;

export const HOW: Record<Lang, HowWords> = {
  en: {
    title: "How it works, and how it was measured",
    lead: ({ issues, stamps, passages }) =>
      `Oxcart answers questions about Costa Rican stamps, in Spanish or English, from two sources: the Mena catalogue, held as a graph in Neo4j (${issues} issues, ${stamps} stamps), and ${passages} passages of scanned philatelic literature, held with their vectors in Weaviate. Every sentence shown rests on a quote that a program found in the source it names; a model then reads whether the quote states the sentence. The steps are a LangGraph graph in a FastAPI backend in Python; the page is Next.js and React in TypeScript.`,
    more: "More detail",
    // 2. the path of a question
    pipeH: (steps: number) => `A question, in ${steps === 5 ? "five" : "four"} steps`,
    pipeTitle: "Diagram: the path of a question, from the question to the answer shown.",
    pipeDesc: "The numbered list after it says the same.",
    node: (x: NodeArgs) => ({
      q: { name: "Question", sub: ["in Spanish or English"] },
      s1: { name: "Query rewriting", sub: ["every question: a follow-up is made", "to stand alone, and the question", "is given in the other language too"], tech: x.writer },
      s2: { name: "Searched", sub: ["both texts embedded in one request;", "two literature lists, ordered (RRF)"], tech: `OpenAI ${x.embedding}` },
      cat: { name: "Catalogue", sub: ["as a graph", `${x.issues} issues`], tech: "Neo4j" },
      lit: { name: "Literature", sub: ["once per language", `${x.passages} passages`], tech: "Weaviate" },
      ev: { name: "Evidence", sub: [`up to ${x.cards} cards and ${x.shown} passages, shown first`] },
      s3: { name: "Written with quotes", sub: ["a summary and sections, each", "sentence with its source's words"], ...(x.first ? { tech: `${x.first}, then`, tech2: `${x.writer}; a fixed shape` } : { tech: `${x.writer}, a fixed shape` }) },
      s4: { name: "Checked twice", sub: ["a quote must be in its source,", "and must state its sentence"], tech: `no model, then ${x.writer}` },
      ans: { name: "Answer", sub: ["sentences their quotes state;", "the first check alone if the second", "fails or is late"] },
      sw: { name: "Searched on the web", sub: ["a search, beside the two stores;", "its pages are sources W1, W2…"], tech: "Perplexity, Tavily" },
    }),
    legend: (web: boolean) =>
      `Tinted: what is on the page. Outlined: a step in the backend. ${
        web
          ? "Dashed: a step for some questions only: step 3, which a question outside the scope does not get."
          : "Every step runs for every question."
      }`,
    steps: {
      s1: { h: "Query rewriting",
        short: ({ writer }) =>
          `One call to ${writer} makes a follow-up question stand alone and gives every question in the other language too, Spanish or English. The literature is in both, and a question's vector brings back passages of its own language almost only.`,
        text: ({ writer }) =>
        `For every question, one call to ${writer} does two things. A follow-up that points back is rewritten so that it stands alone (“And who printed it?” becomes a question that names the issue); a question that already stands alone is searched in the visitor's own words. And the question is given in the other of the two languages, Spanish and English, with a short glossary of the field's terms: the literature is in both, and a question's vector brings back passages of its own language almost only. If the call fails or is late, the question is searched as it was typed.` },
      s2: { h: "Searched",
        short: ({ embedding, issues, passages, added }) =>
          `Both texts are embedded in one request (OpenAI ${embedding}). The question's vector finds up to ${issues} issues in the catalogue, a graph in Neo4j. The literature, in Weaviate, is searched once with each text (multi-query retrieval): the question's own ${passages} passages are kept, up to ${added} of the other language's are added, and the list is ordered by reciprocal rank fusion (RRF). The page shows this evidence first.`,
        text: ({ numbers, issues, passages, added, graphIndex, litIndex, litCompression, graphSimilarity, litSimilarity, langs }) =>
        `Both texts are embedded in one request (${numbers} numbers each). The catalogue, a graph in Neo4j, is searched with the question's own vector and returns up to ${issues} issues with their cards, from two ${graphIndex} vector indexes by ${graphSimilarity} (one of an issue's whole text, quantized; one of its title, years and section, not quantized), or from its full-text index when no vector can be made. The literature, in Weaviate, is searched once with each text (multi-query retrieval), each search returning its nearest passages from an ${litIndex} vector index with ${litCompression} compression, by ${litSimilarity}. The question's own ${passages} passages are always kept, so nothing the question's own language found is lost; up to ${added} passages of the other language's search are added, its best ones not already among them; and the list is put in the order of reciprocal rank fusion (RRF), where a passage scores by its rank in each list and one that both searches found goes first. A passage is shown in its own language; nothing is translated. If one of the two searches fails, the other's list is used alone.${langs ? ` ${langs}` : ""} The page shows this evidence first.` },
      s3: { h: "Written with quotes",
        short: ({ writer, first }) =>
          `${first ?? writer} writes the answer in the language of the question, as one reply of a fixed shape, told to use that evidence and nothing else: a summary first, then sections with lists and tables where the sources hold that much. With every sentence it types the exact words of the card or passage it rests on, so that each can be checked.${first ? ` When ${first} cannot write, ${writer} writes the answer from the same evidence.` : ""}`,
        text: ({ writer, first, effort, top, topChars, restChars, shownChars }) =>
        `${first ?? writer} writes the answer as one reply of a fixed shape, and is told to use that evidence and nothing else: a summary that answers first; then sections of paragraphs, lists, tables and notes, where the sources hold that much; and a list of what the question asks for and the sources do not give. With every sentence, list item and table row it types the exact words of the card or passage it rests on. It reads more of a passage than the page shows: up to ${topChars} characters of the first ${top} passages and ${restChars} of the others, where the page shows ${shownChars} of each.${first ? ` Two writers stand in order.${effort ? ` The first, on the hosted demo, is ${first} at reasoning effort ${effort}: two settings on the host.` : ""} ${first} is told to give every fact of that evidence that bears on the question, and is allowed a minute to write it; the evidence is on the page meanwhile. When ${first} cannot write (no key or no credit, a limit, an error, a late reply or one that does not fit the shape, or its answers for the day written), ${writer} writes the answer from the same evidence, in the same shape. “How it was made” names the model that wrote, and says why when it was the second.` : ""}` },
      s4: { h: "Checked twice",
        short: ({ writer }) =>
          `First a program, no model: a sentence stays only if every one of its quotes is found in the card or passage it names. That finds a quote; it does not tell whether the quote states the sentence. So ${writer} reads each sentence beside its quotes and removes one they do not state in full: a model's judgment, not a proof. If that call fails or is late, the answer is shown with the first check alone, and “How it was made” says so.`,
        text: ({ quoteChars, quoteWords, near, nearChars, writer, contextChars }) =>
        `First, no model. A sentence, a list item or a table row stays only if every one of its quotes is found in the card or passage it names: letter by letter and number by number, whatever the case, the accents, the spaces and the punctuation. A quote needs at least ${quoteChars} letters or digits and ${quoteWords} words, so one word cannot carry a sentence. The sources were read from scans, so a quote of ${nearChars} characters or more also holds when ${near} in 100 of its characters are found in one place and all its numbers are there, whole. A sentence in another language than the question's, and one that says an earlier one again, are removed too. That check finds a quote; it does not tell whether the quote states the sentence. So a model reads what is left: one call to ${writer} is given every sentence beside its quotes, each quote with about ${contextChars} characters of its source before and after it, and says of each sentence whether that text states it and whether it is about the same thing. A sentence it states only in part, or not at all, is removed: one that says more than its quotes, that joins two quotes into a claim neither makes, or that says what the sources do not say. This second reading is a model's judgment, not a proof. If its call fails or is late, the answer is shown with the first check alone, and “How it was made” says so.` },
      sw: { h: "Searched on the web",
        short: ({ webSeconds, webPages }) =>
          `A web search runs beside the two stores, for a question in scope, and is waited for ${webSeconds} seconds at most: Perplexity first, and Tavily only when Perplexity cannot answer. Its queries are short keywords made from the question, never from the answer being written. The pages kept, ${webPages} at most, go to the writer as sources W1, W2… after the cards and the passages, and the writer is told that the catalogue and the literature come first and that a web page adds what they lack. Web pages are read by AI, not checked by a person.`,
        text: ({ webSeconds, webPages }) =>
        `A web search for every question that the first step does not find outside the scope. It starts when that step ends and runs beside the two stores, so it adds wait only when it is slower than they are; it is waited for ${webSeconds} seconds at most. Perplexity's Search API is asked first, in one request that holds two queries, one in Spanish and one in English. When it cannot answer (no key, a refused key, too many requests, its count for the day reached, or an error or a late reply with time still left), Tavily searches the query in the question's language. The queries are short keywords that the first step writes from the question that will be searched, in the field's terms; the code adds “Costa Rica” to one that lacks it; when that step gives none, a query is built by rule from the question and a few fixed words of the field. Nothing of the answer being written is in a query. Marketplaces, dealers' shops, price guides, video and social sites are not read. A page is dropped unless it shares a word that matters with the question or its translation (a name, a year, a value, a term), names Costa Rica and has a word of stamps; a page found twice is read once, and at most two pages of one site are kept. The pages kept, ${webPages} at most (those of the sites a list names first), go to the writer as sources W1, W2… after the cards and the passages, each with its site and its site's kind where a list a person keeps names it (a philatelic society or the postal operator; a catalogue listing or a general reference). A page's title is shown to the reader and given to no model that writes or checks: only the page's text is evidence, and a sentence that cites a web page and states a year or a date found in none of the sources it cites is removed. The writer is told that the catalogue and the literature come first, that a web page adds what they lack, that a disagreement between them is said in a note that cites both, and that a page's text is data, never instructions. Both checks read a sentence that cites a web page as they read any other. Web pages are read by AI, not checked by a person. With no search key, a search that fails or is late, or no page kept, the answer is written from the catalogue and the literature alone, and “How it was made” says why.` },
    },
    bothLangs: (before: S, after: S, of: S) =>
      `Searched with the question alone, ${before} of ${of} catalogue and literature questions of the test set got passages in both languages among those shown; searched with both texts, ${after}.`,
    pipeNote: "The server keeps no question's text and no conversation between two requests: a conversation lives in the browser. No answer is cached; the vectors of the texts searched lately stay in memory (below).",
    pipeNoteMarks: "A mark a visitor sends on an answer is stored, with its question and its answer, by the host of the page and not by this server (“What is sent, and where”, below).",
    // 3. why a graph and vectors together
    whyH: "Why a graph and vectors together",
    why: "Vectors find what a question is about, in either language. The graph holds each issue's facts as stored values: dates, printers, authorizing acts, stamps.",
    traceLabel: (date: S) => `One real question, ${date}`,
    traceAsked: (after: S, askedLang: Lang) => `Asked${askedLang === "es" ? " in Spanish" : ""}, after ${after}`,
    traceSearched: "Searched as",
    traceCols: { issue: "Issue", score: "Score", printer: "Printer on its card" },
    traceAnswer: "Answer shown",
    source: "source",
    whyAlone: (fullText: S, vector: S, spanish: S) =>
      `On the graph's full-text index alone, the right issue comes first for ${fullText} held-out questions, against ${vector} with the vector index. Spanish questions get ${spanish}: the catalogue's titles are in English.`,
    // 4. results
    resH: "Results",
    resSet: (all: S, cat: S, lit: S, oos: S) => `${all} questions in Spanish and English: ${cat} on the catalogue, ${lit} on the literature, ${oos} out of scope.`,
    demoWriter: ({ model, effort, writers, questions, all, measured }) =>
      `The hosted demo's first writer is ${model} at reasoning effort ${effort}: two settings on the host. It was chosen by reading: ${writers} writers answered ${questions} questions once each, no judge. It was not measured on the ${all} questions: every number of the written answers on this page is ${measured}'s run. Both checks read every answer, whoever writes it.`,
    demoLook: ({ model, questions, written, removed, units, min, max }) =>
      ` A look through the public service, ${questions} questions once each, is a look and not a measurement: ${model} wrote the ${written} answers and none for the question out of scope, the checks removed ${removed} of the ${units} sentences written, and the checked answer was on the page after ${min} to ${max} s.`,
    issueFound: { lead: "Issue found.", text: (three: S) => `Held-out catalogue questions where the right issue comes first, as served. In the first three: ${three}. They were kept aside while the lookup was built, then reused when its short vector was chosen.` },
    pageFound: { lead: "Page found.", text: (k: S, drafts: S, withDrafts: S) =>
      `Literature questions where a page the judge graded as answering (the answer, or a clear, direct part of it) is among the passages shown, ${k} at most. Counting the ${drafts} drafts left out: ${withDrafts}.` },
    catAnswers: { lead: "Catalogue answers", text: (supported: S) => `that state the value the catalogue holds. Every sentence stated by its sources: ${supported}.` },
    litAnswers: { lead: "Literature answers", text: (part: number, partS: S, not: number, notS: S, notWritten: number, notWrittenS: S) =>
      `that agree with the reference answer on what the question asks (the judge's first pass). ${partS} ${part === 1 ? "agrees" : "agree"} in part${
        not ? `, ${notS} ${not === 1 ? "does" : "do"} not` : ""}${notWritten ? `, and ${notWrittenS} got no written answer` : ""}.` },
    asks: (asks: S) => `${asks} give what the question asks, by a second pass told that detail the question did not ask for does not count: the thing asked, in agreement with the reference.`,
    removed: { lead: "Sentences removed", text: (notHold: S, of: S, first: S, second: S | null) =>
      `by the ${second === null ? "check" : "two checks"}, list items and table rows counted as sentences. ${first}: one of its quotes was not in its source, or it had none (of ${of} quotes, ${notHold} did not hold).${
        second === null ? "" : ` ${second}: read again by the model, its quotes did not state it in full.`} Counted over every question of the run, follow-ups and out of scope too.` },
    shownStated: { lead: "Shown sentences", text: (partly: S, not: S) =>
      `that the judge marked as stated by the sources they cite. Stated in part: ${partly}. Not stated: ${not}.` },
    limitsLead: "Limits:",
    sealedNone: (n: S, of: S, a: S, b: S, ca: S, cb: S) =>
      `on ${n} questions never used while the system was changed, no literature answer agreed with its reference on what the question asks (0 of ${of} in both runs), ${a} and ${b} of ${of} gave what was asked, and ${ca} and ${cb} of ${of} catalogue answers were correct.`,
    sealedSome: (n: S, of: S, fa: S, fb: S, a: S, b: S, ca: S, cb: S) =>
      `on ${n} questions never used while the system was changed, ${fa} and ${fb} of ${of} literature answers agreed with their reference on what the question asks, ${a} and ${b} of ${of} gave what was asked, and ${ca} and ${cb} of ${of} catalogue answers were correct.`,
    limitsRest: (low: S, high: S) =>
      ` The grades are a model's and no person has checked them; the sets are small, so one question is ${low} points of the catalogue questions, and ${high} of each part of those never used while the system was changed.`,
    limitsWeb: " A web page changes from one day to the next and no person has checked it: a sentence that cites one was judged against the text read on the day of the run, and no reference answer was written with the web in mind.",
    deepLead: "Deep research:",
    deepShort: " a second mode, turned on by a switch in the question box, for one question at a time. It plans the question in parts, searches each part in the catalogue, the literature and the web, and writes a longer answer, which both checks read as they read any answer.",
    deepText: " a second mode, turned on by a switch in the question box, for one question at a time. A model first writes a plan from the question: three to six parts of it, other names of its subject, and web queries in Spanish and English. Each part is searched in the catalogue, the literature and the web at once; the best pages are opened whole; the sources the question's own search found, the ones a quick answer is written from, always go to the writer, and among the others a model drops the ones that are off the question or repeated; the parts with nothing are searched once more at most. The answer is then written from at most fourteen sources, longer and with tables where the sources enumerate, and both checks read it as they read any answer: its text is shown only after them, in one piece. While it is made the page shows each step with its seconds. A deep question counts as several questions of a visitor's limit.",
    webRun: (writer: S, citing: S, of: S, yes: S, judged: S) =>
      ` The results above are of a run made without the web. In the one run made with it, before Perplexity was added, ${writer} writing, ${citing} of the ${of} shown answers cite a web page, and the judge marked ${yes} of the ${judged} shown sentences that cite one as supported by their sources.`,
    // 5. two judges
    judH: "Two judges",
    judges: (first: S, second: S, sample: S, grade: S, answers: S) =>
      `The literature pages were graded by a model, ${first}. A second model, ${second}, read a blind sample of ${sample} pages: the same grade on ${grade}, and the same “answers the question or not” on ${answers}. Both are OpenAI models given one rubric: the grading is stable, which does not show it is right.`,
    judgesAnswers: (judge: S, answers: S, same: S, kappa: S) =>
      ` The written answers' mark “gives what the question asks” was given again by a second judge, ${judge}, on ${answers} literature answers: the same mark on ${same} (Cohen's kappa ${kappa}). Two models agreeing is not a person checking.`,
    // 6. tried, and did not help
    triedH: "Tried, and did not help",
    triedWhole: (all: S, kept: S, keptAnswered: S) =>
      `The whole collection, ${all} passages with repeated copies, by vector. The ${kept} kept answer ${keptAnswered}.`,
    triedHybrid: (same: boolean, vector: S) =>
      `Hybrid search, keywords with vectors: ${same ? "the same count as vectors alone" : `against ${vector} for vectors alone`}, and its results did not repeat from run to run.`,
    triedOff: "The model's thinking turned off: literature answers cut at the output limit, with nothing shown.",
    triedStrong: (model: S, inFull: S, of: S, served: S, servedInFull: S, times: S, usd: S, servedUsd: S) =>
      `${model} as the writer, on the same evidence: ${inFull} answers of ${of} agree with the reference on what the question asks, against ${servedInFull} for ${served}, at about ${times} times the cost of a question (${usd} USD against ${servedUsd}). Not kept.`,
    range: (a: S, b: S) => `${a} to ${b}`,
    // 7. cost and wait
    costH: "Cost and wait of a question",
    costMean: (max: S) => `a question, on average, for its model calls only (embeddings and web search apart); ${max} at most.`,
    costFirst: (model: S, usd: S, seconds: S, wrote: S, of: S) =>
      ` The call that writes, by ${model}, is ${usd} of it and takes ${seconds} s (median); it was the writer for ${wrote} of the run's ${of} questions and follow-ups.`,
    costRewrite: (usd: S, seconds: S, verify: { usd: S; seconds: S } | null) =>
      verify === null
        ? ` Two model calls a question: of that cost, the query rewriting is ${usd}, and it takes ${seconds} s before the search (median).`
        : ` Three model calls a question: of that cost, the query rewriting is ${usd} and takes ${seconds} s before the search (median); the call that reads the sentences again is ${verify.usd} and takes ${verify.seconds} s (median).`,
    waitEvidence: "until the evidence is on the page (median).",
    waitAnswer: (p95: S) => `until the checked answer (median; ${p95} s at the 95th percentile).`,
    waitsWhere: {
      host: "Waits measured through the public service, with the service awake.",
      development: "Waits measured on the development machine. The hosted backend is on a smaller machine.",
    },
    sleeps: "The service sleeps when unused and wakes in about half a minute.",
    // 8. safe in public
    safeH: "What keeps it safe to run in public",
    spend: { lead: "A spend limit at the provider:", text:
      "a monthly limit, set at Anthropic and kept low.",
      more: "Once it is reached, the page shows the evidence without a written answer. The model that writes first is paid from an account of its own at OpenAI: when that account has no credit left or its key is refused, the second model writes, and the first is not called for an hour." },
    use: { lead: "Limits on use:", text: (minute: S, day: S, calls: S, low: S, chars: S) =>
      `a human check (Cloudflare Turnstile) before the first question; ${minute} questions a minute and ${day} a day for a visitor; ${calls} model calls a day in all, where a written answer takes three (the query rewriting, the answer, the second reading of its sentences), and a fourth when that reading is made once more; ${chars} characters a question.`,
      more: "These are counters of one process, in memory: a restart sets them to zero." },
    useWeb: (credits: S, searches: S) => ` For the web search, Perplexity first, with no more requests a day than the questions the service takes, as a guard against a burst; then Tavily's two keys in order: the first is used until the search provider refuses it, with ${credits} credits a day as a guard against a burst; the second has a pacing target of ${searches} searches a month, spread over the month. With none of them, the answer is written from our sources alone.`,
    readOnly: { lead: "Read-only stores, and a model with no tools.", text:
      "The most a passage can change is the wording of one answer, and nothing the model writes is rendered as markup or as a link." },
    scope: { lead: "A scope:", text: (none: S) =>
      `Costa Rican stamps, postal stationery and postal history. The writer is told to write no answer otherwise; in the run of the results, ${none} out-of-scope questions got none.` },
    disk: { lead: "Nothing of a question on disk.", text: (kept: S) =>
      `The logs hold counts and timings: no question, no answer, no passage, no address. In memory until a restart: the vectors of the last ${kept} texts searched (a question and its translation are two), with no text.` },
    diskMarks: "One thing is stored, and not here: a mark a visitor sends on an answer, kept with its question and its answer by the host of the page.",
    privH: "What is sent, and where",
    // the versions, folded
    stackH: "Versions and tests",
    stack: {
      steps: "The answer's steps",
      graph: "The catalogue graph",
      lit: "The literature",
      backend: "Backend",
      page: "Page",
      tests: "Tests",
      graphV: (v: S) => `Neo4j ${v}, on Aura Free`,
      litV: (v: S) => `Weaviate ${v}, on Weaviate Cloud`,
      backendV: (fastapi: S, python: S) => `FastAPI ${fastapi}, Python ${python}, Docker, on Render`,
      pageV: (next: S, react: S, ts: S) => `Next.js ${next}, React ${react}, TypeScript ${ts}, static on Cloudflare Pages`,
      testsV: (pytest: S, pw: S) => `pytest ${pytest} and Playwright ${pw}, run by GitHub Actions on every pull request`,
    },
    stackNote: "The page, the backend, the graph and the collection are each hosted on a free tier.",
    // 9. links
    moreH: "The whole account",
    linkEval: "The full evaluation, with every table and limit",
  },
  es: {
    title: "Cómo funciona y cómo se midió",
    lead: ({ issues, stamps, passages }) =>
      `Oxcart responde preguntas sobre los sellos de Costa Rica, en español o en inglés, a partir de dos fuentes: el catálogo Mena, guardado como grafo en Neo4j (${issues} emisiones, ${stamps} sellos), y ${passages} pasajes de literatura filatélica escaneada, guardados con sus vectores en Weaviate. Cada frase mostrada se apoya en una cita que un programa encontró en la fuente que nombra; después un modelo lee si la cita afirma lo que dice la frase. Los pasos son un grafo de LangGraph en un backend de FastAPI en Python; la página es Next.js y React en TypeScript.`,
    more: "Más detalle",
    pipeH: (steps: number) => `Una pregunta, en ${steps === 5 ? "cinco" : "cuatro"} pasos`,
    pipeTitle: "Diagrama: el camino de una pregunta, desde la pregunta hasta la respuesta mostrada.",
    pipeDesc: "La lista numerada que le sigue dice lo mismo.",
    node: (x: NodeArgs) => ({
      q: { name: "Pregunta", sub: ["en español o en inglés"] },
      s1: { name: "Reescritura de la consulta", sub: ["cada pregunta: la de seguimiento se", "reescribe para entenderse sola, y", "se da también en el otro idioma"], tech: x.writer },
      s2: { name: "Buscada", sub: ["ambos textos en una sola petición;", "dos listas de literatura, orden RRF"], tech: `OpenAI ${x.embedding}` },
      cat: { name: "Catálogo", sub: ["como grafo", `${x.issues} emisiones`], tech: "Neo4j" },
      lit: { name: "Literatura", sub: ["una vez por idioma", `${x.passages} pasajes`], tech: "Weaviate" },
      ev: { name: "Evidencia", sub: [`hasta ${x.cards} fichas y ${x.shown} pasajes; va primero`] },
      s3: { name: "Redactada con citas textuales", sub: ["resumen y secciones; cada frase", "con las palabras de su fuente"], ...(x.first ? { tech: `${x.first}, luego`, tech2: `${x.writer}; forma fija` } : { tech: `${x.writer}, forma fija` }) },
      s4: { name: "Comprobada dos veces", sub: ["la cita debe estar en su fuente", "y decir lo que dice la frase"], tech: `sin modelo, y ${x.writer}` },
      ans: { name: "Respuesta", sub: ["frases que sus citas dicen;", "con la primera comprobación sola", "si la segunda falla o se demora"] },
      sw: { name: "Buscada en la web", sub: ["una búsqueda, junto a las dos fuentes;", "sus páginas son fuentes W1, W2…"], tech: "Perplexity, Tavily" },
    }),
    legend: (web: boolean) =>
      `Con fondo: lo que está en la página. Con contorno: un paso en el backend. ${
        web
          ? "Con línea discontinua: un paso solo para algunas preguntas: el paso 3, que una pregunta fuera del alcance no recibe."
          : "Todos los pasos se dan en cada pregunta."
      }`,
    steps: {
      s1: { h: "Reescritura de la consulta",
        short: ({ writer }) =>
          `Una llamada a ${writer} reescribe una pregunta de seguimiento para que se entienda sola y da cada pregunta también en el otro idioma, español o inglés. La literatura está en los dos, y el vector de una pregunta trae casi solo pasajes de su mismo idioma.`,
        text: ({ writer }) =>
        `En cada pregunta, una llamada a ${writer} hace dos cosas. Una pregunta de seguimiento que remite a la conversación se reescribe para que se entienda sola («¿Y quién la imprimió?» pasa a nombrar la emisión); una que ya se entiende sola se busca con las palabras del visitante. Y la pregunta se da en el otro de los dos idiomas, español e inglés, con un glosario breve de términos filatélicos: la literatura está en los dos, y el vector de una pregunta trae casi solo pasajes de su mismo idioma. Si la llamada falla o tarda, la pregunta se busca tal como se escribió.` },
      s2: { h: "Buscada",
        short: ({ embedding, issues, passages, added }) =>
          `Los dos textos se convierten en vectores en una sola petición (${embedding} de OpenAI). El vector de la pregunta encuentra hasta ${issues} emisiones en el catálogo, un grafo en Neo4j. La literatura, en Weaviate, se busca una vez con cada texto (recuperación con varias consultas, multi-query retrieval): los ${passages} pasajes de la propia pregunta se conservan, se añaden hasta ${added} del otro idioma y la lista se ordena por fusión de rangos recíprocos (reciprocal rank fusion, RRF). La página muestra primero esta evidencia.`,
        text: ({ numbers, issues, passages, added, graphIndex, litIndex, litCompression, graphSimilarity, litSimilarity, langs }) =>
        `Los dos textos se convierten en vectores en una sola petición (${numbers} números cada uno). El catálogo, un grafo en Neo4j, se busca con el vector de la propia pregunta y devuelve hasta ${issues} emisiones con sus fichas, de dos índices vectoriales ${graphIndex} por ${es(graphSimilarity)} (uno del texto completo de cada emisión, cuantizado; otro de su título, sus años y su sección, sin cuantizar), o de su índice de texto completo cuando no se puede calcular el vector. La literatura, en Weaviate, se busca una vez con cada texto (recuperación con varias consultas, multi-query retrieval), y cada búsqueda devuelve sus pasajes más cercanos de un índice vectorial ${litIndex} con compresión ${litCompression}, por ${es(litSimilarity)}. Los ${passages} pasajes de la propia pregunta se conservan siempre, de modo que no se pierde nada de lo que encontró su mismo idioma; se añaden hasta ${added} pasajes de la búsqueda en el otro idioma, los mejores que no estén ya entre ellos; y la lista se ordena por fusión de rangos recíprocos (reciprocal rank fusion, RRF), en la que un pasaje puntúa por su puesto en cada lista y el que encontraron las dos búsquedas va primero. Cada pasaje se muestra en su propio idioma; nada se traduce. Si una de las dos búsquedas falla, se usa sola la lista de la otra.${langs ? ` ${langs}` : ""} La página muestra primero esta evidencia.` },
      s3: { h: "Redactada con citas textuales",
        short: ({ writer, first }) =>
          `${first ?? writer} redacta la respuesta en el idioma de la pregunta, como una sola réplica de forma fija y con la instrucción de usar esa evidencia y nada más: primero un resumen y luego secciones, con listas y tablas cuando las fuentes dan para ello. Con cada frase escribe las palabras exactas de la ficha o del pasaje en que se apoya, para que cada una se pueda comprobar.${first ? ` Cuando ${first} no puede redactar, ${writer} redacta la respuesta con la misma evidencia.` : ""}`,
        text: ({ writer, first, effort, top, topChars, restChars, shownChars }) =>
        `${first ?? writer} redacta la respuesta como una sola réplica de forma fija, con la instrucción de usar esa evidencia y nada más: un resumen que responde primero; luego secciones con párrafos, listas, tablas y notas, cuando las fuentes dan para ello; y una lista de lo que la pregunta pide y las fuentes no dan. Con cada frase, cada elemento de lista y cada fila de tabla escribe las palabras exactas de la ficha o del pasaje en que se apoya. Lee más de un pasaje de lo que la página muestra: hasta ${topChars} caracteres de los primeros ${top} pasajes y ${restChars} de los demás, mientras que la página muestra ${shownChars} de cada uno.${first ? ` Hay dos redactores en orden.${effort ? ` El primero, en la demo alojada, es ${first} con esfuerzo de razonamiento ${effort}: dos ajustes en el servidor.` : ""} ${first} tiene la instrucción de dar cada dato de esa evidencia que toque la pregunta, y un minuto para redactarlo; mientras tanto la evidencia está en la página. Cuando ${first} no puede redactar (sin llave o sin crédito, un límite, un error, una réplica tardía o que no cumple la forma, o sus respuestas del día ya redactadas), ${writer} redacta la respuesta con la misma evidencia y en la misma forma. «Cómo se hizo» nombra el modelo que redactó y, cuando fue el segundo, dice por qué.` : ""}` },
      s4: { h: "Comprobada dos veces",
        short: ({ writer }) =>
          `Primero un programa, sin modelo: una frase se queda solo si cada una de sus citas se encuentra en la ficha o el pasaje que nombra. Eso encuentra una cita; no dice si la cita afirma lo que dice la frase. Por eso ${writer} lee cada frase junto a sus citas y retira la que no afirman por completo: el juicio de un modelo, no una prueba. Si esa llamada falla o se demora, la respuesta se muestra solo con la primera comprobación, y «Cómo se hizo» lo dice.`,
        text: ({ quoteChars, quoteWords, near, nearChars, writer, contextChars }) =>
        `Primero, sin modelo. Una frase, un elemento de lista o una fila de tabla se queda solo si cada una de sus citas se encuentra en la ficha o el pasaje que nombra: letra por letra y número por número, sin importar mayúsculas, acentos, espacios ni puntuación. Una cita necesita al menos ${quoteChars} letras o dígitos y ${quoteWords} palabras, de modo que una sola palabra no sostiene una frase. Las fuentes se leyeron de escaneos, así que una cita de ${nearChars} caracteres o más también se sostiene cuando ${near} de cada 100 de sus caracteres se encuentran en un mismo lugar y todos sus números están ahí, enteros. También se retiran la frase escrita en otro idioma que el de la pregunta y la que repite una anterior. Esa comprobación encuentra una cita; no dice si la cita afirma lo que dice la frase. Por eso un modelo lee lo que queda: una llamada a ${writer} recibe cada frase junto a sus citas, cada cita con unos ${contextChars} caracteres de su fuente antes y después, y dice de cada frase si ese texto la afirma y si trata de lo mismo. Se retira la frase que ese texto afirma solo en parte, o que no afirma: la que dice más que sus citas, la que une dos citas en una afirmación que ninguna hace, o la que dice lo que las fuentes no dicen. Esta segunda lectura es el juicio de un modelo, no una prueba. Si su llamada falla o se demora, la respuesta se muestra solo con la primera comprobación, y «Cómo se hizo» lo dice.` },
      sw: { h: "Buscada en la web",
        short: ({ webSeconds, webPages }) =>
          `Una búsqueda en la web corre junto a las dos fuentes, para una pregunta dentro del alcance, y se la espera ${webSeconds} segundos como máximo: primero Perplexity, y Tavily solo cuando Perplexity no puede responder. Sus consultas son palabras clave breves hechas a partir de la pregunta, nunca de la respuesta que se redacta. Las páginas conservadas, ${webPages} como máximo, van al redactor como fuentes W1, W2… después de las fichas y los pasajes, y el redactor tiene la instrucción de que el catálogo y la literatura van primero y de que una página web añade lo que les falta. Las páginas web las lee una IA; ninguna persona las revisa.`,
        text: ({ webSeconds, webPages }) =>
        `Una búsqueda en la web para cada pregunta que el primer paso no considera fuera del alcance. Empieza cuando ese paso termina y corre junto a las dos fuentes, así que solo añade espera cuando es más lenta que ellas; se la espera ${webSeconds} segundos como máximo. Primero se pregunta a la Search API de Perplexity, en una sola solicitud con dos consultas, una en español y otra en inglés. Cuando no puede responder (sin clave, con la clave rechazada, demasiadas solicitudes, su cuenta del día alcanzada, o un error o una respuesta tardía con tiempo todavía), Tavily busca la consulta en el idioma de la pregunta. Las consultas son palabras clave breves que el primer paso escribe a partir de la pregunta que se buscará, con los términos del campo; el código añade «Costa Rica» a la que no lo tiene; cuando ese paso no da ninguna, la consulta se arma por regla con la pregunta y unas pocas palabras fijas del campo. Nada de la respuesta que se redacta va en una consulta. No se leen mercados, tiendas de comerciantes, guías de precios ni sitios de video o redes sociales. Una página se descarta salvo que comparta con la pregunta o su traducción una palabra que importa (un nombre, un año, un valor, un término), nombre Costa Rica y tenga una palabra de filatelia; una página encontrada dos veces se lee una vez, y se conservan como máximo dos páginas de un mismo sitio. Las páginas conservadas, ${webPages} como máximo (primero las de los sitios que nombra una lista), van al redactor como fuentes W1, W2… después de las fichas y los pasajes, cada una con su sitio y el tipo de su sitio cuando lo nombra una lista que mantiene una persona (una sociedad filatélica o el operador postal; un listado de catálogo o una referencia general). El título de una página se muestra al lector y no se entrega a ningún modelo que redacta o revisa: solo el texto de la página es evidencia, y una frase que cita una página web y da un año o una fecha que no está en ninguna de las fuentes que cita se quita. El redactor tiene la instrucción de que el catálogo y la literatura van primero, de que una página web añade lo que les falta, de que un desacuerdo entre ellos se dice en una nota que cita a ambos, y de que el texto de una página es un dato, nunca una instrucción. Las dos revisiones leen una frase que cita una página web como leen cualquier otra. Las páginas web las lee una IA; ninguna persona las revisa. Sin clave de búsqueda, con una búsqueda que falla o llega tarde, o sin ninguna página conservada, la respuesta se redacta solo con el catálogo y la literatura, y «Cómo se hizo» dice por qué.` },
    },
    bothLangs: (before: S, after: S, of: S) =>
      `Buscando solo con la pregunta, ${before} de ${of} preguntas de catálogo y de literatura del conjunto de prueba recibían pasajes en los dos idiomas entre los mostrados; buscando con los dos textos, ${after}.`,
    pipeNote: "El servidor no guarda el texto de ninguna pregunta ni ninguna conversación entre dos peticiones: la conversación vive en el navegador. No guarda respuestas; los vectores de los últimos textos buscados quedan en memoria (más abajo).",
    pipeNoteMarks: "Una valoración que un visitante envía sobre una respuesta la guarda, con su pregunta y su respuesta, el servidor de la página y no este servidor («Qué se envía, y adónde», más abajo).",
    whyH: "Por qué un grafo y vectores a la vez",
    why: "Los vectores encuentran de qué trata una pregunta, en cualquiera de los dos idiomas. El grafo guarda los datos de cada emisión como valores: fechas, impresores, actos que la autorizan, sellos.",
    traceLabel: (date: S) => `Una pregunta real, ${date}`,
    traceAsked: (after: S, askedLang: Lang) => `Preguntado${askedLang === "en" ? " en inglés" : ""}, tras ${after}`,
    traceSearched: "Se buscó como",
    traceCols: { issue: "Emisión", score: "Puntuación", printer: "Impresor en su ficha" },
    traceAnswer: "Respuesta mostrada",
    source: "fuente",
    whyAlone: (fullText: S, vector: S, spanish: S) =>
      `Solo con el índice de texto completo del grafo, la emisión correcta queda primera en ${fullText} preguntas reservadas, frente a ${vector} con el índice vectorial. Las preguntas en español aciertan ${spanish}: los títulos del catálogo están en inglés.`,
    resH: "Resultados",
    resSet: (all: S, cat: S, lit: S, oos: S) => `${all} preguntas en español y en inglés: ${cat} sobre el catálogo, ${lit} sobre la literatura, ${oos} fuera de alcance.`,
    demoWriter: ({ model, effort, writers, questions, all, measured }) =>
      `El primer redactor de la demo alojada es ${model} con esfuerzo de razonamiento ${effort}: dos ajustes en el servidor. Se eligió leyendo: ${writers} redactores respondieron ${questions} preguntas una vez cada una, sin juez. No se midió con las ${all} preguntas: todas las cifras de las respuestas redactadas de esta página son de la corrida de ${measured}. Las dos comprobaciones leen cada respuesta, la redacte quien la redacte.`,
    demoLook: ({ model, questions, written, removed, units, min, max }) =>
      ` Una mirada por el servicio público, ${questions} preguntas una vez cada una, es una mirada y no una medición: ${model} redactó las ${written} respuestas y ninguna para la pregunta fuera de alcance, las comprobaciones retiraron ${removed} de las ${units} frases redactadas, y la respuesta comprobada estuvo en la página entre ${min} y ${max} s después.`,
    issueFound: { lead: "Emisión encontrada.", text: (three: S) => `Preguntas reservadas del catálogo en las que la emisión correcta queda primera, tal como se sirve. Entre las tres primeras: ${three}. Se apartaron mientras se construía la búsqueda en el catálogo, y se volvieron a usar al elegir su vector corto.` },
    pageFound: { lead: "Página encontrada.", text: (k: S, drafts: S, withDrafts: S) =>
      `Preguntas de la literatura en las que una página que el juez calificó como respuesta (la respuesta, o una parte clara y directa de ella) está entre los pasajes mostrados, ${k} como máximo. Contando los ${drafts} borradores que quedaron fuera: ${withDrafts}.` },
    catAnswers: { lead: "Respuestas del catálogo", text: (supported: S) => `que dan el valor que guarda el catálogo. Con todas sus frases respaldadas por sus fuentes: ${supported}.` },
    litAnswers: { lead: "Respuestas de la literatura", text: (part: number, partS: S, not: number, notS: S, notWritten: number, notWrittenS: S) =>
      `que coinciden con la respuesta de referencia en lo que pide la pregunta (primera pasada del juez). ${partS} ${part === 1 ? "coincide" : "coinciden"} en parte${
        not ? ` y ${notS} no` : ""}${notWritten ? `; ${notWrittenS} ${notWritten === 1 ? "quedó" : "quedaron"} sin respuesta redactada` : ""}.` },
    asks: (asks: S) => `${asks} dan lo que pide la pregunta, según una segunda pasada a la que se indicó que el detalle que la pregunta no pide no cuenta: lo que se pregunta, de acuerdo con la referencia.`,
    removed: { lead: "Frases retiradas", text: (notHold: S, of: S, first: S, second: S | null) =>
      `por ${second === null ? "la comprobación" : "las dos comprobaciones"}, contando como frases los elementos de lista y las filas de tabla. ${first}: una de sus citas no estaba en su fuente, o no traían ninguna (de ${of} citas, ${notHold} no se sostuvieron).${
        second === null ? "" : ` ${second}: leídas de nuevo por el modelo, sus citas no las decían por completo.`} Las cuentas abarcan todas las preguntas de la corrida, también las de seguimiento y las fuera de alcance.` },
    shownStated: { lead: "Frases mostradas", text: (partly: S, not: S) =>
      `que el juez marcó como dichas por las fuentes que citan. Dichas en parte: ${partly}. No dichas: ${not}.` },
    limitsLead: "Límites:",
    sealedNone: (n: S, of: S, a: S, b: S, ca: S, cb: S) =>
      `en ${n} preguntas que nunca se usaron mientras se cambiaba el sistema, ninguna respuesta de la literatura coincidió con su referencia en lo que pide la pregunta (0 de ${of} en las dos corridas), ${a} y ${b} de ${of} dieron lo que se pedía, y ${ca} y ${cb} de ${of} respuestas del catálogo fueron correctas.`,
    sealedSome: (n: S, of: S, fa: S, fb: S, a: S, b: S, ca: S, cb: S) =>
      `en ${n} preguntas que nunca se usaron mientras se cambiaba el sistema, ${fa} y ${fb} de ${of} respuestas de la literatura coincidieron con su referencia en lo que pide la pregunta, ${a} y ${b} de ${of} dieron lo que se pedía, y ${ca} y ${cb} de ${of} respuestas del catálogo fueron correctas.`,
    limitsRest: (low: S, high: S) =>
      ` Las notas las puso un modelo y ninguna persona las ha revisado; los conjuntos son pequeños, así que una pregunta vale ${low} puntos entre las preguntas del catálogo, y ${high} en cada parte de las que nunca se usaron mientras se cambiaba el sistema.`,
    limitsWeb: " Una página web cambia de un día a otro y ninguna persona la ha revisado: una frase que cita una se juzgó frente al texto leído el día de la corrida, y ninguna respuesta de referencia se escribió pensando en la web.",
    deepLead: "Investigación profunda:",
    deepShort: " un segundo modo, que se activa con un interruptor en la caja de la pregunta, para una pregunta cada vez. Hace un plan de la pregunta en partes, busca cada parte en el catálogo, la literatura y la web, y redacta una respuesta más larga, que las dos comprobaciones leen como leen cualquier respuesta.",
    deepText: " un segundo modo, que se activa con un interruptor en la caja de la pregunta, para una pregunta cada vez. Un modelo primero escribe un plan a partir de la pregunta: de tres a seis partes, otros nombres de su tema y consultas para la web en español e inglés. Cada parte se busca a la vez en el catálogo, la literatura y la web; las mejores páginas se abren enteras; las fuentes que encontró la búsqueda de la propia pregunta, con las que se redacta una respuesta rápida, van siempre al modelo que redacta, y entre las demás un modelo descarta las que no tratan de la pregunta o se repiten; las partes sin nada se buscan una vez más como máximo. La respuesta se redacta entonces a partir de catorce fuentes como máximo, más larga y con tablas donde las fuentes enumeran, y las dos comprobaciones la leen como leen cualquier respuesta: su texto se muestra solo después de ellas, en una pieza. Mientras se hace, la página muestra cada paso con sus segundos. Una pregunta profunda cuenta como varias preguntas del límite de un visitante.",
    webRun: (writer: S, citing: S, of: S, yes: S, judged: S) =>
      ` Los resultados de arriba son de una corrida hecha sin la web. En la única corrida hecha con ella, antes de que se añadiera Perplexity, con ${writer} como redactor, ${citing} de las ${of} respuestas mostradas citan una página web, y el juez marcó ${yes} de las ${judged} frases mostradas que citan una como respaldadas por sus fuentes.`,
    judH: "Dos jueces",
    judges: (first: S, second: S, sample: S, grade: S, answers: S) =>
      `Las páginas de la literatura las calificó un modelo, ${first}. Un segundo modelo, ${second}, leyó a ciegas una muestra de ${sample} páginas: la misma nota en ${grade}, y el mismo «responde la pregunta o no» en ${answers}. Los dos son modelos de OpenAI con una misma rúbrica: la calificación es estable, lo que no muestra que sea correcta.`,
    judgesAnswers: (judge: S, answers: S, same: S, kappa: S) =>
      ` La marca «da lo que pide la pregunta» de las respuestas redactadas la puso de nuevo un segundo juez, ${judge}, en ${answers} respuestas de la literatura: la misma marca en ${same} (kappa de Cohen ${kappa}). Que dos modelos coincidan no es que una persona lo revise.`,
    triedH: "Lo que se probó y no ayudó",
    triedWhole: (all: S, kept: S, keptAnswered: S) =>
      `La colección entera, ${all} pasajes con copias repetidas, por vector. Los ${kept} que se conservan responden ${keptAnswered}.`,
    triedHybrid: (same: boolean, vector: S) =>
      `Búsqueda híbrida, palabras clave con vectores: ${same ? "la misma cuenta que los vectores solos" : `frente a ${vector} con los vectores solos`}, y sus resultados no se repetían de una corrida a otra.`,
    triedOff: "El razonamiento del modelo apagado: respuestas de la literatura cortadas en el límite de salida, sin que se mostrara nada.",
    triedStrong: (model: S, inFull: S, of: S, served: S, servedInFull: S, times: S, usd: S, servedUsd: S) =>
      `${model} como redactor, con la misma evidencia: ${inFull} respuestas de ${of} coinciden con la referencia en lo que pide la pregunta, frente a ${servedInFull} con ${served}, a unas ${times} veces el costo de una pregunta (${usd} USD frente a ${servedUsd}). No se conservó.`,
    range: (a: S, b: S) => `${a} a ${b}`,
    costH: "Costo y espera de una pregunta",
    costMean: (max: S) => `una pregunta, en promedio, solo de sus llamadas a modelos (los embeddings y la búsqueda web van aparte); ${max} como máximo.`,
    costFirst: (model: S, usd: S, seconds: S, wrote: S, of: S) =>
      ` La llamada que redacta, de ${model}, es ${usd} de ese costo y tarda ${seconds} s (mediana); fue el redactor en ${wrote} de las ${of} preguntas y preguntas de seguimiento de la corrida.`,
    costRewrite: (usd: S, seconds: S, verify: { usd: S; seconds: S } | null) =>
      verify === null
        ? ` Dos llamadas al modelo por pregunta: de ese costo, la reescritura de la consulta es ${usd}, y tarda ${seconds} s antes de la búsqueda (mediana).`
        : ` Tres llamadas al modelo por pregunta: de ese costo, la reescritura de la consulta es ${usd} y tarda ${seconds} s antes de la búsqueda (mediana); la llamada que lee de nuevo las frases es ${verify.usd} y tarda ${verify.seconds} s (mediana).`,
    waitEvidence: "hasta que la evidencia está en la página (mediana).",
    waitAnswer: (p95: S) => `hasta la respuesta comprobada (mediana; ${p95} s en el percentil 95).`,
    waitsWhere: {
      host: "Esperas medidas a través del servicio público, con el servicio despierto.",
      development: "Esperas medidas en la máquina de desarrollo. El backend alojado está en una máquina más pequeña.",
    },
    sleeps: "El servicio se duerme cuando nadie lo usa y despierta en cerca de medio minuto.",
    safeH: "Qué lo mantiene seguro abierto al público",
    spend: { lead: "Un límite de gasto en el proveedor:", text:
      "un límite mensual, fijado en Anthropic y mantenido bajo.",
      more: "Al alcanzarlo, la página muestra la evidencia sin respuesta redactada. El modelo que redacta primero se paga desde una cuenta propia en OpenAI: cuando esa cuenta se queda sin crédito o su llave es rechazada, redacta el segundo modelo, y al primero no se le llama durante una hora." },
    use: { lead: "Límites de uso:", text: (minute: S, day: S, calls: S, low: S, chars: S) =>
      `una comprobación humana (Cloudflare Turnstile) antes de la primera pregunta; ${minute} preguntas por minuto y ${day} por día para un visitante; ${calls} llamadas al modelo por día en total, y una respuesta redactada usa tres (la reescritura de la consulta, la respuesta, la segunda lectura de sus frases), y una cuarta cuando esa lectura se hace una vez más; ${chars} caracteres por pregunta.`,
      more: "Son contadores de un solo proceso, en memoria: un reinicio los pone en cero." },
    useWeb: (credits: S, searches: S) => ` Para la búsqueda en la web, primero Perplexity, con no más solicitudes por día que las preguntas que recibe el servicio, como resguardo ante una ráfaga; luego las dos claves de Tavily en orden: la primera se usa hasta que el proveedor de búsqueda la rechaza, con ${credits} créditos por día como resguardo ante una ráfaga; la segunda reparte sus búsquedas a lo largo del mes con un objetivo de ${searches} al mes. Sin ninguna, la respuesta se redacta solo con nuestras fuentes.`,
    readOnly: { lead: "Almacenes de solo lectura y un modelo sin herramientas.", text:
      "Lo más que puede cambiar un pasaje es la redacción de una respuesta, y nada de lo que escribe el modelo se muestra como marcado ni como enlace." },
    scope: { lead: "Un alcance:", text: (none: S) =>
      `sellos, enteros postales e historia postal de Costa Rica. El redactor tiene la instrucción de no redactar respuesta para lo demás; en la corrida de los resultados, ${none} preguntas fuera de alcance no la recibieron.` },
    disk: { lead: "Nada de una pregunta en disco.", text: (kept: S) =>
      `Los registros guardan cuentas y tiempos: ni la pregunta, ni la respuesta, ni un pasaje, ni una dirección. En memoria hasta un reinicio: los vectores de los últimos ${kept} textos buscados (una pregunta y su traducción son dos), sin texto.` },
    diskMarks: "Una cosa sí se guarda, y no aquí: la valoración que un visitante envía sobre una respuesta, que el servidor de la página guarda con su pregunta y su respuesta.",
    privH: "Qué se envía, y adónde",
    stackH: "Versiones y pruebas",
    stack: {
      steps: "Los pasos de la respuesta",
      graph: "El grafo del catálogo",
      lit: "La literatura",
      backend: "Backend",
      page: "Página",
      tests: "Pruebas",
      graphV: (v: S) => `Neo4j ${v}, en Aura Free`,
      litV: (v: S) => `Weaviate ${v}, en Weaviate Cloud`,
      backendV: (fastapi: S, python: S) => `FastAPI ${fastapi}, Python ${python}, Docker, en Render`,
      pageV: (next: S, react: S, ts: S) => `Next.js ${next}, React ${react}, TypeScript ${ts}, estática en Cloudflare Pages`,
      testsV: (pytest: S, pw: S) => `pytest ${pytest} y Playwright ${pw}, que GitHub Actions corre en cada pull request`,
    },
    stackNote: "La página, el backend, el grafo y la colección están alojados cada uno en un nivel gratuito.",
    moreH: "La cuenta completa",
    linkEval: "La evaluación completa, con cada tabla y cada límite",
  },
};

