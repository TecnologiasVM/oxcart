"use client";

/*
 * One turn of the thread: the visitor's question, then what came back for it.
 *
 * The compact rule: the newest answer has the list of its sources above its Evidence
 * button; an older answer keeps its text, its numbered marks and one Evidence button with
 * the number of its sources. A turn with no written answer keeps its notice and the button
 * "What was found". No answer is ever shown without a way to its evidence.
 *
 * Everything the model wrote (sentences, headings, cells, titles, quotes) is a text node. The page
 * builds only the marks and one wrapper that keeps a sentence's last word with its marks, so a
 * mark never starts a line. A structured answer (the backend's ANSWER_FORMAT) comes with a layout:
 * the page then builds its headings, lists, tables and notes as elements, from that layout's own
 * four kinds of block and nothing else. No markup is read out of the text.
 *
 * The figures of the cited pages stand inside the newest answer: each page's group after the text of the
 * first section that cites it, or after the summary when no section does. The figures of pages that were
 * found and not cited are one strip under the answer, said to be so, and never among the cited ones.
 *
 * In a build that offers the marks (lib/feedback.ts), thumbs up and thumbs down stand under every written
 * answer, after its Evidence button.
 *
 * In a build that asks for the web part (lib/web.ts), it stands last in the turn, outside the
 * answer's section: under the Evidence row, and under the related pictures when there are any.
 */
import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { DEEP, markLabel } from "@/lib/ask";
import type { AnswerBlock, AnswerLayout, AnswerSentence, AskMode } from "@/lib/ask";
import { FEEDBACK } from "@/lib/feedback";
import type { TurnFeedback } from "@/lib/feedback";
import type { Turn } from "@/lib/conversation";
import { sourceTitle } from "@/lib/evidence-text";
import type { DescribedPicture, FigureGroup, RelatedFigure } from "@/lib/figures";
import { DESCRIBED_CAP, DESCRIBED_CLOSED, DESCRIBED_PHONE, RELATED, citedFigures, describedCells, describedColumns, describedPictures, describedPlaces, figureFailed, figureSrc, fit, placeFigures, ratio, relatedFigures, useFigureFailures } from "@/lib/figures";
import type { Labels } from "@/lib/i18n";
import type { Service } from "./hooks";
import { WAIT_LINES_AFTER_SECONDS } from "./hooks";
import { isPdf, linkOf, WEB } from "@/lib/web";
import type { WebPart, WebResult } from "@/lib/web";
import Feedback from "./Feedback";
import { answered, Bar, Notice, PANEL_ID, Steps, Waiting, Warn } from "./parts";

type Props = {
  turn: Turn;
  t: Labels;
  newest: boolean;
  service: Service;
  open: boolean; // this turn's Evidence is open
  storedNote: string | null;
  busy: boolean;
  onEvidence: (turnId: string, opener: HTMLElement, source?: number, figures?: number) => void;
  onAskNow: (question: string, as?: AskMode) => void;
  onEditAgain: (question: string) => void; // a stopped question goes back to the box
  onFeedback: (turnId: string, feedback: TurnFeedback) => void; // a mark was sent on this turn's answer
};

