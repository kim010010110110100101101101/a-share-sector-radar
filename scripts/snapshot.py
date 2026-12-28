"""Fetch dated index closes and the matching public sector snapshots."""

import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
import source

TZ = timezone(timedelta(hours=8))
CATALOG = Path("data/catalog.json")
BENCHMARK = (
    "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh000300,day,,,640,qfq"
)


def session_date():
    now = datetime.now(TZ)
    return (now if now.hour >= 16 else now - timedelta(days=1)).strftime("%Y%m%d")


def benchmark():
    resp = requests.get(
        BENCHMARK, headers={"Referer": "https://gu.qq.com/"}, timeout=25
    )
    resp.raise_for_status()
    cutoff = session_date()
    raw = resp.json()["data"]["sh000300"]["day"]
    quotes = {r[0].replace("-", ""): float(r[2]) for r in raw}
    return {
        day: value
        for day, value in sorted(quotes.items())
        if day <= cutoff and value > 0
    }


def parse_page(html):
    labels = dict(re.findall(r"<dt>(.*?)</dt>\s*<dd[^>]*>(.*?)</dd>", html))

    def val(key):
        return float(labels[key].strip("%").replace(",", ""))

    price = float(re.search(r"board-xj[^>]*>(.*?)</span>", html)[1])
    pct = val("板块涨幅")
    prev, amount = val("昨收"), val("成交额(亿)")
    vol = val("成交量(万手)")
    if not (
        price > 0
        and prev > 0
        and amount > 0
        and vol > 0
        and abs((price / prev - 1) * 100 - pct) < 0.03
    ):
        raise ValueError("invalid price, change or volume")
    counts = re.search(
        r'涨跌家数.*?arr-rise-s">(\d+)</span>.*?arr-fall-s">(\d+)</span>', html, re.S
    )
    try:
        flow = val("资金净流入(亿)")
    except (ValueError, KeyError):
        flow = None
    return [
        price,
        amount,
        vol,
        flow,
        int(counts[1]) if counts else None,
        int(counts[2]) if counts else None,
        prev,
        pct,
    ]


def collect(catalog, skip=()):
    data = {}
    for board in catalog:
        code = board["code"]
        if code in skip:
            continue
        kind = "thshy" if board["kind"] == "industry" else "gn"
        try:
            name, actual, html = source.detail(kind, board["cid"])
            if code != actual:
                raise ValueError("code changed")
            data[code] = parse_page(html)
            if len(data) % 25 == 0:
                print("已校验详情", len(data), flush=True)
        except Exception as exc:
            print(code, str(exc)[:140], flush=True)
            if getattr(getattr(exc, "response", None), "status_code", None) in (
                401,
                403,
                429,
            ):
                break
    return data


def fetch():
    catalog = json.loads(CATALOG.read_text("utf8"))
    calendar = benchmark()
    day = max(calendar)
    print("沪深 300 最新收盘", day, flush=True)
    if day != session_date() or datetime.now(TZ).hour < 16:
        return
    data = collect(catalog)
    print("收盘快照", len(data), "/", len(catalog))
    Path(".cache/snapshot.json").write_text(
        json.dumps({"day": day, "data": data}, allow_nan=False), "utf8"
    )


if __name__ == "__main__":
    fetch()
