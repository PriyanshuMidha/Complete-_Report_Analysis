// All sales analysis. Pure functions over the list of bills, so every number can be tested.
import { addDays, addMonths, daysBetween, daysInMonth, mondayOf, monthEnd, monthOf, monthsBetween } from './dates.js';

export const ACTIVE_DAYS = 30;
export const SLOWING_DAYS = 45;
export const SIMILAR_COUNT = 19;
const BANDS = [500, 750, 1000, 1250, 1500, 2000, Infinity];

const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
const div = (a, b) => (b ? a / b : 0);
const byDesc = (f) => (a, b) => f(b) - f(a);
const groupBy = (list, f) => {
  const m = new Map();
  for (const x of list) {
    const k = f(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
};
const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const totals = (bills) => {
  const sales = sum(bills, (b) => b.amount);
  const pieces = sum(bills, (b) => b.qty);
  return { sales, bills: bills.length, pieces, averageBill: div(sales, bills.length), averageRate: div(sum(bills, (b) => b.value), pieces) };
};

export const statusOf = (gap) => (gap <= ACTIVE_DAYS ? 'Active' : gap <= SLOWING_DAYS ? 'Slowing' : 'Quiet');

export function range(all) {
  return all.length ? { from: all[0].date, to: all.at(-1).date } : null;
}

/** Applies a date filter. `asOf` is the day that "days since last bill" is counted from. */
export function select(all, { from, to } = {}) {
  const full = range(all);
  const bills = all.filter((b) => (!from || b.date >= from) && (!to || b.date <= to));
  return { bills, from: from && from > full.from ? from : full.from, asOf: to && to < full.to ? to : full.to };
}

/** One row per party, highest sales first. */
export function partyTable({ bills, asOf }) {
  const total = sum(bills, (b) => b.amount);
  const rows = [...groupBy(bills, (b) => b.party)].map(([name, list]) => {
    const last = list.at(-1).date;
    const gap = daysBetween(last, asOf);
    return {
      name, ...totals(list), share: div(sum(list, (b) => b.amount), total), place: list.at(-1).place,
      gst: list.findLast((b) => b.gst && !b.via)?.gst ?? '', via: [...new Set(list.map((b) => b.via).filter(Boolean))], first: list[0].date, last, gap, status: statusOf(gap),
    };
  });
  rows.sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
  return rows.map((r, i) => ({ rank: i + 1, ...r }));
}

/** Months in range. The first or last is `partial` when the data does not cover all of it. */
export function months({ from, asOf }) {
  return monthsBetween(from, asOf).map((month) => ({
    month,
    startsOn: month === monthOf(from) && Number(from.slice(8)) > 3 ? from : null,
    endsOn: month === monthOf(asOf) && asOf < monthEnd(month) ? asOf : null,
  }));
}

function priceBands(bills) {
  const values = BANDS.map(() => 0);
  for (const b of bills) for (const l of b.lines) values[BANDS.findIndex((max) => l.rate <= max)] += l.qty * l.rate;
  const total = sum(values, (v) => v);
  return values.map((value, i) => ({ min: i ? BANDS[i - 1] : 0, max: BANDS[i] === Infinity ? null : BANDS[i], value, share: div(value, total) }));
}

function itemTable(bills) {
  const items = new Map();
  for (const b of bills) {
    for (const l of b.lines) {
      const it = items.get(l.item) ?? { item: l.item, value: 0, pieces: 0, last: b.date };
      it.value += l.qty * l.rate;
      it.pieces += l.qty;
      if (b.date > it.last) it.last = b.date;
      items.set(l.item, it);
    }
  }
  const total = sum([...items.values()], (i) => i.value);
  return [...items.values()].map((i) => ({ ...i, averageRate: div(i.value, i.pieces), share: div(i.value, total) })).sort(byDesc((i) => i.value));
}

export function overview(selection) {
  const { bills, from, asOf } = selection;
  const parties = partyTable(selection);
  const weeks = [];
  const byWeek = groupBy(bills, (b) => mondayOf(b.date));
  for (let w = mondayOf(from); w <= asOf; w = addDays(w, 7)) {
    weeks.push({ from: w < from ? from : w, to: addDays(w, 6) > asOf ? asOf : addDays(w, 6), sales: sum(byWeek.get(w) ?? [], (b) => b.amount) });
  }
  const status = ['Active', 'Slowing', 'Quiet'].map((name) => {
    const list = parties.filter((p) => p.status === name);
    return { name, parties: list.length, sales: sum(list, (p) => p.sales) };
  });
  return {
    from, asOf, totals: { ...totals(bills), parties: parties.length, oneBill: parties.filter((p) => p.bills === 1).length },
    weeks, status, top: parties.slice(0, 8), quiet: parties.filter((p) => p.status === 'Quiet' && p.bills > 1).slice(0, 5),
  };
}

/** Orders: bills on the same day or on back-to-back days are one order. */
export function orderPattern(bills, asOf) {
  const days = [...new Set(bills.map((b) => b.date))].sort();
  const orders = [];
  for (const d of days) {
    const o = orders.at(-1);
    if (o && daysBetween(o.to, d) <= 1) o.to = d;
    else orders.push({ from: d, to: d });
  }
  const gaps = orders.slice(1).map((o, i) => ({ date: o.from, since: orders[i].to, days: daysBetween(orders[i].to, o.from) }));
  // The latest gap is judged against the earlier ones, so it is left out of "usual".
  const usual = gaps.length >= 3 ? Math.round(median(gaps.slice(0, -1).map((g) => g.days))) : null;
  const last = days.at(-1);
  const next = usual ? addDays(last, usual) : null;
  return { orders: orders.length, billDays: days.length, gaps, usual, latest: gaps.at(-1) ?? null, last, waiting: daysBetween(last, asOf), next, late: next ? daysBetween(next, asOf) > 0 : false };
}

export function partyDetail(all, filter, name) {
  const selection = select(all, filter);
  const { bills, from, asOf } = selection;
  const table = partyTable(selection);
  const row = table.find((p) => p.name === name);
  if (!row) return null;
  const mine = bills.filter((b) => b.party === name);
  const monthList = months(selection);

  const billsByMonth = groupBy(bills, (b) => monthOf(b.date));
  const byMonth = monthList.map((m) => {
    const everyone = billsByMonth.get(m.month) ?? [];
    const own = everyone.filter((b) => b.party === name);
    const t = totals(own);
    const allSales = sum(everyone, (b) => b.amount);
    const rivals = [...groupBy(everyone, (b) => b.party).values()].map((l) => sum(l, (b) => b.amount));
    return { ...m, ...t, allSales, share: div(t.sales, allSales), rank: own.length ? 1 + rivals.filter((s) => s > t.sales).length : null };
  });

  const items = itemTable(mine).map((i) => ({
    ...i,
    status: statusOf(daysBetween(i.last, asOf)),
    byMonth: monthList.map((m) => sum(mine.filter((b) => monthOf(b.date) === m.month), (b) => sum(b.lines.filter((l) => l.item === i.item), (l) => l.qty * l.rate))),
  }));

  // Change between the last two complete months, for this party and for everyone.
  const complete = byMonth.filter((m) => !m.startsOn && !m.endsOn);
  let change = null;
  if (complete.length >= 2 && complete.at(-2).sales > 0) {
    const [a, b] = complete.slice(-2);
    change = { from: a.month, to: b.month, party: b.sales / a.sales - 1, all: b.allSales / a.allSales - 1, piecesFrom: a.pieces, piecesTo: b.pieces, rateFrom: a.averageRate, rateTo: b.averageRate };
  }

  const similar = table.filter((p) => p !== row).sort((a, b) => Math.abs(a.rank - row.rank) - Math.abs(b.rank - row.rank) || b.rank - a.rank).slice(0, SIMILAR_COUNT);
  const similarNames = new Set(similar.map((p) => p.name));
  const similarBills = bills.filter((b) => similarNames.has(b.party));
  const itemsPerParty = new Map(similar.map((p) => [p.name, new Set()]));
  for (const b of similarBills) for (const l of b.lines) itemsPerParty.get(b.party).add(l.item);

  return {
    name, from, asOf, party: row, byMonth, change, items,
    parties: table.length,
    allAverageRate: totals(bills).averageRate,
    lastDayBills: mine.filter((b) => b.date === row.last).length,
    rates: { min: Math.min(...mine.flatMap((b) => b.lines.map((l) => l.rate))), max: Math.max(...mine.flatMap((b) => b.lines.map((l) => l.rate))) },
    pattern: orderPattern(mine, asOf),
    bands: priceBands(mine).map((b, i) => ({ ...b, all: priceBands(bills)[i].share })),
    similar: similar.length && {
      count: similar.length, ...totals(similarBills), billsPerParty: similarBills.length / similar.length,
      piecesPerBill: div(sum(similarBills, (b) => b.qty), similarBills.length), itemTypes: sum([...itemsPerParty.values()], (s) => s.size) / similar.length,
    },
    offers: offers(items, similarBills, similar.length, asOf),
    bills: mine.map(({ key, no, date, qty, value, gross, tax, amount }) => ({ key, no, date, pieces: qty, averageRate: div(value, qty), gross, tax, amount })).reverse(),
  };
}

/** Items the party has stopped or never bought, ranked by how many similar parties still buy them. */
function offers(items, similarBills, count, asOf) {
  if (!count) return [];
  const known = new Map(items.map((i) => [i.item, i]));
  const names = new Set([...known.keys(), ...similarBills.flatMap((b) => b.lines.map((l) => l.item))]);
  const out = [];
  for (const item of names) {
    const own = known.get(item);
    if (own && own.status !== 'Quiet') continue;
    const after = own ? monthEnd(monthOf(own.last)) : addDays(asOf, -90);
    const buyers = new Set(similarBills.filter((b) => b.date > after && b.lines.some((l) => l.item === item)).map((b) => b.party)).size;
    const portion = buyers / count;
    if (!own && portion < 0.25) continue;
    out.push({ item, last: own?.last ?? null, value: own?.value ?? 0, buyers, count, after, priority: portion >= 0.5 ? 'first' : portion >= 0.25 ? 'next' : 'low' });
  }
  return out.sort(byDesc((o) => o.buyers));
}

export function compare(all, filter, names) {
  return names.map((n) => partyDetail(all, filter, n)).filter(Boolean).map((d) => ({
    name: d.name, ...d.party, months: d.byMonth.map(({ month, startsOn, endsOn, sales }) => ({ month, startsOn, endsOn, sales })), topItem: { item: d.items[0].item, share: d.items[0].share },
  }));
}

export function itemsAndPlaces({ bills }) {
  const places = [...groupBy(bills, (b) => b.place || 'No place')].map(([place, list]) => ({ place, sales: sum(list, (b) => b.amount), bills: list.length, parties: new Set(list.map((b) => b.party)).size }));
  return { items: itemTable(bills), places: places.sort(byDesc((p) => p.sales)), bands: priceBands(bills) };
}

/** Progress for a month. `saved(month)` returns { total, parties: { name: amount } }. */
export function targetProgress(all, month, saved) {
  const full = range(all);
  const salesIn = (m) => all.filter((b) => monthOf(b.date) === m);
  const now = salesIn(month);
  const days = daysInMonth(month);
  const ended = full.to >= monthEnd(month);
  const upTo = ended ? days : monthOf(full.to) === month ? Number(full.to.slice(8)) : 0;
  const { total, parties } = saved(month);
  const done = sum(now, (b) => b.amount);
  const until = (day) => sum(now.filter((b) => Number(b.date.slice(8)) <= day), (b) => b.amount);
  const doneBy = new Map([...groupBy(now, (b) => b.party)].map(([p, l]) => [p, sum(l, (b) => b.amount)]));

  const before = [1, 2, 3].map((n) => addMonths(month, -n)).filter((m) => m >= monthOf(full.from));
  const earlier = groupBy(all.filter((b) => before.includes(monthOf(b.date))), (b) => b.party);
  const suggestions = [...earlier].map(([name, l]) => ({ name, suggested: Math.round(sum(l, (b) => b.amount) / before.length / 1000) * 1000 })).filter((s) => s.suggested > 0).sort(byDesc((s) => s.suggested));
  const suggested = new Map(suggestions.map((s) => [s.name, s.suggested]));
  const names = [...new Set([...Object.keys(parties), ...suggestions.slice(0, 40).map((s) => s.name)])];

  return {
    month, total, done, ended, upTo, days,
    suggestedTotal: before.length ? Math.round(sum(before.flatMap(salesIn), (b) => b.amount) / before.length / 10000) * 10000 : 0,
    pace: [5, 10, 15, 20, 25, days].map((day) => ({ day, needed: (total * day) / days, done: day <= upTo ? until(day) : null })),
    past: [0, 1, 2, 3].map((n) => addMonths(month, -n)).filter((m) => m >= monthOf(full.from)).reverse().map((m) => ({ month: m, done: sum(salesIn(m), (b) => b.amount), total: saved(m).total })),
    parties: names.map((name) => ({ name, target: parties[name] ?? 0, suggested: suggested.get(name) ?? 0, done: doneBy.get(name) ?? 0 })).sort((a, b) => b.target - a.target || b.suggested - a.suggested),
  };
}
