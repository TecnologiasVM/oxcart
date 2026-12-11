"use client";

/*
 * Evidence for one answer: four tabs (Graph, Sources, Cards and passages, How it was
 * made), three when no source was cited. From 1200 px of window it is beside the conversation,
 * which is then left 560 px or more, so an answer and the text it cites can be read together.
 * Narrower, it covers the thread from the bar down. Esc closes it.
 *
 * The panel names the question it belongs to, and stays on that answer while a new turn
 * arrives. What the model wrote (source titles, quotes) and what the stores returned
 * (passages, card facts) are text nodes only.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { answerGraph } from "@/lib/answer-graph";
import type { Target, Tree, TreeIssue } from "@/lib/answer-graph";
import { DEEP, markOf } from "@/lib/ask";
import type { AnswerSource, AskAnswer, DeepNote, IssueCard, ModelCall, WebSearchNote } from "@/lib/ask";
import { linkOf } from "@/lib/web";
import type { Turn } from "@/lib/conversation";
import { actLine, dateLabel, formatDate, sourceTitle } from "@/lib/evidence-text";
import { figureFailed, figureSrc, figuresOf, ratio, useFigureFailures } from "@/lib/figures";
import { modelName } from "@/lib/model-name";
import type { Labels, Lang } from "@/lib/i18n";
import { answered, figuresId, PANEL_ID, sourceId, Warn } from "./parts";

export type TabKey = "graph" | "sources" | "found" | "made";
/** Where Evidence opens: at a source (Sources), at a passage's figures (Cards and passages), or at its tab. */
export type PanelFocus = { source?: number; figures?: number; nonce: number };

type Props = {
  turn: Turn;
  t: Labels;
  lang: Lang;
  tab: TabKey;
  onTab: (tab: TabKey) => void;
  onClose: () => void;
  place: boolean; // it stands in the thread's place (no room beside it)
  focus: PanelFocus;
  storedNote: string | null;
};

const cardId = (turnId: string, index: number) => `ev-card-${turnId}-${index}`;

/** The tabs a turn has: Sources only when the answer cites something. */
export function tabsOf(turn: Turn): TabKey[] {
  return !turn.writing && answered(turn.written) ? ["graph", "sources", "found", "made"] : ["graph", "found", "made"];
}

export default function EvidencePanel({ turn, t, lang, tab, onTab, onClose, place, focus, storedNote }: Props) {
  const panel = useRef<HTMLElement | null>(null);
  const tabs = tabsOf(turn);
  const current = tabs.includes(tab) ? tab : "graph";
  const ok = tabs.includes("sources");
  const names: Record<TabKey, [string, string]> = { graph: t.tabGraph, sources: t.tabSources, found: t.tabFound, made: ok ? t.tabMade : t.tabSearched };

  // opened: focus the source or the figures it was opened at, or the tab it shows
  const at = focus.source !== undefined || focus.figures !== undefined;
  useEffect(() => {
    const target = focus.source !== undefined
      ? document.getElementById(sourceId(turn.id, focus.source))
      : focus.figures !== undefined
        ? document.getElementById(figuresId(turn.id, focus.figures))
        : panel.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    const fold = target?.closest("details");
    if (fold) fold.open = true;
    target?.focus({ preventScroll: !at });
    if (at) target?.scrollIntoView({ block: "start" });
    // only a new request to open moves focus; a tab change by keyboard moves it itself
  }, [focus.nonce, turn.id]);

  // a node of the graph leads to its source or its card, inside the panel
  const [jump, setJump] = useState<{ id: string; seq: number } | null>(null);
  const jumped = useRef(false);
  const go = (target: Target) => {
    jumped.current = true;
    onTab(target.tab);
    const id = target.tab === "sources" ? sourceId(turn.id, target.n) : cardId(turn.id, target.index);
    setJump((j) => ({ id, seq: (j?.seq ?? 0) + 1 }));
  };
  useEffect(() => {
    if (!jump) return;
    const el = document.getElementById(jump.id);
    if (el instanceof HTMLDetailsElement) el.open = true;
    const target = el?.querySelector<HTMLElement>(":scope > summary") ?? el;
    target?.focus();
    el?.scrollIntoView({ block: "start" });
  }, [jump]);

  // another answer or another tab starts at its top
  useEffect(() => {
    if (jumped.current) {
      jumped.current = false; // a jump scrolls to its own target
      return;
    }
    if (at || !panel.current) return;
    const body = panel.current.querySelector<HTMLElement>(".evp__body");
    if (body) body.scrollTop = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn.id, current]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    onClose();
  };

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.indexOf(current);
    const next = e.key === "ArrowRight" ? (at + 1) % tabs.length
      : e.key === "ArrowLeft" ? (at - 1 + tabs.length) % tabs.length
      : e.key === "Home" ? 0
      : e.key === "End" ? tabs.length - 1
      : -1;
    if (next < 0) return;
    e.preventDefault();
    onTab(tabs[next]);
    document.getElementById(`ev-tab-${tabs[next]}`)?.focus();
  };

  return (
    <aside
      id={PANEL_ID}
      ref={panel}
      className={`evp${place ? " evp--place" : ""}`}
      aria-labelledby="evp-label evp-q"
      onKeyDown={onKeyDown}
      data-testid="evidence-panel"
      data-turn={turn.id}
    >
      <div className="evp__bar">
        <div className="evp__title">
          <p className="label" id="evp-label">{ok ? t.evFor : t.doorFound}</p>
          <p className="evp__q" id="evp-q" data-testid="evidence-question">{turn.question}</p>
        </div>
        <button type="button" className="ibtn evp__close" onClick={onClose} data-testid="evidence-close">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" /></svg>
          {t.close}
        </button>
      </div>
      <div className="tabs" role="tablist" aria-labelledby="evp-label" onKeyDown={onTabKey}>
        {tabs.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`ev-tab-${key}`}
            aria-selected={key === current}
            aria-controls={`ev-panel-${key}`}
            tabIndex={key === current ? 0 : -1}
            onClick={() => onTab(key)}
            data-testid={`tab-${key}`}
          >
            <span className="tab__long">{names[key][0]}</span>
            <span className="tab__short">{names[key][1]}</span>
          </button>
        ))}
      </div>
      <div className="evp__body">
        <section className="ev" role="tabpanel" id={`ev-panel-${current}`} aria-labelledby={`ev-tab-${current}`} tabIndex={0} data-testid={`ev-${current}`}>
          {current === "graph" && <GraphTab turn={turn} t={t} lang={lang} ok={ok} go={go} />}
          {current === "sources" && <SourcesTab turn={turn} t={t} />}
          {current === "found" && <FoundTab turn={turn} t={t} lang={lang} storedNote={storedNote} />}
          {current === "made" && <MadeTab turn={turn} t={t} ok={ok} />}
        </section>
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------- Graph

