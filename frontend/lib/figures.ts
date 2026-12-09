/*
 * Pictures from the figures host: the figures of the cited pages, the figures of the pages that were found and
 * not cited, the pictures found by description (only when the backend sends some: its FIGURE_SEARCH setting,
 * off by default), and the first screen's plate.
 *
 * The page builds every picture's address itself, from one build setting and an id:
 *
 *   NEXT_PUBLIC_FIGURES_BASE + "/" + <id> + ".png"
 *
 * The setting is used only when it is an https address (or http on this machine, for tests);
 * unset or anything else, no picture is drawn and the page is what it was without them. An id
 * is used only when it is 20 lower-case hex characters, so nothing a response or a stored turn
 * holds, and nothing a model wrote, can become an address. The backend names a figure by its id,
 * its pixel size and its class (backend/app/figures.py); a stored turn keeps those, not an address.
 *
 * The first screen's plate is a list read at run time from the same host (first-screen.json), so
 * the set can be changed there without a build and nothing of it is in the repository.
 */
import { useSyncExternalStore } from "react";
import { markOf } from "./ask";
import type { AnswerLayout, AnswerSentence, AnswerSource, Passage } from "./ask";

export type FigureClass = "A" | "B";
/** A figure as the backend names it: its public id (a digest), its pixel size, its class (A a stamp, B a cover or a postal marking). */
export type Figure = { id: string; width: number; height: number; class: FigureClass };
/**
 * A picture found by description: a figure and the document and page it was cropped from. The backend sends
 * these only with its FIGURE_SEARCH setting on (backend/app/figures.py). No word of a description comes with it.
 */
export type DescribedPicture = Figure & { doc_id: string; page: number | null };
/** One picture of the first screen's plate. */
export type PlateItem = { digest: string; width: number; height: number };

const BASE_RULE = /^(?:https:\/\/[A-Za-z0-9.-]+(?::\d+)?|http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?)(?:\/[A-Za-z0-9._~/-]*)?$/;
const ID_RULE = /^[0-9a-f]{20}$/;
const MAX_SIDE = 10_000;

/** The figures host, when the build names a usable one; "" otherwise (pictures off). */
export function figuresBase(raw: string | undefined): string {
  const base = (raw ?? "").trim();
  return BASE_RULE.test(base) ? base.replace(/\/+$/, "") : "";
}

export const FIGURES_BASE = figuresBase(process.env.NEXT_PUBLIC_FIGURES_BASE);

/** The address of a picture, or null when pictures are off or the id is not one. */
export function figureSrc(id: string): string | null {
  return FIGURES_BASE && ID_RULE.test(id) ? `${FIGURES_BASE}/${id}.png` : null;
}

const side = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_SIDE;

// ---------------------------------------------------------------- a picture whose file did not load
//
// It is taken out: of the conversation, of Evidence and of the counts, and its group with it when none
// is left. A file can be gone because it was removed from the host after a conversation was kept. The
// page knows only once it has asked for the file, so a picture not yet in view is still counted.
const failed = new Set<string>();
const watchers = new Set<() => void>();
let failures = 0;

/** A picture's file did not load: every part of the page that draws or counts it is told. */
export function figureFailed(id: string): void {
  if (failed.has(id)) return;
  failed.add(id);
  failures += 1;
  watchers.forEach((tell) => tell());
}

/** Read in a component that draws or counts pictures, so it is drawn again when one fails. */
export function useFigureFailures(): number {
  return useSyncExternalStore(
    (tell) => {
      watchers.add(tell);
      return () => watchers.delete(tell);
    },
    () => failures,
    () => 0,
  );
}

/** The figures of a passage that can be drawn: well formed, each once, its file not known to be missing. Anything else is left out. */
export function figuresOf(passage: Passage | undefined): Figure[] {
  const list = (passage as { figures?: unknown } | undefined)?.figures;
  if (!FIGURES_BASE || !Array.isArray(list)) return [];
  const out: Figure[] = [];
  for (const f of list as Partial<Figure>[]) {
    if (!f || typeof f.id !== "string" || !ID_RULE.test(f.id) || !side(f.width) || !side(f.height)) continue;
    if (f.class !== "A" && f.class !== "B") continue;
    if (out.some((o) => o.id === f.id) || failed.has(f.id)) continue;
    out.push({ id: f.id, width: f.width, height: f.height, class: f.class });
  }
  return out;
}

/** What a response's passage keeps of its figures: the well-formed ones, whatever the build's setting. */
export function keepFigures(list: unknown): Figure[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const kept = (list as Partial<Figure>[]).filter(
    (f): f is Figure => Boolean(f) && typeof f.id === "string" && ID_RULE.test(f.id) && side(f.width) && side(f.height) && (f.class === "A" || f.class === "B"),
  ).map((f) => ({ id: f.id, width: f.width, height: f.height, class: f.class }));
  return kept.length ? kept : undefined;
}

