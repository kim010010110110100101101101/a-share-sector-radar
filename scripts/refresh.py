"""Archive comparable daily observations. Run from the project root."""

import argparse
import csv
import json
import math
import os
import tempfile
from collections import defaultdict
from datetime import datetime
from pathlib import Path

import requests

import source
from snapshot import CATALOG, TZ, collect, index_closes, session_date

HISTORY = Path("data/history")
INDEX = Path("data/benchmark.csv")
INDICES = Path("data/indices.csv")
OVERVIEW_SYMBOLS = ("sh000001", "sz399006")
ARCHIVE = "https://raw.githubusercontent.com/dengliang68-sudo/market-data/main/data/ths_daily.parquet"
FIELDS = [
    "date",
    "code",
    "close",
    "amount_yi",
    "volume_wanshou",
    "net_yi",
    "up",
    "down",
    "source",
    "pct",
]
SINCE = "20260427"


def read_history():
    rows = {}
    for file in sorted(HISTORY.glob("*.csv")):
        with file.open(encoding="utf8", newline="") as stream:
            for date, code, *values in list(csv.reader(stream))[1:]:
                if (date, code) in rows:
                    raise ValueError(f"Duplicate: {date}/{code}")
                rows[date, code] = [
                    float(v) if v and i != 6 else v or None
                    for i, v in enumerate(values)
                ]
    return rows


def write_csv(file, items):
    with file.open("w", newline="", encoding="utf8") as out:
        writer = csv.writer(out, lineterminator="\n")
        for row in items:
            writer.writerow(
                [int(v) if isinstance(v, float) and v.is_integer() else v for v in row]
            )


def save(history, dates):
    groups = defaultdict(list)
    for (date, code), row in sorted(history.items()):
        groups[date[:6]].append([date, code, *row])
    HISTORY.mkdir(exist_ok=True)
    for month, items in groups.items():
        write_csv(HISTORY / (month + ".csv"), [FIELDS, *items])
    write_csv(INDEX, [["date", "close"], *sorted(dates.items())])


def get_ref():
    if not INDEX.exists():
        return {}
    with INDEX.open(encoding="utf8") as f:
        return {d: float(c) for d, c in list(csv.reader(f))[1:]}


def get_indices():
    series = {symbol: {} for symbol in OVERVIEW_SYMBOLS}
    if not INDICES.exists():
        return series
    with INDICES.open(encoding="utf8", newline="") as f:
        for row in csv.DictReader(f):
            day = row["date"]
            for symbol, closes in series.items():
                if not row[symbol]:
                    continue
                value = float(row[symbol])
                if not math.isfinite(value) or value <= 0 or day in closes:
                    raise ValueError(f"Invalid index close: {symbol}/{day}")
                closes[day] = value
    return series


def refresh_indices(days):
    series = get_indices()
    for symbol, closes in series.items():
        try:
            closes.update(index_closes(symbol))
        except Exception as exc:
            print(f"{symbol} 沿用已归档的收盘价: {exc}")
        if days[-1] not in closes:
            print(f"{symbol} 暂缺 {days[-1]} 收盘价")
    # Keep an empty cell for missing sessions, never carry a prior close forward.
    rows = [[day, *(series[s].get(day) for s in OVERVIEW_SYMBOLS)] for day in days]
    write_csv(INDICES, [["date", *OVERVIEW_SYMBOLS], *rows])


def directory(catalog):
    current = {b["code"]: b for b in catalog}
    known = {b["cid"]: b["code"] for b in catalog}
    for kind, name in [("thshy", "industry"), ("gn", "concept")]:
        try:
            links, index = source.directory(kind)
            if len(links) < (60 if kind == "thshy" else 200):
                raise ValueError("incomplete directory")
            for cid, label in links.items():
                code = cid if kind == "thshy" else index.get(cid, known.get(cid))
                if not code:
                    label, code, _ = source.detail(kind, cid)
                if not (
                    code.isdigit()
                    and cid.isdigit()
                    and len(code) == 6
                    and 0 < len(label) < 60
                ):
                    continue
                current[code] = dict(cid=cid, code=code, name=label.strip(), kind=name)
        except Exception as exc:
            print(f"{kind} 目录沿用已知记录: {exc}")
    return sorted(current.values(), key=lambda b: b["code"])


