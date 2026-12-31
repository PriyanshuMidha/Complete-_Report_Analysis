// Works out which party each bill belongs to, and which of those decisions need a person to confirm.
import { placeResolver } from './places.js';

const letters = (s) => s.toUpperCase().replace(/[^A-Z]/g, '');
const clean = (s) => s.toUpperCase().replace(/[^A-Z0-9&]+/g, ' ').trim();
const words = (s) => clean(s).split(' ').map(letters).filter(Boolean);

const most = (values) => {
  const n = new Map();
  for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
};

/** True when one added, missing or changed letter turns a into b. */
export function oneEditApart(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const [ra, rb] = [a.slice(i), b.slice(i)];
  return ra.slice(1) === rb.slice(1) || ra === rb.slice(1) || ra.slice(1) === rb;
}
const near = (a, b) => {
  const short = Math.min(a.length, b.length);
  return a === b || (short >= 4 && oneEditApart(a, b)) || (short >= 5 && (a.startsWith(b) || b.startsWith(a)));
};

const edits = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};
/** True when two names could be one shop: a small spelling difference, or the same first word with a word added. */
function alike(a, b) {
  const [x, y] = [clean(a).replaceAll(' ', ''), clean(b).replaceAll(' ', '')];
  if (x === y || (Math.min(x.length, y.length) >= 7 && oneEditApart(x, y))) return true;
  const [p, q] = [words(a), words(b)].sort((m, n) => m.length - n.length);
  return p.length > 1 && p[0] === q[0] && (edits(x, y) <= 2 || p.every((w) => q.includes(w)));
}

/** Pairs of party names that may be one shop: a shared GST number, or alike names in one town unless both have their own GST number. */
function similarNames(byName, said) {
  const all = [...byName].map(([name, bills]) => ({
    name, bills, places: new Set(bills.map((b) => b.place).filter(Boolean)), gsts: new Set(bills.map((b) => b.gst).filter(Boolean)),
  }));
  const pairs = [];
  all.forEach((a, i) => {
    for (const b of all.slice(i + 1)) {
      const sharedGst = [...a.gsts].some((g) => b.gsts.has(g));
      const town = [...a.places].find((p) => b.places.has(p));
      if (!sharedGst && !(town && !(a.gsts.size && b.gsts.size) && alike(a.name, b.name))) continue;
      const [from, to] = a.bills.length < b.bills.length || (a.bills.length === b.bills.length && a.name > b.name) ? [a, b] : [b, a];
      const together = (x, y) => x.bills.filter((m) => y.places.has(m.place) || y.gsts.has(m.gst));
      const id = `${from.name}|${to.name}`;
      const answer = said[id] ?? null;
      pairs.push({
        id, from: from.name, to: to.name, place: town ?? '', sharedGst, answer, open: !answer, moved: together(from, to),
        shops: [[from, to], [to, from]].map(([x, y]) => {
          const bills = together(x, y);
          return { label: x.name, gst: bills.find((m) => m.gst)?.gst ?? '', bills: bills.length, sales: bills.reduce((t, m) => t + m.amount, 0) };
        }),
      });
    }
  });
  return pairs;
}

/** Splits bills under one name into shops: bills that share a GST number or a place are one shop. */
function shopsOf(list) {
  let shops = [];
  for (const b of list) {
    const ids = [b.gst && `gst ${b.gst}`, b.place && `place ${b.place}`].filter(Boolean);
    if (!ids.length) ids.push('unknown');
    const same = shops.filter((s) => ids.some((id) => s.ids.has(id)));
    shops = [...shops.filter((s) => !same.includes(s)), { ids: new Set([...ids, ...same.flatMap((s) => [...s.ids])]), bills: [...same.flatMap((s) => s.bills), b] }];
  }
  return shops;
}

const remarkId = (b) => `${b.party.toUpperCase()}|${letters(b.remarks)}`;
const isNote = (remark) => /\b(BY HAND|ADJ)\b/.test(clean(remark)) || !letters(remark);

