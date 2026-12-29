"""One message when something breaks, none while it lasts, one when it works again."""

import importlib.util
import io
import json
from datetime import date
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location(
    "watch", Path(__file__).parents[1] / ".github/watch.py"
)
watch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(watch)


class GitHub:
    def __init__(self):
        self.open, self.said = {}, []

    def __call__(self, what, verb, *rest):
        if verb == "list":
            robot, stranger = {"login": "app/github-actions"}, {"login": "stranger"}
            ours = [{"number": n, "title": t, "author": robot} for n, t in self.open.items()]
            theirs = {"number": 99, "title": "Daily alerts failed", "author": stranger}
            return json.dumps([] if "--author" in rest else [theirs, *ours])  # as GitHub does
        self.said.append(verb)
        if verb == "create":
            assert rest[:2] == ("--assignee", "somebody")
            self.open[len(self.said)] = rest[3]
        else:
            del self.open[int(rest[0])]
        return ""


def test_one_message_per_problem(monkeypatch):
    monkeypatch.setenv("GITHUB_REPOSITORY_OWNER", "somebody")
    hub = GitHub()
    steps = [None, "broken", "broken", None, None, "broken"]
    results = [watch.tell("Daily alerts failed", s, "link", gh=hub) for s in steps]
    assert results == ["fine", "opened", "known", "closed", "fine", "opened"]
    assert hub.said == ["create", "close", "create"]
    assert watch.tell("CI failed", None, gh=hub) == "fine"  # another problem stays open


def test_late_data_is_closed_when_it_comes(monkeypatch):
    monkeypatch.setenv("GITHUB_REPOSITORY_OWNER", "somebody")
    hub, asked, day = GitHub(), [], {"now": None}
    tell, ours = watch.tell, watch.ours
    monkeypatch.setattr(watch, "ours", lambda gh=hub: ours(gh))
    monkeypatch.setattr(watch, "tell", lambda *a: tell(*a, gh=hub))
    monkeypatch.setattr(
        watch, "newest", lambda: asked.append(1) or {"Ships": ("passages", day["now"])}
    )
    watch.main(["recheck"])
    assert not asked and not hub.said  # nothing is open, so nothing is asked or opened
    watch.main(["data"])
    watch.main(["recheck"])
    assert list(hub.open.values()) == ["Data is late"]  # still late, said once
    day["now"] = date.today().isoformat()
    watch.main(["recheck"])
    assert not hub.open and hub.said == ["create", "close"]


def test_a_busy_source_is_asked_again(monkeypatch):
    busy, good = {"error": {"code": 429, "message": "Too many requests."}}, {"features": [1]}
    answers, waits = [busy, busy, good], []
    monkeypatch.setattr(watch.time, "sleep", waits.append)
    monkeypatch.setattr(
        watch.urllib.request,
        "urlopen",
        lambda *a, **k: io.BytesIO(json.dumps(answers.pop(0)).encode()),
    )
    assert watch.get("https://example.org") == good
    assert waits == [65, 65]  # the allowance is new each minute
    answers[:] = [busy] * 4
    with pytest.raises(OSError):
        watch.get("https://example.org")


@pytest.mark.parametrize(
    ("conclusion", "told"),
    [("success", None), ("failure", True), ("timed_out", True), ("cancelled", "nothing")],
)
def test_ends_of_a_run(monkeypatch, conclusion, told):
    calls = []
    monkeypatch.setattr(watch, "tell", lambda title, trouble, link: calls.append(trouble))
    watch.main(["run", "Daily alerts", conclusion, "link"])
    assert calls == ([] if told == "nothing" else [watch.MEANS["Daily alerts"] if told else None])


def test_only_what_is_too_old_is_named():
    friday = date(2027, 1, 1)
    found = {
        "Insider buying": ("insider", "2026-12-25"),  # seven days, a week with holidays
        "Interest rates": ("rates", "2026-12-24"),
        "Ships": ("passages", None),
        "Shop sales": ("economy", "2026-11-01"),
    }
    assert watch.late(found, friday) == [
        "Interest rates: newest figure is from 2026-12-24, 8 days ago.",
        "Ships: no answer.",
    ]


def test_a_dead_site_is_noticed(monkeypatch):
    def nothing(url):
        raise OSError("no answer")

    monkeypatch.setattr(watch, "get", nothing)
    assert "The site itself: no answer." in watch.late(watch.newest(), date(2027, 1, 1))
