"use client";

/*
 * The question page.
 *
 * - No account. The conversation is a thread of turns (question, written answer,
 *   evidence), oldest first, kept in this browser's local storage (lib/conversation.ts);
 *   the server keeps none of it. "Clear conversation" empties it.
 * - A question gets its evidence first and, a moment later, an answer written from
 *   that evidence, each sentence with the sources it cites. When no answer can be written
 *   the turn says why in one line, and the evidence is still one step away.
 * - The box at the foot of the thread asks more about the newest answer: that follow-up is
 *   sent with the turns it follows (at most three), since this browser is the only memory
 *   the conversation has.
 * - One bar on top (app/components/AppHeader.tsx): this page puts "Conversations" (the menu, on a phone) before
 *   the brand and the pages, the language and "New" at the right. Nothing floats over the text.
 * - Each answer has its Evidence button. A side panel (the kept conversations at the left, Evidence at the
 *   right) is beside the thread where that leaves the thread 560 px or more; where it would not, the panel
 *   covers the thread and the bar stays (components/ask/Conversations.tsx, EvidencePanel.tsx).
 * - Stored examples ship with the page (a static file): a visitor sees real evidence while
 *   the service wakes up, and when it is asleep or gone. They are marked as stored.
 * - A human check (Cloudflare Turnstile) runs once per session. It starts when the question box
 *   first takes focus and stays invisible unless it needs a click; only a question sent before
 *   it has passed shows its words, under that question.
 * - In a build with NEXT_PUBLIC_WEB on, an answer whose sources cover part of the question, or none
 *   of it, can get a web part: asked once, by this page, after the answer is on screen, and drawn
 *   last in its turn (lib/web.ts). It is kept with the turn and never sent with a follow-up.
 * - In a build with NEXT_PUBLIC_DEEP on, the box has a switch, "Deep research": off, a question is a quick one
 *   (the answer of every version); on, a deep one (lib/ask.ts), and the switch turns itself off once that question
 *   is sent. A refusal of the deep mode offers the quick one.
 * - While an answer is made the page shows the steps the service names, with seconds, in both modes, and the
 *   box's button is "Stop". Stopping ends the turn at once: the request is cancelled, nothing of it is shown but
 *   the question and the step it had reached, with one link that returns the question to the box.
 * - The service sleeps when nobody uses it. While it wakes the page says so in short lines
 *   that follow one another, with a count of seconds.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ask, AskError, chat, DEEP, liveExamples, MAX_QUESTION_CHARS, storedExamples, THREAD_ANSWER_CHARS, THREAD_TURNS,
} from "@/lib/ask";
import type { AskMode, Example, Progress, StoredExample } from "@/lib/ask";
import { newId } from "@/lib/conversation";
import { askWeb, ticketFresh, ticketOf, withoutTicket } from "@/lib/web";
import type { Turn } from "@/lib/conversation";
import { LABELS } from "@/lib/i18n";
import type { Labels, Lang } from "@/lib/i18n";
import EvidencePanel from "./ask/EvidencePanel";
import type { PanelFocus, TabKey } from "./ask/EvidencePanel";
import FirstScreen from "./ask/FirstScreen";
import Conversations, { RAIL_ID } from "./ask/Conversations";
import { useConversations, useHumanCheck, useMedia, usePinnedEdges, useService } from "./ask/hooks";
import { answered, BOX_ID, Confirm, followed, HeaderNav, KeepNote, LANG_KEY, PrivacyText, QuestionBox, SiteFoot, textOf, Waiting, Warn } from "./ask/parts";
import TurnView from "./ask/TurnView";

const RAIL_KEY = "oxcart-rail"; // "hidden" when the visitor hid the rail; kept with the language
const HUMAN_CODES = ["session_required", "human_check_failed", "human_check_unavailable"];
const DAY_CODES = ["visitor_daily_limit", "service_daily_limit"];

export default function Chat() {
  const [lang, setLang] = useState<Lang>("en");
  const conv = useConversations();
  const { turns, loaded, add, patch } = conv;
  const [railHidden, setRailHidden] = useState(false);
  const [railAsked, setRailAsked] = useState(false); // "Conversations" was pressed with nothing kept yet: the rail shows all the same
  const [convsOpen, setConvsOpen] = useState(false); // the list in the thread's place, below 1000 px
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const privacyOpener = useRef<HTMLElement | null>(null);
  const privacyClose = useRef<HTMLButtonElement | null>(null);
  const [confirmOne, setConfirmOne] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const deleteOneRef = useRef<HTMLButtonElement | null>(null);
  const deleteAllRef = useRef<HTMLButtonElement | null>(null);
  const convsButton = useRef<HTMLButtonElement | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false); // the day's limit: the box stays closed
  const [mode, setMode] = useState<AskMode>("quick"); // quick unless the visitor chooses deep research
  const [service, setService] = useService(busy);
  const [stored, setStored] = useState<StoredExample[]>([]);
  const [storedDate, setStoredDate] = useState<string | null>(null);
  const [examples, setExamples] = useState<Example[]>([]);
  const [evidence, setEvidence] = useState<{ turnId: string; focus: PanelFocus } | null>(null);
  const [tab, setTab] = useState<TabKey>("graph");
  const [slots, setSlots] = useState<{ start: HTMLElement | null; page: HTMLElement | null }>({ start: null, page: null });
  const running = useRef<{ id: string; stop: AbortController; at: number } | null>(null); // the question on its way, and how to stop it
  const opener = useRef<HTMLElement | null>(null);
  const opened = useRef(0);
  const pinned = useRef(true); // the reader is at the foot of the thread
  const autoScrolled = useRef(0);
  const turnsNow = useRef<Turn[]>(turns);
  const currentNow = useRef(conv.current);
  currentNow.current = conv.current;
  const check = useHumanCheck();
  // a panel is beside the thread where the thread is left 560 px or more: Evidence (640 px) from 1200 px of
  // window, the conversations (340 px) from 1000 px, the two at once from 1540 px. Narrower, it covers the thread
  const evInPlace = useMedia("(max-width: 1199px)");
  const railRoom = useMedia("(min-width: 1000px)");
  const bothRoom = useMedia("(min-width: 1540px)");
  const phone = useMedia("(max-width: 640px)");
  const t: Labels = LABELS[lang];

  useEffect(() => {
    turnsNow.current = turns;
  }, [turns]);

  // --- the language this browser chose
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(LANG_KEY);
    } catch {
      /* storage blocked */
    }
    setLang(saved === "es" || saved === "en" ? saved : navigator.language.toLowerCase().startsWith("es") ? "es" : "en");
    try {
      setRailHidden(window.localStorage.getItem(RAIL_KEY) === "hidden");
    } catch {
      /* storage blocked: the rail shows */
    }
    setSlots({ start: document.getElementById("masthead-start"), page: document.getElementById("masthead-page") });
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* storage blocked: the choice lasts as long as the page */
    }
    document.documentElement.lang = lang;
  }, [lang, loaded]);

  // --- the day's limit: the backend counts by UTC day, so the box opens again when the UTC day changes
  useEffect(() => {
    if (!closed) return;
    const now = new Date();
    const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    const timer = setTimeout(() => setClosed(false), next - now.getTime() + 1000);
    return () => clearTimeout(timer);
  }, [closed]);

  // --- the examples that ship with the page, and the live list when there are none
  useEffect(() => {
    storedExamples().then((data) => {
      setStored(data.examples);
      setStoredDate(data.generated);
      if (data.examples.length === 0) liveExamples().then(setExamples);
      else setExamples(data.examples.map(({ lang: l, question: q }) => ({ lang: l, question: q })));
    });
  }, []);

  // --- while a turn arrives the reader stays at the foot of the thread: what grows, grows
  //     upward. A turn taller than the screen stops at its question, so it reads from its start.
  useEffect(() => {
    const onScroll = () => {
      if (performance.now() - autoScrolled.current < 150) return; // the page's own move, not the reader's
      const below = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
      pinned.current = below < 120;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const arrived = useRef("");
  useLayoutEffect(() => {
    // what a turn has received so far. The web part is left out: it arrives under an answer already on
    // screen, and nothing on screen moves for it, so the page does not scroll when it comes
    const now = turns.map((x) => `${x.id}:${[x.pending, x.answer, x.writing, x.written, x.error, x.check].map((v) => (v ? 1 : 0)).join("")}`).join("|");
    const changed = now !== arrived.current;
    arrived.current = now;
    if (!changed || !pinned.current || !turns.length) return;
    const last = document.querySelector<HTMLElement>(".thread > article:last-child");
    const header = document.querySelector<HTMLElement>("header.masthead");
    const covered = header && getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
    // the foot of the thread is where its box stands on the window's edge: the site's own foot comes under that,
    // and the reader meets it only by scrolling on
    const siteFoot = document.querySelector<HTMLElement>("main.ask > .foot")?.offsetHeight ?? 0;
    const foot = document.documentElement.scrollHeight - window.innerHeight - siteFoot;
    const question = last ? last.getBoundingClientRect().top + window.scrollY - covered - 16 : foot;
    autoScrolled.current = performance.now();
    window.scrollTo({ top: Math.max(0, Math.min(foot, question)) });
  }, [turns]);

  // --- a panel in the thread's place: the thread behind it is out of reach and does not scroll; the bar stays
  const evTurn = evidence ? turns.find((turn) => turn.id === evidence.turnId && turn.answer) : undefined;
  const hasList = conv.list.length > 0;
  const docked = Boolean(evTurn) && !evInPlace;
  const evPlace = Boolean(evTurn) && evInPlace;
  const railBeside = railRoom && !railHidden && (hasList || railAsked) && !(docked && !bothRoom);
  const railPlace = !railRoom && convsOpen;
  const railShown = railBeside || railPlace;
  const covered = evPlace || railPlace;
  useEffect(() => {
    document.documentElement.classList.toggle("place-lock", covered);
    return () => document.documentElement.classList.remove("place-lock");
  }, [covered]);

  const closeEvidence = useCallback(() => {
    const turnId = evidence?.turnId;
    setEvidence(null);
    // focus goes back to what opened it, or to the answer's own button
    requestAnimationFrame(() => {
      const back = opener.current && document.body.contains(opener.current)
        ? opener.current
        : document.querySelector<HTMLElement>(`[data-evidence-for="${turnId}"]`);
      back?.focus();
    });
  }, [evidence]);

  const openEvidence = useCallback((turnId: string, el: HTMLElement, source?: number, figures?: number) => {
    if (source === undefined && figures === undefined && evidence?.turnId === turnId) {
      closeEvidence(); // the open answer's own button closes it
      return;
    }
    opener.current = el;
    if (source !== undefined) setTab("sources");
    else if (figures !== undefined) setTab("found"); // a page's figures stand with its passage
    opened.current += 1;
    setEvidence({ turnId, focus: { source, figures, nonce: opened.current } });
  }, [evidence, closeEvidence]);

  // --- the kept conversations
  useEffect(() => {
    if (railRoom) setConvsOpen(false); // the screen grew past the rail's width: the rail stands beside, nothing in the thread's place
  }, [railRoom]);
  const focusLater = (el: () => HTMLElement | null | undefined) => requestAnimationFrame(() => el()?.focus());
  const closePrivacy = useCallback((refocus = true) => {
    setPrivacyOpen(false);
    if (!refocus) return;
    requestAnimationFrame(() => {
      const back = privacyOpener.current;
      // what opened it, when it is still on the page and in view; else the box
      (back && back.isConnected && back.getClientRects().length ? back : document.getElementById(BOX_ID))?.focus();
    });
  }, []);
  const leaveConversation = () => {
    // Evidence belongs to an answer of the conversation that is left: it closes
    setEvidence(null);
    setConfirmOne(false);
    setConfirmAll(false);
    setPrivacyOpen(false);
    pinned.current = true;
  };
  const openConversation = (id: string) => {
    leaveConversation();
    conv.open(id);
    if (convsOpen) {
      setConvsOpen(false);
      focusLater(() => convsButton.current);
    }
  };
  const newConversation = () => {
    leaveConversation();
    conv.start();
    setConvsOpen(false);
    focusLater(() => document.getElementById(BOX_ID));
  };
  const rememberRail = (hidden: boolean) => {
    setRailHidden(hidden);
    try {
      window.localStorage.setItem(RAIL_KEY, hidden ? "hidden" : "open");
    } catch {
      /* storage blocked: the choice lasts as long as the page */
    }
  };
  const hideRail = () => {
    rememberRail(true);
    focusLater(() => convsButton.current);
  };
  /** "Conversations" in the bar (the menu, on a phone): shows the list, or hides it when it is showing. */
  const toggleConversations = () => {
    if (window.matchMedia("(min-width: 1000px)").matches) {
      if (railBeside) {
        rememberRail(true);
        return;
      }
      rememberRail(false);
      setRailAsked(true);
      // where there is no room for both, the rail takes the side and docked Evidence closes
      if (!window.matchMedia("(min-width: 1540px)").matches) setEvidence(null);
    } else if (convsOpen) {
      setConvsOpen(false);
      setConfirmAll(false);
    } else {
      setEvidence(null); // one panel at a time in the thread's place
      setConvsOpen(true);
    }
  };
  const closeConversations = () => {
    setConvsOpen(false);
    setConfirmAll(false);
    focusLater(() => convsButton.current);
  };
  /** "Privacy", at the foot of the conversations: the text opens above the box, and the list leaves the thread's place first. */
  const showPrivacy = (opener: HTMLElement) => {
    privacyOpener.current = opener;
    if (railPlace) {
      setConvsOpen(false);
      privacyOpener.current = convsButton.current;
    }
    setPrivacyOpen(true);
    focusLater(() => privacyClose.current);
  };
  /** "Privacy", in the box of the first screen: opens and closes the text under the box. */
  const togglePrivacy = (opener: HTMLElement) => {
    privacyOpener.current = opener;
    setPrivacyOpen((open) => !open);
  };
  const deleteThis = () => {
    leaveConversation();
    conv.remove(conv.current);
    focusLater(() => document.getElementById(BOX_ID));
  };
  const deleteAll = () => {
    leaveConversation();
    conv.removeAll();
    setConvsOpen(false);
    focusLater(() => document.getElementById(BOX_ID));
  };

  // --- asking
  const submit = useCallback(
    async (text: string, as?: AskMode, alone = false) => {
      const q = text.replace(/\s+/g, " ").trim().slice(0, MAX_QUESTION_CHARS);
      if (!q || busy || closed) return;
      const deep = DEEP && (as ?? mode) === "deep"; // a build without the deep mode never asks for it
      // a follow-up carries the turns it follows: what was searched for each, and what was answered
      // ("Ask it now" under a stored answer asks the question alone: the stored answer is not what it follows)
      const follows = alone ? undefined : followed(turnsNow.current);
      const thread = follows
        ? [...(follows.thread ?? []), { question: follows.answer?.question || follows.question, answer: textOf(follows.written).slice(0, THREAD_ANSWER_CHARS) }].slice(-THREAD_TURNS)
        : [];
      const id = newId("t");
      pinned.current = true;
      setBusy(true);
      setDraft("");
      setPrivacyOpen(false);
      if (deep) setMode("quick"); // the switch turns itself off once a deep question is sent
      // the visitor's stop (stopNow): from then on nothing that arrives for this question changes the page
      const stopper = new AbortController();
      const live = () => !stopper.signal.aborted;
      running.current = { id, stop: stopper, at: Date.now() };
      const first = turnsNow.current.length === 0;
      const asking = currentNow.current;
      add({ id, question: q, at: new Date().toISOString(), pending: true, ...(thread.length ? { thread } : {}), ...(deep ? { asked: "deep" as const } : {}) });
      // the first question replaces the first screen, and the control that had focus with it: focus goes to the box
      if (first) {
        requestAnimationFrame(() => {
          const now = document.activeElement;
          if (!now || now === document.body) document.getElementById(BOX_ID)?.focus({ preventScroll: true });
        });
      }
      const put = (change: Partial<Turn>) => {
        if (live()) patch(id, change);
      };
      const finish = (change: Partial<Turn>) => put({ pending: false, ...change });

      // the evidence comes first and is shown at once; the written answer follows
      const answerWith = async (session: string | null) => {
        try {
          let searched = q;
          const steps: Progress[] = []; // what the service says it is doing, as its lines come
          const { answer: written, calls } = await chat(q, thread, session, (answer, rewritten) => {
            if (!live()) return;
            setService("ready");
            searched = answer.question || q;
            finish({ answer, rewritten, writing: true });
          }, {
            mode: deep ? "deep" : "quick",
            stop: stopper.signal,
            onProgress: (line) => {
              if (deep) setService("ready"); // a deep question's first lines come before its evidence
              steps.push(line);
              put({ progress: [...steps] });
            },
          });
          // the ticket is used here, once, and is not kept: a turn read back never asks for the web
          const receivedAt = Date.now();
          const ticket = ticketOf(written);
          finish({ written: withoutTicket(written), calls, writing: false, ...(ticket ? { web: { state: "searching" as const } } : {}) });
          if (running.current?.id === id) running.current = null;
          setBusy(false); // with the answer on the page, so the box takes the next question at once
          if (ticket) {
            // after the answer is in the page (a task later; no frame: a tab in the background draws none). A ticket
            // past its time is not sent; a session that ran out meanwhile is renewed once
            const renew = async () => (await check.sessionFor(() => {}, true)).session;
            void new Promise<void>((resolve) => setTimeout(resolve, 0))
              .then(() => (ticketFresh(written, receivedAt)
                ? askWeb(searched, written.state === "ok" ? textOf(written) : "", ticket, session, check.needsCheck ? renew : undefined)
                : { state: "unavailable" as const }))
              .then((web) => patch(id, { web }));
          }
        } catch (e) {
          if (!(e instanceof AskError) || e.code !== "no_chat_route") throw e;
          const found = await ask(q, session); // a backend without the answer step: the evidence, as before
          if (!live()) return;
          finish({ answer: found });
          setBusy(false);
        }
      };
      const sessionFor = async (again = false) => {
        const result = await check.sessionFor(() => put({ check: "waiting" }), again);
        if (!live()) throw new AskError("stopped", "", 0);
        // a refusal of the session keeps its status: a limit says the service is up, not that it is unreachable
        if (check.needsCheck && !result.session) throw result.error ?? new AskError(result.code ?? "session_required", "", 0);
        put({ check: undefined });
        return result.session;
      };
      try {
        let session = await sessionFor();
        try {
          await answerWith(session);
        } catch (e) {
          if (!(e instanceof AskError) || e.code !== "session_required" || !check.needsCheck) throw e;
          session = await sessionFor(true); // the token expired: one more check, one more try
          await answerWith(session);
        }
        if (live()) setService("ready");
      } catch (e) {
        if (!live()) return; // stopped by the visitor: the turn already says so
        const err = e instanceof AskError ? e : new AskError("unreachable", "", 0);
        const human = HUMAN_CODES.includes(err.code);
        // a refusal came from a service that is up; no answer at all, from one that is not
        // (a human check that did not finish says nothing about the service)
        if (!human) setService(err.status > 0 ? "ready" : "unreachable");
        finish({ error: { code: err.code, message: err.message }, writing: false, check: human && check.needsCheck ? "failed" : undefined });
        // the question goes back to the box, nothing typed twice; unless the visitor has typed or opened another since
        setDraft((now) => (now.trim() === "" && currentNow.current === asking ? q : now));
        if (DAY_CODES.includes(err.code)) setClosed(true);
      } finally {
        // a stopped question gave the box back when it was stopped: another question may be on its way by now
        if (live()) {
          if (running.current?.id === id) running.current = null;
          setBusy(false);
        }
      }
    },
    [busy, closed, mode, add, patch, check, setService],
  );

  /**
   * Stop: the turn ends now. The request is cancelled (the service sees the stream closed), the question stays
   * with the step it was at, and the box is back at once. What had arrived for it is not shown.
   */
  const stopNow = useCallback(() => {
    const run = running.current;
    if (!run) return;
    running.current = null;
    run.stop.abort();
    check.cancel(); // a question that waited for the human check waits no more
    patch(run.id, {
      pending: false, writing: false, check: undefined, answer: undefined, rewritten: undefined,
      stopped: Math.max(0, Math.round((Date.now() - run.at) / 1000)),
    });
    setEvidence((open) => (open?.turnId === run.id ? null : open));
    setBusy(false);
    // focus goes to the one thing to do next: put the question back in the box
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-turn="${run.id}"] [data-testid="ask-again"]`)?.focus());
  }, [patch, check]);
  /** "Edit it and ask again", under a stopped question: the question goes back to the box, and focus with it. */
  const editAgain = useCallback((question: string) => {
    setDraft(question);
    requestAnimationFrame(() => document.getElementById(BOX_ID)?.focus());
  }, []);

  const showStored = (example: StoredExample) => {
    pinned.current = true;
    // a stored example's language is known: its question keeps it, whatever the page's language. One that came
    // with its answer shows it, with the day it was asked, its level and its topic; a question typed after it
    // follows it as it would follow any answer
    const answered = example.written
      ? { written: example.written, calls: example.calls ?? [], ...(example.rewritten ? { rewritten: true } : {}) }
      : {};
    add({
      id: newId("t"), question: example.question, at: new Date().toISOString(), answer: example.answer, ...answered,
      stored: true, storedDate: (example.written && example.asked) || storedDate, lang: example.lang,
      ...(example.level ? { level: example.level } : {}), ...(example.topic ? { topic: example.topic } : {}),
    });
  };
  const pick = (example: Example) => {
    const saved = stored.find((s) => s.question === example.question);
    if (saved) showStored(saved);
    else submit(example.question);
  };

  const storedNote = (turn: Turn) => (turn.stored ? t.storedNote(turn.storedDate ?? null) : null);
  const waking = (service === "waking" || service === "connecting") && !busy;
  const follows = followed(turns);
  const inThread = turns.length > 0;
  // what is pinned changes with the thread, the rail, Evidence and the privacy text: measured again each time
  usePinnedEdges(`${inThread}|${railBeside}|${docked}|${covered}|${privacyOpen}`);
  // the privacy text belongs to the screen it was opened on
  useEffect(() => setPrivacyOpen(false), [inThread]);

  const box = (
    <QuestionBox
      t={t}
      first={!inThread}
      label={inThread && follows ? t.more : t.question}
      placeholder={inThread ? (follows ? t.more : t.question) : t.placeholder}
      draft={draft}
      setDraft={setDraft}
      onSubmit={() => submit(draft)}
      onStop={stopNow}
      onFocus={check.warm}
      busy={busy}
      closed={closed}
      mode={mode}
      setMode={setMode}
      privacy={inThread ? undefined : { open: privacyOpen, toggle: togglePrivacy }}
    />
  );
  const privacy = privacyOpen ? <PrivacyText t={t} onClose={() => closePrivacy()} closeRef={privacyClose} /> : null;

  const status = waking ? (
    <div className="wake" data-testid="service-starting">
      <Waiting service={service} t={t} from={0} />
      {stored.length > 0 && <p className="wait__hint">{t.waitExamples}</p>}
    </div>
  ) : service === "unreachable" && !busy ? (
    <div className="wake" data-testid="service-unreachable"><Warn text={t.unreachable} alert={false} /></div>
  ) : null;
  // one region for the service's state, always in the page: what it says while waking and when the waiting
  // ends are both announced, as changes of the same region
  const statusRegion = (inner: ReactNode) => <div className="svc" role="status" aria-label={t.wakeTitle} data-testid="service-status">{inner}</div>;

  return (
    <>
      {slots.start && createPortal(
        <button
          type="button" ref={convsButton} className="ibtn bar__convs" aria-expanded={railShown} aria-controls={RAIL_ID}
          aria-label={phone ? (railShown ? t.menuClose : t.menu) : t.convsBtn} onClick={toggleConversations} data-testid="conversations-button"
        >
          <svg className="bar__ic-rail" width="18" height="14" viewBox="0 0 18 14" aria-hidden="true"><rect x=".75" y=".75" width="16.5" height="12.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M6.5 1v12" stroke="currentColor" strokeWidth="1.5" /></svg>
          <svg className="bar__ic-menu" width="20" height="12" viewBox="0 0 20 12" aria-hidden="true"><path d="M0 1h20M0 11h20" stroke="currentColor" strokeWidth="1.5" /></svg>
          <svg className="bar__ic-close" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 1l14 14M15 1L1 15" stroke="currentColor" strokeWidth="1.5" /></svg>
          <span className="bar__word">{t.convsBtn}</span>
        </button>,
        slots.start,
      )}
      {slots.page && createPortal(
        <HeaderNav t={t} lang={lang} setLang={setLang}>
          <button type="button" className="ibtn bar__new" aria-label={t.newConv} onClick={newConversation} data-testid="new-short">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 0v14M0 7h14" stroke="currentColor" strokeWidth="1.5" /></svg>
            <span className="bar__word">{t.newShort}</span>
          </button>
        </HeaderNav>,
        slots.page,
      )}
      <main
        className={`ask${inThread ? " ask--thread" : ""}${docked ? " ask--ev" : ""}${evPlace ? " ask--evplace" : ""}${
          railBeside ? " ask--rail" : ""}${railPlace ? " ask--convs" : ""}`}
      >
        {railShown ? (
          <Conversations
            t={t}
            list={conv.list}
            current={conv.current}
            keeping={conv.keeping}
            place={railPlace}
            behind={evPlace}
            confirmAll={confirmAll}
            deleteAllRef={deleteAllRef}
            privacy={inThread ? { open: privacyOpen, show: showPrivacy } : undefined}
            onOpen={openConversation}
            onNew={newConversation}
            onHide={hideRail}
            onClose={closeConversations}
            onAskDeleteAll={() => setConfirmAll(true)}
            onDeleteAll={deleteAll}
            onKeepAll={() => {
              setConfirmAll(false);
              focusLater(() => deleteAllRef.current);
            }}
          />
        ) : null}
        {/* the first screen and the thread share one frame, so the human check's element stays the same
            element from the box's first focus on: its widget is never moved, and CSS places it under the
            box or under the newest turn */}
        <div className={`conv${inThread ? "" : " conv--first"}`} inert={covered}>
          {/* the browser keeps nothing, or has no room: said above the thread too, where the list is not showing */}
          <div className="strip">
            {conv.keeping !== "kept" && inThread && !railBeside && <KeepNote text={conv.keeping === "full" ? t.noRoom : t.notKept} />}
          </div>
          {!inThread ? (
            <>
              <FirstScreen t={t} box={<>{box}{privacy}</>} busy={busy} examples={examples} stored={stored} pick={pick} />
              {statusRegion(status && <div className="wake-pin">{status}</div>)}
            </>
          ) : (
            <div className="conv__in">
              <h1 className="vh">{t.title}</h1>
              <section className="thread" aria-live="polite" aria-relevant="additions">
                {turns.map((turn, i) => (
                  <TurnView
                    key={turn.id}
                    turn={turn}
                    t={t}
                    newest={i === turns.length - 1}
                    service={service}
                    open={evidence?.turnId === turn.id && Boolean(evTurn)}
                    storedNote={storedNote(turn)}
                    busy={busy}
                    onEvidence={openEvidence}
                    onAskNow={(question) => submit(question, undefined, true)}
                    onEditAgain={editAgain}
                    onFeedback={(turnId, feedback) => patch(turnId, { feedback })}
                  />
                ))}
              </section>
            </div>
          )}
          {check.needsCheck && (
            // the check's words, and its room kept while a sent question waits for it
            <div className={`check${check.waiting ? " check--waiting" : ""}`} data-testid="check">
              {(check.waiting || check.asking) && <p className="check__say">{t.humanCheck}</p>}
              <div className="check__widget" ref={check.host} data-testid="check-host" />
              {check.waiting && <p className="wait__line" role="status">{t.humanWaiting}</p>}
            </div>
          )}
          {inThread && (
            <div className="conv__foot">
              {turns.some((turn) => answered(turn.written)) && <p className="thread__note" data-testid="ai-note">{t.noteOnce}</p>}
              <div className="conv__end">
                {confirmOne ? (
                  <Confirm
                    text={t.delAsk} yes={t.delYes} no={t.delNo} onYes={deleteThis} testId="confirm-one"
                    onNo={() => {
                      setConfirmOne(false);
                      focusLater(() => deleteOneRef.current);
                    }}
                  />
                ) : (
                  <button type="button" ref={deleteOneRef} className="textlink" onClick={() => setConfirmOne(true)} data-testid="delete-one">{t.delOne}</button>
                )}
              </div>
            </div>
          )}
          {inThread && (
            <div className="dock">
              {statusRegion(status)}
              {privacy}
              {box}
            </div>
          )}
        </div>
        {/* under the frame, so under the box at the foot of a thread: the reader meets it at the page's end only */}
        <SiteFoot t={t} inert={covered} />
        {evTurn && (
          <EvidencePanel
            turn={evTurn}
            t={t}
            lang={lang}
            tab={tab}
            onTab={setTab}
            onClose={closeEvidence}
            place={evPlace}
            focus={evidence!.focus}
            storedNote={storedNote(evTurn)}
          />
        )}
      </main>
    </>
  );
}
