"""The count the eval records is a count of passages. Made-up collections; no network."""

import types

from eval import stores


class Collection:
    def __init__(self, total, figures, properties):
        self.total, self.figures, self.asked = total, figures, []
        self.config = types.SimpleNamespace(get=lambda: types.SimpleNamespace(properties=[types.SimpleNamespace(name=n) for n in properties]))
        self.aggregate = types.SimpleNamespace(over_all=self.over_all)

    def over_all(self, total_count=True, filters=None):
        self.asked.append(filters)
        return types.SimpleNamespace(total_count=self.total if filters is None else self.figures)


def test_a_collection_with_no_figure_objects_is_counted_as_before():
    coll = Collection(41_126, 0, ["doc_id", "text"])
    assert stores.passages(coll) == 41_126
    assert coll.asked == [None]                     # no filter on a property the collection does not have


def test_figure_objects_are_not_counted_as_passages():
    coll = Collection(49_208, 8_082, ["doc_id", "text", "record_kind"])
    assert stores.passages(coll) == 41_126
    assert len(coll.asked) == 2 and coll.asked[1] is not None
    assert stores.passages(Collection(41_126, 0, ["doc_id", "record_kind"])) == 41_126      # added to, nothing loaded


def test_the_kind_is_the_one_the_service_and_the_loader_write():
    from app import figures

    assert stores.FIGURE_KIND == (figures.KIND_PROPERTY, figures.KIND)
