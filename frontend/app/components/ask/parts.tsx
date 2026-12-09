"use client";

/*
 * Small pieces of the question page, shared by the bar, the first screen, the thread and Evidence.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { DEEP, MAX_QUESTION_CHARS } from "@/lib/ask";
import type { AskMode, Progress, Step, WrittenAnswer } from "@/lib/ask";
import type { Turn } from "@/lib/conversation";
import { FEEDBACK } from "@/lib/feedback";
import { FIGURES_BASE } from "@/lib/figures";
import type { Labels, Lang } from "@/lib/i18n";
import { WEB } from "@/lib/web";
import type { Service } from "./hooks";

export const PANEL_ID = "evidence-panel";
export const PRIVACY_ID = "privacy-text";
/** The question box, wherever it stands: on the first screen or at the foot of a thread. */
export const BOX_ID = "q";
export const REPO_URL = "https://github.com/TecnologiasVM/oxcart";
/** The company that built the site: its name is the same in both languages. */
export const COMPANY = "Tecnologías VM";
export const COMPANY_URL = "https://tecnologiasvm.com";
/** The page "How it works" (app/how-it-works), and the evaluation it summarizes. */
export const HOW_URL = "/how-it-works";
export const EVAL_URL = `${REPO_URL}/blob/main/EVALUATION.md`;
/** Where this browser keeps the visitor's choice of language. */
export const LANG_KEY = "oxcart-lang";

/** A written answer with sentences to show. */
export const answered = (written?: WrittenAnswer) => written?.state === "ok" && (written.sentences ?? []).length > 0;

/** The text of a written answer, as it is sent back with a follow-up. */
export const textOf = (written?: WrittenAnswer) => (written?.sentences ?? []).map((s) => s.text).join(" ");

/** The turn a question typed now follows: the newest settled turn, when it has a written answer. */
export function followed(turns: Turn[]): Turn | undefined {
  // a question the visitor stopped has no answer and is not what the next one follows
  const settled = [...turns].reverse().find((t) => !t.error && !t.pending && !t.check && t.stopped === undefined);
  return settled && answered(settled.written) && !settled.writing ? settled : undefined;
}

/** Where a turn's source is, inside Evidence. */
export const sourceId = (turnId: string, n: number) => `ev-src-${turnId}-${n}`;
/** Where a passage's figures are, inside Evidence ("Cards and passages"). */
export const figuresId = (turnId: string, index: number) => `ev-figs-${turnId}-${index}`;

/** One line, with a sign, for a refusal, a failure or a part that could not be reached. Never by colour alone. */
export function Warn({ text, inline = false, testId, alert = true }: { text: string; inline?: boolean; testId?: string; alert?: boolean }) {
  return (
    <p className={`warn${inline ? " warn--in" : ""}`} role={alert ? "alert" : undefined} data-testid={testId}>
      <span className="warn__sign" aria-hidden="true">!</span>
      <span>{text}</span>
    </p>
  );
}