/**
 * The size a picture is drawn at: its own, or reduced to `cap` px tall. Never enlarged. The width
 * is rounded down, so at the picture's own proportions (which the page sets, see `ratio`) its
 * height never passes the cap.
 */
export function fit(width: number, height: number, cap?: number): { width: number; height: number } {
  if (cap && height > cap) return { width: Math.max(1, Math.floor((width * cap) / height)), height: cap };
  return { width, height };
}

/** The picture's own proportions, set before its file arrives: the box it holds is the box it keeps. */
export const ratio = (f: { width: number; height: number }) => ({ aspectRatio: `${f.width} / ${f.height}` });

/** One cited page that carries figures: the source mark it is cited by, the passage it is, its figures. `marks` are all the marks the page is cited by. */
export type FigureGroup = { n: number; label: string; index: number; doc: string; page: string; figures: Figure[]; marks: number[] };

const pageKey = (p: Passage) => `${p.doc_id ?? "?"}\u0000${p.page ?? "?"}`;

/**
 * The figures of the pages an answer cites, one group per cited page, in the order of the marks.
 * Two cited passages of the same page are one group, under the first mark whose passage carries a
 * figure (the passage Evidence opens on). A figure is drawn once: one that a page of an earlier mark
 * has already is left out of a later page's group. `pages` is how many pages are cited at all (the
 * line "2 of the 3 cited pages carry figures").
 */
export function citedFigures(sources: AnswerSource[], passages: Passage[]): { groups: FigureGroup[]; pages: number; count: number } {
  const marks = new Map<string, number[]>(); // every mark a page is cited by
  const byPage = new Map<string, FigureGroup>();
  const drawn = new Set<string>();
  for (const source of [...sources].sort((a, b) => a.n - b.n)) {
    const p = source.kind === "passage" ? passages[source.index] : undefined;
    if (!p) continue;
    const key = pageKey(p);
    const cited = marks.get(key) ?? [];
    marks.set(key, cited);
    cited.push(source.n);
    const figs = figuresOf(p).filter((f) => !drawn.has(f.id));
    figs.forEach((f) => drawn.add(f.id));
    const group = byPage.get(key);
    if (group) group.figures.push(...figs);
    else if (figs.length) byPage.set(key, { n: source.n, label: markOf(source), index: source.index, doc: (p.doc_id ?? "?").trim(), page: String(p.page ?? "?"), figures: figs, marks: cited });
  }
  const groups = [...byPage.values()].sort((a, b) => a.n - b.n);
  return { groups, pages: marks.size, count: groups.reduce((sum, g) => sum + g.figures.length, 0) };
}

/** Where the groups of an answer stand: after its summary (or its one paragraph), and after each of its sections. */
export type FigurePlaces = { summary: FigureGroup[]; sections: FigureGroup[][] };

/**
 * Each cited page's group, in the answer: after the text of the first section that cites the page. A page
 * that no section cites (it is cited in the summary alone) stands after the summary, and so does every
 * group of an answer that has no sections: one written as one paragraph. Within a place, the order of the marks.
 */
export function placeFigures(groups: FigureGroup[], sentences: AnswerSentence[], layout: AnswerLayout | undefined): FigurePlaces {
  const places: FigurePlaces = { summary: [], sections: (layout?.sections ?? []).map(() => []) };
  if (!layout) return { ...places, summary: groups };
  // the marks each section cites: every sentence of its paragraphs, lists, notes and table rows
  const cited = layout.sections.map((section) => {
    const marks = new Set<number>();
    for (const b of section.blocks) {
      const said = b.type === "table" ? b.rows.map((row) => row.sentence) : b.type === "list" ? b.items : b.sentences;
      for (const i of said) sentences[i]?.cites.forEach((n) => marks.add(n));
    }
    return marks;
  });
  for (const g of groups) {
    const s = cited.findIndex((marks) => g.marks.some((n) => marks.has(n)));
    (s < 0 ? places.summary : places.sections[s]).push(g);
  }
  return places;
}

/** One figure of a page that was found and that the answer does not cite: the passage it is with, and its place among that passage's figures. */
export type RelatedFigure = { index: number; doc: string; page: string; figure: Figure; place: number; of: number };

export const RELATED_MAX = 8; // the most figures the strip of related pictures shows

/**
 * Whether a build setting's value leaves the strip of related pictures on. It is on unless the value is one
 * of 0, false, no, off: unset, it is drawn. No person of the field has looked at the strip, so it can be
 * turned off without a change of code. The figures inside the answer's sections have no setting.
 */
