'use strict';
(async () => {
  const $ = (sel) => document.querySelector(sel),
    view = $('#view'),
    dialog = $('#drawer');
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c],
    );
  const names = {
    home: '市场总览',
    industry: '行业板块',
    concept: '概念板块',
    rotation: '板块轮动',
    funds: '资金监测',
    history: '历史复盘',
  };
  const terms = ['今日', '本周', '本月', '本季'],
    rolls = ['近 1 日', '近 5 日', '近 20 日', '近 60 日'];
  const labels = { industry: '行业', concept: '概念' };
  const shorts = {
    home: '总览',
    industry: '行业',
    concept: '概念',
    rotation: '轮动',
    funds: '资金',
    history: '复盘',
  };
  const screens = {
    '': '全部信号',
    rise: '四周期齐涨',
    start: '短期启动',
    turn: '趋势反转',
    weak: '高位转弱',
    volume: '单日放量 ≥ 2 倍',
    climb: '连续 3 日排名上升',
  };
  const finite = Number.isFinite;
  const n = (v, d = 2) =>
    finite(v) ? v.toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
  const unit = (v, u = '', d = 2) => (finite(v) ? n(v, d) + u : '—');
  const cls = (v) => (!finite(v) || Math.abs(v) < 0.005 ? 'quiet' : v > 0 ? 'pos' : 'neg');
  const signed = (v, u = '%', d = 2) =>
    !finite(v) ? '—' : (v >= 0.005 ? '+' : '') + n(Math.abs(v) < 0.005 ? 0 : v, d) + u;
  const color = (v, u = '%', d = 2) => `<span class="${cls(v)}">${signed(v, u, d)}</span>`;
  const btn = (text, key, value, active = false, extra = '') =>
    `<button type="button" data-${key}="${value}" aria-pressed="${active}" ${extra}>${text}</button>`;
  const axis = (key, entries, selected) =>
    `<div class="seg">${entries.map(([k, v]) => btn(v, key, k, k === selected)).join('')}</div>`;
  const choice = (items, selected) =>
    Object.entries(items)
      .map(
        ([id, text]) =>
          `<option value="${esc(id)}" ${String(selected) === id ? 'selected' : ''}>${esc(text)}</option>`,
      )
      .join('');
  const openBoard = (r) =>
    `<button class="board" data-board="${r.code}" title="查看${esc(r.name)}">${esc(r.name)}</button>`;
  const dateLabel = (d) => Radar.iso(d);
  const narrow = (d) => d.slice(4, 6) + '/' + d.slice(6);
  const group = (list) => (list.length ? `<span class="num">${list.length}</span>` : '');
  let data;
  try {
    const embedded = $('#market');
    if (embedded) data = JSON.parse(embedded.textContent);
    else {
      const response = await fetch('./data/market.json', { cache: 'no-cache' });
      if (!response.ok) throw Error('加载失败');
      data = await response.json();
    }
  } catch {
    view.innerHTML =
      '<div class="empty">数据加载失败。请刷新页面，或使用 <a href="offline.html">单文件离线版</a>。</div>';
    return;
  }
  const { dates, boards, ref, status } = data,
    E = Radar.engine(data),
    now = dates.indexOf(status.latest);
  const counts = Object.fromEntries(
    Object.keys(labels).map((k) => [k, boards.filter((b) => b.kind === k).length]),
  );
  const param = new URLSearchParams(location.search);
  let page = 'home',
    kind = param.get('kind') === 'concept' ? 'concept' : 'industry',
    end = dates.indexOf(param.get('date'));
  if (end < 1) end = now;
  let p = Math.max(0, Radar.periods.indexOf(param.get('period'))),
    rolling = param.get('mode') === 'rolling';
  let direction = 1,
    sort = 'pct',
    signal = '',
    q = '',
    show = 40,
    leaders = { industry: 1, concept: 1 },
    current,
    ordered = [],
    cols = [];
  const periodName = () => (rolling ? rolls : terms)[p];
  function readHash() {
    const wanted = location.hash.substring(1);
    page = Object.hasOwn(names, wanted) ? wanted : 'home';
    if (Object.hasOwn(labels, page)) kind = page;
    q = '';
    show = 40;
    signal = '';
    direction = 1;
    sort = page === 'funds' ? 'net' : 'pct';
  }
  function link() {
    const url = new URL(location.href);
    url.search = '';
    if (end !== now) url.searchParams.set('date', dates[end]);
    if (p) url.searchParams.set('period', Radar.periods[p]);
    if (rolling) url.searchParams.set('mode', 'rolling');
    if (kind === 'concept') url.searchParams.set('kind', kind);
    url.hash = page;
    try {
      history.replaceState(null, '', url);
    } catch {}
  }
  function dateControl() {
    return `<div class="datebox"><button data-step="-1" aria-label="上个交易日" ${end <= 1 ? 'disabled' : ''}>‹</button>
    <label class="date"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>
    ${dateLabel(dates[end])}<select aria-label="选择复盘交易日" id="asOf">${dates
      .map((d, i) =>
        i ? `<option value="${i}" ${i === end ? 'selected' : ''}>${dateLabel(d)}</option>` : '',
      )
      .reverse()
      .join('')}</select></label>
    <button data-step="1" aria-label="下个交易日" ${end === dates.length - 1 ? 'disabled' : ''}>›</button>
    ${end !== now ? '<button class="latest" data-latest>返回最新</button>' : ''}</div>`;
  }
  function header() {
    const { base, days } = current.range,
      active = end === now;
    const desc =
      base >= 0
        ? `${narrow(dates[base + 1])}${days > 1 ? ' – ' + narrow(dates[end]) : ''} · ${days} 个交易日`
        : '缺少上期末数据';
    $('#nav').innerHTML = Object.entries(names)
      .map(
        ([id, label]) =>
          `<a href="#${id}" data-view="${id}" data-short="${shorts[id]}" ${page === id ? 'aria-current="page"' : ''}>${label}</a>`,
      )
      .join('');
    const scoped = boards.filter((b) => page === 'home' || b.kind === kind);
    const todayCount = scoped.filter((b) => b.rows[end]).length;
    const count =
      page === 'home' ? current.industry.length + current.concept.length : current[kind].length;
    const old = Date.now() - Date.parse(status.checked) > 48 * 36e5;
    const notice = [
      ...(active ? status.notes : []),
      active && old ? '距上次核验已超过 48 小时' : '',
      todayCount < scoped.length ? `该日有行情 ${todayCount} / ${scoped.length} 个板块` : '',
      count < todayCount ? `区间可排名 ${count} 个，已排除缺数或新设板块` : '',
    ].filter(Boolean);
    $('#controls').innerHTML = `<div class="heading"><div class="title"><h1>${names[page]}</h1>
    <span class="tag ${active && !old && status.target === status.latest ? '' : 'past'}">${active ? '收盘数据' : '历史回看'}</span></div>
    ${dateControl()}</div>
    <div class="filters"><div class="filterleft">${axis(
      'mode',
      [
        ['calendar', '自然周期'],
        ['rolling', '滚动周期'],
      ],
      rolling ? 'rolling' : 'calendar',
    )}
    ${axis(
      'period',
      (rolling ? rolls : terms).map((t, i) => [i, t]),
      p,
    )}</div>
    <span class="range">${desc}</span></div>
    ${notice.length ? `<div class="notice">${notice.join(' · ')} <button data-info>查看口径</button></div>` : ''}`;
    $('#health').innerHTML =
      `<button data-info>数据状态</button> · 北京时间 ${esc(status.checked.slice(0, 16).replace('T', ' '))} 检查 ${!$('#market') ? ' · <a href="offline.html" download="板块雷达.html">下载离线版</a>' : ''}`;
  }
  function spark(values, large = false) {
    const W = large ? 620 : 280,
      H = large ? 160 : 52,
      raw = values.filter(finite);
    if (raw.length < 2) return '<div class="quiet">数据不足</div>';
    const lo = Math.min(...raw),
      hi = Math.max(...raw),
      spread = hi - lo || 1;
    const x = (i) => 4 + (i * (W - 8)) / (values.length - 1),
      y = (v) => H - 5 - ((v - lo) / spread) * (H - 11);
    let line = '';
    values.forEach((v, i) => {
      if (finite(v))
        line += (finite(values[i - 1]) ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1) + ' ';
    });
    const tint = cls(raw.at(-1) - raw[0]),
      id = 'gradient' + (large ? 'detail' : 'ref');
    return `<svg role="img" aria-label="收盘走势，最低 ${n(lo)}，最高 ${n(hi)}" class="spark ${tint}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="currentColor" stop-opacity=".19"/><stop offset="100%" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    ${raw.length === values.length ? `<path d="${line} L${W - 4} ${H} L4 ${H}Z" fill="url(#${id})"/>` : ''}
    <path d="${line}" fill="none" stroke="currentColor" stroke-linejoin="round" vector-effect="non-scaling-stroke" stroke-width="2"/>
    ${finite(values.at(-1)) ? `<circle cx="${W - 4}" cy="${y(values.at(-1))}" r="3" fill="currentColor"/>` : ''}</svg>`;
  }
  function summary(k) {
    const list = current[k],
      up = list.filter((s) => s.pct >= 0.005).length,
      down = list.filter((s) => s.pct <= -0.005).length;
    const flat = list.length - up - down;
    return `<section class="card breadth"><div class="row"><h3>${labels[k]}涨跌分布</h3><span class="muted">${list.length} / ${counts[k]}</span></div>
    <div class="count"><strong>${list.length ? n((up / list.length) * 100, 1) + '%' : '—'}</strong> 上涨占比</div>
    <div class="strip"><i style="flex:${up}"></i><i style="flex:${flat}"></i><i style="flex:${down}"></i></div>
    <div class="row legend"><span class="pos">涨 ${up}</span><span>平 ${flat}</span><span class="neg">跌 ${down}</span></div></section>`;
  }
  function topPanel(k) {
    const list = leaders[k] > 0 ? current[k] : [...current[k]].reverse();
    const slice = list.slice(0, 10),
      max = Math.max(...slice.map((r) => Math.abs(r.pct)), 0.01);
    return `<section class="card panel"><div class="row"><h2>${labels[k]}排行</h2>
    ${axis(
      'leaders',
      [
        [k + '1', '领涨'],
        [k + '0', '领跌'],
      ],
      k + leaders[k],
    )}</div>
    <div class="topline caption"><span>#</span><span>板块</span><span></span><span>${periodName()}涨跌</span><span>超额</span></div>
    ${
      slice
        .map(
          (s, i) => `<div class="topline"><span class="rank">${i + 1}</span>${openBoard(s)}
     <span class="bar"><i class="${cls(s.pct)}" style="width:${(Math.abs(s.pct) / max) * 100}%"></i></span>${color(s.pct)}${color(s.excess, '')}</div>`,
        )
        .join('') || empty()
    }
    <a class="more" href="#${k}" data-view="${k}">查看全部${labels[k]} ${group(list)} →</a></section>`;
  }
  function empty(t = '当前区间暂无可比数据') {
    return `<div class="empty">${t}</div>`;
  }
  function overview() {
    return `<div class="cards">${summary('industry')}${summary('concept')}
    <section class="card breadth"><div class="row"><h3>沪深 300</h3><span class="muted">近 ${Math.min(20, end + 1)} 日走势</span></div>
    <div class="count"><strong>${n(ref[end])}</strong>${color(current.indexRet)}</div>
    ${spark(ref.slice(Math.max(0, end - 19), end + 1))}</section></div>
    <div class="twins">${topPanel('industry')}${topPanel('concept')}</div>
    <div class="footnote">超额为板块涨跌幅减同期沪深 300 涨跌幅，单位为百分点。</div>`;
  }
  const toggles = () => axis('kind', Object.entries(labels), kind);
  const changeFields = ['pct', 'excess', 'net', 'drawdown'];
  const headers = {
    rank: '涨幅排名',
    name: '板块名称',
    pct: '涨跌幅',
    move: '名次变化',
    amount: '成交额 / 亿',
    volume: '成交量 / 万手',
    excess: '超额 / 百分点',
    net: '净流入 / 亿',
    rises: '上涨天数',
    ratio: '成交额倍数',
    drawdown: '最大回撤',
    up: '上涨家数',
    down: '下跌家数',
    day: '日',
    week: '周',
    month: '月',
    quarter: '季',
  };
  function cell(r, key, plain = false) {
    let v = r[key];
    if (Radar.periods.includes(key))
      v = E.period(end, Radar.periods.indexOf(key), rolling).byCode.get(r.code).pct;
    if (plain) return key === 'name' ? v : finite(v) ? Number(v.toFixed(5)) : '';
    if (key === 'name') return openBoard(r);
    if (!finite(v)) return '—';
    if (key === 'move')
      return v === 0 ? '持平' : `<span class="${cls(v)}">${v > 0 ? '↑' : '↓'} ${Math.abs(v)}</span>`;
    if (changeFields.includes(key) || Radar.periods.includes(key))
      return color(v, ['excess', 'net'].includes(key) ? '' : '%');
    if (key === 'rises') return v + ' / ' + current.range.days;
    if (key === 'ratio') return unit(v, '×');
    return n(v, ['rank', 'up', 'down'].includes(key) ? 0 : 2);
  }
  function tablePage() {
    const money = page === 'funds',
      historyPage = page === 'history';
    cols = money
      ? ['rank', 'name', 'net', 'pct', 'amount', 'ratio', 'volume', 'up', 'down']
      : historyPage
        ? ['rank', 'name', 'day', 'week', 'month', 'quarter', 'excess', 'amount', 'rises', 'drawdown']
        : ['rank', 'name', 'pct', 'move', 'excess', 'amount', 'ratio', 'rises', 'drawdown', 'volume'];
    const screen = money
      ? ''
      : `<select aria-label="多周期筛选" id="screen">${choice(screens, signal)}</select>`;
    view.innerHTML = `<section class="card panel">
    <div class="row tabletop"><div class="tools">${money || historyPage ? toggles() : `<h2>${labels[kind]}强弱榜</h2>`}<span id="matches" class="muted"></span></div>
     <div class="tools">${screen}<input id="query" type="search" aria-label="搜索板块" placeholder="搜索名称 / 代码" value="${esc(q)}"><button class="plain" data-csv>导出 CSV</button></div></div>
    <div class="footnote" id="tableNote"></div><div id="table"></div></section>`;
    $('#query').addEventListener('input', (e) => {
      q = e.target.value;
      show = 40;
      drawTable();
    });
    drawTable();
  }
  function drawTable() {
    const money = page === 'funds',
      needle = q.trim().toLowerCase();
    const list = current[kind];
    ordered = list.filter(
      (s) =>
        (s.name.toLowerCase().includes(needle) || s.code.includes(needle)) &&
        E.screen(s, signal, end, rolling),
    );
    const val = (s) => {
      const v = Radar.periods.includes(sort)
        ? E.period(end, Radar.periods.indexOf(sort), rolling).byCode.get(s.code).pct
        : s[sort];
      return v ?? '';
    };
    ordered.sort((a, b) => {
      const x = val(a),
        y = val(b);
      if (x === '' || y === '') return (x === '') - (y === '');
      if (typeof x === 'string') return direction * y.localeCompare(x, 'zh-CN');
      return direction * (y - x) || a.rank - b.rank;
    });
    $('#matches').textContent = ordered.length + ' / ' + counts[kind];
    const nets = list.filter((s) => finite(s.net)).length;
    const coverage = list.filter((s) => finite(s.amount)).length;
    $('#tableNote').textContent =
      (money
        ? `净流入覆盖 ${nets}/${list.length}，按同花顺资金口径，缺日不累计。涨跌家数取所选交易日。`
        : page === 'history'
          ? '选择上方日期回看日、周、月、季表现，排名按当前选中的周期计算。'
          : '名次变化对比上一期。超额单位为百分点。') +
      ` 成交额覆盖 ${coverage}/${list.length}。` +
      (list.some((s) => s.estimated) ? '历史成交额或倍数含均价估算。' : '') +
      ' 缺数显示为 —。';
    $('#table').innerHTML = ordered.length
      ? `<div class="scroll"><table><thead><tr>${cols.map((k) => `<th scope="col"><button data-sort="${k}" class="${k === sort ? 'sorted' : ''}">${Radar.periods.includes(k) ? (rolling ? rolls : terms)[Radar.periods.indexOf(k)] : headers[k]} ${k === sort ? (direction > 0 ? '↓' : '↑') : '↕'}</button></th>`).join('')}</tr></thead>
    <tbody>${ordered
      .slice(0, show)
      .map((s) => `<tr>${cols.map((k) => `<td>${cell(s, k)}</td>`).join('')}</tr>`)
      .join('')}</tbody></table></div>
    ${ordered.length > show ? `<button class="more" data-more>再显示 ${Math.min(40, ordered.length - show)} 个 · 共 ${ordered.length} 个</button>` : ''}`
      : empty('没有符合条件的板块');
  }

  function rotation() {
    const packs = E.trail(end, p, rolling).reverse();
    const list = current[kind].slice(0, show);
    view.innerHTML = `<section class="card panel">
    <div class="row tabletop"><h2>强弱轮动</h2>${toggles()}</div>
    <div class="row heatlegend"><span>按最新一期涨幅排序 · 数字为当期名次</span><span>靠后 <i></i> 领先</span></div>
    ${
      !packs.length
        ? empty()
        : `<div class="scroll" id="map"><table class="heat"><thead><tr><th>板块</th>
    ${packs.map((a) => `<th>${narrow(dates[a.range.end])}</th>`).join('')}<th>本期涨跌</th></tr></thead><tbody>
    ${list
      .map(
        (s) =>
          `<tr><td>${openBoard(s)}</td>${packs
            .map((a) => {
              const { rank, pct } = a.byCode.get(s.code);
              if (!rank) return '<td>—</td>';
              const top = (rank - 1) / Math.max(a[kind].length - 1, 1);
              return `<td><button data-at="${a.range.end}" data-code="${s.code}" style="background:${top < 0.5 ? 'rgba(222,70,72,' + (1 - 2 * top) * 0.34 + ')' : 'rgba(0,140,111,' + (top - 0.5) * 0.66 + ')'}" title="${dateLabel(dates[a.range.end])} · ${signed(pct)}">${rank}</button></td>`;
            })
            .join('')}<td>${color(s.pct)}</td></tr>`,
      )
      .join('')}</tbody></table></div>
    ${current[kind].length > show ? '<button class="more" data-more>显示更多板块</button>' : ''}`
    }
    <div class="footnote">每列为一期的最后交易日。点选名次查看当日板块详情。</div></section>`;
    if ($('#map')) $('#map').scrollLeft = $('#map').scrollWidth;
  }
  function modal(title, html) {
    $('#drawer h2').textContent = title;
    $('.dialog-body').innerHTML = html;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function detail(code, at = end, selected = p) {
    const pack = E.ranked(at, selected, rolling),
      s = pack.byCode.get(code),
      b = s.board,
      t = b.rows[at];
    const labelsByMode = rolling ? rolls : terms;
    const stats = [
      ['当日收盘', n(t?.[0], 3)],
      ['区间成交额', unit(s.amount, ' 亿')],
      ['净流入', unit(s.net, ' 亿')],
      ['最大回撤', unit(s.drawdown, '%')],
      ['超额', unit(s.excess, ' 个百分点')],
      ['上涨天数', finite(s.rises) ? s.rises + ' / ' + pack.range.days : '—'],
    ];
    const points = E.trail(at, selected, rolling, [60, 26, 12, 8][selected]);
    const timeline = points.map((pt) => pt.range.end).reverse();
    const trend = timeline.map((i) => b.rows[i]?.[0]);
    const prices = trend.filter(finite);
    const bounds =
      prices.length > 1 ? `最低 ${n(Math.min(...prices))}　最高 ${n(Math.max(...prices))}` : '';
    const measure = rolling ? rolls[selected] + '区间' : ['日', '周', '月', '季'][selected];
    const trendTitle = rolling ? `每 ${Radar.windows[selected]} 个交易日收盘` : `${measure}收盘走势`;
    const recent = points.slice(0, 10).map((pt) => {
      const i = pt.range.end,
        r = pt.byCode.get(code);
      const isEstimate = b.rows.slice(pt.range.base + 1, i + 1).some((v) => v?.[6] === 'A');
      const date =
        dates[i].slice(0, 4) === dates[at].slice(0, 4)
          ? narrow(dates[i])
          : dateLabel(dates[i]).slice(2).replaceAll('-', '/');
      return `<tr><td><button data-jump="${i}">${date}</button></td><td>${color(r.pct)}</td><td>${r.rank ?? '—'}</td><td>${isEstimate && finite(r.amount) ? '≈' : ''}${n(r.amount)}</td><td>${color(r.net, '')}</td></tr>`;
    });
    modal(
      b.name,
      `<div class="row"><span class="muted">${labels[b.kind]} · ${code} · ${dateLabel(dates[at])}</span>
    <a class="source" target="_blank" rel="noopener" href="https://q.10jqka.com.cn/${b.kind === 'industry' ? 'thshy' : 'gn'}/detail/code/${b.cid}/">同花顺 ↗</a></div>
    <div class="periodgrid">${labelsByMode
      .map((l, i) => {
        const row = E.period(at, i, rolling).byCode.get(code);
        return `<button data-detail-period="${i}" data-date-index="${at}" data-code="${code}" aria-pressed="${selected === i}" class="${selected === i ? 'selected' : ''}">${l}<b>${color(row.pct)}</b><small>${row.rank ? '第 ' + row.rank + ' 名' : '暂无排名'}</small></button>`;
      })
      .join('')}</div>
    <div class="row"><h3>${trendTitle}</h3><span class="muted">${timeline.length} 期${trend.some((v) => !finite(v)) ? ' · 缺数处断开' : ''}</span></div>
    <div class="chartkey muted">${bounds}</div>
    <div class="detailchart">${spark(trend, true)}</div><div class="row muted"><span>${timeline.length ? dateLabel(dates[timeline[0]]) : ''}</span><span>${dateLabel(dates[at])}</span></div>
    <h3 class="sub">${labelsByMode[selected]}统计</h3>
    <dl>${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <p class="footnote">${s.summary ? '部分日期仅有公布的涨跌幅，缺少收盘点位，区间回报按日复合。' : ''}${s.estimated ? '历史成交额或其对比基期含均价估算。' : ''} 缺数显示为 —。</p>
    <div class="row"><h3>分期明细</h3>${at !== end ? `<button class="plain" data-jump="${at}">切换到此日</button>` : '<span class="footnote">点选日期回看全市场</span>'}</div>
    <div class="scrollDetail"><table class="recent"><thead><tr><th>期末</th><th>涨跌幅</th><th>排名</th><th>成交额 / 亿</th><th>净流入 / 亿</th></tr></thead>
    <tbody>${recent.join('')}</tbody></table></div>`,
    );
  }
  function help() {
    const types = { D: '详情页', S: '概念汇总', A: '日线归档', K: '日线行情' };
    const unranked = boards.filter((b) => !current.byCode.get(b.code).rank);
    modal(
      '数据与统计口径',
      `<div class="info">
    <h3>更新状态</h3><p>检查时间为北京时间 ${esc(status.checked.slice(0, 16).replace('T', ' '))}，目标交易日 ${dateLabel(status.target)}，已收录 ${status.count} / ${status.total} 个板块。${status.notes.map(esc).join('。')}</p>
    <p>所选交易日 ${dateLabel(dates[end])} · ${Object.entries(types)
      .map(([k, v]) => v + ' ' + boards.filter((b) => b.rows[end]?.[6] === k).length)
      .join(' · ')}</p>
    <p>实际参与排名的行业有 ${current.industry.length} 个，概念有 ${current.concept.length} 个。按当前跟踪名单复盘，无法还原历史上每次成分调整和修订。</p>
    ${unranked.length ? `<details><summary>未参与本期排名的板块（${unranked.length}）</summary><p>${unranked.map((b) => esc(b.name)).join('、')}</p></details>` : ''}
    <h3>区间计算</h3><p>自然周从周一开始，月和季度按公历划分，统计至所选交易日。滚动周期分别取 1、5、20、60 个交易日。区间回报以期初前一交易日收盘为基准。日涨跌优先采用已公布数值。只有汇总涨幅的交易日，如缺区间端点收盘价则按日复合。缺少日行情时不参与对应区间排名。</p>
    <p>行业与概念按区间涨幅分别排名，同值按代码升序。名次变化与上一个自然周期或上一个不重叠的滚动区间比较。最大回撤按收盘计算，含基期。超额为相对沪深 300 的涨幅差。</p>
    <h3>成交与资金</h3><p>成交额、成交量、资金净流入逐日累加，缺任一天即留空。归档成交额按成交手数 × 100 × 均价估算。成交额倍数为本期日均成交额与此前 20 个交易日日均值之比。涨跌家数取所选日。</p>
    <p>资金净流入来自同花顺板块页面，无法识别特定账户或真实申赎。历史资金从首次取得快照开始积累。概念之间成分重叠，不可把各概念成交额或净流入直接加总。</p>
    <h3>信号筛选</h3><p>短期启动要求日涨幅前十且月排名在后半区。趋势反转要求季度下跌、周月上涨。高位转弱要求季度排名前十，周涨幅和日涨幅均为负。连续上升需连续三个交易日名次改善。放量要求单日成交额达到此前 20 日均值的两倍。</p>
    <h3>来源</h3><p><a href="https://q.10jqka.com.cn/thshy/" target="_blank" rel="noopener">同花顺行业</a> · <a href="https://q.10jqka.com.cn/gn/" target="_blank" rel="noopener">同花顺概念</a> · <a href="https://gu.qq.com/sh000300" target="_blank" rel="noopener">腾讯沪深 300</a> · <a href="https://github.com/dengliang68-sudo/market-data" target="_blank" rel="noopener">同口径历史归档</a> · <a href="https://github.com/kim010010110110100101101101/a-share-sector-radar/actions" target="_blank" rel="noopener">更新记录</a></p></div>`,
    );
  }
  function exportCSV() {
    const matrix = [
      [
        '日期',
        '板块代码',
        ...cols.map((k) =>
          Radar.periods.includes(k) ? (rolling ? rolls : terms)[Radar.periods.indexOf(k)] : headers[k],
        ),
        '成交额或对比基期含估算',
        '含汇总涨幅',
      ],
    ];
    for (const s of ordered)
      matrix.push([
        dateLabel(dates[end]),
        s.code,
        ...cols.map((k) => cell(s, k, true)),
        s.estimated ? '是' : '否',
        s.summary ? '是' : '否',
      ]);
    const csv = matrix
      .map((row) =>
        row
          .map((v) => {
            const raw = typeof v === 'string' && /^[=+@\-\t\r]/.test(v) ? "'" + v : String(v);
            return '"' + raw.replaceAll('"', '""') + '"';
          })
          .join(','),
      )
      .join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${labels[kind]}-${periodName()}-${dates[end]}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function render() {
    current = E.ranked(end, p, rolling);
    link();
    header();
    if (page === 'home') view.innerHTML = overview();
    else if (page === 'rotation') rotation();
    else tablePage();
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('button,a');
    if (!b) return;
    const a = b.dataset;
    if (b.id === 'help' || 'info' in a) return help();
    if (b.classList.contains('close')) return dialog.close();
    if ('detailPeriod' in a) {
      detail(a.code, Number(a.dateIndex), Number(a.detailPeriod));
      $('.periodgrid .selected').focus({ preventScroll: true });
      return;
    }
    if ('board' in a) return detail(a.board);
    if ('at' in a) return detail(a.code, +a.at);
    if ('csv' in a) return exportCSV();
    if ('sort' in a) {
      direction = sort === a.sort ? -direction : ['rank', 'name'].includes(a.sort) ? -1 : 1;
      sort = a.sort;
      return drawTable();
    }
    if ('view' in a) {
      if (ev.ctrlKey || ev.metaKey) return;
      ev.preventDefault();
      if (page !== a.view) {
        try {
          history.pushState(null, '', '#' + a.view);
        } catch {
          location.hash = a.view;
        }
        readHash();
        window.scrollTo(0, 0);
      }
    } else if ('leaders' in a) leaders[a.leaders.slice(0, -1)] = Number(a.leaders.at(-1));
    else if ('jump' in a) {
      end = +a.jump;
      dialog.close();
    } else if ('step' in a) end = Math.min(dates.length - 1, Math.max(1, end + Number(a.step)));
    else if ('latest' in a) end = now;
    else if ('kind' in a) {
      kind = a.kind;
      signal = '';
      q = '';
      show = 40;
    } else if ('period' in a) p = +a.period;
    else if ('mode' in a) rolling = a.mode === 'rolling';
    else if ('more' in a) {
      show += 40;
      return page === 'rotation' ? rotation() : drawTable();
    } else return;
    render();
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'asOf') {
      end = +e.target.value;
      render();
    }
    if (e.target.id === 'screen') {
      signal = e.target.value;
      show = 40;
      drawTable();
    }
  });
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)
        dialog.close();
    }
  });
  window.addEventListener('hashchange', () => {
    readHash();
    render();
  });
  readHash();
  render();
})();
