"""Put one object for each figure beside the passages of Oxcart's collection, or take them out again.

    python scripts/load_figures.py <data folder> --dry-run            says what would be done; writes nothing
    python scripts/load_figures.py <data folder>                      loads
    python scripts/load_figures.py <data folder> --undo               deletes those objects, by their ids
    python scripts/load_figures.py <data folder> --index hfresh|flat  the index kind of the figures' vector (below)

The service can then find pictures by description (FIGURE_SEARCH; backend/app/ask_service.py). The data
folder is not in this repository and is never to be: it is kept in a private place. It holds

    figures.jsonl      one line a figure: {"id": <the figure's digest>, "doc": <document>, "page": <page>, "class": "A" | "B"}
    vectors.f32.npy    one row a figure, in the same order: the vector made from a description of the picture
    manifest.json      {"figures": N, "dims": D, "files": {<file name>: {"sha256": ...}}}

A description itself is in neither file: the store gets no word of one.

Where it writes: the Weaviate Cloud cluster of WEAVIATE_URL with the ADMIN key in WEAVIATE_API_KEY, both set
for this process only (scripts/with-key.sh does that from the machine's secret store); or, with --local, a
Weaviate on this machine (WEAVIATE_HOST, WEAVIATE_HTTP_PORT, WEAVIATE_GRPC_PORT; WEAVIATE_API_KEY when it
asks for one).

Needs Python 3.10+, numpy and weaviate-client 4.24 or newer:
    uv run --with numpy --with "weaviate-client>=4.24" python scripts/load_figures.py <folder> --dry-run

What a load does, in this order, stopping at the first thing that is not as expected:
- checks the two data files against the manifest, the digests against the list the backend ships with
  (backend/app/data/figures.tsv), and that no digest is there twice;
- counts the collection: its objects that are not figures must be --passages (41,126), and passages plus
  figures must stay under 100,000 objects;
- adds to the collection what a figure object needs and it does not have yet: five properties that the
  keyword search does not read, and a second named vector (cosine distance, on the index kind of --index).
  The collection is not made again and no passage is touched;
- loads the figures: an object's id is made from the figure's digest, so a second load replaces and never
  doubles. An object has a vector under the second name only, none under the passages' name;
- counts again: the figures are all there, the passages are as many as before, and a search of the
  passages' vector for a figure's own vector returns no figure. That search names the passages' vector:
  --passages-vector (default "default", the name scripts/load_cluster.py gives it).

After a load the collection has two named vectors, and a store refuses a vector search that names none.
The service names the passages' vector by itself (backend/app/ask_service.py), and so does the eval
(eval/stores.py); anything else that searches this collection by vector has to name one. A service started
from code older than that needs OXCART_VECTOR_NAME set before the load, or it finds no passage after it.

--undo deletes the objects of the folder's figures by their ids and checks that the passages are --passages
again and that no figure of the folder is left. It does not remove the five properties or the second named
vector from the collection's definition: they stay, empty. The whole collection is made again from its
export by scripts/load_cluster.py --replace.

The index kind of the second named vector (--index), which is the kind the store allows:
- hfresh, for the hosted cluster: its plan allows no other kind. A search of an hfresh index is approximate.
  Its compression is the cluster's own choice, as for the passages' vector (scripts/load_cluster.py);
- flat, for a store on this machine: a search of a flat index is exact.
Without --index: hfresh for a cloud cluster, flat with --local. The dry run says which kind it would make. A
vector that is in the collection already is left as it is, on the kind it has, and that kind is said.

It prints counts, timings and error classes. It never prints the address, the key or a figure's document.
No embedding is made: nothing is sent to an embedding service.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import time
import uuid
from pathlib import Path

LIMIT = 100_000
PASSAGES = 41_126
# The same names as backend/app/figures.py (backend/tests/test_figure_search.py holds the two files equal).
KIND_PROPERTY, KIND = "record_kind", "figure_record"
ID_PROPERTY, DOC_PROPERTY, PAGE_PROPERTY, CLASS_PROPERTY = "figure_id", "figure_doc", "figure_page", "figure_class"
VECTOR_NAME = "figure_record"
# Ids of figure objects: UUID version 5 of the figure's digest under this namespace. Fixed for ever.
NAMESPACE = uuid.UUID("6f1b2f4e-0c1d-5a57-9d0e-8a1f6b3c2d47")
DIGEST = re.compile(r"[0-9a-f]{20}")
SHIPPED = Path(__file__).resolve().parents[1] / "backend" / "app" / "data" / "figures.tsv"
DELETE_AT_ONCE = 500
# The index kinds of the second named vector: hfresh is the only one the hosted cluster's plan allows.
INDEX_KINDS = ("hfresh", "flat")


def index_for(asked: str | None, local: bool) -> str:
    """The index kind to make: the one asked for, or hfresh for a cloud cluster and flat for a store on this machine."""
    return asked or ("flat" if local else "hfresh")


def object_id(digest: str) -> str:
    """The id of a figure's object: the same for the same figure, on every load."""
    return str(uuid.uuid5(NAMESPACE, digest))


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def read_figures(folder: Path, shipped: set, checksum: bool = True) -> tuple[list, str]:
    """(the figures of the folder, "") or ([], why they cannot be used). Nothing is read of the vectors here."""
    try:
        manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return [], "manifest.json cannot be read"
    if checksum:
        for name in ("figures.jsonl", "vectors.f32.npy"):
            if sha256(folder / name) != (manifest.get("files", {}).get(name) or {}).get("sha256"):
                return [], f"{name}: sha256 does not match the manifest"
    rows = []
    for n, line in enumerate((folder / "figures.jsonl").read_text(encoding="utf-8").splitlines(), 1):
        try:
            row = json.loads(line)
        except ValueError:
            return [], f"figures.jsonl line {n} is not JSON"
        digest = row.get("id")
        if not isinstance(digest, str) or not DIGEST.fullmatch(digest):
            return [], f"figures.jsonl line {n}: the id is not a digest"
        if digest not in shipped:
            return [], f"figures.jsonl line {n}: the digest is not in the list the backend ships with"
        if row.get("class") not in ("A", "B") or not isinstance(row.get("doc"), str) or not row["doc"].strip():
            return [], f"figures.jsonl line {n}: no class or no document"
        if row.get("page") is not None and not isinstance(row["page"], int):
            return [], f"figures.jsonl line {n}: the page is not a whole number"
        rows.append({"id": digest, "doc": row["doc"].strip(), "page": row.get("page"), "class": row["class"]})
    if len({r["id"] for r in rows}) != len(rows):
        return [], "a digest is there twice"
    if len(rows) != manifest.get("figures"):
        return [], f"{len(rows)} lines, {manifest.get('figures')} figures in the manifest"
    return rows, ""


