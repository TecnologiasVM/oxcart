import Link from "next/link";

/*
 * AppHeader.tsx — the one bar on top of every page (Server Component, pure markup).
 *
 * The brand, a "demo" tag, and two places a page fills with its own controls, in the visitor's
 * language: `#masthead-start`, before the brand (the question page puts "Conversations" there, which
 * is the menu on a phone), and `#masthead-page`, at the right (the page links, the language and,
 * on the question page, "New"). Section navigation of the research tools lives in
 * app/research/ResearchNav.tsx.
 */
/* The hosted site ships the question page only; the explorer is local research tooling. */
const HOSTED = process.env.NEXT_PUBLIC_HOSTED === "1";

export function AppHeader() {
  return (
    <header className="masthead">
      <div className="masthead__bar">
        <div id="masthead-start" className="masthead__start" />
        <Link className="brand" href="/">
          <span className="brand__type">
            {/* the tag belongs to the name: it stands on the name's line at every width, and the line under
                the name runs below both. After the whole block, that line's width would push it away. */}
            <span className="brand__top">
              <span className="brand__name">Oxcart</span>
              <span className="demo-tag mono mono-muted" data-testid="demo-tag">
                Demo
              </span>
            </span>
            {/* in English whatever the page's language: marked so */}
            <span className="brand__sub" lang="en">Costa Rica philately · knowledge graph</span>
          </span>
        </Link>
        {!HOSTED && (
          <Link className="mono masthead__research" href="/research" data-testid="research-link">
            Research tools
          </Link>
        )}
        <div id="masthead-page" className="masthead__page" />
      </div>
    </header>
  );
}

export default AppHeader;
