"""Turn an alert into one plain sentence and a few short reasons."""

from __future__ import annotations

import re

_KEEP = {
    "USA",
    "US",
    "UK",
    "AI",
    "II",
    "III",
    "IV",
    "LP",
    "LLC",
    "PLC",
    "NV",
    "SA",
    "AG",
    "SE",
    "REIT",
}
_SUFFIX = re.compile(
    r"[,\s]+(inc|incorporated|corp|corporation|co|company|ltd|limited|plc|llc|lp|l\.p|n\.?v|s\.?a|"
    r"ag|se|holdings?|group|the)\.?$",
    re.I,
)


def _capitalise(text: str) -> str:
    if text != text.upper():
        return text
    words = []
    for w in text.split():
        bare = re.sub(r"[^A-Z]", "", w)
        short = bare in _KEEP or (len(bare) <= 3 and not re.search(r"[AEIOUY]", bare))
        words.append(w if short else w.capitalize())
    return " ".join(words)


def company_name(name: str) -> str:
    """'UBER TECHNOLOGIES, INC /DE/' -> 'Uber Technologies'."""
    clean = re.sub(r"\s*[/\\][A-Z .]{2,12}[/\\]?\s*$", "", name.strip())
    out = _capitalise(clean)
    for _ in range(3):
        shorter = _SUFFIX.sub("", out).rstrip(" ,.&")
        if len(shorter) < 3:
            break
        out = shorter
    return out


def person_name(name: str) -> str:
    """Names stay in the order the SEC lists them (last name first)."""
    return _capitalise(name.strip())


def money(x: float) -> str:
    if x >= 999_500_000:
        return f"${x / 1e9:.1f} billion"
    if x >= 999_500:
        return f"${x / 1e6:.1f} million"
    return f"${round(x / 1e3):,}k"


def headline(company: str, purchases: list[dict]) -> str:
    total = money(sum(p["value"] for p in purchases))
    people = {p["owner_cik"]: p["role"] for p in purchases}
    roles = set(people.values())
    if len(people) == 1:
        role = roles.pop()
        who = {"CEO": "The CEO", "CFO": "The CFO", "officer": "An executive"}.get(
            role, "A director"
        )
        return f"{who} of {company} bought {total} of the company's stock"
    boss = next((f", including the {r}," for r in ("CEO", "CFO") if r in roles), "")
    return f"{len(people)} insiders at {company}{boss} bought {total} of its stock"


def reasons(alert: dict) -> list[str]:
    buyers = len({p["owner_cik"] for p in alert["purchases"]})
    out = []
    if "record" in alert["rules"]:
        out.append(
            "Biggest insider purchase at this company in our records"
            f" (before: {money(alert['previous_record'])})"
        )
    if "comeback" in alert["rules"]:
        years = alert.get("quiet_years")
        out.append(
            f"First insider purchase here in {int(years)} years"
            if years and years == years
            else "First insider purchase here in our records"
        )
    if "group" in alert["rules"]:
        out.append(f"{max(buyers, 3)} insiders bought within two weeks")
    if "top_exec" in alert["rules"]:
        out.append("A CEO or CFO spending over $1 million of their own money is rare")
    return out


def role_label(title: str) -> str:
    title = title.strip()
    if not title or title.lower() in {"see remarks", "see remarks."}:
        return "Director" if not title else "Executive"
    return title if title != title.upper() or len(title) <= 4 else title.title()
