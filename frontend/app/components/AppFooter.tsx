/*
 * AppFooter.tsx — the site footer of the research tools (Server Component, pure markup).
 *
 * States what the service is and is not, and who built it. Rendered once in app/layout.tsx. The question page and
 * "How it works" draw their own foot, in the page's language (components/ask/parts.tsx, SiteFoot),
 * and this one is not shown on them (globals.css).
 */
const REPO_URL = "https://github.com/TecnologiasVM/oxcart";
const HOW_URL = "/how-it-works";
const COMPANY_URL = "https://tecnologiasvm.com";

export function AppFooter() {
  return (
    <footer className="site-foot">
      <div className="container">
        <div className="site-foot__bar">
          <span className="mono muted" lang="en">
            Oxcart · open-source research service · answers written from the evidence it shows
          </span>
          <span className="site-foot__links" lang="en">
            <a className="mono muted" href={HOW_URL}>
              How it works
            </a>
            <a className="mono muted" href={REPO_URL} target="_blank" rel="noreferrer">
              Source · MIT
            </a>
            <span className="mono muted">
              Built by{" "}
              <a className="mono muted" href={COMPANY_URL} target="_blank" rel="noreferrer">
                Tecnologías VM
              </a>
            </span>
          </span>
        </div>
      </div>
    </footer>
  );
}

export default AppFooter;