export const relatedOn = (raw: string | undefined) => !["0", "false", "no", "off"].includes((raw ?? "").trim().toLowerCase());
export const RELATED = relatedOn(process.env.NEXT_PUBLIC_RELATED);

/**
 * The figures of the pages that were found and that the answer does not cite, in the order the passages
 * were found, each figure once and never one a cited page has. `shown` holds the first eight; `count` says
 * how many there are. A page is cited when any passage of it is: its other passages' figures are not here.
 */
export function relatedFigures(sources: AnswerSource[], passages: Passage[]): { shown: RelatedFigure[]; count: number } {
  const citedPages = new Set<string>();
  const seen = new Set<string>();
  for (const source of sources) {
    const p = source.kind === "passage" ? passages[source.index] : undefined;
    if (!p) continue;
    citedPages.add(pageKey(p));
    figuresOf(p).forEach((f) => seen.add(f.id));
  }
  const all: RelatedFigure[] = [];
  passages.forEach((p, index) => {
    if (citedPages.has(pageKey(p))) return;
    const figs = figuresOf(p);
    figs.forEach((figure, k) => {
      if (seen.has(figure.id)) return;
      seen.add(figure.id);
      all.push({ index, doc: (p.doc_id ?? "?").trim(), page: String(p.page ?? "?"), figure, place: k + 1, of: figs.length });
    });
  });
  return { shown: all.slice(0, RELATED_MAX), count: all.length };
}

// ---------------------------------------------------------------- pictures found by description

export const DESCRIBED_MAX = 8; // the most pictures the strip of pictures found by description shows
/** A picture found by description is never drawn taller than this, and never wider than its column or its own pixels. */
export const DESCRIBED_CAP = 320;

/*
 * The strip's columns. The page places each picture itself: which column it stands in is counted from the
 * width and the height the response gives. Until version 1.8.1 the list was CSS columns, and where a picture
 * stood was the browser's balancing of them: on the public page the eight pictures of one answer were seen,
 * at times, in the first two of four columns, with the other two empty.
 */
export const DESCRIBED_COLUMNS = 4;    // the most columns, on a wide screen
export const DESCRIBED_COLUMN = 160;   // on a screen that is not a phone's, a column is at least this wide
export const DESCRIBED_GAP = 14;       // between two columns
export const DESCRIBED_PHONE = 600;    // a screen narrower than this is a phone's: two columns
const DESCRIBED_FRAME = 8;             // the dashed frame around a picture: 3 px of room and 1 px of line on each side
const DESCRIBED_UNDER = 47;            // what the page counts under each picture: its frame, one line of caption, the space below

/**
 * How many columns the strip has in a room `room` px wide, and how wide each is: two on a phone's screen;
 * on a wider one as many columns of 160 px as there is room for, four at most and one at least.
 */
export function describedColumns(room: number, phone: boolean): { count: number; width: number } {
  const fits = Math.floor((room + DESCRIBED_GAP) / (DESCRIBED_COLUMN + DESCRIBED_GAP));
  const count = phone ? 2 : Math.min(DESCRIBED_COLUMNS, Math.max(1, fits));
  return { count, width: Math.max(1, (room - DESCRIBED_GAP * (count - 1)) / count) };
}

/** How tall a picture is drawn in a column `column` px wide: never wider than the column's room, taller than DESCRIBED_CAP or larger than its own pixels. */
export function describedHeight(f: { width: number; height: number }, column: number): number {
  const wide = Math.min(fit(f.width, f.height, DESCRIBED_CAP).width, Math.max(1, column - DESCRIBED_FRAME));
  return (wide * f.height) / f.width;
}

/**
 * The column each picture stands in, in the order found: each goes to the column that is the shortest so far,
 * the leftmost of them when several are. So the most similar picture is at the top of the first column, the
 * second at the top of the next, and so across; a later one goes under the shortest. With as many pictures as
 * columns or more, no column is empty.
 *
 * A column's height is counted from what the response gives: each picture's height as drawn at this width of
 * column, and the same room under each for its frame and its caption. A caption that takes more than one line
 * is not counted, so the same answer at the same width is placed the same way whatever the fonts do.
 */
export function describedPlaces(list: { width: number; height: number }[], count: number, column: number): number[] {
  const tall = Array.from({ length: Math.max(1, Math.floor(count)) }, () => 0);
  return list.map((f) => {
    let shortest = 0;
    for (let c = 1; c < tall.length; c++) if (tall[c] < tall[shortest]) shortest = c;
    tall[shortest] += describedHeight(f, column) + DESCRIBED_UNDER;
    return shortest;
  });
}

/**
 * Where each picture's box stands in its column, in whole px from the top of the list: under the boxes that
 * column has already. `heights` are the boxes as they are laid out (a picture's room, kept from the size the
 * response gives, and its caption's lines): never a measure of a file that has arrived.
 */
