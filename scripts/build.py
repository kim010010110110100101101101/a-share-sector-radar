"""Build the static dashboard and a self-contained, offline copy."""

import json
import math
from pathlib import Path
from datetime import datetime
from refresh import read_history, get_ref, get_indices, CATALOG

DOCS = Path("docs")


def dataset():
    catalog = json.loads(CATALOG.read_text("utf8"))
    status = json.loads(Path("data/status.json").read_text("utf8"))
    ref = get_ref()
    history = read_history()
    days = sorted(ref)
    offsets = {date: n for n, date in enumerate(days)}
    boards = {b["code"]: {**b, "rows": [None] * len(days)} for b in catalog}
    if len(catalog) != len(boards) or len(days) < 2:
        raise ValueError("Incomplete reference or duplicate codes")
    for d, value in ref.items():
        datetime.strptime(d, "%Y%m%d")
        if value <= 0 or not math.isfinite(value):
            raise ValueError("Invalid benchmark")
    for (d, code), row in history.items():
        price, amount, volume, flow, up, down, src, pct = row
        if src not in ["D", "S", "K", "A"] or (price is None and pct is None):
            raise ValueError((d, code, "unknown source or missing quote"))
        if any(x is not None and x <= 0 for x in (price, amount, volume)):
            raise ValueError((d, code, "invalid quote"))
        if pct is not None and abs(pct) > 50:
            raise ValueError((d, code, "large change"))
        boards[code]["rows"][offsets[d]] = row
    count = sum(b["rows"][-1] is not None for b in boards.values())
    if (
        status["latest"] not in offsets
        or status["target"] != days[-1]
        or count != status["count"]
    ):
        raise ValueError("Coverage mismatch")
    return dict(
        dates=days,
        ref=[ref[d] for d in days],
        indices={
            symbol: [closes.get(d) for d in days]
            for symbol, closes in get_indices().items()
        },
        boards=list(boards.values()),
        status=status,
    )


def main():
    market = dataset()
    data = json.dumps(
        market, separators=(",", ":"), allow_nan=False, ensure_ascii=False
    )
    (DOCS / "data").mkdir(exist_ok=True)
    (DOCS / "data/market.json").write_text(data, "utf8")
    html = (DOCS / "index.html").read_text("utf8")
    html = html.replace(
        '<link rel="stylesheet" href="style.css">',
        "<style>" + (DOCS / "style.css").read_text("utf8") + "</style>",
    )
    scripts = "".join(
        (DOCS / file).read_text("utf8") + "\n" for file in ["metrics.js", "app.js"]
    )
    tag = '<script src="metrics.js"></script><script src="app.js"></script>'
    if tag not in html:
        raise ValueError("Offline template changed")
    safe = data.replace("<", r"\u003c")
    html = html.replace(
        tag,
        '<script id="market" type="application/json">'
        + safe
        + "</script><script>"
        + scripts
        + "</script>",
    )
    (DOCS / "offline.html").write_text(html, "utf8")
    print(
        len(market["boards"]),
        "boards,",
        len(market["dates"]),
        "sessions,",
        len(data),
        "bytes",
    )


if __name__ == "__main__":
    main()