def load_archive(history, dates, allowed):
    import pyarrow.parquet as pq

    file = source.CACHE / "ths_daily.parquet"
    with requests.get(ARCHIVE, timeout=85, stream=True) as resp:
        resp.raise_for_status()
        with file.open("wb") as out:
            for chunk in resp.iter_content(512 * 1024):
                out.write(chunk)
    names = ["trade_date", "ts_code", "close", "vol", "avg_price"]
    archive = pq.ParquetFile(file)
    for batch in archive.iter_batches(columns=names, batch_size=10000):
        for day, ticker, price, vol, avg in zip(
            *[col.to_pylist() for col in batch.columns]
        ):
            code = ticker.split(".")[0]
            if code not in allowed or day not in dates:
                continue
            if not price or not math.isfinite(price) or price <= 0:
                continue
            old = history.get((day, code))
            if old and old[6] == "K":
                continue
            volume = (
                round(vol / 10000, 6)
                if vol and vol > 0 and math.isfinite(vol)
                else None
            )
            amount = (
                round(vol * avg / 1e6, 4)
                if volume and avg and avg > 0 and math.isfinite(avg)
                else None
            )
            if old and old[6] == "D" and abs(old[0] - price) >= 0.011:
                print("Archive price conflict", day, code)
                continue
            if old and old[6] == "D":
                history[day, code] = [
                    price,
                    old[1],
                    volume or old[2],
                    *old[3:6],
                    "D",
                    None,
                ]
            else:
                flow = old[3] if old else None
                history[day, code] = [
                    price,
                    amount,
                    volume,
                    flow,
                    None,
                    None,
                    "A",
                    None,
                ]


def match_snapshot(history, days, code, values):
    price, amount, vol, flow, up, down, prev, pct = values
    day = days[-1]
    base = history.get((days[-2], code))
    old = history.get((day, code))
    if old and old[0] and abs(price - old[0]) > 0.011:
        return False
    if not old and not (base and base[0]):
        return False
    if base and base[0] and abs(prev - base[0]) > 0.011:
        return False
    if old and old[6] == "K":
        old[3:6] = [flow, up, down]
    else:
        history[day, code] = [
            old[0] if old and old[0] else price,
            amount,
            vol,
            flow,
            up,
            down,
            "D",
            None if old and old[6] == "A" else pct,
        ]
    return True


def summary_rows():
    import re

    page = source.CACHE / "gn.htm"
    if not page.exists():
        return {}
    html = page.read_text("utf8")
    body = re.search(r"""id="gnSection" value='([^']+)'""", html)
    section = json.loads(body[1]).values() if body else []
    return {r["platecode"]: r for r in section}


def add_summary(history, day, allowed, summary, shots):
    # The list has no reliable timestamp. Require agreement with current detail quotes.
    common = [
        k
        for k in shots
        if k in summary
        and (day, k) in history
        and isinstance(summary[k].get("199112"), (int, float))
    ]
    if len(common) < 3 or sum(
        abs(shots[k][7] - summary[k]["199112"]) <= 0.02 for k in common
    ) < 0.9 * len(common):
        print("概念汇总缺少同期交叉验证，保留已确认数据")
        return
    for code, entry in summary.items():
        pct = entry.get("199112")
        if code not in allowed or type(pct) not in (float, int):
            continue
        net = entry.get("zjjlr")
        if type(net) not in (float, int):
            net = None
        if (day, code) in history:
            row = history[day, code]
            if row[3] is None:
                row[3] = net
        else:
            history[day, code] = [
                None,
                None,
                None,
                net,
                None,
                None,
                "S",
                pct,
            ]


def apply_kline(history, dates, code, bars):
    """Update only dated observations, preserving same-day flow and breadth."""
    for day, price, volume, cash in bars:
        if day not in dates or not all((price, volume, cash)):
            continue
        p, v, a = float(price), float(volume), float(cash)
        if not all(math.isfinite(x) and x > 0 for x in (p, v, a)):
            continue
        old = history.get((day, code), [None] * 8)
        if old[0] and abs(old[0] - p) > 0.011:
            print("Close conflict", day, code, old[0], p)
            continue
        history[day, code] = [
            p,
            round(a / 1e8, 6),
            round(v / 1e6, 6),
            *old[3:6],
            "K",
            None,
        ]


def bars_for(key, part):
    blob = source.quote(key, part)
    if part == "today":
        q = blob[key]
        return [[q["1"], q["11"], q["13"], q["19"]]]
    return [
        [r[0], r[4], r[5], r[6]]
        for r in (
            line.split(",") for line in blob["data"].split(";") if line.count(",") >= 6
        )
    ]


