"""Fetch dated index closes and the matching public sector snapshots."""

import math
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
import source

TZ = timezone(timedelta(hours=8))
CATALOG = Path("data/catalog.json")
INDEX_URL = (
    "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={symbol},day,,,640,qfq"
)


def session_date():
    now = datetime.now(TZ)
    return (now if now.hour >= 16 else now - timedelta(days=1)).strftime("%Y%m%d")


def index_closes(symbol):
    resp = requests.get(
        INDEX_URL.format(symbol=symbol),
        headers={"Referer": "https://gu.qq.com/"},
        timeout=25,
    )
    resp.raise_for_status()
    cutoff = session_date()
    raw = resp.json()["data"][symbol]["day"]
    quotes = {r[0].replace("-", ""): float(r[2]) for r in raw}
    return {
        day: value
        for day, value in sorted(quotes.items())
        if day <= cutoff and math.isfinite(value) and value > 0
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


def collect(catalog):
    data = {}
    for board in catalog:
        code = board["code"]
        kind = "thshy" if board["kind"] == "industry" else "gn"
        try:
            _, actual, html = source.detail(kind, board["cid"])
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
