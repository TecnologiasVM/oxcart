"""The figures a shown passage names, as the page may show them.

The literature was read from scans, and a figure on a scanned page was cropped to a file of its own,
named ``<document>_page_N_figure_M.png``. The stored text of a passage names the crops of its page
(a Markdown image, ``![Figure](figures/<name>)``); ``passage_text.tidy`` drops those references from the
text that is shown, and this module reads them.

A crop is never named to the page by its own name. Its public name is a digest: the first 20 hex
characters of the SHA-256 of the name normalised to NFC. The figures host serves ``<digest>.png``.

A figure is named only when its digest is in the list the backend ships with (``data/figures.tsv``:
digest, width, height and class, one line each, no name) and not in ``FIGURES_REMOVED``. Without
``FIGURES_BASE`` figures are off: nothing is named, and the response is what it was before figures.

Class A is a stamp; class B a cover or a postal marking. The page builds its alt text from the class
and the figure's place; nothing that is shown or said about a figure is written by a model.

**Pictures found by description** (settings.FIGURE_SEARCH, off by default; ask_service.py). The store can
hold one object for each figure: the names below are its kind and its properties. Its vector was made from
a description a model wrote of the picture, offline; no word of a description is in the store, in this
service or on the page. ``described`` says which of the store's hits may be shown, and whether more of
them passed than are shown.

Some crops are the very same picture, pixel for pixel. ``data/figures-same.tsv``
lists them: a digest and the first digest of its group. Two digests of one group are one picture here. Two
different crops of one stamp (another scan, another size) are not told apart from two stamps.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

from app import settings

SHIPPED = Path(__file__).resolve().parent / "data" / "figures.tsv"
SAME = Path(__file__).resolve().parent / "data" / "figures-same.tsv"
# A figure object in the store (scripts/load_figures.py writes these names; a test holds the two files equal).
# None of its properties is read by the keyword search, and none is a property of a passage.
KIND_PROPERTY, KIND = "record_kind", "figure_record"
ID_PROPERTY, DOC_PROPERTY, PAGE_PROPERTY, CLASS_PROPERTY = "figure_id", "figure_doc", "figure_page", "figure_class"
DIGEST_CHARS = 20


def passages_vector(names, figures_vector: str) -> tuple[str | None, bool]:
    """Which of a collection's named vectors a passage search is to name when nobody has said:
    (the name, or None when none is to be named; whether it could be told).

    A collection with one vector, or with none that has a name, needs no name: the store searches the one it
    has. A collection with several refuses a search that names none. Then the passages' vector is the one
    that is not the figures' own (``figures_vector``), when exactly one is left; with two or more left, or
    none, it cannot be told and no name is given: the caller says so and does not guess.
    (eval/stores.py holds the same rule; a test holds the two equal.)"""
    names = [str(n) for n in (names or [])]
    if len(names) <= 1:
        return None, True
    others = [n for n in names if n != figures_vector]
    return (others[0], True) if len(others) == 1 else (None, False)
_DIGEST = re.compile(r"[0-9a-f]{20}")
# the target of a Markdown image, one level of parentheses allowed inside it (as passage_text reads it)
_IMAGE_TARGET = re.compile(r"!\[[^\]\n]*\]\(((?:[^()\n]|\([^()\n]*\))*)\)")


def digest(name: str) -> str:
    """The public name of a crop, without its extension."""
    return hashlib.sha256(unicodedata.normalize("NFC", name).encode("utf-8")).hexdigest()[:DIGEST_CHARS]


def read_list(path: Path) -> dict[str, tuple[int, int, str]]:
    """``{digest: (width, height, class)}`` from a list file. A line that does not hold all four is skipped."""
    known: dict[str, tuple[int, int, str]] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        parts = line.split("\t")
        if len(parts) != 4 or not _DIGEST.fullmatch(parts[0]) or parts[3] not in ("A", "B"):
            continue
        try:
            width, height = int(parts[1]), int(parts[2])
        except ValueError:
            continue
        if width > 0 and height > 0:
            known[parts[0]] = (width, height, parts[3])
    return known


@lru_cache(maxsize=1)
def shipped() -> dict[str, tuple[int, int, str]]:
    """The list the backend ships with, read once."""
    return read_list(SHIPPED)


def read_same(path: Path) -> dict[str, str]:
    """``{digest: the first digest of its group}`` from the list of crops that are the very same picture."""
    first: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        parts = line.split("\t")
        if len(parts) == 2 and _DIGEST.fullmatch(parts[0]) and _DIGEST.fullmatch(parts[1]):
            first[parts[0]] = parts[1]
    return first


@lru_cache(maxsize=1)
def same() -> dict[str, str]:
    """The shipped list of same pictures, read once."""
    return read_same(SAME)


def picture(d: str) -> str:
    """The picture a digest shows: the first digest of its group of same crops, or the digest itself."""
    return same().get(d, d)


def removed() -> frozenset[str]:
    """``FIGURES_REMOVED``: digests never named, whatever the list says."""
    return frozenset(d.strip().lower() for d in settings.FIGURES_REMOVED.split(",") if _DIGEST.fullmatch(d.strip().lower()))


def on() -> bool:
    """Figures are named only when the figures host is set (settings.figures_base_ok)."""
    return settings.figures_base_ok(settings.FIGURES_BASE)


def named(text: str) -> list[str]:
    """The file names the stored text refers to, in their order, each once."""
    names: list[str] = []
    for target in _IMAGE_TARGET.findall(text or ""):
        name = target.strip().strip("<>").rsplit("/", 1)[-1].strip()
        if name and name not in names:
            names.append(name)
    return names


def of_passage(text: str, known: dict[str, tuple[int, int, str]] | None = None) -> list[dict]:
    """The figures a stored passage names that may be shown: digest, pixel size and class.

    ``known`` is the list to check against (the shipped one by default). A name whose digest is
    not in it, or is in ``FIGURES_REMOVED``, is left out; a name is never returned.
    """
    known = shipped() if known is None else known
    gone = removed()
    out: list[dict] = []
    for name in named(text):
        d = digest(name)
        if d in gone or d not in known or any(f["id"] == d for f in out):
            continue
        width, height, kind = known[d]
        out.append({"id": d, "width": width, "height": height, "class": kind})
    return out


def described(hits: list[dict], taken: list[str], limit: int, known: dict[str, tuple[int, int, str]] | None = None) -> tuple[list[dict], bool]:
    """Of the figure search's hits, best first: (the pictures a response may show, at most ``limit``;
    whether another of the hits would have been shown had there been room).

    A hit is left out when its digest is not in the list (the shipped one by default) or is in
    ``FIGURES_REMOVED``, when its picture is one of ``taken`` (the digests the shown passages name), or
    when its picture was kept already: by ``picture``, so two crops with the very same pixels count once.
    What is returned of a hit: digest, pixel size and class from the list, and the document, the page and
    the similarity the store gave. Nothing else of the store's object is returned.

    The second value is true when, after ``limit`` pictures were kept, one more hit passes the same
    leaving-out. It is read from the hits given and from nothing else: no count is made, and what the store
    holds past the hits that were asked for is not known. False says only that none of these hits was left.
    """
    known = shipped() if known is None else known
    gone = removed()
    seen = {picture(d) for d in taken}
    out: list[dict] = []
    for hit in hits:
        d = str(hit.get("id") or "").strip().lower()
        if not _DIGEST.fullmatch(d) or d in gone or d not in known or picture(d) in seen:
            continue
        if len(out) >= limit:
            return out, True
        seen.add(picture(d))
        width, height, kind = known[d]
        out.append({"id": d, "width": width, "height": height, "class": kind,
                    "doc_id": hit.get("doc_id"), "page": hit.get("page"), "score": hit.get("score")})
    return out, False
