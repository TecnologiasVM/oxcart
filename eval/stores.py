"""Connections for the eval. Read-only use; nothing here prints a credential.

Which Weaviate is used comes from the environment:

    WEAVIATE_URL set          a Weaviate Cloud cluster (with WEAVIATE_API_KEY)
    otherwise                 the instance in oxcart/config.py
                              (WEAVIATE_HOST, WEAVIATE_HTTP_PORT, WEAVIATE_GRPC_PORT, WEAVIATE_API_KEY)
    OXCART_COLLECTION         collection name (default "Oxcart")
    EVAL_VECTOR_NAME          the named vector to search. Unset: a collection with one vector is
                              searched with no name; in a collection with several (the figures
                              loaded beside the passages, scripts/load_figures.py) the one that is
                              not the figures' is taken; when that cannot be told, the run stops
                              and asks for this name. A store refuses a vector search that names
                              none when the collection has several.

The OpenAI key is never passed to Weaviate from here: the eval makes the question's
embedding itself (eval/embed.py) and sends the vector.
"""

from __future__ import annotations

import os
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

# Which test set the tools read and write. Empty: the development set (eval/data/). A name: the
# set kept in eval/data/<name>/, for example "sealed", a set that is run only to report a result.
TEST_SET = os.getenv("OXCART_TEST_SET", "").strip()
if TEST_SET and not TEST_SET.replace("-", "").isalnum():
    raise SystemExit("OXCART_TEST_SET is a plain name: letters, digits and dashes")


def weaviate_target():
    """Return (client, collection name, vector name or None, label). The caller closes the client."""
    import weaviate
    from weaviate.classes.init import AdditionalConfig, Auth, Timeout

    from oxcart import config

    collection = os.getenv("OXCART_COLLECTION") or config.OXCART_COLLECTION
    vector = os.getenv("EVAL_VECTOR_NAME") or None
    key = os.getenv("WEAVIATE_API_KEY") or config.WEAVIATE_API_KEY
    auth = Auth.api_key(key) if key else None
    url = os.getenv("WEAVIATE_URL")
    if url:
        client = weaviate.connect_to_weaviate_cloud(
            cluster_url=url, auth_credentials=auth,
            additional_config=AdditionalConfig(timeout=Timeout(init=30, query=60)))
        label = "cloud"
    else:
        client = weaviate.connect_to_local(
            host=config.WEAVIATE_HOST, port=config.WEAVIATE_HTTP_PORT, grpc_port=config.WEAVIATE_GRPC_PORT,
            auth_credentials=auth)
        label = f"{config.WEAVIATE_HOST}:{config.WEAVIATE_HTTP_PORT}"
    if not vector:
        try:
            vector, told = passages_vector(list(client.collections.get(collection).config.get().vector_config or {}))
        except Exception:
            vector, told = None, True               # no such collection, or a definition that cannot be read: the caller finds out
        if not told:
            client.close()
            raise SystemExit(f"the collection {collection!r} has several named vectors and which holds the passages "
                             "cannot be told: set EVAL_VECTOR_NAME")
    return client, collection, vector, label


# The figure objects that scripts/load_figures.py may add to the passages' collection (backend/app/figures.py).
FIGURE_KIND = ("record_kind", "figure_record")
# ... and the named vector they are kept under (FIGURE_SEARCH_VECTOR's default in backend/app/settings.py).
FIGURE_VECTOR = "figure_record"


def passages_vector(names) -> tuple[str | None, bool]:
    """(the vector a search of the passages names, or None for no name; whether it could be told). The rule of
    backend/app/figures.py, kept equal to it by backend/tests/test_figure_search.py: one vector or none with a
    name, no name; several, the one that is not the figures', when exactly one is left."""
    names = [str(n) for n in (names or [])]
    if len(names) <= 1:
        return None, True
    others = [n for n in names if n != FIGURE_VECTOR]
    return (others[0], True) if len(others) == 1 else (None, False)


def passages(coll) -> int:
    """How many passages a collection holds: its objects, less the figure objects (none where the collection
    has no such property). The count the eval records is a count of passages, with the figures loaded or not."""
    from weaviate.classes.query import Filter

    total = coll.aggregate.over_all(total_count=True).total_count
    name, kind = FIGURE_KIND
    if not any(p.name == name for p in coll.config.get().properties):
        return total
    return total - coll.aggregate.over_all(total_count=True, filters=Filter.by_property(name).equal(kind)).total_count


def data_file(name: str) -> Path:
    """A test-set file: the working copy under local-data/eval/ when there is one, else the published one in eval/data/.

    The working copies are where the generator and the judgments converter write; they can hold
    things that are not published (a judge's wording of the answer). The scores need neither.
    With OXCART_TEST_SET set, both places are that set's own folder.
    """
    working = REPO / "local-data" / "eval" / TEST_SET / name
    return working if working.exists() else REPO / "eval" / "data" / TEST_SET / name


def neo4j_session_factory():
    """Return (driver, database). One driver for the whole run; the caller closes it."""
    from oxcart import config

    return config.neo4j_driver(), config.NEO4J_DATABASE
