'use strict';

// A row is [close, turnover (亿元), volume (万手), net flow (亿元), advancing,
// declining, source quality, published daily change in percentage points].
const Radar = (() => {
  const periods = ['day', 'week', 'month', 'quarter'];
  const windows = [1, 5, 20, 60];
  const iso = (d) => d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6);
  const finite = Number.isFinite;
  function bucket(day, period) {
    if (period === 0) return day;
    if (period === 1) return Math.floor((Date.parse(iso(day)) / 86400000 + 3) / 7);
    if (period === 2) return day.slice(0, 6);
    return day.slice(0, 4) + 'Q' + Math.ceil(Number(day.slice(4, 6)) / 3);
  }
  function interval(days, end, p, rolling) {
    let base = end - 1;
    if (rolling) base = end - windows[p];
    else while (base >= 0 && bucket(days[base], p) === bucket(days[end], p)) base--;
    return { base, end, days: end - base, p, rolling };
  }
  function indexReturn(closes, { base, end }) {
    const start = closes[base],
      close = closes[end];
    if (!finite(start) || !finite(close) || start <= 0 || close <= 0) return null;
    return (close / start - 1) * 100;
  }
  function change(rows, i) {
    const row = rows[i],
      prior = rows[i - 1];
    if (finite(row?.[7])) return row[7];
    return prior?.[0] && row?.[0] ? (row[0] / prior[0] - 1) * 100 : null;
  }
  function stats(board, range, indexRet) {
    const { base, end, days } = range,
      rows = board.rows;
    const last = rows[end],
      first = rows[base];
    const out = {
      board,
      code: board.code,
      name: board.name,
      pct: null,
      excess: null,
      amount: null,
      volume: null,
      net: null,
      ratio: null,
      rises: null,
      drawdown: null,
      rank: null,
      move: null,
      estimated: false,
      summary: false,
      up: last?.[4] ?? null,
      down: last?.[5] ?? null,
    };
    if (!last || base < 0) return out;
    let net = 0,
      amount = 0,
      volume = 0,
      rises = 0,
      dd = 0,
      wealth = 1,
      peak = 1,
      complete = true;
    for (let i = base + 1; i <= end; i++) {
      const r = rows[i],
        ret = change(rows, i);
      if (!finite(ret)) complete = false;
      else {
        wealth *= 1 + ret / 100;
        peak = Math.max(wealth, peak);
        dd = Math.min(dd, (wealth / peak - 1) * 100);
        if (ret > 0) rises++;
      }
      if (r?.[6] === 'A') out.estimated = true;
      if (r?.[6] === 'S') out.summary = true;
      amount = finite(r?.[1]) && amount !== null ? amount + r[1] : null;
      volume = finite(r?.[2]) && volume !== null ? volume + r[2] : null;
      net = finite(r?.[3]) && net !== null ? net + r[3] : null;
    }
    Object.assign(out, { amount, volume, net });
    if (complete) {
      out.pct =
        days === 1
          ? change(rows, end)
          : first?.[0] && last[0]
            ? (last[0] / first[0] - 1) * 100
            : (wealth - 1) * 100;
      out.drawdown = dd;
      out.rises = rises;
      if (finite(indexRet)) out.excess = out.pct - indexRet;
    }
    // Compare period-average daily turnover with the 20 sessions preceding the interval.
    if (amount && base >= 19) {
      const prev = rows.slice(base - 19, base + 1);
      if (prev.every((r) => r?.[1] > 0)) {
        out.ratio = ((amount / days) * 20) / prev.reduce((s, r) => s + r[1], 0);
        out.estimated ||= prev.some((r) => r[6] === 'A');
      }
    }
    return out;
  }
  function engine(data) {
    const cache = new Map(),
      days = data.dates;
    function period(end, p, rolling) {
      const key = [end, p, rolling].join('/');
      if (cache.has(key)) return cache.get(key);
      const range = interval(days, end, p, rolling);
      const indexRet = indexReturn(data.ref, range);
      const all = { industry: [], concept: [] };
      const byCode = new Map();
      for (const b of data.boards) {
        const s = stats(b, range, indexRet);
        byCode.set(b.code, s);
        if (finite(s.pct)) all[b.kind].push(s);
      }
      for (const list of Object.values(all)) {
        list.sort((a, b) => b.pct - a.pct || a.code.localeCompare(b.code));
        list.forEach((s, i) => (s.rank = i + 1));
      }
      const pack = { ...all, byCode, range, indexRet };
      if (cache.size > 70) cache.delete(cache.keys().next().value);
      cache.set(key, pack);
      return pack;
    }
    function trail(end, p, rolling, count = 10) {
      const packs = [];
      for (let i = 0; i < count && end > 0; i++) {
        const current = period(end, p, rolling);
        if (current.range.base < 0) break;
        packs.push(current);
        end = current.range.base;
      }
      return packs;
    }
    function ranked(end, p, rolling) {
      const cur = period(end, p, rolling);
      const prev = cur.range.base >= 1 ? period(cur.range.base, p, rolling) : null;
      for (const s of cur.byCode.values()) {
        const rank = prev?.byCode.get(s.code)?.rank;
        s.move = rank && s.rank ? rank - s.rank : null;
      }
      return cur;
    }
    function screen(s, mode, end, rolling) {
      if (!mode) return true;
      const [d, w, m, q] = periods.map((_, i) => period(end, i, rolling).byCode.get(s.code));
      if (mode === 'rise') return [d, w, m, q].every((r) => r.pct > 0);
      if (mode === 'turn') return q.pct < 0 && w.pct > 0 && m.pct > 0;
      if (mode === 'volume') return d.ratio >= 2;
      if (mode === 'start')
        return d.rank && d.rank <= 10 && m.rank > period(end, 2, rolling)[s.board.kind].length / 2;
      if (mode === 'weak') return q.rank && q.rank <= 10 && w.pct < 0 && d.pct < 0;
      if (mode === 'climb') {
        const ranks = trail(end, 0, false, 4).map((a) => a.byCode.get(s.code).rank);
        return ranks.length === 4 && ranks.every((r, i) => r && (!i || ranks[i - 1] < r));
      }
      return false;
    }
    return { period, ranked, trail, screen };
  }
  return { engine, interval, indexReturn, change, stats, iso, bucket, periods, windows };
})();
if (typeof module !== 'undefined') module.exports = Radar;