/**
 * Names the party of every bill.
 * - Capital letters do not matter. The same name with no GST number or place in common is a different shop, and gets its place added: "ASHA (GAYA)".
 * - Names that look alike in one town stay apart until a person says they are the same.
 * - A shop named in Remarks is its own party. `via` then holds the party the bill was made out to.
 * `answers` holds what a person decided: { name: { NAME: 'same' | 'different' }, spelling: { 'FROM|TO': 'same' | 'different' }, remark: { id: { as: 'own' | 'note' | 'same', name, bill } } }.
 * `bill` is one bill of the chosen party, so the answer still holds when that party's name gets another place.
 * Returns the bills, and the questions that a person should look at.
 */
export function nameParties(raw, answers = {}) {
  const said = { name: answers.name ?? {}, remark: answers.remark ?? {} };
  const asWritten = Map.groupBy(raw, (b) => b.party.toUpperCase());
  const pairs = similarNames(asWritten, answers.spelling ?? {});
  const renamed = new Map();
  for (const p of pairs) if (p.answer === 'same') for (const b of p.moved) if (!renamed.has(b)) renamed.set(b, p.to);
  // A pair always points to the name with more bills, so following it ends.
  const nameOf = (b) => {
    let name = renamed.get(b) ?? b.party.toUpperCase();
    for (let next; (next = pairs.find((p) => p.answer === 'same' && p.from === name && renamed.has(b))); ) name = next.to;
    return name;
  };
  const byName = Map.groupBy(raw, nameOf);
  const spellings = pairs.map(({ moved, ...p }) => p);
  const billed = new Map();
  const names = [];
  for (const [upper, list] of byName) {
    const shops = shopsOf(list);
    const answer = said.name[upper] ?? null;
    const name = [...new Set(list.map((b) => b.party).filter((p) => p.toUpperCase() === upper))].sort()[0];
    const labelled = shops.map((s) => ({
      ...s, label: `${upper} (${most(s.bills.map((b) => b.place).filter(Boolean)) ?? most(s.bills.map((b) => b.gst).filter(Boolean)) ?? 'NO PLACE'})`,
    }));
    for (const s of labelled) for (const b of s.bills) billed.set(b, shops.length === 1 || answer === 'same' ? name : s.label);
    if (shops.length > 1) {
      // Every shop having its own GST number settles it. Otherwise a person should say.
      const sure = shops.every((s) => s.bills.some((b) => b.gst));
      names.push({
        id: upper, answer, open: !sure && !answer,
        shops: labelled.map((s) => ({ label: s.label, gst: s.bills.find((b) => b.gst)?.gst ?? '', bills: s.bills.length, sales: s.bills.reduce((t, b) => t + b.amount, 0) })),
      });
    }
  }

  // Shops named in Remarks. The same letters mean the same shop, whoever the bill was made out to.
  const groups = [...Map.groupBy(raw.filter((b) => clean(b.remarks ?? '')), remarkId)]
    .map(([id, bills]) => ({ id, bills, text: bills.map((b) => clean(b.remarks)).sort()[0], party: billed.get(bills[0]), sales: bills.reduce((t, b) => t + b.amount, 0) }))
    .sort((a, b) => b.bills.length - a.bills.length || (a.id < b.id ? -1 : 1));
  const labels = new Map();
  for (const g of [...groups].sort((a, b) => (a.text < b.text ? -1 : 1))) if (!labels.has(letters(g.text))) labels.set(letters(g.text), g.text);
  const taken = new Map([...new Set(billed.values())].map((n) => [n.toUpperCase(), n]));
  for (const g of groups) {
    const label = labels.get(letters(g.text)) ?? g.text;
    g.label = taken.has(label) ? `${label} (REMARKS)` : label;
    g.answer = said.remark[g.id] ?? null;
    g.first = words(g.text)[0] ?? '';
    // Without an answer: a plain note, or the billed party's own name, changes nothing. Anything else is a shop.
    g.guess = isNote(g.text) ? 'note' : near(g.first, words(g.party)[0] ?? '') || /\d/.test(g.text) ? 'unsure' : 'own';
  }
  const byLabel = new Map(groups.map((g) => [g.label, g]));
  const byKey = new Map(raw.map((b) => [b.key, b]));
  const finalName = (g) => {
    const seen = new Set();
    let at = g;
    for (;;) {
      seen.add(at);
      if (at.answer?.as === 'same') {
        const next = byLabel.get(at.answer.name);
        if (!next) return billed.get(byKey.get(at.answer.bill)) ?? taken.get(at.answer.name.toUpperCase()) ?? at.answer.name;
        if (seen.has(next)) return at.label;
        at = next;
      } else return at.answer?.as === 'note' || (!at.answer && at.guess !== 'own') ? billed.get(at.bills[0]) : at.label;
    }
  };
  const shopOf = new Map();
  for (const g of groups) {
    g.counted = finalName(g);
    if (g.counted !== g.party) shopOf.set(g.id, g.counted);
  }

  const places = new Map(raw.map((b) => [billed.get(b), b.place]));
  const like = (g, i) => {
    const rest = words(g.text).slice(1).filter((w) => w.length >= 4);
    const shops = groups.slice(0, i).filter((o) => o.guess === 'own' && o.label !== g.label && o.counted !== g.counted && o.first.length >= 4 && near(o.first, g.first)
      && (o.party === g.party || words(o.text).slice(1).some((w) => rest.some((r) => near(r, w))))).map((o) => o.counted);
    const parties = [...places].filter(([n, place]) => n !== g.party && n !== g.counted && g.first.length >= 4 && near(words(n)[0] ?? '', g.first) && rest.some((r) => near(r, letters(place)))).map(([n]) => n);
    return [...new Set([...shops, ...parties])];
  };
  const remarks = groups.map((g, i) => {
    const similar = g.guess === 'own' || g.answer ? like(g, i) : [];
    return { id: g.id, text: g.text, party: g.party, label: g.label, counted: g.counted, bills: g.bills.map((b) => b.no), sales: g.sales, answer: g.answer, guess: g.guess, similar, open: !g.answer && (g.guess === 'unsure' || similar.length > 0) };
  });

  const bills = raw.map((b) => {
    const party = clean(b.remarks ?? '') ? shopOf.get(remarkId(b)) : undefined;
    return { ...b, party: party ?? billed.get(b), via: party ? billed.get(b) : '' };
  });
  return { bills, names, spellings, remarks };
}

