"""Do these alerts matter? Test them on 20 years of prices.

Two questions, answered against comparable stocks and not only against the S&P 500 (the typical
single stock trails the index, so "it lost to the S&P 500" proves little by itself):

    reaction    close before the filing day -> close of the first trading day after it.
                Did the price move when the purchase became public?
    afterwards  close of that first trading day -> N trading days later.
                Could a reader of the alert still have gained?

Each alert is compared with its 10 closest "twins": stocks without a recent alert, on the same
day, most similar in trading volume, volatility, price level and past 3-month move. A coin flip
means 50% of alerts beat their twins.

Prices: Stooq bulk file (personal use). Only aggregated results leave this module.
"""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
from sqlalchemy import text

from public_edge.ingest.stooq_prices import index_zip, normalize_ticker

HORIZONS = {"1w": 5, "1m": 21, "3m": 63, "6m": 126, "12m": 252}
SPLIT_YEAR = 2019
TWINS = 10


class Panel:
    """Daily closes and dollar volumes as arrays: rows = trading days, columns = companies."""

    def __init__(self, days, close, dollars, ciks):
        self.days, self.close, self.ciks = days, close, ciks
        self.col = {int(c): j for j, c in enumerate(ciks)}
        ret = np.full_like(close, np.nan)
        ret[1:] = close[1:] / close[:-1] - 1
        clipped = pd.DataFrame(np.clip(ret, -0.5, 0.5))
        # Shifted by 3 days so the event itself never influences the matching.
        self.vol = clipped.rolling(60, min_periods=40).std().shift(3).to_numpy()
        self.size = pd.DataFrame(dollars).rolling(60, min_periods=40).mean().shift(3).to_numpy()


def load_panel(zip_path: Path, tickers: pd.DataFrame, since: int = 20050101) -> Panel:
    """tickers: cik, ticker, last_filed. A reused ticker goes to its most recent owner."""
    with zipfile.ZipFile(zip_path) as zf:
        files = index_zip(zf)
        t = tickers.assign(key=tickers["ticker"].map(normalize_ticker))
        t = t[t["key"].isin(files)].sort_values("last_filed").drop_duplicates("key", keep="last")
        spy = _read(zf, files["SPY"], since)
        days = spy.index.to_numpy()
        close = np.full((len(days), len(t)), np.nan, "float32")
        dollars = np.full_like(close, np.nan)
        for j, key in enumerate(t["key"]):
            s = _read(zf, files[key], since)
            s = s[s.index.isin(days)]
            at = np.searchsorted(days, s.index.to_numpy())
            close[at, j] = s["close"]
            dollars[at, j] = s["close"] * s["volume"]
    return Panel(days, close, dollars, t["cik"].to_numpy())


def _read(zf: zipfile.ZipFile, name: str, since: int) -> pd.DataFrame:
    raw = zf.read(name)
    if len(raw) < 100:
        return pd.DataFrame({"close": [], "volume": []}, index=pd.Index([], dtype="int64"))
    df = pd.read_csv(io.BytesIO(raw), usecols=[2, 7, 8], names=["day", "close", "volume"], header=0)
    return df[(df["day"] >= since) & (df["close"] > 0)].drop_duplicates("day").set_index("day")


def measure(alerts: pd.DataFrame, panel: Panel) -> pd.DataFrame:
    """One row per alert and window: its return and the median return of its twins."""
    p, n_days = panel, len(panel.days)
    recent: dict[int, list[int]] = {}
    events = []
    for a in alerts.itertuples(index=False):
        j = p.col.get(int(a.cik))
        i = int(np.searchsorted(p.days, int(a.date.strftime("%Y%m%d")), side="right"))
        if j is None or i >= n_days or i < 70:
            continue
        events.append((i, j, a))
        recent.setdefault(j, []).append(i)
    busy = np.zeros(p.close.shape, dtype=bool)
    for j, idx in recent.items():
        for i in idx:
            busy[max(0, i - 30) : i + 31, j] = True

    windows = {"reaction": (-2, 0), **{k: (0, h) for k, h in HORIZONS.items()}}
    out = []
    for i, j, a in events:
        with np.errstate(all="ignore"):
            past = p.close[i - 3] / p.close[i - 66]
            x = np.vstack(
                [
                    np.log(p.size[i]) / 1.5,
                    np.log(p.vol[i]) / 0.35,
                    np.log(p.close[i - 3]) / 1.2,
                    np.log(past) / 0.2,
                ]
            )
        ok = np.isfinite(x).all(axis=0) & (p.close[i - 3] >= 1) & (p.size[i] >= 1e5)
        if not ok[j]:
            continue
        dist = ((x - x[:, [j]]) ** 2).sum(axis=0)
        dist[~ok | busy[i]] = np.inf
        dist[j] = np.inf
        for name, (k0, k1) in windows.items():
            if i + k1 >= n_days:
                continue
            r = p.close[i + k1] / p.close[i + k0] - 1
            d = np.where(np.isfinite(r), dist, np.inf)
            twins = np.argpartition(d, TWINS)[:TWINS]
            if not np.isfinite(r[j]) or not np.isfinite(d[twins]).all():
                continue
            out.append(
                {
                    "window": name,
                    "cik": int(a.cik),
                    "date": a.date,
                    "rules": a.rules,
                    "ret": float(r[j]),
                    "excess": float(r[j] - np.median(r[twins])),
                    "twin_rets": r[twins].astype(float),
                }
            )
    return pd.DataFrame(out)


