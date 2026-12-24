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
    # 'UNITED THERAPEUTICS Corp' is only shouting once its suffix is gone.
    return _capitalise(out) if " " in out else out


_FILLER = re.compile(
    r"the|inc|incorporated|corp|corporation|cos?|company|companies|ltd|limited|plc|llc|lp|holdings?|"
    r"hldgs?|hldngs|group|grp|class|cl|com|new|del|sa|nv|ag|spa|pl|in|formerly|[abci]"
)


def _name_words(name: str) -> tuple[str, ...]:
    text = re.sub(r"[^a-z0-9 ]", " ", name.lower().replace("&", " and ").replace("'", ""))
    return tuple(w for w in text.split() if not _FILLER.fullmatch(w))


def _shortened(short: str, full: str) -> bool:
    """'finl' for 'financial', 'pete' for 'petroleum': same start, letters in the same order."""
    if short == full:
        return True
    rest = iter(full)
    return len(short) >= 3 and short[0] == full[0] and all(ch in rest for ch in short)


def full_names(short: list[str], known: list[str]) -> dict[str, str]:
    """Fund reports shorten names ('OCCIDENTAL PETE'). Give the company's own name, but only
    when exactly one known company fits: a wrong owner would be worse than a missing one."""
    exact: dict[tuple[str, ...], str] = {}
    loose: dict[str, str] = {}  # 'SIRIUSXM' and 'D R HORTON' for 'Sirius XM' and 'Horton D R'
    first: dict[tuple[str, int], set[tuple[str, ...]]] = {}
    for name in known:
        if words := _name_words(name):
            exact.setdefault(words, name)
            loose.setdefault("".join(words), name)
            loose.setdefault(" ".join(sorted(words)), name)
            first.setdefault((words[0], len(words)), set()).add(words)
    out = {}
    for name in dict.fromkeys(short):
        words = _name_words(name)
        if not words:
            continue
        found = exact.get(words) or loose.get(" ".join(sorted(words))) or loose.get("".join(words))
        if not found:
            near = first.get((words[0], len(words)), ())
            fits = [k for k in near if all(map(_shortened, words, k))]
            found = exact[fits[0]] if len(fits) == 1 else None
        if found:
            out[name] = found
    return out


_ENTITY = re.compile(
    r"\b(trust|llc|l\.?p|inc|corp|fund|partners|capital|holdings|ltd|co|foundation|management)\b",
    re.I,
)
_PARTICLES = {"van", "von", "der", "den", "de", "del", "della", "di", "da", "la", "le", "st", "st."}
_NAME_END = {"jr", "sr", "ii", "iii", "iv"}
_DEGREE = {"phd", "ph.d", "md", "m.d", "cpa", "esq"}


def person_name(name: str) -> str:
    """The SEC lists people as 'LAST FIRST MIDDLE JR'; write 'First Middle Last Jr'."""
    words = [w for w in name.replace(",", " ").split() if w.lower().strip(".") not in _DEGREE]
    if len(words) < 2 or _ENTITY.search(name):
        return _capitalise(name.strip())
    end = [w for w in words if w.lower().strip(".") in _NAME_END]
    words = [w for w in words if w not in end]
    cut = 1
    while cut < len(words) - 1 and words[cut - 1].lower() in _PARTICLES:
        cut += 1
    ordered = " ".join(words[cut:] + words[:cut])
    if ordered == ordered.upper():
        ordered = re.sub(r"[A-Z']+", lambda m: m.group(0).capitalize(), ordered)
    suffix = [w.strip(".").upper() if w.lower()[0] == "i" else w.capitalize() for w in end]
    return " ".join([ordered, *suffix])


def money(x: float) -> str:
    if x >= 999_500_000:
        return f"${x / 1e9:.1f} billion"
    if x >= 999_500:
        return f"${x / 1e6:.1f} million"
    return f"${int(x / 1e3 + 0.5):,}k"  # a half goes up, as on the site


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
        # None (or NaN, from a table) when the company's very first purchases set the record.
        before = alert.get("previous_record")
        out.append(
            "Biggest insider purchase at this company in our records"
            + (f" (before: {money(before)})" if before and before == before else "")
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
    if title == title.upper() and len(title) > 4:
        title = title.title()
    return re.sub(
        r"\b(ceo|cfo|coo|cto|cio|cmo|evp|svp|vp|ii|iii)\b",
        lambda m: m.group(0).upper(),
        title,
        flags=re.I,
    )
