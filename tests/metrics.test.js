'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const R = require('../docs/metrics.js');
const days = ['20260930', '20261008', '20261009', '20261012', '20261013', '20261102', '20270104'];
const row = (price, flow = 1, amount = 5) => [price, amount, 4, flow, 5, 2, 'D', null];
const board = (code, rows, kind = 'industry') => ({ code, rows, name: code, kind });
const almost = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' != ' + y);

test('calendar boundaries, Monday and holiday gaps use the previous close', () => {
  assert.equal(R.interval(days, 4, 1, false).base, 2);
  assert.equal(R.interval(days, 4, 2, false).base, 0);
  assert.equal(R.interval(days, 5, 2, false).base, 4);
  assert.equal(R.interval(days, 5, 3, false).base, 0);
  assert.equal(R.interval(days, 6, 3, false).base, 5);
  assert.equal(R.interval(days, 5, 1, true).base, 0);
  assert.equal(R.interval(days, 5, 2, true).base, -15);
  assert.equal(R.bucket('20241230', 1), R.bucket('20250103', 1));
});
test('overview index returns use the selected close and calendar or rolling base', () => {
  const closes = [100, 95, 80, 120, 108, 110, 150];
  almost(R.indexReturn(closes, R.interval(days, 4, 0, false)), -10);
  almost(R.indexReturn(closes, R.interval(days, 4, 1, false)), 35);
  almost(R.indexReturn(closes, R.interval(days, 4, 2, false)), 8);
  almost(R.indexReturn(closes, R.interval(days, 5, 1, true)), 10);
  assert.equal(R.indexReturn(closes, R.interval(days, 4, 3, true)), null);
  assert.equal(R.indexReturn([100, null], { base: 0, end: 1 }), null);
  assert.equal(R.indexReturn([null, 105], { base: 0, end: 1 }), null);
});
test('period totals and drawdown include the base price, not base volume', () => {
  const s = R.stats(board('a', [row(100), row(90), row(120), row(99)]), { end: 3, base: 0, days: 3 }, 2);
  almost(s.pct, -1);
  almost(s.excess, -3);
  almost(s.drawdown, -17.5);
  assert.equal(s.amount, 15);
  assert.equal(s.net, 3);
  assert.equal(s.volume, 12);
  assert.equal(s.rises, 1);
});
test('missing quote invalidates returns; a missing flow does not become zero', () => {
  const r = { end: 2, base: 0, days: 2 },
    a = row(100),
    b = row(101, null);
  const s = R.stats(board('a', [a, null, b]), r, 0);
  assert.equal(s.pct, null);
  assert.equal(s.amount, null);
  assert.equal(s.net, null);
  const t = R.stats(board('a', [a, row(99), b]), r, 0);
  almost(t.pct, 1);
  assert.equal(t.net, null);
  assert.equal(t.amount, 10);
});
test('reported daily moves compound when close is missing, no imaginary cash', () => {
  const boardA = board('a', [row(100), row(110), [null, null, null, -2, null, null, 'S', -10]]);
  const s = R.stats(boardA, { end: 2, base: 0, days: 2 }, 0);
  almost(s.pct, -1);
  assert.equal(s.amount, null);
  assert.equal(s.net, -1);
  assert.equal(s.summary, true);
});
test('ranking, prior rank, kind isolation and historical cutoff', () => {
  const b = (code, prices, kind) =>
    board(
      code,
      prices.map((x) => row(x)),
      kind,
    );
  const a = b('a', [100, 90, 99, 98]),
    c = b('c', [100, 120, 108, 150]),
    z = b('z', [100, 130, 140, 155], 'concept');
  const engine = R.engine({ dates: days, ref: [100, 100, 101, 102], boards: [a, c, z] });
  const s = engine.ranked(2, 0, false);
  assert.equal(s.industry.length, 2);
  assert.equal(s.concept[0].rank, 1);
  assert.equal(s.industry[0].name, 'a');
  assert.equal(s.industry[0].move, 1);
  almost(s.industry[0].pct, 10);
  almost(s.industry[0].excess, 9);
  assert.equal(engine.ranked(3, 0, false).industry[0].name, 'c');
  assert.equal(s.industry[0].name, 'a');
});
test('amount multiple uses strictly prior 20 day mean', () => {
  const b = board('a', [...Array.from({ length: 20 }, () => row(10)), row(12, 4, 10)]);
  assert.equal(R.stats(b, { base: 19, end: 20, days: 1 }, 0).ratio, 2);
  assert.equal(R.stats(b, { base: 18, end: 19, days: 1 }, 0).ratio, null);
});
test('published dataset invariants, rank uniqueness and bounds', () => {
  const data = JSON.parse(fs.readFileSync('docs/data/market.json', 'utf8'));
  const engine = R.engine(data),
    end = data.dates.indexOf(data.status.latest);
  assert.ok(end > 60);
  for (const symbol of ['sh000001', 'sz399006']) {
    const closes = data.indices[symbol];
    assert.equal(closes.length, data.dates.length);
    assert.ok(closes.some(Number.isFinite));
    assert.ok(closes.every((v) => v === null || (Number.isFinite(v) && v > 0)));
  }
  assert.ok(data.boards.length >= 400);
  assert.equal(data.boards.filter((b) => b.rows.at(-1)).length, data.status.count);
  for (const rolling of [false, true]) {
    for (let p = 0; p < 4; p++) {
      const cur = engine.ranked(end, p, rolling);
      for (const kind of ['industry', 'concept']) {
        const list = cur[kind];
        assert.ok(list.length > 0);
        list.forEach((r, i) => {
          assert.equal(r.rank, i + 1);
          assert.ok(!i || r.pct <= list[i - 1].pct);
          assert.ok(r.drawdown <= 0);
          assert.ok(r.rises >= 0 && r.rises <= cur.range.days);
        });
      }
    }
  }
});

test('screening uses the selected date, prior ranks and available references only', () => {
  const ds = Array.from({ length: 64 }, (_, i) =>
    new Date(Date.UTC(2026, 7, 1 + i)).toISOString().slice(0, 10).replaceAll('-', ''),
  );
  const rows = [...Array(60).fill(100), 101, 103, 106, 110];
  const one = board(
    'a',
    rows.map((v, i) => row(v, 1, i === 63 ? 15 : 5)),
  );
  const cmp = (key, rate) =>
    board(
      key,
      Array.from({ length: 64 }, (_, i) => row(100 * Math.pow(1 + rate, i))),
    );
  const engine = R.engine({
    dates: ds,
    ref: ds.map(() => 100),
    boards: [one, cmp('b', 0.015), cmp('c', 0.025), cmp('d', 0.035)],
  });
  const selected = engine.period(63, 0, true).byCode.get('a');
  for (const mode of ['rise', 'volume', 'climb'])
    assert.ok(engine.screen(selected, mode, 63, true), mode);
  assert.equal(engine.screen(selected, 'volume', 62, true), false);
  assert.equal(engine.screen(selected, 'rise', 15, true), false);
  assert.equal(engine.screen(selected, 'turn', 63, true), false);
});
