"""Constrained client for the unauthenticated UN Comtrade preview API.

The public preview endpoint is intentionally limited to 500 records. This client
does not page around that limit or attempt to access paid endpoints.
"""

from __future__ import annotations

import json
import time
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from hashlib import sha256
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

PUBLIC_API = "https://comtradeapi.un.org/public/v1"
API_DOCS = "https://comtrade.un.org/en/api-docs"
PREVIEW_LIMIT = 500
PUBLIC_MIN_INTERVAL_SECONDS = 5.0
CLASSIFICATIONS = frozenset(
    {
        "HS",
        "H6",
        "H5",
        "H4",
        "H3",
        "H2",
        "H1",
        "H0",
        "SITC",
        "S4",
        "S3",
        "S2",
        "S1",
        "BE",
        "BE5",
        "EB",
        "EB10",
        "EB02",
        "EBS",
    }
)
FLOW_CODES = frozenset({"M", "X", "RX", "RM", "MIP", "XIP", "MOP", "XOP", "MIF", "XIF", "DX", "FM"})


class ComtradeError(RuntimeError):
    """An upstream error with a user-safe explanation."""


@dataclass(frozen=True)
class TradeQuery:
    period: str
    frequency: str = "A"
    classification: str = "HS"
    reporter_codes: tuple[str, ...] = ()
    partner_code: str | None = None
    flow_codes: tuple[str, ...] = ("M", "X")
    commodity_code: str | None = None

    def __post_init__(self) -> None:
        if self.frequency not in {"A", "M"}:
            raise ValueError("frequency must be A (annual) or M (monthly)")
        if self.frequency == "A" and (len(self.period) != 4 or not self.period.isdigit()):
            raise ValueError("annual period must be a four-digit year")
        if self.frequency == "M" and (
            len(self.period) != 6
            or not self.period.isdigit()
            or not 1 <= int(self.period[-2:]) <= 12
        ):
            raise ValueError("monthly period must be YYYYMM with a month from 01 to 12")
        if self.classification.upper() not in CLASSIFICATIONS:
            raise ValueError("unsupported UN Comtrade classification")
        if len(set(self.flow_codes)) != len(self.flow_codes) or any(
            flow.upper() not in FLOW_CODES for flow in self.flow_codes
        ):
            raise ValueError("unsupported or duplicate trade flow")
        if len(set(self.reporter_codes)) != len(self.reporter_codes):
            raise ValueError("reporter codes must be unique")
        if any(not _valid_country_code(code) for code in self.reporter_codes):
            raise ValueError("reporter codes must be numeric UN Comtrade area codes")
        if self.partner_code is not None and not _valid_country_code(self.partner_code, world=True):
            raise ValueError("partner code must be numeric or 0 for World")
        if self.commodity_code is not None and not (
            self.commodity_code.upper() == "TOTAL" or self.commodity_code.isdigit()
        ):
            raise ValueError("commodity code must be TOTAL or a numeric classification code")

    @property
    def query_hash(self) -> str:
        packed = json.dumps(asdict(self), sort_keys=True, separators=(",", ":"))
        return sha256(packed.encode()).hexdigest()

    def url(self) -> str:
        path = f"{PUBLIC_API}/preview/C/{self.frequency}/{self.classification.upper()}"
        params: list[tuple[str, str]] = []
        if self.reporter_codes:
            params.append(("reporterCode", ",".join(self.reporter_codes)))
        params.append(("period", self.period))
        if self.partner_code is not None:
            params.append(("partnerCode", self.partner_code))
        if self.commodity_code is not None:
            params.append(("cmdCode", self.commodity_code.upper()))
        if self.flow_codes:
            params.append(("flowCode", ",".join(flow.upper() for flow in self.flow_codes)))
        # Totals only: no split by second partner, transport mode or customs procedure.
        params += [("partner2Code", "0"), ("motCode", "0"), ("customsCode", "C00")]
        return f"{path}?{urlencode(params)}"

    def public_dict(self) -> dict[str, object]:
        return {
            "period": self.period,
            "frequency": self.frequency,
            "classification": self.classification.upper(),
            "reporter_codes": list(self.reporter_codes),
            "partner_code": self.partner_code,
            "flow_codes": [flow.upper() for flow in self.flow_codes],
            "commodity_code": self.commodity_code.upper() if self.commodity_code else None,
        }


def _valid_country_code(code: str, *, world: bool = False) -> bool:
    return (world and code == "0") or (code.isdigit() and 1 <= int(code) <= 999)


@dataclass(frozen=True)
class PreviewResult:
    query: TradeQuery
    records: tuple[dict[str, object], ...]
    reported_count: int
    retrieved_at: datetime
    elapsed_time: str | None = None

    @property
    def limited(self) -> bool:
        return self.reported_count >= PREVIEW_LIMIT or len(self.records) >= PREVIEW_LIMIT


class ComtradePreviewClient:
    """Unauthenticated client with a process-wide minimum one-second interval."""

    _lock = Lock()
    _last_request_at = 0.0

    def __init__(self, *, timeout: float = 30.0, min_interval: float = PUBLIC_MIN_INTERVAL_SECONDS):
        self.timeout = timeout
        self.min_interval = min_interval

    def fetch(self, query: TradeQuery) -> PreviewResult:
        with self._lock:
            wait = self.min_interval - (time.monotonic() - self.__class__._last_request_at)
            if wait > 0:
                time.sleep(wait)
            request = Request(
                query.url(),
                headers={"Accept": "application/json", "User-Agent": "PublicEdge research/0.1"},
            )
            try:
                with urlopen(request, timeout=self.timeout) as response:
                    payload = json.loads(response.read().decode("utf-8"))
            except HTTPError as exc:
                detail = exc.read().decode("utf-8", errors="replace")[:500]
                self.__class__._last_request_at = time.monotonic()
                raise ComtradeError(f"UN Comtrade returned HTTP {exc.code}: {detail}") from exc
            except (TimeoutError, URLError, OSError) as exc:
                self.__class__._last_request_at = time.monotonic()
                raise ComtradeError(f"UN Comtrade preview is unavailable: {exc}") from exc
            self.__class__._last_request_at = time.monotonic()

        upstream_error = payload.get("error")
        if upstream_error:
            raise ComtradeError(str(upstream_error))
        records = payload.get("data")
        if not isinstance(records, list):
            raise ComtradeError("UN Comtrade returned an unexpected preview response")
        count = payload.get("count", len(records))
        if not isinstance(count, int) or count < 0:
            raise ComtradeError("UN Comtrade returned an invalid result count")
        if len(records) > PREVIEW_LIMIT:
            raise ComtradeError("UN Comtrade preview exceeded its documented 500-record limit")
        if not all(isinstance(row, dict) for row in records):
            raise ComtradeError("UN Comtrade returned a malformed observation")
        return PreviewResult(
            query=query,
            records=tuple(records),
            reported_count=count,
            retrieved_at=datetime.now(UTC),
            elapsed_time=payload.get("elapsedTime"),
        )