export function describedCells(columns: number[], heights: number[]): { column: number; top: number; span: number }[] {
  const tall: number[] = [];
  return columns.map((column, i) => {
    const span = Math.max(1, Math.ceil(heights[i] ?? 0));
    const top = tall[column] ?? 0;
    tall[column] = top + span;
    return { column, top, span };
  });
}

/**
 * Whether a build setting's value makes the strip of pictures found by description closed until the visitor
 * opens it. It is closed only when the value is one of 1, true, yes, on: unset, the strip is open when an
 * answer is drawn, and its pictures are then asked of the figures host without a click. That it is open is
 * the maintainers' choice and rests on no measure, so a build can close it without a change of code.
 */
export const describedClosed = (raw: string | undefined) => ["1", "true", "yes", "on"].includes((raw ?? "").trim().toLowerCase());
export const DESCRIBED_CLOSED = describedClosed(process.env.NEXT_PUBLIC_DESCRIBED_CLOSED);

/** What a response keeps of its pictures found by description: the well-formed ones (an id, a size, a class, a document, a page or none), each once. */
export function keepDescribed(list: unknown): DescribedPicture[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const kept: DescribedPicture[] = [];
  for (const f of list as Partial<DescribedPicture>[]) {
    if (!f || typeof f.id !== "string" || !ID_RULE.test(f.id) || !side(f.width) || !side(f.height)) continue;
    if ((f.class !== "A" && f.class !== "B") || typeof f.doc_id !== "string" || !f.doc_id.trim()) continue;
    if (kept.some((k) => k.id === f.id)) continue;
    const page = typeof f.page === "number" && Number.isInteger(f.page) && f.page > 0 ? f.page : null;
    kept.push({ id: f.id, width: f.width, height: f.height, class: f.class, doc_id: f.doc_id.trim(), page });
  }
  return kept.length ? kept : undefined;
}

/**
 * The pictures found by description that the strip draws, in the order they were found: each once, never one
 * that a passage of the evidence carries (those stand in the answer, in the related pictures or in Evidence),
 * never one whose file is known to be missing, at most eight. With pictures off in the build: none.
 *
 * `more`: more pictures passed than are shown. The response says so (`saidMore`, its own word:
 * pictures_by_description_more), or the list held a ninth that this page would have drawn. No count is made of them.
 */
export function describedPictures(list: DescribedPicture[] | undefined, passages: Passage[], saidMore = false): { shown: DescribedPicture[]; more: boolean } {
  if (!FIGURES_BASE || !Array.isArray(list)) return { shown: [], more: false };
  const taken = new Set<string>();
  for (const p of passages) for (const f of keepFigures((p as { figures?: unknown }).figures) ?? []) taken.add(f.id);
  const shown: DescribedPicture[] = [];
  let more = false;
  for (const f of keepDescribed(list) ?? []) {
    if (taken.has(f.id) || failed.has(f.id)) continue;
    if (shown.length === DESCRIBED_MAX) {
      more = true;
      break;
    }
    taken.add(f.id);
    shown.push(f);
  }
  return { shown, more: shown.length > 0 && (more || saidMore) };
}

// ---------------------------------------------------------------- the first screen's plate

/** The plate's pictures whose files are not known to be missing. */
export const plateShown = (items: PlateItem[]) => items.filter((item) => !failed.has(item.digest));

export const PLATE_MAX = 28; // the most cells the plate shows, on the widest screen
export const PLATE_WAIT_MS = 2000; // a list that has not arrived by then is not drawn: the first screen does not change late

/** The plate's list as read: every entry well formed, or nothing (a malformed file draws nothing). */
export function readPlate(value: unknown): PlateItem[] {
  if (!Array.isArray(value) || value.length === 0) return [];
  const items: PlateItem[] = [];
  for (const v of value as Partial<PlateItem>[]) {
    if (!v || typeof v.digest !== "string" || !ID_RULE.test(v.digest) || !side(v.width) || !side(v.height)) return [];
    items.push({ digest: v.digest, width: v.width, height: v.height });
  }
  return items.slice(0, PLATE_MAX);
}

let plate: Promise<PlateItem[]> | null = null;

/** The first screen's list, read once per page: [] when pictures are off, or the file is missing, malformed or slow. */
export function plateList(): Promise<PlateItem[]> {
  if (plate) return plate;
  if (!FIGURES_BASE) return (plate = Promise.resolve([]));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PLATE_WAIT_MS);
  plate = fetch(`${FIGURES_BASE}/first-screen.json`, { signal: controller.signal, credentials: "omit" })
    .then((res) => (res.ok ? res.json() : []))
    .then(readPlate)
    .catch(() => [])
    .finally(() => clearTimeout(timer));
  return plate;
}
