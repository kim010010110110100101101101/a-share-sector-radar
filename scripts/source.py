"""Public Tonghuashun quotes. The local page cache is disposable."""

import json
import re
import time
from pathlib import Path

import requests

BASE = "https://q.10jqka.com.cn/"
KLINE = "https://d.10jqka.com.cn/v6/line/"
CACHE = Path(".cache")
CACHE.mkdir(exist_ok=True)
http = requests.Session()
last = 0.0


def page(url, key):
    global last
    file = CACHE / key
    if file.exists() and file.stat().st_size > 50:
        return file.read_text("utf8")
    http.headers.update(
        {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
            "Referer": BASE,
        }
    )
    for attempt in range(3):
        spacing = 3.1 if key.endswith(".js") else 2.1
        time.sleep(max(0, last + spacing - time.monotonic()))
        last = time.monotonic()
        try:
            response = http.get(url, timeout=(5, 12))
            response.raise_for_status()
            s = response.content.decode("gb18030", errors="replace")
            if (
                "quotebridge_" not in s
                if key.endswith(".js")
                else "/detail/code/" not in s
            ):
                raise ValueError("empty or unrecognized reply")
            file.write_text(s, "utf8")
            return s
        except (requests.RequestException, ValueError) as exc:
            if attempt == 2 or getattr(
                getattr(exc, "response", None), "status_code", 0
            ) in (401, 403, 404, 429):
                raise
            time.sleep(1.5 * (attempt + 1))


def directory(kind):
    html = page(BASE + kind + "/", kind + ".htm")
    links = dict(re.findall(kind + r'/detail/code/(\d+)/"[^>]*>([^<]+)</a>', html))
    index = {}
    if kind == "gn":
        section = re.search(r"""id="gnSection" value='([^']+)'""", html)
        if section:
            for r in json.loads(section[1]).values():
                cid = str(r["cid"])
                links.setdefault(cid, r["platename"])
                index[cid] = r["platecode"]
    return links, index


def detail(kind, cid):
    html = page(f"{BASE}{kind}/detail/code/{cid}/", cid + ".htm")
    heading = re.search(r"<h3>\s*([^<]+)<span>(\d+)</span>", html)
    if not heading:
        raise ValueError("missing index code")
    return heading[1].strip(), heading[2], html


def quote(symbol, part):
    content = page(f"{KLINE}{symbol}/01/{part}.js", f"{symbol}-{part}.js")
    return json.loads(content[content.index("{") : content.rindex("}") + 1])