export default function TurnView({ turn, t, newest, service, open, storedNote, busy, onEvidence, onAskNow, onEditAgain, onFeedback }: Props) {
  const errorText = turn.error ? t.errors[turn.error.code] ?? (turn.error.message || t.errors.unreachable) : "";
  const also = turn.answer?.searches?.[1]; // the question in the other language, which the literature was searched with too
  const deep = turn.asked === "deep" || turn.written?.mode === "deep";
  const storedAnswer = Boolean(turn.stored) && answered(turn.written);
  return (
    <article className={`turn${newest ? "" : " turn--old"}`} aria-labelledby={`q-${turn.id}`} data-testid="turn" data-turn={turn.id}>
      <header className="turn__q">
        {/* the question keeps its mode in its label: a deep one always, a quick one in a build that offers the choice */}
        <p className="label">
          {t.question}
          {deep && !turn.stored ? <> · <b data-testid="deep-tag">{t.modeDeep}</b></> : DEEP && !turn.stored ? <> · <span data-testid="quick-tag">{t.modeQuick}</span></> : null}
        </p>
        <h2 className="turn__text" id={`q-${turn.id}`} lang={turn.lang}>{turn.question}</h2>
        {/* a stored example says so, and one that came with its answer says when it was written, how hard the
            question is, what it is about and that it was a deep one */}
        {turn.stored && (
          <p className="turn__chips">
            <span className="ask-chip" data-testid="stored-tag">{storedAnswer ? t.storedAnswer(turn.storedDate ?? null) : t.stored}</span>
            {turn.level && <span className="ask-chip" data-testid="level-tag">{t.levels[turn.level]}</span>}
            {turn.topic && <span className="ask-chip" data-testid="topic-tag">{t.topics[turn.topic]}</span>}
            {deep && <span className="ask-chip ask-chip--deep" data-testid="deep-tag">{t.modeDeep}</span>}
          </p>
        )}
        {turn.rewritten && turn.answer && <p className="turn__as" data-testid="searched-as">{t.searchedAs} “{turn.answer.question}”</p>}
        {also && <p className="turn__as" data-testid="searched-also">{t.searchedAlso(also.lang)} <span lang={also.lang}>“{also.question}”</span></p>}
      </header>
      {turn.stopped !== undefined ? (
        // stopped by the visitor: the step it was at, one line, and the way back to the box
        <section className="a a--wait" data-testid="stopped">
          {turn.progress?.length ? <Steps progress={turn.progress} since={turn.at} t={t} halted={turn.stopped} /> : null}
          <div className="stopped">
            <p><span className="label">{t.stoppedLabel}</span> {t.stoppedAt(turn.stopped)}</p>
            <button type="button" className="textlink" onClick={() => onEditAgain(turn.question)} data-testid="ask-again">{t.askAgain}</button>
          </div>
        </section>
      ) : turn.check === "waiting" ? (
        // the check's words and its room stand right under this question (Chat.tsx, `.check`)
        null
      ) : turn.check === "failed" ? (
        <section className="a a--wait"><Warn text={errorText} testId="turn-error" /></section>
      ) : turn.pending ? (
        <section className="a a--wait">
          <Bar testId="searching-bar" />
          {/* a deep question's steps come before its evidence: they take the place of the waiting lines */}
          {turn.progress?.length ? <Steps progress={turn.progress} since={turn.at} t={t} /> : <Waiting service={service} t={t} from={WAIT_LINES_AFTER_SECONDS} searching />}
        </section>
      ) : turn.error ? (
        <section className="a a--wait">
          <Warn text={errorText} testId="turn-error" />
          {turn.error.code.startsWith("deep_") && newest && (
            // the deep mode refused or did not finish: the same question, in the quick mode, is one step away
            <p className="asknow">
              <button type="button" className="ask-btn" disabled={busy} onClick={() => onAskNow(turn.question, "quick")} data-testid="ask-quick">{t.askQuick}</button>
            </p>
          )}
        </section>
      ) : turn.answer ? (
        <>
          <Answered turn={turn} t={t} newest={newest} open={open} storedNote={storedNote} busy={busy} onEvidence={onEvidence} onAskNow={onAskNow} onFeedback={onFeedback} />
          {turn.web && !turn.writing && <Web web={turn.web} turnId={turn.id} notCovered={turn.written?.state === "not_covered"} newest={newest} t={t} />}
        </>
      ) : null}
    </article>
  );
}