def summarize(m: pd.DataFrame) -> dict[str, float]:
    """Share of alerts that beat their twins, with a 95% interval that resamples whole months
    (alerts from the same month are not independent)."""
    win = m["excess"] > 0
    months = m["date"].dt.strftime("%Y-%m")
    g = win.groupby(months).agg(["sum", "count"]).to_numpy()
    pick = np.random.default_rng(0).integers(0, len(g), (2000, len(g)))
    boot = g[pick].sum(axis=1)
    lo, hi = np.percentile(boot[:, 0] / boot[:, 1], [2.5, 97.5])
    return {
        "n": len(m),
        "beat": float(win.mean()),
        "lo": float(lo),
        "hi": float(hi),
        "median": float(m["excess"].median()),
    }


def study_table(m: pd.DataFrame) -> pd.DataFrame:
    """All alerts and each rule, for every window, before and after SPLIT_YEAR."""
    names = ["all", *sorted({r for rules in m["rules"] for r in rules})]
    rows = []
    for rule in names:
        sub = m if rule == "all" else m[m["rules"].map(lambda rs, rule=rule: rule in rs)]
        for window, g in sub.groupby("window", sort=False):
            parts = {
                "all": g,
                "early": g[g["date"].dt.year < SPLIT_YEAR],
                "late": g[g["date"].dt.year >= SPLIT_YEAR],
            }
            for period, part in parts.items():
                if len(part) >= 30:
                    rows.append(
                        {"rule": rule, "window": window, "period": period, **summarize(part)}
                    )
    return pd.DataFrame(rows)


PARTS = {"up_20": (0.2, np.inf), "up": (0, 0.2), "down": (-0.2, 0), "down_20": (-np.inf, -0.2)}


def profit_table(m: pd.DataFrame) -> dict:
    """Plain gains and losses after buying at the first close, for the alerts and for their twins.

    Beating similar stocks and making money are different things: this counts the second."""
    out = {}
    for window, g in m[m["window"] != "reaction"].groupby("window", sort=False):
        own, twins = g["ret"].to_numpy(), np.concatenate(g["twin_rets"].to_numpy())
        out[window] = {"n": len(g)}
        for name, r in (("alerts", own), ("twins", twins)):
            parts = {k: float(((r > lo) & (r <= hi)).mean()) for k, (lo, hi) in PARTS.items()}
            row = {"gained": float((r > 0).mean()), "median": float(np.median(r)), **parts}
            out[window][name] = {k: round(v, 4) for k, v in row.items()}
        out[window]["difference"] = _difference(g)
    return out