def shipped_digests() -> set:
    return {line.split("\t")[0] for line in SHIPPED.read_text(encoding="utf-8").splitlines() if line.strip()}


def properties_of(row: dict) -> dict:
    """What a figure object holds beside its vector: its kind and the picture's own facts. No other word."""
    props = {KIND_PROPERTY: KIND, ID_PROPERTY: row["id"], DOC_PROPERTY: row["doc"], CLASS_PROPERTY: row["class"]}
    if row["page"] is not None:
        props[PAGE_PROPERTY] = row["page"]
    return props


def connect(local: bool):
    import weaviate
    from weaviate.classes.init import AdditionalConfig, Auth, Timeout

    key = os.environ.get("WEAVIATE_API_KEY", "")
    extra = AdditionalConfig(timeout=Timeout(init=30, query=60, insert=120))
    if local:
        return weaviate.connect_to_local(
            host=os.environ.get("WEAVIATE_HOST", "localhost"), port=int(os.environ.get("WEAVIATE_HTTP_PORT", "8085")),
            grpc_port=int(os.environ.get("WEAVIATE_GRPC_PORT", "50056")),
            auth_credentials=Auth.api_key(key) if key else None, additional_config=extra)
    return weaviate.connect_to_weaviate_cloud(cluster_url=os.environ["WEAVIATE_URL"], auth_credentials=Auth.api_key(key),
                                              additional_config=extra)


def counts(coll) -> tuple[int, int]:
    """(every object of the collection, its figure objects). A collection with no such property has none."""
    from weaviate.classes.query import Filter

    total = coll.aggregate.over_all(total_count=True).total_count
    if not any(p.name == KIND_PROPERTY for p in coll.config.get().properties):
        return total, 0
    figures = coll.aggregate.over_all(total_count=True, filters=Filter.by_property(KIND_PROPERTY).equal(KIND)).total_count
    return total, figures


