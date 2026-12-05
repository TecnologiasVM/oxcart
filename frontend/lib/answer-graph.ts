/*
 * The graph of one answer, read from the response alone: the answer, the sources it cites,
 * each cited card's printers, acts and stamps; apart, what was found and not cited. Only
 * relations the response holds are in it (answer -> cited source; card -> printer, act,
 * stamps). Nothing is fetched and no library lays it out.
 *
 * This module says what the graph holds, as a tree. The page draws it twice from the same
 * tree (app/components/ask/EvidencePanel.tsx): as a diagram of boxes joined by wires, each wire
 * drawn from where its two boxes are found to be, and as a nested list.
 */
import { markOf } from "./ask";
import type { AskAnswer, Issue, WrittenAnswer } from "./ask";
import { actLine, sourceTitle } from "./evidence-text";
import type { Lang } from "./i18n";

export type GraphWords = {
  lang: Lang;
  page: string;
  catalogueCard: string;
  gFound: string;
  gFoundOnly: string;
};

/** Where a box of the graph leads, inside Evidence: a cited source ("Sources"), or a card that was found ("Cards and passages"). */
export type Target = { tab: "sources"; n: number } | { tab: "found"; index: number };

/** A catalogue card: cited (with its mark) or only found. `label` is what the mark says ("C1", or its number). */
export type TreeIssue = {
  mark?: number; label?: string; title: string; id: string; printers: string[]; acts: string[]; stamps: string[]; target: Target;
};
export type TreeSource =
  | { kind: "issue"; issue: TreeIssue }
  | { kind: "doc"; mark: number; label: string; title: string; target: Target };
export type Tree = { answer: boolean; cited: TreeSource[]; found: TreeIssue[]; foundLabel: string };

function treeIssue(issue: Issue, lang: Lang, target: Target, mark?: number, label?: string): TreeIssue {
  const card = issue.card ?? {};
  return {
    mark,
    label,
    title: issue.title || issue.issue_id,
    id: issue.issue_id,
    printers: (card.printers ?? []).filter(Boolean),
    acts: (card.acts ?? []).map((act) => actLine(act, lang)),
    stamps: (card.stamps ?? []).map((s) => String(s.catalog_no ?? "")).filter(Boolean).slice(0, 24),
    target,
  };
}

export function answerGraph(evidence: AskAnswer, written: WrittenAnswer | undefined, words: GraphWords): Tree {
  const ok = written?.state === "ok" && (written.sources ?? []).length > 0;
  const tree: Tree = { answer: ok, cited: [], found: [], foundLabel: ok ? words.gFound : words.gFoundOnly };
  const citedIssues = new Set<number>();
  if (ok) {
    for (const source of written!.sources ?? []) {
      const issue = source.kind === "issue" ? evidence.issues[source.index] : undefined;
      const target: Target = { tab: "sources", n: source.n };
      if (issue) {
        citedIssues.add(source.index);
        tree.cited.push({ kind: "issue", issue: treeIssue(issue, words.lang, target, source.n, markOf(source)) });
      } else {
        tree.cited.push({ kind: "doc", mark: source.n, label: markOf(source), title: sourceTitle(source, evidence, words), target });
      }
    }
  }
  // what was found and not cited stands apart, with nothing joining it to the answer
  evidence.issues.forEach((issue, index) => {
    if (!citedIssues.has(index)) tree.found.push(treeIssue(issue, words.lang, { tab: "found", index }));
  });
  return tree;
}