def _difference(g: pd.DataFrame, draws: int = 2000) -> dict:
    """Alerts minus twins, with 95% intervals: is the gap more than chance?

    An alert always stays with its own twins, and whole months are drawn together. Windows of a
    year overlap from month to month, so the same is repeated with blocks of 12 months in a row."""
    month = g["date"].dt.year * 12 + g["date"].dt.month
    month = (month - month.min()).to_numpy()
    own, twins = g["ret"].to_numpy(), np.stack(g["twin_rets"].to_numpy())
    by_month = [np.flatnonzero(month == k) for k in range(month.max() + 1)]

    def gap(rows: np.ndarray) -> tuple[float, float]:
        a, b = own[rows], twins[rows].ravel()
        return float((a > 0).mean() - (b > 0).mean()), float(np.median(a) - np.median(b))

    gained, median = gap(np.arange(len(g)))
    out = {"gained": round(gained, 4), "median": round(median, 4)}
    rng, n = np.random.default_rng(0), len(by_month)
    for name, size in (("month", 1), ("year", min(12, n))):
        got = []
        for _ in range(draws):
            starts = rng.integers(0, n, -(-n // size))
            # Blocks run past the end into the beginning, so every month is equally likely.
            months = ((starts[:, None] + np.arange(size)) % n).ravel()[:n]
            rows = np.concatenate([by_month[k] for k in months])
            if len(rows):
                got.append(gap(rows))
        lo, hi = np.percentile(np.array(got), [2.5, 97.5], axis=0)
        out[f"by_{name}"] = {
            "gained": [round(float(lo[0]), 4), round(float(hi[0]), 4)],
            "median": [round(float(lo[1]), 4), round(float(hi[1]), 4)],
        }
    return out


_SALES_SQL = """
SELECT CAST(c.external_id AS INTEGER) AS cik, f.filed_at AS filed
FROM (SELECT DISTINCT filing_id FROM transactions WHERE direction = 'SELL' AND price > 0) t
JOIN filings f ON f.id = t.filing_id JOIN companies c ON c.id = f.company_id
WHERE f.form_type = '4' AND f.market = 'US'
"""


def case_facts(alerts: pd.DataFrame, buys: pd.DataFrame, sales: pd.DataFrame) -> pd.DataFrame:
    """For each alert the facts that the site lays out for a reader, as known on that day."""
    from public_edge.alerts import case

    b = buys[buys["shares"] > 0]
    b = b.assign(price=b["value"] / b["shares"])
    known = case.history(b.iloc[:0], b)
    sold = {k: np.sort(pd.to_datetime(g).to_numpy()) for k, g in sales.groupby("cik")["filed"]}
    rows = []
    for a in alerts.to_dict("records"):
        top = max(a["purchases"], key=lambda p: p["value"])
        who = case.person(top, known.get((a["cik"], int(top["owner_cik"])), []))
        paid, day = top["value"] / top["shares"], np.datetime64(a["date"])
        s = sold.get(a["cik"], np.array([], dtype="datetime64[ns]"))
        lately = (s >= day - np.timedelta64(case.AROUND_DAYS, "D")) & (s <= day)
        grew, before = who.get("grew"), [x for _, x in who["earlier"]]
        rows.append(
            {
                "cik": int(a["cik"]),
                "date": a["date"],
                "habit": who["habit"],
                "small": grew is not None and grew < 0.05,
                "large": grew is not None and grew >= 0.2,
                "several": len({p["owner_cik"] for p in a["purchases"]}) > 1,
                "nobody_sold": not lately.any(),
                "paid_more_before": bool(before) and min(before) > paid * 1.1,
                "paid_less_before": bool(before) and max(before) < paid * 0.9,
            }
        )
    return pd.DataFrame(rows)


def case_table(m: pd.DataFrame, facts: pd.DataFrame) -> dict:
    """Did an alert with this fact do better a year later than similar shares?"""
    m = m[m["window"] == "12m"].merge(facts, on=["cik", "date"])
    names = [c for c in facts.columns if c not in ("cik", "date")]
    good = m["large"].astype(int) + m["several"] + m["nobody_sold"] + ~m["habit"]
    out = {"all": summarize(m)}
    out |= {k: summarize(m[m[k]]) for k in names if m[k].sum() >= 30}
    out |= {f"good_{n}": summarize(g) for n, g in m.groupby(good) if len(g) >= 30}
    return {k: {a: round(b, 4) for a, b in v.items()} for k, v in out.items()}


def run_study(engine, prices: Path, out: Path) -> pd.DataFrame:
    from public_edge.alerts import history, rules

    buys, first_seen = history.load_buys(engine), history.load_first_seen(engine)
    sales = pd.read_sql(text(_SALES_SQL), engine)
    alerts = rules.find_alerts(buys, first_seen)
    tickers = buys.sort_values("filed").drop_duplicates("cik", keep="last")
    tickers = tickers.rename(columns={"filed": "last_filed"})[["cik", "ticker", "last_filed"]]
    panel = load_panel(prices, tickers.dropna(subset=["ticker"]))
    measured = measure(alerts, panel)
    table = study_table(measured)
    years = (alerts["date"].max() - alerts["date"].min()).days / 365.25
    data = {
        "purchases": len(buys),
        "alerts": len(alerts),
        "alerts_per_week": round(len(alerts) / years / 52.18, 1),
        "first": f"{alerts['date'].min():%Y-%m}",
        "last": f"{alerts['date'].max():%Y-%m}",
        "case": case_table(measured, case_facts(alerts, buys, sales)),
        "profit": profit_table(measured),
        "table": table.round(4).to_dict("records"),
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, indent=1), encoding="utf-8")
    return table