function Answered({ turn, t, newest, open, storedNote, busy, onEvidence, onAskNow, onFeedback }: Omit<Props, "service" | "onEditAgain">) {
  const evidence = turn.answer!;
  const written = turn.written;
  const ok = !turn.writing && answered(written);
  useFigureFailures(); // a picture whose file fails leaves the groups and the count
  // the figures of the cited pages: drawn inside the newest answer, counted beside an older one's button
  const figs = ok ? citedFigures(written?.sources ?? [], evidence.passages) : { groups: [], pages: 0, count: 0 };
  const counts = ok && !newest
    ? [t.nSources(written?.sources?.length ?? 0), figs.count ? t.nFigures(figs.count) : ""].filter(Boolean).join(" · ")
    : [ok ? t.nSources(written?.sources?.length ?? 0) : "", t.nCards(evidence.issues.length), t.nPassages(evidence.passages.length)].filter(Boolean).join(" · ");
  const evrow = (
    <p className="evrow">
      <button
        type="button"
        className="evbtn"
        aria-expanded={open}
        aria-controls={PANEL_ID}
        data-testid="evidence-button"
        data-evidence-for={turn.id}
        onClick={(e) => onEvidence(turn.id, e.currentTarget)}
      >
        {ok ? t.evBtn : t.evBtnFound}
        {open && <span className="evbtn__state" aria-hidden="true">· {t.evOpen}</span>}
      </button>
      <span className="evrow__counts">{counts}</span>
    </p>
  );
  // a part of the evidence that is missing, or a weaker search, is said in the turn and not only inside Evidence
  const parts = newest && (
    <>
      {evidence.mode.embedding !== "ok" && <Warn inline alert={false} text={t.modeKeyword} testId="turn-keyword" />}
      {evidence.mode.catalogue === "unavailable" && <Warn inline alert={false} text={t.catalogueDown} testId="turn-catalogue-down" />}
      {evidence.mode.literature === "unavailable" && <Warn inline alert={false} text={t.literatureDown} testId="turn-literature-down" />}
    </>
  );
  const found = newest && (
    <div className="a__src">
      <p className="label">{t.foundTitles}</p>
      <ul className="foundnames">
        {evidence.issues.map((issue, i) => (
          <li key={`i${i}`}><span className="foundnames__kind">{t.catalogue}</span><span>{issue.title || issue.issue_id}</span></li>
        ))}
        {evidence.passages.map((p, i) => (
          <li key={`p${i}`}><span className="foundnames__kind">{t.literature}</span><span>{p.doc_id ?? "?"}, {t.page} {p.page ?? "?"}</span></li>
        ))}
      </ul>
    </div>
  );

  if (turn.writing) {
    return (
      <section className="a">
        <p className="label">{t.answer}</p>
        <div className="a__wait" data-testid="writing">
          <Bar />
          {turn.progress?.length ? <Steps progress={turn.progress} since={turn.at} t={t} /> : <p className="wait__line" role="status">{t.writing}</p>}
        </div>
        {parts}
        <div className="a__foot">{evrow}</div>
      </section>
    );
  }

  if (ok) {
    const sources = written?.sources ?? [];
    const sentences = written?.sentences ?? [];
    // what a mark says: the source's id in a structured answer ("C1" a card, "L3" a passage), its number otherwise
    // a web page's mark has its own shape and names the page's host: it opens the same Evidence, on that page
    const mark = (n: number) => {
      const source = sources.find((s) => s.n === n);
      const label = markLabel(sources, n);
      if (source?.kind === "web") {
        return (
          <button key={n} type="button" className="wmark wmark--host" aria-label={`${t.webMark} ${label}${source.host ? `, ${source.host}` : ""}`} data-testid="source-mark" data-kind="web" onClick={(e) => onEvidence(turn.id, e.currentTarget, n)}>
            {label}{source.host && <span className="wmark__host">{source.host}</span>}
          </button>
        );
      }
      return (
        <button key={n} type="button" className="mark" aria-label={`${t.source} ${label}`} data-testid="source-mark" onClick={(e) => onEvidence(turn.id, e.currentTarget, n)}>
          {label}
        </button>
      );
    };
    // where each cited page's group stands, and the one of them that says what these pictures are: the first drawn
    const places = newest ? placeFigures(figs.groups, sentences, written?.layout) : { summary: [], sections: [] };
    const lead = places.summary.length ? "summary" : places.sections.findIndex((groups) => groups.length > 0);
    const pics = (place: "summary" | number) => {
      const groups = place === "summary" ? places.summary : places.sections[place] ?? [];
      return groups.length > 0 && (
        <Figures turnId={turn.id} place={place} groups={groups} say={place === lead ? `${t.figsSay} ${t.figsOf(figs.groups.length, figs.pages)}` : null} t={t} onEvidence={onEvidence} />
      );
    };
    const related = newest && RELATED ? relatedFigures(sources, evidence.passages) : { shown: [], count: 0 };
    // found by description: only when the response holds some (the backend's setting), and never a picture a passage carries
    const described = newest ? describedPictures(evidence.pictures_by_description, evidence.passages, evidence.pictures_by_description_more === true) : { shown: [], more: false };
    // the marks: under every written answer, the newest and the older ones, live or stored, in a build that offers them
    const marks = FEEDBACK && <Feedback turn={turn} t={t} onFeedback={onFeedback} />;
    return (
      <section className={`a${newest ? "" : " a--old"}`} data-testid="written-answer">
        <p className="label">{t.answerBy}</p>
        <div className="a__body">
          {written?.layout ? (
            <Structured sentences={sentences} layout={written.layout} mark={mark} pics={pics} t={t} />
          ) : (
            <>
              <p className="a__text">
                {sentences.map((sentence, i) => <Sentence key={i} sentence={sentence} mark={mark} />)}
              </p>
              {pics("summary")}
            </>
          )}
        </div>
        {newest ? (
          <>
            {parts}
            <div className="a__foot">
              <div className="a__src">
                <p className="label">{t.sources}</p>
                <ol className="srcnames">
                  {sources.map((source) => (
                    <li key={source.n} data-testid="answer-source">{mark(source.n)}<span>{sourceTitle(source, evidence, t)}</span></li>
                  ))}
                </ol>
                {sources.some((source) => source.kind === "web") && <p className="webnote" data-testid="web-note">{t.webPagesNote}</p>}
              </div>
              {evrow}
              {/* a stored answer was written once, on its day: the same question can be asked now */}
              {turn.stored && (
                <p className="asknow">
                  <span className="asknow__why" data-testid="stored-answer-note">{t.storedAnswerNote(turn.storedDate ?? null)}</span>
                  <button type="button" className="ask-btn" disabled={busy} onClick={() => onAskNow(turn.question)} data-testid="ask-now">{t.askNowFresh}</button>
                </p>
              )}
              {marks}
            </div>
            {related.shown.length > 0 && <Related turnId={turn.id} shown={related.shown} count={related.count} t={t} onEvidence={onEvidence} />}
            {described.shown.length > 0 && <Described turnId={turn.id} shown={described.shown} more={described.more} t={t} />}
          </>
        ) : (
          <>
            {evrow}
            {marks}
          </>
        )}
      </section>
    );
  }

  let notice: ReactNode = null;
  if (turn.stored && storedNote) notice = <Notice text={storedNote} testId="stored-note" />;
  // with the web part, the sentence does not say "what was found is below": the web block may stand there
  else if (written?.state === "not_covered") notice = <Notice text={WEB ? t.notCoveredWeb : t.notCovered} testId="not-covered" />;
  else if (written?.state === "out_of_scope") notice = <Notice text={t.outOfScope} testId="out-of-scope" />;
  else if (written) notice = <Notice text={written.state === "daily_cap" ? t.answerCap : t.noAnswer} testId="no-written-answer" />;
  return (
    <section className={`a a--none${newest ? "" : " a--old"}`}>
      {written && !turn.stored && <p className="label">{t.answer}</p>}
      {notice}
      {newest ? (
        <>
          {parts}
          <div className="a__foot">
            {found}
            {evrow}
            {turn.stored && (
              <p className="asknow">
                <button type="button" className="ask-btn" disabled={busy} onClick={() => onAskNow(turn.question)} data-testid="ask-now">{t.askNow}</button>
              </p>
            )}
          </div>
        </>
      ) : (
        evrow
      )}
    </section>
  );
}