def missing(coll) -> tuple[list, bool]:
    """(the names of the properties to add, whether the second named vector is to be added)."""
    definition = coll.config.get()
    have = {p.name for p in definition.properties}
    wanted = [KIND_PROPERTY, ID_PROPERTY, DOC_PROPERTY, PAGE_PROPERTY, CLASS_PROPERTY]
    return [name for name in wanted if name not in have], VECTOR_NAME not in (definition.vector_config or {})


def index_there(coll) -> str | None:
    """The index kind of the second named vector as the collection holds it, or None when it has no such vector."""
    there = (coll.config.get().vector_config or {}).get(VECTOR_NAME)
    return None if there is None else str(there.vector_index_config.vector_index_type())


def add_to_definition(coll, names: list, vector: bool, index: str) -> None:
    from weaviate.classes.config import Configure, DataType, Property, VectorDistances

    # not searchable: the keyword search reads no property of a figure object. Kind and digest can be filtered on.
    shapes = {
        KIND_PROPERTY: Property(name=KIND_PROPERTY, data_type=DataType.TEXT, index_searchable=False, index_filterable=True, skip_vectorization=True),
        ID_PROPERTY: Property(name=ID_PROPERTY, data_type=DataType.TEXT, index_searchable=False, index_filterable=True, skip_vectorization=True),
        DOC_PROPERTY: Property(name=DOC_PROPERTY, data_type=DataType.TEXT, index_searchable=False, index_filterable=False, skip_vectorization=True),
        PAGE_PROPERTY: Property(name=PAGE_PROPERTY, data_type=DataType.INT, index_filterable=False),
        CLASS_PROPERTY: Property(name=CLASS_PROPERTY, data_type=DataType.TEXT, index_searchable=False, index_filterable=False, skip_vectorization=True),
    }
    # the named vector first: were the store to refuse it, nothing would have been added yet. A named vector can
    # be dropped from a definition afterwards (Weaviate 1.40 and newer); a property cannot.
    if vector:
        # hfresh: no compression is named, so it is the store's own (the hosted cluster's plan sets it)
        kinds = {"hfresh": Configure.VectorIndex.hfresh, "flat": Configure.VectorIndex.flat}
        coll.config.add_vector(vector_config=Configure.Vectors.self_provided(
            name=VECTOR_NAME, vector_index_config=kinds[index](distance_metric=VectorDistances.COSINE)))
    for name in names:
        coll.config.add_property(shapes[name])


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("folder", type=Path)
    ap.add_argument("--name", default=os.environ.get("OXCART_COLLECTION", "Oxcart"))
    ap.add_argument("--passages", type=int, default=PASSAGES, help="how many passages the collection holds")
    ap.add_argument("--passages-vector", default="default", help="the name of the passages' vector")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--undo", action="store_true")
    ap.add_argument("--local", action="store_true")
    ap.add_argument("--index", choices=INDEX_KINDS, help="the index kind of the figures' vector; without it: hfresh for a cloud cluster, flat with --local")
    ap.add_argument("--no-checksum", action="store_true")
    ap.add_argument("--batch", type=int, default=100)
    args = ap.parse_args()
    if args.dry_run and args.undo:
        print("--dry-run with --undo: one of the two")
        return 2

    rows, why = read_figures(args.folder, shipped_digests(), checksum=not args.no_checksum)
    if why:
        print(why)
        return 2
    print(f"{len(rows)} figures in the folder; class A {sum(r['class'] == 'A' for r in rows)}, class B {sum(r['class'] == 'B' for r in rows)}", flush=True)
    if not args.local and not (os.environ.get("WEAVIATE_URL") and os.environ.get("WEAVIATE_API_KEY")):
        print("WEAVIATE_URL and WEAVIATE_API_KEY are not set (or --local for a store on this machine)")
        return 2

    import numpy as np

    vectors = np.load(args.folder / "vectors.f32.npy", mmap_mode="r")
    if vectors.ndim != 2 or vectors.shape[0] != len(rows):
        print(f"vectors.f32.npy holds {vectors.shape[0] if vectors.ndim else 0} rows for {len(rows)} figures")
        return 2

    def unit(row):
        v = np.asarray(row, dtype=np.float64)
        n = np.linalg.norm(v)
        return (v / n if n else v).astype(np.float32).tolist()

    from weaviate.classes.query import Filter, MetadataQuery

    ids = [object_id(r["id"]) for r in rows]
    client = connect(args.local)
    t0 = time.time()
    try:
        if not client.collections.exists(args.name):
            print(f"no collection {args.name!r}: nothing done")
            return 2
        coll = client.collections.get(args.name)
        total, figures = counts(coll)
        print(f"{args.name}: {total} objects, {figures} of them figures, {total - figures} passages", flush=True)

        if args.undo:
            deleted = 0
            for start in range(0, len(ids), DELETE_AT_ONCE):
                done = coll.data.delete_many(where=Filter.by_id().contains_any(ids[start:start + DELETE_AT_ONCE]))
                deleted += done.successful
                if done.failed:
                    print(f"a delete FAILED for {done.failed} objects after {deleted} deleted: stopped")
                    return 1
            total, figures = counts(coll)
            left = sum(1 for start in range(0, len(ids), DELETE_AT_ONCE)
                       for _ in coll.query.fetch_objects(filters=Filter.by_id().contains_any(ids[start:start + DELETE_AT_ONCE]),
                                                         limit=DELETE_AT_ONCE, return_properties=[]).objects)
            names, vector = missing(coll)
            print(f"deleted {deleted}; {args.name} now: {total} objects, {figures} figures, {total - figures} passages; "
                  f"figures of the folder left: {left}; {time.time() - t0:.0f} s")
            print(f"still in the collection's definition: {5 - len(names)} of the 5 properties, the second named vector: {'no' if vector else 'yes'}")
            return 0 if total - figures == args.passages and left == 0 else 1

        if total - figures != args.passages:
            print(f"the collection holds {total - figures} passages, not {args.passages}: nothing done")
            return 2
        there = sum(1 for start in range(0, len(ids), DELETE_AT_ONCE)
                    for _ in coll.query.fetch_objects(filters=Filter.by_id().contains_any(ids[start:start + DELETE_AT_ONCE]),
                                                      limit=DELETE_AT_ONCE, return_properties=[]).objects)
        after = total + len(rows) - there
        if after > LIMIT:
            print(f"{after} objects after the load: over the {LIMIT} limit")
            return 2
        names, vector = missing(coll)
        index = index_for(args.index, args.local)
        print(f"to add to the collection's definition: properties {names or 'none'}; the named vector {VECTOR_NAME!r}: "
              + (f"yes, index kind {index}" if vector else f"no, it is there, index kind {index_there(coll)}"))
        print(f"figures of the folder in the store already: {there}; to load: {len(rows)} (those are replaced); objects after: {after}")
        if args.dry_run:
            print("dry run: nothing was written")
            return 0

        add_to_definition(coll, names, vector, index)
        with coll.batch.fixed_size(batch_size=args.batch, concurrent_requests=2) as batch:
            for i, row in enumerate(rows):
                batch.add_object(properties=properties_of(row), uuid=ids[i], vector={VECTOR_NAME: unit(vectors[i])})
                if (i + 1) % 2000 == 0:
                    print(f"{i + 1} sent, {time.time() - t0:.0f} s", flush=True)
                if batch.number_errors > 0:
                    break
        failed = coll.batch.failed_objects
        total_after, figures_after = counts(coll)
        # a figure's own vector, asked of the passages' vector: no figure may come back
        probe = coll.query.near_vector(near_vector=unit(vectors[0]), limit=50, target_vector=args.passages_vector,
                                       return_properties=[KIND_PROPERTY], return_metadata=MetadataQuery(distance=True))
        came = sum(1 for o in probe.objects if o.properties.get(KIND_PROPERTY))
        print(f"{args.name} now: {total_after} objects, {figures_after} figures, {total_after - figures_after} passages; "
              f"{len(failed)} failed; figures returned by the passages' vector: {came} of {len(probe.objects)}; {time.time() - t0:.0f} s")
        ok = (not failed and total_after - figures_after == args.passages and figures_after == figures + len(rows) - there and came == 0)
        return 0 if ok else 1
    finally:
        client.close()


if __name__ == "__main__":
    sys.exit(main())