/** Pairs of place names that are probably one town. `to` is the better spelling: no digits, then more parties. */
export function similarPlaces(bills) {
  const parties = new Map();
  for (const b of bills) {
    if (!b.place) continue;
    if (!parties.has(b.place)) parties.set(b.place, new Set());
    parties.get(b.place).add(b.party);
  }
  const names = [...parties.keys()].sort();
  const pairs = [];
  names.forEach((a, i) => {
    for (const b of names.slice(i + 1)) {
      const [x, y] = [letters(a), letters(b)];
      if (x && (x === y || (Math.min(x.length, y.length) >= 7 && oneEditApart(x, y)))) {
        const digits = [/\d/.test(a), /\d/.test(b)];
        if (digits[0] && digits[1]) continue;
        const keepA = digits[0] !== digits[1] ? digits[1] : parties.get(a).size > parties.get(b).size;
        const [from, to] = keepA ? [b, a] : [a, b];
        pairs.push({ from, to, fromParties: parties.get(from).size, toParties: parties.get(to).size });
      }
    }
  });
  return pairs;
}

/** Everything the website needs from saved data: bills with final party and place names, and the questions to confirm. */
export async function loadData(store) {
  const [saved, pairs, answers] = await Promise.all([store.savedBills(), store.placePairs(), store.answers()]);
  const resolve = placeResolver(pairs);
  const { bills, names, spellings, remarks } = nameParties(saved.map((b) => ({ ...b, place: resolve(b.place) })), answers);
  const decided = new Map(pairs.map((p) => [`${p.a}|${p.b}`, p.merge_into ? 'merge' : 'separate']));
  const places = similarPlaces(nameParties(saved, answers).bills).map((p) => {
    const id = [p.from, p.to].sort().join('|');
    return { id, ...p, answer: decided.get(id) ?? null, open: !decided.has(id) };
  });
  return { bills, questions: { remarks, names, spellings, places, open: [...remarks, ...names, ...spellings, ...places].filter((q) => q.open).length } };
}
