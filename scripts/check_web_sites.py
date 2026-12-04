"""Ask every site of the web sites file once: does it exist?

    python scripts/check_web_sites.py          (in the project's environment, as the backend runs)

The file (backend/app/data/web_sites.txt) names the sites the web inside the answer knows, by tier. A person
edits it; this script is run after an edit. A site exists when its name resolves and a server answers an https
request for it, or for it with "www." in front: with any status, since many sites refuse a script and still
exist. One line a site; the exit status is 1 when a site does not answer.

It needs the network and no key. It is not a test: the backend's tests read the file and never the network.
"""

from __future__ import annotations

import socket
import ssl
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "backend"), str(ROOT)]
from app.web_search import SITES_FILE, Sites  # noqa: E402

TIMEOUT_SECONDS = 12


def answers(domain: str) -> str:
    """"" when the site exists, or what went wrong."""
    wrong = ""
    for host in (domain, f"www.{domain}"):
        try:
            socket.getaddrinfo(host, 443)
        except OSError:
            wrong = wrong or "the name does not resolve"
            continue
        request = urllib.request.Request(f"https://{host}/", method="GET", headers={"User-Agent": "Mozilla/5.0 (a site check)"})
        try:
            urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS, context=ssl.create_default_context()).close()
            return ""
        except urllib.error.HTTPError:
            return ""                       # a server answered: the site exists, whatever it thinks of a script
        except Exception as exc:
            wrong = type(exc).__name__
    return wrong


def main() -> int:
    sites = Sites.read(SITES_FILE)
    missing = 0
    for tier, domain, anywhere in sites.entries:
        wrong = answers(domain)
        missing += bool(wrong)
        print(f"{'ok     ' if not wrong else 'MISSING'}  {tier:<10}  {domain}{'  (any ending)' if anywhere else ''}"
              + (f"  {wrong}" if wrong else ""))
    print(f"{len(sites.entries)} sites, {missing} that did not answer")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