function GraphTab({ turn, t, lang, ok, go }: { turn: Turn; t: Labels; lang: Lang; ok: boolean; go: (target: Target) => void }) {
  const evidence = turn.answer!;
  const [view, setView] = useState<"graph" | "list">("graph");
  const title = ok ? t.evGraph : t.evGraphFound;
  const tree = answerGraph(evidence, ok ? turn.written : undefined, { ...t, lang });
  const empty = !ok && evidence.issues.length === 0;
  return (
    <>
      <div className="ev__hrow">
        <h3>{title}</h3>
        {!empty && (
          // the same graph as a diagram or as a list: a small switch, as the language's
          <div className="lang lang--mini" role="group" aria-label={t.view}>
            <button type="button" aria-pressed={view === "graph"} onClick={() => setView("graph")} data-testid="view-graph">{t.asGraph}</button>
            <span className="lang__sep" aria-hidden="true">/</span>
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")} data-testid="view-list">{t.asList}</button>
          </div>
        )}
      </div>
      {empty ? (
        evidence.mode.catalogue === "unavailable" ? <Warn inline alert={false} text={t.catalogueDown} /> : <p className="ev__lead">{t.gEmpty}</p>
      ) : (
        <>
          {!ok && turn.written && !turn.writing && <p className="ev__lead">{t.gNone}</p>}
          {view === "graph" ? <Diagram tree={tree} t={t} title={title} go={go} /> : <GraphList tree={tree} t={t} />}
        </>
      )}
    </>
  );
}

/** A wire with one elbow: out of a box's right edge, down or up a trunk, into the next box's left edge. */
const elbow = (x1: number, y1: number, tx: number, x2: number, y2: number) => {
  if (Math.abs(y2 - y1) < 1) return `M${x1},${y1} H${x2}`;
  const r = Math.min(8, Math.abs(y2 - y1) / 2);
  const d = y2 > y1 ? 1 : -1;
  return `M${x1},${y1} H${tx - r} Q${tx},${y1} ${tx},${y1 + d * r} V${y2 - d * r} Q${tx},${y2} ${tx + r},${y2} H${x2}`;
};
/** A wire that hangs: down from under a box, then into the next box's left edge. */
const drop = (x: number, y1: number, x2: number, y2: number) => `M${x},${y1} V${y2 - 8} Q${x},${y2} ${x + 8},${y2} H${x2}`;

/**
 * The diagram: the answer as an ink block at the left, a wire to each source it cites, and from a catalogue card
 * a thin wire to each of its relations (printed by, authorized by, its stamps). What was found and not cited
 * stands under a rule, dashed, with nothing joining it to the answer. Where the panel is narrow the same
 * diagram hangs from a trunk. The boxes are laid out by the page's own layout; the wires are then drawn from the
 * boxes' real positions, and drawn again whenever the diagram changes size.
 *
 * Only a box that leads somewhere takes focus (a source, a card that was found): the others are read, and the
 * list says the same.
 */
