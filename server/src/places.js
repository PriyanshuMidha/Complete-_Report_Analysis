/** Applies the "same place" decisions: returns a function that gives the merged name of a place. */
export function placeResolver(pairs) {
  const alias = new Map();
  for (const p of pairs) if (p.merge_into) alias.set(p.merge_into === p.a ? p.b : p.a, p.merge_into);
  return (name) => {
    const seen = new Set();
    let n = name;
    while (alias.has(n) && !seen.has(n)) {
      seen.add(n);
      n = alias.get(n);
    }
    return n;
  };
}

/** Pairs to save from the decisions made on the check page. */
export const pairsOf = (decisions) => decisions.map((d) => {
  const [a, b] = [d.from, d.to].sort();
  return { a, b, merge_into: d.merge ? d.to : null };
});

/** Groups target rows by month: { '2026-12': { total, parties: { name: amount } } }. The total has an empty party name. */
export function targetsByMonth(rows) {
  const out = {};
  for (const t of rows) {
    out[t.month] ??= { total: 0, parties: {} };
    if (t.party === '') out[t.month].total = t.amount;
    else out[t.month].parties[t.party] = t.amount;
  }
  return out;
}

export const targetRows = (month, total, parties) =>
  [['', total], ...Object.entries(parties).filter(([name]) => name)].filter(([, amount]) => amount).map(([party, amount]) => ({ month, party, amount }));