def supplement(history, dates, catalog):
    target = max(dates)
    ids = [b["code"] for b in catalog]
    missing = [k for k in ids if (target, k) not in history]
    limited = [
        k for k in ids if (target, k) in history and history[target, k][6] == "S"
    ]
    prior = sorted(dates)[-2]
    gaps = [k for k in ids if (prior, k) not in history or not history[prior, k][0]]
    # Prioritize missing prices; the later reconciliation job can fill the rest.
    tasks = [(k, "today") for k in missing]
    tasks += [(k, "last") for k in gaps]
    tasks += [(k, "today") for k in limited]
    failures = 0
    for i, (code, part) in enumerate(tasks[:150]):
        try:
            rows = bars_for("bk_" + code, part)
            apply_kline(history, dates, code, rows)
            failures = 0
            if i % 25 == 0:
                print("日线补齐", i + 1, "/", min(150, len(tasks)), flush=True)
        except Exception as exc:
            failures += 1
            print("日线暂缺", code, str(exc)[:100])
            if failures >= 3 or getattr(
                getattr(exc, "response", None), "status_code", None
            ) in (401, 403, 429):
                break


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--fast", action="store_true", help="Reconcile published archive only"
    )
    args = parser.parse_args()
    catalog = json.loads(CATALOG.read_text("utf8"))
    history = read_history()
    dates = get_ref()
    notes = []
    if not args.fast:
        catalog = directory(catalog)
    calendar_ok = True
    try:
        ref = index_closes("sh000300")
        if len(ref) < 80 or (dates and max(ref) < max(dates)):
            raise ValueError("基准序列过短或过期")
        dates.update({d: v for d, v in ref.items() if d >= SINCE})
    except Exception:
        if not dates:
            raise
        calendar_ok = False
        notes.append("沪深 300 未更新，保留已核验交易日")
    allowed = {b["code"] for b in catalog}
    days = sorted(dates)
    target = days[-1]
    try:
        load_archive(history, dates, allowed)
    except Exception as exc:
        print("补录不可用", exc)
        notes.append("日线归档暂不可用")
    current = (
        target == session_date()
        and datetime.now(TZ).hour >= 16
        and not args.fast
        and calendar_ok
    )
    if current:
        summary = summary_rows()
        known = {
            k
            for (d, k), v in history.items()
            if d == target and v[3] is not None and v[6] in ("D", "K")
        }
        anchors = set(list(summary)[:5])
        pending = [
            b for b in catalog if b["code"] not in known and b["code"] not in anchors
        ]
        pending.sort(
            key=lambda b: (
                b["code"] in summary,
                b["kind"] != "industry",
                (target, b["code"]) in history,
            )
        )
        pending = [b for b in catalog if b["code"] in anchors] + pending
        shots = collect(pending[:68])
        good = sum(
            match_snapshot(history, days, k, row)
            for k, row in shots.items()
            if k in allowed
        )
        if good >= 3 and summary:
            add_summary(history, target, allowed, summary, shots)
        supplement(history, dates, catalog)
    counts = defaultdict(int)
    for d, _ in history:
        counts[d] += 1
    if not counts:
        raise ValueError("No usable data")
    show = max(d for d, count in counts.items() if count >= len(catalog) * 0.80)
    if show < target:
        notes.append("目标交易日尚未收齐，默认展示最近覆盖达到 80% 的交易日")
    meta = dict(
        checked=datetime.now(TZ).isoformat(timespec="minutes"),
        target=target,
        latest=show,
        count=counts[target],
        total=len(catalog),
        notes=notes,
    )
    print(meta)
    out = os.environ.get("GITHUB_STEP_SUMMARY")
    if out:
        with open(out, "a", encoding="utf8") as f:
            print(
                f"### 交易日 {target}，已收录 {counts[target]} / {len(catalog)} 个板块\n",
                *notes,
                file=f,
            )
    refresh_indices(days)
    save(history, dates)
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=1) + "\n", "utf8")
    Path("data/status.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n", "utf8"
    )


if __name__ == "__main__":
    # Scope the cache to one run. Never reuse an undated detail page from yesterday.
    with tempfile.TemporaryDirectory(prefix="sector-") as tmp:
        source.CACHE = Path(tmp)
        main()
