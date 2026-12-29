"""Tells us when something breaks, and again when it works: one GitHub issue per problem.

GitHub sends the owner a message for every issue it opens or closes.
    python .github/watch.py run "Daily alerts" failure https://...   after a workflow has ended
    python .github/watch.py data                                     is the live site up to date?
    python .github/watch.py recheck                                  the same, only while it is not
    python .github/watch.py test                                     open and close a trial issue
"""

import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from datetime import UTC, date, datetime
from pathlib import Path

SITE = "https://pouria728.github.io/public-edge/"
PORTWATCH = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services"
CFTC = "https://publicreporting.cftc.gov/resource"
# How many days old the newest figure may be. The page marks a source as late by the same list.
LIMITS = json.loads(
    (Path(__file__).parents[1] / "web/src/core/limits.json").read_text(encoding="utf-8")
)
LATE = "Data is late"
MEANS = {
    "Daily alerts": "The site keeps showing the last good data until this works again.",
    "Dashboard": "The site was not published again. The last version stays online.",
    "CI": "An automated test failed for the newest version.",
    "Speed": "The site has become slower on a phone than our limit, or could not be measured.",
    "Database": "A quality test found a problem in the data, or the tables could not be built.",
    "Numbers": "A number on the site differs from its original source, or too few were checked.",
}


class Busy(OSError):
    """The source works, but its allowance for this minute is used up."""


def get(url: str) -> dict | list:
    request = urllib.request.Request(
        url, headers={"User-Agent": "PublicEdge research/0.1", "Accept": "*/*"}
    )
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=40) as answer:
                found = json.load(answer)
            # PortWatch shares 6,000 units a minute among all its visitors. When they are used up it
            # says so in an answer that looks like a success.
            if isinstance(found, dict) and "error" in found:
                raise Busy(found["error"])
            return found
        except (OSError, ValueError) as exc:
            if attempt == 3:
                raise
            time.sleep(65 if isinstance(exc, Busy) else 20)
    raise AssertionError


def newest() -> dict[str, tuple[str, str | None]]:
    """What the site shows -> (which limit counts, the day of its newest figure or None)."""

    def ships() -> str:
        query = {"where": "1=1", "outFields": "date", "orderByFields": "date DESC", "f": "json"}
        query["resultRecordCount"] = "1"
        url = f"{PORTWATCH}/Daily_Chokepoints_Data/FeatureServer/0/query?"
        return get(url + urllib.parse.urlencode(query))["features"][0]["attributes"]["date"]

    def bets(table: str) -> str:
        column = "max(report_date_as_yyyy_mm_dd)"
        rows = get(f"{CFTC}/{table}.json?" + urllib.parse.urlencode({"$select": column}))
        return next(iter(rows[0].values()))

    out: dict[str, tuple[str, str | None]] = {}

    def add(name: str, limit: str, read) -> None:
        try:
            out[name] = (limit, read())
        except (OSError, ValueError, LookupError, TypeError, StopIteration) as exc:
            print(f"{name}: {type(exc).__name__}: {exc}")
            out[name] = (limit, None)

    add("Ships in the passages (IMF PortWatch)", "passages", ships)
    add("Funds' bets on goods (CFTC)", "bets", lambda: bets("72hh-3qpy"))
    add("Funds' bets on currencies and shares (CFTC)", "bets", lambda: bets("gpe5-46if"))
    try:
        feed = get(f"{SITE}data/feed.json?{int(time.time())}")
    except (OSError, ValueError) as exc:
        print(f"site: {type(exc).__name__}: {exc}")
        return out | {"The site itself": ("insider", None)}
    add("Insider buying (SEC)", "insider", lambda: feed["data_through"])
    add("Interest rates (US Treasury)", "rates", lambda: feed["yields"][-1][0])
    for g in feed.get("economy", []):
        add(f"{g['name']} ({g['source']})", "economy", lambda g=g: f"{g['month']}-01")
    for f in feed.get("investors", []):
        add(f"Portfolio of {f['name']} (SEC)", "investors", lambda f=f: f["period"])
    return out


def late(found: dict[str, tuple[str, str | None]], today: date) -> list[str]:
    """A plain sentence for everything that is missing or older than its limit."""
    lines = []
    for name, (limit, day) in found.items():
        if day is None:
            lines.append(f"{name}: no answer.")
            continue
        age = (today - date.fromisoformat(day[:10])).days
        if age > LIMITS[limit]:
            lines.append(f"{name}: newest figure is from {day[:10]}, {age} days ago.")
    return lines


def gh(*args: str) -> str:
    return subprocess.run(
        ["gh", *args], check=True, capture_output=True, text=True, encoding="utf-8"
    ).stdout


def ours(gh=gh) -> dict[str, str]:
    """Title -> number of the issues we have open."""
    fields = ["--state", "open", "--limit", "1000", "--json", "number,title,author"]
    issues = json.loads(gh("issue", "list", *fields))
    # Anybody may open an issue in a public repository, so only our own count. Asking GitHub for
    # them with --author finds nothing: its search does not know this robot by name.
    return {
        i["title"]: str(i["number"]) for i in issues if i["author"]["login"] == "app/github-actions"
    }


def tell(title: str, trouble: str | None, link: str = "", gh=gh) -> str:
    """Open the issue at the first failure, stay quiet while it lasts, close it when it is over."""
    number = ours(gh).get(title)
    if trouble and not number:
        owner = ["--assignee", os.environ["GITHUB_REPOSITORY_OWNER"]]  # so that a message is sent
        gh("issue", "create", *owner, "--title", title, "--body", f"{trouble}\n\n{link}".strip())
        return "opened"
    if not trouble and number:
        gh("issue", "close", number, "--comment", f"It works again. {link}".strip())
        return "closed"
    return "known" if trouble else "fine"


def main(args: list[str]) -> None:
    match args:
        case ["run", name, conclusion, link]:
            if conclusion in {"cancelled", "skipped", "neutral"}:
                return print("nothing to say about a run that was called off")
            trouble = None if conclusion == "success" else MEANS.get(name, "It ended in an error.")
            print(tell(f"{name} failed", trouble, link))
        case ["recheck"]:
            if LATE not in ours():
                return print("no late data is open")
            main(["data"])
        case ["data"]:
            lines = late(newest(), datetime.now(UTC).date())
            print("\n".join(lines) or "everything is up to date")
            body = "\n".join(f"- {x}" for x in lines)
            print(tell(LATE, body and f"The page marks these as late:\n\n{body}", SITE))
        case ["test"]:
            print(tell("Trial message", "Nothing is broken. This tries the messages."))
            time.sleep(15)  # a new issue takes a moment to appear in the list
            print(tell("Trial message", None))
        case _:
            raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