function Diagram({ tree, t, title, go }: { tree: Tree; t: Labels; title: string; go: (target: Target) => void }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [wires, setWires] = useState<{ w: number; h: number; paths: { d: string; cites: boolean; found: boolean }[] }>({ w: 0, h: 0, paths: [] });
  useLayoutEffect(() => {
    const dg = box.current;
    if (!dg) return;
    const draw = () => {
      if (!dg.getClientRects().length) return;
      const o = dg.getBoundingClientRect();
      const at = (el: Element) => {
        const b = el.getBoundingClientRect();
        return { l: b.left - o.left, r: b.right - o.left, b: b.bottom - o.top, m: (b.top + b.bottom) / 2 - o.top };
      };
      const narrow = getComputedStyle(dg).display === "block"; // the hanging form (globals.css)
      const rootEl = dg.querySelector(".dg__root");
      const root = rootEl ? at(rootEl) : null;
      const paths: { d: string; cites: boolean; found: boolean }[] = [];
      dg.querySelectorAll<HTMLElement>(".dn").forEach((node) => {
        const c = at(node);
        const found = node.classList.contains("dn--found");
        if (root && !found) paths.push({ d: narrow ? drop(root.l + 16, root.b, c.l, c.m) : elbow(root.r, root.m, root.r + 18, c.l, c.m), cites: true, found: false });
        node.parentElement?.querySelectorAll(".db").forEach((leaf) => {
          const k = at(leaf);
          paths.push({ d: narrow ? drop(c.l + 16, c.b, k.l, k.m) : elbow(c.r, c.m, c.r + 16, k.l, k.m), cites: false, found });
        });
      });
      setWires({ w: o.width, h: o.height, paths });
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(dg);
    document.fonts?.ready.then(draw);
    return () => observer.disconnect();
  }, [tree]);

  const node = (key: string, target: Target, name: string, found: boolean, inner: ReactNode) => (
    <div
      key={key} className={`dn${found ? " dn--found" : ""}`} role="button" tabIndex={0} aria-label={name} data-testid="graph-node"
      onClick={() => go(target)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        go(target);
      }}
    >
      {inner}
    </div>
  );
  const issue = (item: TreeIssue, key: string, found: boolean) => {
    const name = item.mark !== undefined
      ? `${t.source} ${item.label ?? item.mark}: ${item.title} (${item.id})`
      : `${tree.foundLabel}: ${item.title} (${item.id})`;
    const rels: [string, ReactNode][] = [
      ...item.printers.map((p): [string, ReactNode] => [t.gPrinter, p]),
      ...item.acts.map((a): [string, ReactNode] => [t.gAct, a]),
    ];
    return (
      <div className="dg__row" key={key}>
        {node(key, item.target, name, found, (
          <>
            {item.mark !== undefined && <b className="badge">{item.label ?? item.mark}</b>}
            <span>{item.title}<code>{item.id}</code></span>
          </>
        ))}
        {(rels.length > 0 || item.stamps.length > 0) && (
          <div className="dg__rels">
            {rels.map(([rel, text], i) => (
              <div className="dr" key={i}><span className="label">{rel}</span><div className={`db${found ? " db--found" : ""}`} data-testid="graph-leaf">{text}</div></div>
            ))}
            {item.stamps.length > 0 && (
              <div className="dr">
                <span className="label">{t.gStamps}</span>
                <div className={`db db--stamps${found ? " db--found" : ""}`} data-testid="graph-leaf">{item.stamps.map((n, i) => <code key={i}>{n}</code>)}</div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };
  return (
    <div ref={box} className={`dg${tree.answer ? "" : " dg--found"}`} role="group" aria-label={title} data-testid="graph-drawing">
      <svg className="dg__wires" width={wires.w} height={wires.h} aria-hidden="true">
        {wires.paths.map((p, i) => <path key={i} className={`w${p.cites ? " w--cites" : ""}${p.found ? " w--found" : ""}`} d={p.d} />)}
      </svg>
      {tree.answer && <div className="dg__root" data-testid="graph-root">{t.gAnswer}</div>}
      {tree.cited.length > 0 && (
        <div className="dg__col">
          {tree.cited.map((c) =>
            c.kind === "issue" ? issue(c.issue, `src-${c.issue.mark}`, false) : (
              <div className="dg__row" key={`src-${c.mark}`}>
                {node(`src-${c.mark}`, c.target, `${t.source} ${c.label}: ${c.title}`, false, <><b className="badge">{c.label}</b><span>{c.title}</span></>)}
              </div>
            ),
          )}
        </div>
      )}
      {tree.found.length > 0 && (
        // apart: the answer's block is centred on what it cites, and nothing joins it to these
        <div className="dg__col dg__col--found">
          {tree.answer && <p className="dg__found label">{tree.foundLabel}</p>}
          {tree.found.map((item, i) => issue(item, `found-${i}`, true))}
        </div>
      )}
    </div>
  );
}

function TreeIssueItem({ issue, t, rel }: { issue: TreeIssue; t: Labels; rel?: string }) {
  return (
    <li>
      {rel && <span className="tree__rel">{rel}</span>}
      <span className="tree__node">
        {issue.mark !== undefined && <b className="badge">{issue.label ?? issue.mark}</b>} {issue.title} <code>{issue.id}</code>
      </span>
      {(issue.printers.length > 0 || issue.acts.length > 0 || issue.stamps.length > 0) && (
        <ul>
          {issue.printers.map((p, i) => <li key={`p${i}`}><span className="tree__rel">{t.gPrinter}</span> {p}</li>)}
          {issue.acts.map((a, i) => <li key={`a${i}`}><span className="tree__rel">{t.gAct}</span> {a}</li>)}
          {issue.stamps.length > 0 && (
            <li><span className="tree__rel">{t.gStamps}</span> {issue.stamps.map((s, i) => <code key={i}>{s}</code>)}</li>
          )}
        </ul>
      )}
    </li>
  );
}

/** The same graph as a nested list. */
function GraphList({ tree, t }: { tree: Tree; t: Labels }) {
  return (
    <ul className="tree" data-testid="graph-list">
      {tree.answer && (
        <li>
          <span className="tree__node tree__node--answer">{t.gAnswer}</span>
          <ul>
            {tree.cited.map((c, i) =>
              c.kind === "issue" ? (
                <TreeIssueItem key={i} issue={c.issue} t={t} rel={t.gCites} />
              ) : (
                <li key={i}><span className="tree__rel">{t.gCites}</span><span className="tree__node"><b className="badge">{c.label}</b> {c.title}</span></li>
              ),
            )}
          </ul>
        </li>
      )}
      {tree.found.length > 0 && (
        <li className="tree__found">
          <span className="tree__head">{tree.foundLabel}</span>
          <ul>{tree.found.map((issue, i) => <TreeIssueItem key={i} issue={issue} t={t} />)}</ul>
        </li>
      )}
    </ul>
  );
}

// ---------------------------------------------------------------- Sources

function SourcesTab({ turn, t }: { turn: Turn; t: Labels }) {
  const sources = turn.written?.sources ?? [];
  return (
    <>
      <h3>{t.evSources}</h3>
      {sources.some((source) => source.kind === "web") && <p className="webnote" data-testid="ev-web-note">{t.webPagesNote}</p>}
      <ol className="src">
        {sources.map((source) =>
          source.kind === "web" ? (
            <WebSource key={source.n} source={source} id={sourceId(turn.id, source.n)} t={t} />
          ) : (
            <li key={source.n} id={sourceId(turn.id, source.n)} tabIndex={-1} data-testid="ev-source">
              <div className="src__head"><b className="badge">{markOf(source)}</b><span className="src__title">{sourceTitle(source, turn.answer, t)}</span></div>
              {source.quotes.length > 0 && <p className="src__for">{t.citedFor}</p>}
              {source.quotes.map((quote, i) => <blockquote key={i}>{quote}</blockquote>)}
            </li>
          ),
        )}
      </ol>
    </>
  );
}

/**
 * A web page the answer cites: its title, where it is from (the host, the site's tier when it is a known site,
 * and a link when the page has checked the address again: lib/web.ts, linkOf), the words it was cited for, and
 * the text the model was given of it, which is the text those words were looked for in. All of it is text.
 */
function WebSource({ source, id, t }: { source: AnswerSource; id: string; t: Labels }) {
  const href = linkOf(source.url);
  return (
    <li id={id} tabIndex={-1} data-testid="ev-source" data-kind="web">
      <div className="src__head"><b className="badge badge--web">{markOf(source)}</b><span className="src__title">{source.title}</span></div>
      <p className="src__web">
        {source.host && <span className="src__host" data-testid="ev-web-host">{source.host}</span>}
        {source.tier && <> · <span data-testid="ev-web-tier">{t.webTier[source.tier]}</span></>}
        {href && (
          <> · <a href={href} target="_blank" rel="noopener noreferrer" data-testid="ev-web-link">{t.webOpen} <span aria-hidden="true">↗</span><span className="vh"> ({t.webNew})</span></a></>
        )}
      </p>
      {source.quotes.length > 0 && <p className="src__for">{t.citedFor}</p>}
      {source.quotes.map((quote, i) => <blockquote key={i}>{quote}</blockquote>)}
      {source.text && (
        <>
          <p className="src__for">{t.webRead}</p>
          <p className="src__read" data-testid="ev-web-text">{source.text}</p>
        </>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- Cards and passages

const present = (v: unknown) => v !== null && v !== undefined && v !== "";

function CardFacts({ card, t, lang }: { card: IssueCard; t: Labels; lang: Lang }) {
  const dates = Object.entries(card.dates ?? {}).filter(([, v]) => present(v));
  const printers = (card.printers ?? []).filter(Boolean);
  const acts = card.acts ?? [];
  const stamps = (card.stamps ?? []).slice(0, 24);
  return (
    <>
      {(dates.length > 0 || printers.length > 0 || card.perforation || acts.length > 0) && (
        <dl className="facts">
          {dates.length > 0 && (
            <>
              <dt>{t.dates}</dt>
              <dd className="stack">{dates.map(([k, v]) => <span key={k}>{dateLabel(k, t.dateNames)}: {formatDate(String(v), lang)}</span>)}</dd>
            </>
          )}
          {printers.length > 0 && <><dt>{t.printers}</dt><dd>{printers.join("; ")}</dd></>}
          {card.perforation && <><dt>{t.perforation}</dt><dd>{card.perforation}</dd></>}
          {acts.length > 0 && <><dt>{t.acts}</dt><dd className="stack">{acts.map((a, i) => <span key={i}>{actLine(a, lang)}</span>)}</dd></>}
        </dl>
      )}
      {stamps.length > 0 && (
        <div className="table-scroll">
          <table className="stamps">
            <caption>{(card.stamps ?? []).length} {t.stamps}</caption>
            <thead>
              <tr><th scope="col">{t.no}</th><th scope="col">{t.value}</th><th scope="col">{t.colour}</th><th scope="col" className="r">{t.quantity}</th></tr>
            </thead>
            <tbody>
              {stamps.map((s, i) => (
                <tr key={i}>
                  <th scope="row">{present(s.catalog_no) ? s.catalog_no : "–"}</th>
                  <td>{present(s.value) ? [s.value, s.unit].filter(present).join(" ") : "–"}</td>
                  <td>{present(s.color) ? s.color : "–"}</td>
                  <td className="r">{present(s.quantity) ? s.quantity : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function FoundTab({ turn, t, lang, storedNote }: { turn: Turn; t: Labels; lang: Lang; storedNote: string | null }) {
  useFigureFailures(); // a picture whose file fails leaves its passage's figures, and their block when none is left
  const evidence = turn.answer!;
  const sources = !turn.writing && answered(turn.written) ? turn.written?.sources ?? [] : [];
  // what the mark of a cited card or passage says: the source's id in a structured answer, its number otherwise
  const cited = (kind: string, index: number) => {
    const source = sources.find((s) => s.kind === kind && s.index === index);
    return source ? markOf(source) : undefined;
  };
  const own = evidence.searches?.[0]?.lang; // the question's language, when the literature was searched in both
  return (
    <>
      <h3>{t.evFound}</h3>
      {storedNote && <p className="ev__lead" data-testid="ev-stored-note">{storedNote}</p>}
      {evidence.mode.embedding !== "ok" && <Warn inline alert={false} text={t.modeKeyword} />}
      <h4 className="ev__sub">{t.catalogue}</h4>
      {evidence.mode.catalogue === "unavailable" ? (
        <Warn inline alert={false} text={t.catalogueDown} testId="catalogue-down" />
      ) : evidence.issues.length === 0 ? (
        <p className="ev__none">{t.noIssues}</p>
      ) : (
        evidence.issues.map((issue, i) => {
          const n = cited("issue", i);
          const card = issue.card;
          const head = (
            <>
              {n !== undefined && <b className="badge">{n}</b>}
              <span className="ev-card__text">
                <span className="ev-card__title">{issue.title || issue.issue_id}</span>
                <span className="ev-card__meta"><code>{issue.issue_id}</code> · {t.matchedBy} {issue.matched_by.join(", ")}</span>
              </span>
            </>
          );
          const hasFacts = card && (Object.values(card.dates ?? {}).some(present) || (card.printers ?? []).length || card.perforation || (card.acts ?? []).length || (card.stamps ?? []).length);
          return hasFacts ? (
            <details key={issue.issue_id} id={cardId(turn.id, i)} className="ev-card" open={n !== undefined} data-testid="card">
              <summary>{head}</summary>
              <div className="ev-card__body"><CardFacts card={card!} t={t} lang={lang} /></div>
            </details>
          ) : (
            <div key={issue.issue_id} id={cardId(turn.id, i)} tabIndex={-1} className="ev-card ev-card--flat" data-testid="card"><div className="ev-card__head">{head}</div></div>
          );
        })
      )}
      <h4 className="ev__sub">{t.literature}</h4>
      {evidence.mode.literature === "unavailable" ? (
        <Warn inline alert={false} text={t.literatureDown} testId="literature-down" />
      ) : evidence.passages.length === 0 ? (
        <p className="ev__none">{t.noPassages}</p>
      ) : (
        evidence.passages.map((p, i) => {
          const n = cited("passage", i);
          const figs = figuresOf(p);
          return (
            <details key={i} className="ev-card ev-passage" open={n !== undefined} data-testid="passage">
              <summary>
                {n !== undefined && <b className="badge">{n}</b>}
                <span className="ev-card__text">
                  <span className="ev-passage__doc">{p.doc_id ?? "?"}</span>
                  <span className="ev-passage__page">{t.page} {p.page ?? "?"}</span>
                  {figs.length > 0 && <span className="ask-chip ask-chip--fig" data-testid="passage-figures-count">{t.nFigures(figs.length)}</span>}
                  {p.clipped && <span className="ask-chip">{t.clipped}</span>}
                  {p.lang && own && p.lang !== own && <span className="ask-chip" data-testid="passage-lang">{t.passageIn(p.lang)}</span>}
                </span>
              </summary>
              <div className="ev-card__body">
                {p.text ? <p className="ev-passage__text" lang={p.lang ?? undefined}>{p.text}</p> : <p className="ev__none" data-testid="passage-no-text">{t.noText}</p>}
                {typeof p.read_chars === "number" && p.read_chars > p.text.length && <p className="ev__none" data-testid="passage-read-more">{t.readMore(p.read_chars)}</p>}
              </div>
              {figs.length > 0 && (
                // under the text, at their own size: never enlarged, narrowed only to the panel's width
                <div className="pfigs" id={figuresId(turn.id, i)} tabIndex={-1} role="group" aria-labelledby={`${figuresId(turn.id, i)}-h`} data-testid="passage-figures">
                  <p className="label" id={`${figuresId(turn.id, i)}-h`}>{t.pfigs((p.doc_id ?? "?").trim(), p.page ?? "?")}</p>
                  <ul>
                    {figs.map((f, k) => {
                      const src = figureSrc(f.id);
                      return src ? (
                        <li key={f.id}>
                          <img src={src} width={f.width} height={f.height} style={ratio(f)} loading="lazy" decoding="async" alt={t.figAlt(k + 1, figs.length, t.figKind[f.class])} onError={() => figureFailed(f.id)} data-testid="figure" />
                        </li>
                      ) : null;
                    })}
                  </ul>
                </div>
              )}
            </details>
          );
        })
      )}
    </>
  );
}

// ---------------------------------------------------------------- How it was made

const issueScore = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(Math.round(v * 10_000) / 10_000));

function CallLine({ call, t }: { call?: ModelCall; t: Labels }) {
  if (!call) return null;
  return (
    <dl className="ev-kv">
      <div><dt>{t.call}</dt><dd>{call.purpose}</dd></div>
      {call.model && <div><dt>{t.callModel}</dt><dd>{modelName(call.model)}</dd></div>}
      <div><dt>{t.state}</dt><dd>{call.state}</dd></div>
      <div><dt>s</dt><dd>{call.seconds}</dd></div>
      <div><dt>{t.tokensIn}</dt><dd>{call.input_tokens}</dd></div>
      <div><dt>{t.tokensOut}</dt><dd>{call.output_tokens}</dd></div>
    </dl>
  );
}

/**
 * Who wrote the answer, when the backend says it (two writers in order): the model's name and, when it was the
 * second one, why. Then every call that was made to write: with two writers, a first one that failed and the
 * second one's.
 */
function Writing({ turn, t }: { turn: Turn; t: Labels }) {
  const writer = turn.written?.writer;
  return (
    <>
      {writer && <p data-testid="written-by">{t.writtenBy(modelName(writer.model))}</p>}
      {writer?.second && <p data-testid="second-wrote">{t.secondWrote[writer.why ?? "not_available"] ?? t.secondWrote.not_available}</p>}
      {(turn.calls ?? []).filter((c) => c.purpose === "write").map((c, i) => <CallLine key={i} call={c} t={t} />)}
    </>
  );
}

function Timings({ evidence, t }: { evidence: AskAnswer; t: Labels }) {
  const rows = ([["embedding_ms", t.embedding], ["catalogue_ms", t.catalogueT], ["literature_ms", t.literatureT], ["total_ms", t.total]] as const)
    .filter(([key]) => typeof evidence.timings?.[key] === "number");
  if (!rows.length) return null;
  return <dl className="ev-kv">{rows.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{evidence.timings[key]} ms</dd></div>)}</dl>;
}

const SERVICE_NAMES: Record<string, string> = { perplexity: "Perplexity", tavily: "Tavily" };

/**
 * What the web search did for this question (the web inside the answer): which search ran and how many pages
 * the model was given, or why none was; which service was asked first when it could not answer; then the
 * counts. When no page was read it says that what follows was written from the catalogue and the literature
 * alone.
 */
function WebStep({ note, t, deep = false }: { note: WebSearchNote; t: Labels; deep?: boolean }) {
  const services = (note.providers ?? []).map((name) => SERVICE_NAMES[name]).join(", ");
  return (
    <li data-testid="step-web">
      <h4>{t.stepWeb}</h4>
      {/* a deep answer: several searches, with queries made from the question, and pages opened whole */}
      {note.search && (deep
        ? <p data-testid="web-ran" data-search={note.search}>{t.webRanDeep(note.searches ?? 1, services)}</p>
        : <p data-testid="web-ran" data-search={note.search}>{t.webRan[note.search]}</p>)}
      {!deep && note.fallback_from && (
        <p data-testid="web-fallback" data-from={note.fallback_from}>{t.webFallback(SERVICE_NAMES[note.fallback_from])}</p>
      )}
      {note.search && !note.why && <p data-testid="web-pages">{t.webPages(note.returned, note.read)}</p>}
      {deep && note.search && <p data-testid="web-opened">{t.webOpened(note.opened ?? 0)}</p>}
      {note.why && <p data-testid="web-none" data-why={note.why}>{t.webNone[note.why] ?? t.webNoneOther}</p>}
      {note.read === 0 && <p data-testid="web-alone">{t.webAlone}</p>}
      {note.search && (
        <dl className="ev-kv">
          <div><dt>{t.cWebReturned}</dt><dd>{note.returned}</dd></div>
          <div><dt>{t.cWebRead}</dt><dd>{note.read}</dd></div>
          {note.dropped.site > 0 && <div><dt>{t.cWebSite}</dt><dd>{note.dropped.site}</dd></div>}
          {note.dropped.gate > 0 && <div><dt>{t.cWebGate}</dt><dd>{note.dropped.gate}</dd></div>}
          {note.dropped.repeated > 0 && <div><dt>{t.cWebRepeated}</dt><dd>{note.dropped.repeated}</dd></div>}
          {note.dropped.per_site > 0 && <div><dt>{t.cWebPerSite}</dt><dd>{note.dropped.per_site}</dd></div>}
          {note.dropped.unusable > 0 && <div><dt>{t.cWebUnusable}</dt><dd>{note.dropped.unusable}</dd></div>}
        </dl>
      )}
    </li>
  );
}

/**
 * What the deep steps did before the writer. The plan: the names it gave the parts of the question, as text, or
 * why there was none, and how many searches were made. The sources: how many a model read, kept and passed on.
 */
function DeepPlan({ note, web, t }: { note: DeepNote; web?: WebSearchNote; t: Labels }) {
  return (
      <li data-testid="step-plan">
        <h4>{t.stepPlanned}</h4>
        {note.plan === "ok" && note.facets.length > 0 ? (
          <>
            <p>{t.deepFacets}</p>
            <p className="facets" data-testid="deep-facets">{note.facets.join(" · ")}</p>
          </>
        ) : (
          <p data-testid="deep-no-plan" data-why={note.plan}>{note.plan === "out_of_scope" ? t.deepOutOfScope : t.deepNoPlan}</p>
        )}
        <p data-testid="deep-searches">{t.deepSearches(note.corpus_searches, web?.searches ?? 0)}</p>
        {note.rounds > 1 && <p data-testid="deep-rounds">{t.deepRounds}</p>}
      </li>
  );
}

function DeepGraded({ note, t }: { note: DeepNote; t: Labels }) {
  return (
      <li data-testid="step-graded">
        <h4>{t.stepGraded}</h4>
        {note.floor !== undefined && note.floor > 0 && <p data-testid="deep-floor">{t.deepFloor(note.floor)}</p>}
        <p data-testid="deep-graded">
          {note.floor !== undefined ? t.deepGradedBeside(note.graded, note.kept, note.to_writer) : t.deepGraded(note.graded, note.kept, note.to_writer)}
        </p>
        {note.grader !== undefined && note.grader !== "ok" && <p data-testid="deep-not-graded">{t.deepNotGraded}</p>}
      </li>
  );
}

function MadeTab({ turn, t, ok }: { turn: Turn; t: Labels; ok: boolean }) {
  const evidence = turn.answer!;
  const written = turn.written;
  const deep = written?.mode === "deep";
  const call = (purpose: string) => (turn.calls ?? []).find((c) => c.purpose === purpose);
  const keyword = evidence.mode.embedding !== "ok";
  const also = evidence.searches?.[1]; // the question in the other language
  const counts = written?.counts;
  return (
    <>
      <h3>{ok ? t.evMade : t.evMadeNone}</h3>
      {/* the mode is named when the answer says it, or when this build offers the choice */}
      {written && !turn.writing && (deep || DEEP) && <p className="made__mode" data-testid="made-mode" data-mode={deep ? "deep" : "quick"}>{t.madeMode[deep ? "deep" : "quick"]}</p>}
      <ol className="made">
        {(turn.rewritten || also || call("rewrite")) && (
          <li data-testid="step-rewrite">
            <h4>{t.stepRewritten}</h4>
            {turn.rewritten && <p>{t.searchedAs} “{evidence.question}”</p>}
            {also && <p>{t.searchedAlso(also.lang)} <span lang={also.lang}>“{also.question}”</span></p>}
            <CallLine call={call("rewrite")} t={t} />
          </li>
        )}
        {deep && written?.deep && !turn.writing && <DeepPlan note={written.deep} web={written.web_search} t={t} />}
        <li>
          <h4>{t.stepSearched}</h4>
          <p data-testid="mode-line" data-mode={keyword ? "keyword" : "vector"}>{keyword ? t.modeKeyword : t.modeVector}</p>
          {also && <p data-testid="fused-line">{t.fused}</p>}
          {(evidence.searches ?? []).filter((s) => s.state === "unavailable").map((s) => (
            <p key={s.lang} data-testid="search-down">{t.searchDown(s.lang)}</p>
          ))}
          <dl className="ev-kv">
            {Object.entries(evidence.mode).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}
          </dl>
          <Timings evidence={evidence} t={t} />
        </li>
        {written?.web_search && !turn.writing && <WebStep note={written.web_search} t={t} deep={deep} />}
        {deep && written?.deep && !turn.writing && <DeepGraded note={written.deep} t={t} />}
        {ok && (
          <li>
            <h4>{t.stepWritten}</h4>
            <Writing turn={turn} t={t} />
          </li>
        )}
        {ok && counts && (
          <li>
            <h4>{t.stepChecked}</h4>
            <dl className="ev-kv">
              <div><dt>{t.cWritten}</dt><dd>{counts.sentences}</dd></div>
              <div><dt>{t.cRemoved}</dt><dd>{counts.sentences_without_citation}</dd></div>
              {counts.units_in_another_language !== undefined && <div><dt>{t.cOtherLang}</dt><dd>{counts.units_in_another_language}</dd></div>}
              {counts.units_repeated !== undefined && <div><dt>{t.cRepeated}</dt><dd>{counts.units_repeated}</dd></div>}
              {counts.units_not_stated !== undefined && <div data-testid="count-not-stated"><dt>{t.cNotStated}</dt><dd>{counts.units_not_stated}</dd></div>}
              <div><dt>{t.cShown}</dt><dd>{written?.sentences?.length ?? 0}</dd></div>
              <div><dt>{t.cCitations}</dt><dd>{counts.citations}</dd></div>
              <div><dt>{t.cNotHold}</dt><dd>{counts.citations_that_do_not_hold}</dd></div>
            </dl>
            {written?.stated_check !== undefined && written.stated_check !== "ok" && <p data-testid="stated-not-read">{t.statedNotRead}</p>}
            <CallLine call={call("verify")} t={t} />
          </li>
        )}
        {!ok && written && !turn.writing && (
          <li>
            <h4>{t.stepWritten}</h4>
            <p>{written.state === "not_covered" ? t.notWritten : written.state === "unstated" ? t.writtenUnstated : t.writtenNone}</p>
            <dl className="ev-kv"><div><dt>{t.state}</dt><dd>{written.state}</dd></div></dl>
            <Writing turn={turn} t={t} />
          </li>
        )}
      </ol>
      {evidence.issues.length > 0 && (
        <div className="table-scroll">
          <table className="scores">
            <caption>{t.issueMatch}</caption>
            <thead><tr><th scope="col">{t.catalogue}</th><th scope="col">{t.matchedBy}</th><th scope="col" className="r">{t.score}</th></tr></thead>
            <tbody>
              {evidence.issues.map((issue) => (
                <tr key={issue.issue_id}><th scope="row">{issue.title || issue.issue_id}</th><td>{issue.matched_by.join(", ")}</td><td className="r">{issueScore(issue.score)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {evidence.passages.length > 0 && (
        <div className="table-scroll">
          <table className="scores">
            <caption>{t.passageScore}</caption>
            <thead><tr><th scope="col">{t.literature}</th><th scope="col" className="r">{t.score}</th></tr></thead>
            <tbody>
              {evidence.passages.map((p, i) => (
                <tr key={i}><th scope="row">{p.doc_id ?? "?"}, {t.page} {p.page ?? "?"}</th><td className="r">{p.score ?? "–"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="scorenote">{t.scoreNote}</p>
    </>
  );
}
