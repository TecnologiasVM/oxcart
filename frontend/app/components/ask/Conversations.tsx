"use client";

/*
 * The conversations kept in this browser: a rail beside the thread while the thread keeps about
 * 560 px (from 1000 px of window), and below that the same list in the thread's place, opened and
 * closed from the bar ("Conversations"; on a phone, the menu). It never floats over the thread.
 *
 * Each conversation is named by its first question, in the visitor's own words and as text:
 * no model call, and nothing a model wrote. The open one is marked by a bar, a paper of its own and
 * a heavier weight, never by colour alone. The list scrolls above the foot, which stays at the
 * bottom, in two groups when it holds both, "Today" and "Earlier" ("New" is always in the bar).
 * The foot says where the conversations are kept and holds "Privacy" (inside a conversation; on
 * the first screen that link is in the question box) and "Delete all".
 *
 * Where the bar has no room for them (the phone's menu, and up to 760 px) the two pages and the
 * language stand under the list.
 */
import type { RefObject } from "react";
import type { Conversation, Keeping } from "@/lib/conversation";
import { lastAt } from "@/lib/conversation";
import type { Labels, Lang } from "@/lib/i18n";
import { Confirm, HOW_URL, KeepNote, LangSwitch, PRIVACY_ID, REPO_URL } from "./parts";

export const RAIL_ID = "conversations";

type Props = {
  t: Labels;
  lang: Lang;
  setLang: (lang: Lang) => void;
  list: Conversation[];
  current: string;
  keeping: Keeping;
  place: boolean; // it stands in the thread's place (no room beside it)
  behind: boolean; // Evidence stands in the thread's place: the list is out of reach behind it
  confirmAll: boolean;
  deleteAllRef: RefObject<HTMLButtonElement | null>;
  privacy?: { open: boolean; show: (opener: HTMLElement) => void }; // inside a conversation the link to the privacy text is here
  onOpen: (id: string) => void;
  onNew: () => void;
  onHide: () => void;
  onClose: () => void;
  onAskDeleteAll: () => void;
  onDeleteAll: () => void;
  onKeepAll: () => void;
};

const sameDay = (iso: string, now: Date) => {
  const d = new Date(iso);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};

export default function Conversations(props: Props) {
  const { t, list, current, keeping, place, confirmAll, deleteAllRef } = props;

  const now = new Date();
  const today = list.filter((c) => sameDay(lastAt(c), now));
  const earlier = list.filter((c) => !sameDay(lastAt(c), now));
  const groups: [string | null, Conversation[]][] = today.length && earlier.length
    ? [[t.today, today], [t.earlier, earlier]]
    : [[null, list]];

  const item = (c: Conversation) => (
    <li key={c.id}>
      <button
        type="button"
        className="rail__item"
        aria-current={c.id === current ? "true" : undefined}
        onClick={() => props.onOpen(c.id)}
        data-testid="conversation"
      >
        {c.id === current && <span className="vh">{t.current}: </span>}
        <span className="rail__t">{c.turns[0]?.question}</span>
      </button>
    </li>
  );

  return (
    <div
      id={RAIL_ID}
      className={`rail${place ? " rail--place" : ""}`}
      inert={props.behind}
      data-testid="rail"
      onKeyDown={(e) => {
        if (!place || e.key !== "Escape") return;
        e.preventDefault();
        props.onClose();
      }}
    >
      <nav className="rail__scroll" aria-labelledby="rail-h">
        <div className="rail__head">
          <h2 id="rail-h" className="label">{t.convs}</h2>
          <button type="button" className="rail__hide" aria-expanded="true" aria-controls={RAIL_ID} onClick={props.onHide} data-testid="rail-hide">
            <span aria-hidden="true">«</span>{t.hideRail}<span className="vh"> ({t.convs})</span>
          </button>
        </div>
        <button type="button" className="newbtn" onClick={props.onNew} data-testid="new-conversation">
          <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 0v14M0 7h14" stroke="currentColor" strokeWidth="1.6" /></svg>
          <span>{t.newConv}</span>
        </button>
        {keeping !== "kept" && <KeepNote text={keeping === "full" ? t.noRoom : t.notKept} />}
        <ol className="rail__list" data-testid="conversation-list">
          {groups.map(([name, items]) =>
            name ? (
              <li key={name} className="rail__group">
                <h3 className="label">{name}</h3>
                <ol>{items.map(item)}</ol>
              </li>
            ) : (
              items.map(item)
            ),
          )}
        </ol>
        {/* the pages and the language, where the bar has no room for them */}
        <ul className="rail__rows" data-testid="menu-pages">
          <li><a href={HOW_URL}><span>{t.how}</span><span aria-hidden="true">→</span></a></li>
          <li><a href={REPO_URL}><span>{t.code}</span><span aria-hidden="true">↗</span></a></li>
        </ul>
        <div className="rail__setting">
          <span className="label">{t.langLabel}</span>
          <LangSwitch t={t} lang={props.lang} setLang={props.setLang} seg />
        </div>
      </nav>
      <div className="rail__foot">
        {confirmAll ? (
          <Confirm text={t.delAllAsk(list.length)} yes={t.delAllYes} no={t.delAllNo} onYes={props.onDeleteAll} onNo={props.onKeepAll} testId="confirm-all" />
        ) : (
          <>
            {keeping !== "blocked" && <p>{t.kept}</p>}
            <div className="rail__links">
              {props.privacy && (
                <button
                  type="button" className="textlink" aria-expanded={props.privacy.open} aria-controls={PRIVACY_ID}
                  onClick={(e) => props.privacy!.show(e.currentTarget)} data-testid="privacy-link"
                >
                  {t.privacy}
                </button>
              )}
              {keeping !== "blocked" && list.length > 0 && (
                <button type="button" ref={deleteAllRef} className="textlink" onClick={props.onAskDeleteAll} data-testid="delete-all">{t.delAll}</button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
