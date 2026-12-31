const most = (values) => {
  const n = new Map();
  for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
};

/**
 * Works out which bills belong to the same party and returns the bills with `party` set to a unique name.
 * Capital letters do not matter. Bills under one name are the same party when they share a GST number or a place.
 * Otherwise they are different shops, and the place is added to the name: "ASHA (GAYA)".
 */
export function nameParties(bills) {
  const byName = new Map();
  for (const b of bills) {
    const k = b.party.toUpperCase();
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(b);
  }
  const named = new Map();
  for (const list of byName.values()) {
    let shops = [];
    for (const b of list) {
      const ids = [b.gst && `gst ${b.gst}`, b.place && `place ${b.place}`].filter(Boolean);
      if (!ids.length) ids.push('unknown');
      const same = shops.filter((s) => ids.some((id) => s.ids.has(id)));
      shops = [...shops.filter((s) => !same.includes(s)), { ids: new Set([...ids, ...same.flatMap((s) => [...s.ids])]), bills: [...same.flatMap((s) => s.bills), b] }];
    }
    const name = [...new Set(list.map((b) => b.party))].sort()[0];
    for (const s of shops) {
      const label = most(s.bills.map((b) => b.place).filter(Boolean)) ?? most(s.bills.map((b) => b.gst).filter(Boolean)) ?? 'no place';
      for (const b of s.bills) named.set(b, shops.length === 1 ? name : `${name.toUpperCase()} (${label})`);
    }
  }
  return bills.map((b) => ({ ...b, party: named.get(b) }));
}