/** A sentence, its last word kept with its marks: a mark never starts a line. */
function Sentence({ sentence, mark, testId = "answer-sentence" }: { sentence: AnswerSentence; mark: (n: number) => ReactNode; testId?: string }) {
  const text = sentence.text.replace(/\s+$/, "");
  const split = text.match(/^([\s\S]*\s)(\S+)$/);
  const head = split ? split[1] : "";
  const tail = split ? split[2] : text;
  return (
    <span className="sentence" data-testid={testId}>
      {head}
      <span className="keep">{tail}<span className="marks">{sentence.cites.map(mark)}</span></span>{" "}
    </span>
  );
}

/**
 * A structured answer: the summary first and large, then the sections with their blocks, then what the
 * sources do not say. After the summary and after each section's blocks stand the figures placed there (`pics`). Every number in the layout is an index into `sentences` (lib/ask.ts keeps a layout
 * only when all of them are). A table stands in its own region, which scrolls sideways on a narrow screen
 * and takes the keyboard's focus so that it can be scrolled without a pointer.
 */
function Structured({ sentences, layout, mark, pics, t }: {
  sentences: AnswerSentence[]; layout: AnswerLayout; mark: (n: number) => ReactNode; pics: (place: "summary" | number) => ReactNode; t: Labels;
}) {
  const say = (i: number) => <Sentence key={i} sentence={sentences[i]} mark={mark} />;
  const block = (b: AnswerBlock, key: number) => {
    if (b.type === "paragraph") return <p key={key} className="a__p">{b.sentences.map(say)}</p>;
    if (b.type === "list") {
      return (
        <ul key={key} className="a__list" data-testid="answer-list">
          {b.items.map((i) => <li key={i}>{say(i)}</li>)}
        </ul>
      );
    }
    if (b.type === "callout") {
      return (
        <div key={key} className={`a__call a__call--${b.kind}`} role="note" data-testid="answer-callout">
          <p className="label">{t.callout[b.kind]}</p>
          <p className="a__p">{b.sentences.map(say)}</p>
        </div>
      );
    }
    return (
      <div key={key} className="a__table" role="region" aria-label={t.tableScroll} tabIndex={0} data-testid="answer-table">
        <table>
          <thead>
            <tr>
              {b.columns.map((column, c) => <th key={c} scope="col">{column}</th>)}
              <th scope="col"><span className="vh">{t.rowSources}</span></th>
            </tr>
          </thead>
          <tbody>
            {b.rows.map((row) => (
              <tr key={row.sentence} data-testid="answer-row">
                {row.cells.map((cell, c) => <td key={c}>{cell}</td>)}
                <td className="a__rowmarks">{sentences[row.sentence].cites.map(mark)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };
  return (
    <>
      {layout.summary.length > 0 && <p className="a__text" data-testid="answer-summary">{layout.summary.map(say)}</p>}
      {pics("summary")}
      {layout.sections.map((section, s) => (
        <section key={s} className="a__sec" data-testid="answer-section">
          {section.heading && <h3 className="a__h">{section.heading}</h3>}
          {section.blocks.map(block)}
          {pics(s)}
        </section>
      ))}
      {layout.not_found.length > 0 && (
        <div className="a__nf" data-testid="answer-not-found">
          <p className="label">{t.notFound}</p>
          <ul>
            {layout.not_found.map((entry, i) => <li key={i}>{entry}</li>)}
          </ul>
        </div>
      )}
    </>
  );
}

/** In the conversation a picture is never taller than this; inside Evidence it is at its own size. */
export const FIGURE_CAP = 200;
/** A related picture, in its strip under the answer, is never taller than this. */
export const RELATED_CAP = 120;
/** A related picture's button is as wide as its picture, between these: the words under it wrap to that width. */
const RELATED_NARROWEST = 140;
const RELATED_WIDEST = 240;
/** The dashed outline around a related picture and the room inside it, both sides: its button is that much wider than the picture. */
const RELATED_FRAME = 8;

/**
 * The figures of the cited pages that stand at one place of the newest answer: after its summary, or after
 * the text of a section. One group per cited page; the whole group is one button that opens Evidence on
 * that page's figures. Each picture's box is held at its drawn size (on a tint) before its file arrives, so
 * the text under it does not move when it does; alt text is the page's own words, from the class and the
 * place. The first place drawn says what these pictures are, and how many of the cited pages carry any.
 */
function Figures({ turnId, place, groups, say, t, onEvidence }: { turnId: string; place: "summary" | number; groups: FigureGroup[]; say: string | null; t: Labels; onEvidence: Props["onEvidence"] }) {
  const head = `figs-${turnId}-${place}`;
  return (
    <div className="pics" role="group" aria-labelledby={head} data-testid="figures" data-place={place === "summary" ? "summary" : "section"}>
      <p className="label" id={head}>{t.figsTitle}</p>
      {say && <p className="pics__say" data-testid="figures-say">{say}</p>}
      <ul className="pics__pages">
        {groups.map((g) => (
          <li key={g.index}>
            <button type="button" className="pics__link" onClick={(e) => onEvidence(turnId, e.currentTarget, undefined, g.index)} data-testid="figure-group">
              <span className="pics__cap">
                <b className="mark"><span className="vh">{t.source} </span>{g.label}</b>
                <span className="pics__what">
                  <span className="pics__doc">{g.doc}</span> <span className="pics__page">{t.page} {g.page}</span> <span className="pics__go">{t.figsGo}</span>
                </span>
              </span>
              <span className="pics__row">
                {g.figures.map((f, i) => {
                  const size = fit(f.width, f.height, FIGURE_CAP);
                  const src = figureSrc(f.id);
                  return src ? (
                    <img key={f.id} src={src} width={size.width} height={size.height} style={ratio(f)} loading="lazy" decoding="async" alt={t.figAlt(i + 1, g.figures.length, t.figKind[f.class])} onError={() => figureFailed(f.id)} data-testid="figure" />
                  ) : null;
                })}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Related pictures: the figures of pages that were found and that the answer does not cite, as one strip under
 * the answer, where the heading says so. At most eight; the strip scrolls sideways inside itself, never the page.
 * Each picture is a button that opens Evidence on its passage, and says the page it is on.
 *
 * Each picture says by itself that it is apart from the answer's sources: the dashed outline Evidence's graph
 * uses for what was found and not cited, and a small tag on the picture, "not cited", which is the first words
 * of its button's name too. A cited page's figures, in the sections, carry neither. A build with
 * NEXT_PUBLIC_RELATED off (lib/figures.ts) draws no strip.
 */
function Related({ turnId, shown, count, t, onEvidence }: { turnId: string; shown: RelatedFigure[]; count: number; t: Labels; onEvidence: Props["onEvidence"] }) {
  const head = `rel-${turnId}`;
  return (
    <div className="rel" role="group" aria-labelledby={head} data-testid="related-figures">
      <p className="label" id={head}>{t.relTitle}</p>
      <p className="rel__say">{t.relSay}{count > shown.length ? ` ${t.relMore(shown.length, count)}` : ""}</p>
      <ul className="rel__strip">
        {shown.map((r) => {
          const size = fit(r.figure.width, r.figure.height, RELATED_CAP);
          const src = figureSrc(r.figure.id);
          return src ? (
            <li key={r.figure.id}>
              <button type="button" className="rel__link" style={{ width: Math.min(RELATED_WIDEST, Math.max(RELATED_NARROWEST, size.width + RELATED_FRAME)) }} onClick={(e) => onEvidence(turnId, e.currentTarget, undefined, r.index)} data-testid="related-figure">
                <span className="rel__pic">
                  <span className="rel__tag" data-testid="related-tag">{t.relTag}</span>
                  <img src={src} width={size.width} height={size.height} style={ratio(r.figure)} loading="lazy" decoding="async" alt={t.figAlt(r.place, r.of, t.figKind[r.figure.class])} onError={() => figureFailed(r.figure.id)} />
                </span>
                <span className="rel__cap">
                  <span className="rel__doc">{r.doc}</span> <span className="rel__page">{t.page} {r.page}</span><span className="vh">. {t.figsGo}</span>
                </span>
              </button>
            </li>
          ) : null;
        })}
      </ul>
    </div>
  );
}

/**
 * Pictures found by description: a part of its own under the answer, after the related pictures and apart from
 * them. The backend found them by comparing the question with a description that a model wrote of each picture
 * (its FIGURE_SEARCH setting; off, the response holds none and nothing is drawn). The page is given no word of
 * a description: each picture stands with the document and the page it was cropped from, and nothing else.
 *
 * No passage was found with these pictures, so one is not a button: there is nothing of the evidence to open.
 * Each stands inside the dashed outline of what the answer does not cite. Its name for a screen reader begins
 * with "by description"; no tag is drawn on it: the heading and the caption say what these pictures are.
 *
 * Open when an answer is drawn, unless the build says closed (NEXT_PUBLIC_DESCRIBED_CLOSED, lib/figures.ts):
 * that is the maintainers' choice, not a measure. Open, its pictures are in the page and the browser asks the
 * figures host for them with no click, when its lazy loading decides (loading="lazy"): that can be as soon as
 * the answer is drawn. The button beside the heading, "Hide" / "Show", closes and opens it in either build;
 * closed, the pictures are not in the page.
 *
 * The pictures stand in columns (a masonry: two on a phone and up to four on a wider screen), and the page
 * places each one itself (DescribedColumns): the order of similarity runs across, the most similar at the top
 * of the first column, the second at the top of the next, a later one under the shortest column. In the
 * page's source the order is the order of similarity. Each picture's room is kept from the width and height
 * the response gives, so nothing moves when a file arrives; a picture is never drawn wider than its column,
 * taller than DESCRIBED_CAP or larger than its own pixels.
 *
 * Under the pictures, in small text: when more pictures passed than are shown, a line that says so, with no
 * count of them; then the caption that says how they were suggested and that they are no source of the answer.
 */
function Described({ turnId, shown, more, t }: { turnId: string; shown: DescribedPicture[]; more: boolean; t: Labels }) {
  const [open, setOpen] = useState(!DESCRIBED_CLOSED);
  const head = `desc-${turnId}`;
  const body = `desc-body-${turnId}`;
  return (
    <div className="rel rel--desc" role="group" aria-labelledby={head} data-testid="described-pictures">
      <div className="rel__head">
        <p className="rel__what">
          <span className="label" id={head}>{t.descTitle}</span>{" "}
          <span className="rel__count" data-testid="described-count">{t.descCount(shown.length)}</span>
        </p>
        <button type="button" className="ask-btn rel__toggle" aria-expanded={open} aria-controls={open ? body : undefined} aria-describedby={head} onClick={() => setOpen(!open)} data-testid="described-toggle">
          {open ? t.descHide : t.descShow}
        </button>
      </div>
      {open && <DescribedColumns id={body} shown={shown} more={more} t={t} />}
    </div>
  );
}

/*
 * The strip's pictures in their columns, placed by the page and not by a browser's balancing of CSS columns.
 * The list is one list in the order of similarity (what a screen reader and the keyboard meet); it is a grid,
 * and each picture is given its column and its place down that column.
 *
 * Which column: counted from the width and the height the response gives (describedPlaces, lib/figures.ts),
 * so the same answer in the same room is placed the same way in every browser. How far down: under the boxes
 * its column has already, each box measured as it is laid out (a picture's room, kept from the response's
 * size, and its caption's lines). No file is measured: the places are the same before a file arrives and after.
 *
 * It is done before the list is painted and again when the room changes or a caption's lines do (another
 * width of the window, another language, a font that arrives). The watch is on the caption under the list,
 * which is as wide as the list and which the placing does not resize, and on each picture's box.
 * Before the first placing, and in a browser without ResizeObserver, the list is a plain grid: the pictures
 * in rows, in the order found.
 */
function DescribedColumns({ id, shown, more, t }: { id: string; shown: DescribedPicture[]; more: boolean; t: Labels }) {
  const list = useRef<HTMLUListElement>(null);
  const caption = useRef<HTMLParagraphElement>(null);
  const drawn = shown.filter((f) => figureSrc(f.id));
  const sizes = drawn.map((f) => `${f.id} ${f.width} ${f.height}`).join(",");   // which pictures are drawn, and how large the response says each is
  useLayoutEffect(() => {
    const ul = list.current;
    if (!ul || !sizes) return;
    const boxes = sizes.split(",").map((one) => one.split(" ")).map(([, width, height]) => ({ width: Number(width), height: Number(height) }));
    const place = () => {
      const items = [...ul.children] as HTMLElement[];
      const room = ul.clientWidth;
      if (!room || items.length !== boxes.length) return;
      const { count, width } = describedColumns(room, !window.matchMedia(`(min-width: ${DESCRIBED_PHONE}px)`).matches);
      ul.style.gridTemplateColumns = `repeat(${count}, minmax(0, 1fr))`;
      ul.dataset.columns = String(count);                                        // from here on the rows are 1 px (globals.css)
      const cells = describedCells(describedPlaces(boxes, count, width), items.map((li) => li.getBoundingClientRect().height));
      cells.forEach((cell, i) => {
        items[i].style.gridColumn = String(cell.column + 1);
        items[i].style.gridRow = `${cell.top + 1} / span ${cell.span}`;
      });
    };
    if (typeof ResizeObserver === "undefined") return;                           // nothing to place them again with: the plain grid stays
    place();
    const watch = new ResizeObserver(place);
    if (caption.current) watch.observe(caption.current);
    for (const li of ul.children) watch.observe(li);
    return () => watch.disconnect();
  }, [sizes]);
  return (
    <div id={id}>
      <ul className="rel__cols" data-testid="described-columns" ref={list}>
        {drawn.map((f) => {
          const size = fit(f.width, f.height, DESCRIBED_CAP);
          return (
            <li key={f.id}>
              <figure className="rel__item" data-testid="described-picture">
                <span className="rel__pic">
                  <img src={figureSrc(f.id) ?? undefined} width={size.width} height={size.height} style={ratio(f)} loading="lazy" decoding="async" alt={t.descAlt(t.figKind[f.class])} onError={() => figureFailed(f.id)} />
                </span>
                <figcaption className="rel__cap">
                  <span className="rel__doc">{f.doc_id}</span>{f.page !== null && <> <span className="rel__page">{t.page} {f.page}</span></>}
                </figcaption>
              </figure>
            </li>
          );
        })}
      </ul>
      {more && <p className="rel__note" data-testid="described-more">{t.descMore(shown.length)}</p>}
      <p className="rel__note" data-testid="described-caption" ref={caption}>{t.descCaption}</p>
    </div>
  );
}

/*
 * The web part, as drawn (a2/82 to a2/94). Searching: one line with the dashed edge. The block: its heading,
 * the line under it, the sentences with their round marks, and one row per cited page. Nothing to add: under
 * "not covered" one line, under an answer nothing. No search, a search that failed, the searches used up, or
 * a question the web call judged out of scope: nothing. In an older turn the block is one line that opens in place.
 */
function Web({ web, turnId, notCovered, newest, t }: { web: WebPart; turnId: string; notCovered: boolean; newest: boolean; t: Labels }) {
  if (web.state === "searching") {
    return (
      <div className="webline webline--wait" role="status" data-testid="web-searching">
        <Bar />
        <p>{t.webWait}</p>
      </div>
    );
  }
  if (web.state === "nothing") return notCovered ? <p className="webline" role="status" data-testid="web-nothing">{t.webNothing}</p> : null;
  if (web.state !== "ok") return null;
  const base = `web-${turnId}`;
  const goTo = (n: number) => document.getElementById(`${base}-${n}`)?.focus();
  const mark = (n: number) => (
    <button key={n} type="button" className="wmark" onClick={() => goTo(n)} data-testid="web-mark">
      <span className="vh">{t.webMark} </span>W{n}
    </button>
  );
  const head = <h3 className="web__h" id={`${base}-h`}>{t.webTitle}</h3>;
  const body = (
    <>
      <p className="web__say">{t.webUnder}</p>
      <p className="web__text">{web.sentences.map((sentence, i) => <Sentence key={i} sentence={sentence} mark={mark} testId="web-sentence" />)}</p>
      <ol className="web__list">
        {web.results.map((result) => <WebRow key={result.n} result={result} id={`${base}-${result.n}`} t={t} />)}
      </ol>
    </>
  );
  return newest ? (
    <aside className="web" aria-labelledby={`${base}-h`} data-testid="web">{head}{body}</aside>
  ) : (
    <details className="web web--old" data-testid="web">
      <summary data-testid="web-open">{head}</summary>
      {body}
    </details>
  );
}

/** One cited page: its title as text, its host as text under it, "PDF" from the address's ending. The page
 *  makes it a link only when it has checked the address again here (lib/web.ts, linkOf). */
function WebRow({ result, id, t }: { result: WebResult; id: string; t: Labels }) {
  const href = linkOf(result.url);
  const what = (
    <>
      <span className="web__t">{result.title}</span>
      <span className="web__d">
        {href ? new URL(href).hostname : result.host}
        {isPdf(result.url) && <> <span className="web__pdf">PDF</span></>}
        {href && <> <span aria-hidden="true">↗</span><span className="vh"> ({t.webNew})</span></>}
      </span>
    </>
  );
  return (
    <li id={id} tabIndex={-1} data-testid="web-result">
      <div className="web__row">
        <b className="wmark wmark--solid"><span className="vh">{t.webMark} </span>W{result.n}</b>
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" data-testid="web-link">{what}</a>
        ) : (
          <span className="web__plain">{what}</span>
        )}
      </div>
    </li>
  );
}