/** A notice in an answer's place: why no answer was written. */
export function Notice({ text, testId }: { text: string; testId?: string }) {
  return (
    <p className="notice" data-testid={testId}>
      <span className="notice__sign" aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}

/** A thin running bar: something is on its way. */
export function Bar({ testId }: { testId?: string }) {
  return <div className="wait-bar" aria-hidden="true" data-testid={testId}><span /></div>;
}

/** A step that ended: a drawn check mark. */
const Done = () => (
  <svg className="mk" viewBox="0 0 18 18" aria-hidden="true"><path d="M3.5 9.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
);
/** A step under way: a slow arc (still under reduced motion). */
const Running = () => (
  <svg className="mk" viewBox="0 0 18 18" aria-hidden="true">
    <circle cx="9" cy="9" r="6.5" fill="none" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1.8" />
    <path className="mk__spin" d="M9 2.5a6.5 6.5 0 0 1 6.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);
/** A step the visitor stopped: a small grey square. */
const Halted = () => (
  <svg className="mk" viewBox="0 0 18 18" aria-hidden="true"><rect x="5" y="5" width="8" height="8" fill="currentColor" /></svg>
);

/*
 * What the visitor reads while waiting: short lines that follow one another, the last one
 * with a running count of seconds.
 *
 *   ✓ The service is awake.
 *   Connecting to the catalogue and the literature… 19 s
 *   Searching… 22 s                    (only when a question is waiting)
 *
 * The lines follow what the health route says, not a timer. `from` is how many seconds pass
 * before the lines appear: a question answered at once shows "Searching…" and nothing more.
 */
export function Waiting({ service, t, from, searching = false }: { service: Service; t: Labels; from: number; searching?: boolean }) {
  const stage = service === "ready" ? 2 : service === "connecting" ? 1 : 0;
  const [seconds, setSeconds] = useState(0);
  const [first, setFirst] = useState(stage); // the earliest stage seen in this wait
  if (stage < first) setFirst(stage);
  useEffect(() => {
    const started = Date.now();
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  if (seconds < from) return <p className="wait__line" role="status">{t.asking}</p>;

  const done = [t.waitAwake, t.waitConnected].slice(Math.min(first, stage), stage);
  const now = stage === 0 ? t.waitWaking : stage === 1 ? t.waitConnecting : searching ? t.asking : null;
  return (
    <div className="wait" data-testid="waiting">
      <ol className="steps">
        {done.map((line) => (
          <li key={line} className="steps__done"><Done /><span>{line}</span></li>
        ))}
        {now && (
          <li role="status">
            <Running /><span>{now}</span>{" "}<span className="steps__s" aria-hidden="true" data-testid="waiting-seconds">{t.seconds(seconds)}</span>
          </li>
        )}
      </ol>
      {stage < 2 && <p className="wait__hint">{t.waitHint}</p>}
    </div>
  );
}

/**
 * What the service says it is doing for one question, as its lines come (lib/ask.ts, Progress): each step in
 * the order it first started, a step that ended with the seconds it ended at, the one under way with a
 * running count of seconds since the question was asked. A step started again (a second round of searches)
 * is under way again. `halted`: the visitor stopped the question after so many seconds; the step that was under
 * way stands as it was, with a square and that time, and nothing runs.
 */
export function Steps({ progress, since, t, halted }: { progress: Progress[]; since: string; t: Labels; halted?: number }) {
  const started = Date.parse(since);
  const elapsed = () => (Number.isNaN(started) ? 0 : Math.max(0, Math.floor((Date.now() - started) / 1000)));
  const [seconds, setSeconds] = useState(elapsed);
  const still = halted !== undefined;
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setSeconds(elapsed()), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [since, still]);
  const order: Step[] = [];
  const last = new Map<Step, Progress>();
  for (const line of progress) {
    if (!last.has(line.step)) order.push(line.step);
    last.set(line.step, line);
  }
  if (!order.length) return null;
  return (
    <ol className="steps" aria-label={t.stepsTitle} data-testid="steps">
      {order.map((step) => {
        const line = last.get(step)!;
        const [now, done] = t.steps[step];
        if (line.state === "done") {
          return (
            <li key={step} className="steps__done" data-testid="step" data-step={step} data-state="done">
              <Done /><span>{done}</span>{" "}<span className="steps__s">{t.seconds(Math.round(line.seconds))}</span>
            </li>
          );
        }
        return still ? (
          <li key={step} className="steps__halt" data-testid="step" data-step={step} data-state="stopped">
            <Halted /><span>{now}</span>{" "}<span className="steps__s">{t.seconds(halted)}</span>
          </li>
        ) : (
          <li key={step} role="status" data-testid="step" data-step={step} data-state="start">
            <Running /><span>{now}</span>{" "}<span className="steps__s" aria-hidden="true" data-testid="step-seconds">{t.seconds(seconds)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Whether the keyboard is on the screen (a coarse pointer and no hover): there Enter makes a new line. */
const touchKeyboard = () => window.matchMedia("(hover: none) and (pointer: coarse)").matches;

/**
 * The question box: one component, on the first screen and at the foot of a thread. The field and its row of
 * tools are one box. It grows with what is typed up to 40 % of what the reader can see (the whole box, measured
 * against the visual viewport, since a phone's keyboard hides part of the screen without making the layout
 * any shorter); past that the field scrolls inside. On the first screen it is never shorter than
 * its example, so the example is never cut.
 *
 * Send is filled when there is a question to send, and no other control is. While an answer is being made
 * Stop stands in its place, with a border and no fill. Deep research, in a build that offers it, is an outlined switch
 * beside send. With a keyboard, Enter sends and Shift+Enter makes a new line; where the keyboard is on the
 * screen, Enter makes a new line and the button sends.
 */
export function QuestionBox(props: {
  t: Labels;
  first: boolean;
  label: string;
  placeholder: string;
  draft: string;
  setDraft: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  onFocus: () => void;
  busy: boolean;
  closed: boolean;
  mode: AskMode;
  setMode: (mode: AskMode) => void;
  privacy?: { open: boolean; toggle: (opener: HTMLElement) => void }; // the link stands in the box on the first screen only
}) {
  const { t, first, draft, busy, closed, mode } = props;
  const box = useRef<HTMLFormElement | null>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const left = MAX_QUESTION_CHARS - draft.length;
  const deep = DEEP && mode === "deep";

  const fit = () => {
    const ta = field.current;
    const form = box.current;
    if (!ta || !form) return;
    ta.style.height = "auto";
    let wanted = ta.scrollHeight;
    if (first && !ta.value && ta.placeholder) {
      // the example is the field's placeholder, which a field does not measure: it is measured as text, once
      ta.value = ta.placeholder;
      wanted = Math.max(wanted, ta.scrollHeight);
      ta.value = "";
    }
    const rest = form.getBoundingClientRect().height - ta.getBoundingClientRect().height;
    const seen = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    ta.style.height = `${Math.max(28, Math.min(wanted + 2, Math.round(seen * 0.4 - rest)))}px`;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(fit, [draft, deep, first, props.placeholder, left <= 60, busy]);
  useEffect(() => {
    const again = () => fit();
    window.addEventListener("resize", again);
    window.visualViewport?.addEventListener("resize", again);
    document.fonts?.ready.then(again);
    return () => {
      window.removeEventListener("resize", again);
      window.visualViewport?.removeEventListener("resize", again);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);

  const sendable = !busy && !closed && draft.trim() !== "";
  return (
    <>
      <label className={first ? "label" : "vh"} htmlFor={BOX_ID}>{props.label}</label>
      <form
        ref={box}
        className={`qbox${first ? " qbox--first" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (sendable) props.onSubmit();
        }}
        onClick={(e) => {
          // the whole box is the field: a click on its empty room goes to it
          const el = e.target as HTMLElement;
          if (el === e.currentTarget || el.classList.contains("qbox__tools") || el.classList.contains("qbox__grow")) field.current?.focus();
        }}
      >
        <textarea
          ref={field}
          id={BOX_ID}
          rows={first ? 3 : 1}
          maxLength={MAX_QUESTION_CHARS}
          placeholder={props.placeholder}
          value={draft}
          disabled={closed}
          onChange={(e) => props.setDraft(e.target.value)}
          onFocus={props.onFocus}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || touchKeyboard()) return;
            e.preventDefault();
            if (sendable) props.onSubmit();
          }}
          data-testid="question-box"
        />
        <div className="qbox__tools">
          {props.privacy && (
            <button
              type="button" className="qbox__priv" aria-expanded={props.privacy.open} aria-controls={PRIVACY_ID}
              onClick={(e) => props.privacy!.toggle(e.currentTarget)} data-testid="privacy-link"
            >
              {t.privacy}
            </button>
          )}
          {left <= 60 && <span className="qbox__left" data-testid="chars-left">{t.left(left)}</span>}
          <span className="qbox__grow" />
          {DEEP && (
            <button
              type="button" className="deep" role="switch" aria-checked={deep} disabled={closed}
              onClick={() => props.setMode(deep ? "quick" : "deep")} data-testid="deep-switch"
            >
              <span className="deep__sw" aria-hidden="true" />{t.modeDeep}
            </button>
          )}
          {busy ? (
            <button type="button" className="send send--stop" aria-label={t.stop} onClick={props.onStop} data-testid="stop">
              <span className="send__word">{t.stop}</span>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect width="12" height="12" fill="currentColor" /></svg>
            </button>
          ) : (
            <button type="submit" className="send" aria-label={t.ask} disabled={!sendable} data-testid="send">
              <span className="send__word">{t.ask}</span>
              <svg className="send__up" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 15V2M2.5 7.5L8 2l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.7" /></svg>
            </button>
          )}
          {/* below the tools, at the switch's side; on the first screen the longer explanation opens below the box */}
          {deep && !first && <p className="qbox__note" data-testid="deep-note">{t.deepNote}</p>}
        </div>
      </form>
      {deep && first && <p className="deeplong" data-testid="mode-hint"><b>{t.modeDeep}.</b> {t.modeDeepHint}</p>}
    </>
  );
}

/**
 * The privacy text, opened by the small link "Privacy": the short line and the full paragraph, with a heading
 * and "Close" that stay in view while the text scrolls. On the first screen it opens below the box, and in a
 * conversation above it. Closing it gives focus back to what opened it.
 */
export function PrivacyText({ t, onClose, closeRef }: { t: Labels; onClose: () => void; closeRef?: RefObject<HTMLButtonElement | null> }) {
  return (
    <section
      className="privacy" id={PRIVACY_ID} aria-labelledby="privacy-h" data-testid="privacy"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="privacy__head">
        <h2 className="label" id="privacy-h">{t.privacy}</h2>
        <button type="button" ref={closeRef} className="privacy__close" onClick={onClose} data-testid="privacy-close">
          {t.close}
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" /></svg>
        </button>
      </div>
      <p className="privacy__short">{t.privLine}</p>
      {/* the web search service is named only in a build that asks for it, and the deep mode only in a build
          that offers it; pictures come from a host of their own, said only in a build that draws them */}
      <p className="privacy__long" data-testid="privacy-full">{privacyText(t)}</p>
    </section>
  );
}

/** The full privacy paragraph, as the privacy text shows it; "How it works" shows the same. */
export const privacyText = (t: Labels) => privacyParts(t).join(" ");

/** The same paragraph as its parts, in its order: "How it works" shows a paragraph for each. */
export const privacyParts = (t: Labels) =>
  [t.privFull, ...(WEB ? [t.privWeb] : []), ...(DEEP ? [t.privDeep] : []), ...(FIGURES_BASE ? [t.privPictures] : []), ...(FEEDBACK ? [t.privFeedback] : [])];

/**
 * The language: a setting, never a page, and in the bar at every width. Two short names in mono type, the
 * chosen one underlined. The one that is not chosen carries the test id "lang-toggle": pressing it changes
 * the language.
 */
export function LangSwitch({ t, lang, setLang }: { t: Labels; lang: Lang; setLang: (lang: Lang) => void }) {
  const one = (code: Lang, short: string, name: string) => (
    <button
      type="button" lang={code} aria-pressed={lang === code} aria-label={name}
      onClick={() => setLang(code)} data-testid={lang === code ? "lang-current" : "lang-toggle"}
    >
      {short}
    </button>
  );
  return (
    <div className="lang" role="group" aria-label={t.langLabel}>
      {one("es", "ES", "Español")}
      <span className="lang__sep" aria-hidden="true">/</span>
      {one("en", "EN", "English")}
    </div>
  );
}

/** A page's part of the bar: how it works, the source, the language, and what the page adds after them. */
export function HeaderNav({ t, lang, setLang, here = false, children }: { t: Labels; lang: Lang; setLang: (lang: Lang) => void; here?: boolean; children?: ReactNode }) {
  return (
    <>
      <nav className="page-nav" aria-label={t.pages}>
        <a className="page-nav__link" href={HOW_URL} aria-current={here ? "page" : undefined}>{t.how}</a>
        <a className="page-nav__link" href={REPO_URL}>{t.code}<span className="page-nav__ext" aria-hidden="true">↗</span></a>
      </nav>
      <LangSwitch t={t} lang={lang} setLang={setLang} />
      {children}
    </>
  );
}

/** The site's foot, in the page's language: what the demo is, the two ways out of the page, and who built it. */
export function SiteFoot({ t, inert = false }: { t: Labels; inert?: boolean }) {
  return (
    <footer className="foot" inert={inert} data-testid="site-foot">
      <span>{t.footSay}</span>
      <span className="foot__links">
        <a href={HOW_URL}>{t.how}</a>
        <a href={REPO_URL} target="_blank" rel="noreferrer">{t.footSource}</a>
        <span className="foot__by">{t.footBuilt} <a href={COMPANY_URL} target="_blank" rel="noreferrer">{COMPANY}</a></span>
      </span>
    </footer>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], summary, input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Inside a region, Tab and Shift+Tab go round inside it. */
export function keepFocusIn(e: KeyboardEvent<HTMLElement>, box: HTMLElement | null) {
  if (e.key !== "Tab" || !box) return;
  const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * A deletion asked in place, where its button was: the words say what is lost, the two
 * buttons are named by what they do, no dialog and no timer. Focus lands on the one that
 * keeps; Esc keeps too.
 */
export function Confirm({ text, yes, no, onYes, onNo, testId }: { text: string; yes: string; no: string; onYes: () => void; onNo: () => void; testId?: string }) {
  const keep = useRef<HTMLButtonElement | null>(null);
  const group = useRef<HTMLDivElement | null>(null);
  const id = useId();
  useEffect(() => {
    // the whole question in view, clear of the pinned box (the page's scroll padding), then focus
    group.current?.scrollIntoView({ block: "nearest" });
    keep.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div
      ref={group}
      className="confirm"
      role="group"
      aria-labelledby={id}
      data-testid={testId}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation(); // Esc answers the question; it does not also close the list around it
        onNo();
      }}
    >
      <p id={id}>{text}</p>
      <p className="confirm__btns">
        <button type="button" className="ask-btn ask-btn--primary" onClick={onYes}>{yes}</button>
        <button type="button" className="ask-btn" ref={keep} onClick={onNo}>{no}</button>
      </p>
    </div>
  );
}

/** The browser is not keeping conversations, or has no room left: one line, with a sign. */
export function KeepNote({ text }: { text: string }) {
  return (
    <p className="keepnote" role="status" data-testid="keep-note">
      <span className="warn__sign" aria-hidden="true">!</span>
      <span>{text}</span>
    </p>
  );
}
