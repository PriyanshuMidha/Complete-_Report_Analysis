// Turns a sale report workbook into bills, and checks it for problems.
import { nameParties, similarPlaces } from './parties.js';
import { readXlsx } from './xlsx.js';
import { financialYear, fromExcelSerial, isDate } from './dates.js';

const HEADINGS = {
  no: 'BILLNO', date: 'BILLDATE', party: 'PARTYNAME', place: 'PARTYPLACE', gst: 'GSTNUMBER', area: 'PARTYAREA',
  amount: 'BILLAMT', discount: 'DISCOUNT', item: 'ITEM', hsn: 'HSN', qty: 'QTY', rate: 'RATE', gross: 'GROSSAMT', tax: 'TAX', remarks: 'REMARKS',
};
const REQUIRED = ['no', 'date', 'party', 'amount', 'item', 'qty', 'rate', 'gross', 'tax'];

export class ReportError extends Error {}

const heading = (v) => (typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z%]/g, '') : '');
const text = (v) => (v === null || v === undefined ? '' : String(v).trim().replace(/\s+/g, ' '));
const number = (v) => {
  if (typeof v === 'number') return v;
  const n = Number(text(v).replace(/,/g, ''));
  return text(v) !== '' && Number.isFinite(n) ? n : null;
};
const date = (v) => {
  if (typeof v === 'number' && v > 20000 && v < 80000) return fromExcelSerial(v);
  const s = text(v);
  if (isDate(s.slice(0, 10))) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (!m) return null;
  const d = `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return isDate(d) ? d : null;
};

export function parseReport(buffer) {
  let rows;
  try {
    rows = readXlsx(buffer);
  } catch {
    throw new ReportError('This file could not be opened. Save it as an Excel .xlsx file and try again.');
  }
  const at = rows.slice(0, 50).findIndex((r) => {
    const h = Array.from(r, heading);
    return h.includes('BILLNO') && h.includes('PARTYNAME');
  });
  if (at < 0) throw new ReportError('No BILLNO and PARTY-NAME headings found. Is this the sale report?');
  const found = Array.from(rows[at], heading);
  const col = Object.fromEntries(Object.entries(HEADINGS).map(([k, h]) => [k, found.indexOf(h)]));
  const missing = REQUIRED.filter((k) => col[k] < 0).map((k) => HEADINGS[k]);
  if (missing.length) throw new ReportError(`These columns are missing: ${missing.join(', ')}.`);

  const bills = new Map();
  const conflicts = new Set();
  let lineCount = 0;
  let skipped = 0;
  let columnTotal = 0;
  for (const r of rows.slice(at + 1)) {
    const get = (k) => (col[k] < 0 ? undefined : r[col[k]]);
    const party = text(get('party'));
    const no = number(get('no'));
    const named = /[A-Za-z0-9]/.test(party);
    if (!named && no === null) continue; // blank, dashes or the totals row
    const day = date(get('date'));
    const [amount, qty, rate, gross, tax] = ['amount', 'qty', 'rate', 'gross', 'tax'].map((k) => number(get(k)));
    if (!named || no === null || !day || [amount, qty, rate, gross, tax].includes(null)) {
      skipped += 1;
      continue;
    }
    const key = `${financialYear(day)}/${no}`;
    let bill = bills.get(key);
    if (!bill) {
      bill = {
        key, no, date: day, party, place: text(get('place')).toUpperCase(), area: text(get('area')), gst: text(get('gst')).toUpperCase(),
        amount, gross, tax, discount: number(get('discount')) ?? 0, remarks: text(get('remarks')), lines: [],
      };
      bills.set(key, bill);
    } else if (bill.party !== party || bill.date !== day || bill.amount !== amount || bill.gross !== gross || bill.tax !== tax
      || bill.gst !== text(get('gst')).toUpperCase() || bill.place !== text(get('place')).toUpperCase()) {
      conflicts.add(no);
    }
    bill.remarks ||= text(get('remarks'));
    bill.lines.push({ item: text(get('item')) || 'No item name', hsn: text(get('hsn')), qty, rate });
    lineCount += 1;
    columnTotal += amount;
  }
  if (!bills.size) throw new ReportError('No bills found in this file.');
  return { bills: [...bills.values()], lineCount, skipped, columnTotal, conflicts: [...conflicts] };
}

export function checkReport({ bills: raw, lineCount, skipped, columnTotal, conflicts }, existingKeys, decidedPairs = new Set(), answers = {}) {
  const { bills, names, spellings, remarks } = nameParties(raw, answers);
  const sum = (f) => bills.reduce((t, b) => t + f(b), 0);
  const lineTotal = (b) => b.lines.reduce((t, l) => t + l.qty * l.rate, 0);
  const off = (b) => b.amount - b.gross - b.tax;
  const mismatched = bills.filter((b) => Math.abs(off(b)) > 2);
  const gaps = [];
  for (const fy of new Set(bills.map((b) => financialYear(b.date)))) {
    const nos = new Set(bills.filter((b) => financialYear(b.date) === fy).map((b) => b.no));
    const [lo, hi] = [Math.min(...nos), Math.max(...nos)];
    if (hi - lo < 100000) for (let n = lo; n <= hi; n += 1) if (!nos.has(n)) gaps.push(n);
  }
  const parties = new Set(bills.map((b) => b.party));
  const withGst = new Set(bills.filter((b) => b.gst && !b.via).map((b) => b.party));
  const gsts = new Map();
  for (const b of bills) if (b.gst && !b.via) gsts.set(b.party, (gsts.get(b.party) ?? new Set()).add(b.gst));
  const dates = bills.map((b) => b.date).sort();
  return {
    sameName: names.filter((n) => n.answer !== 'same').flatMap((n) => n.shops.map((x) => x.label)).sort(),
    remarkShops: new Set(bills.filter((b) => b.via).map((b) => b.party)).size, remarkBills: bills.filter((b) => b.via).length,
    toConfirm: [...names, ...spellings, ...remarks].filter((q) => q.open).length,
    severalGst: [...gsts].filter(([, set]) => set.size > 1).map(([party]) => party),
    sales: sum((b) => b.amount), bills: bills.length, parties: parties.size, partiesWithGst: withGst.size,
    lines: lineCount, pieces: sum((b) => b.lines.reduce((t, l) => t + l.qty, 0)),
    from: dates[0], to: dates.at(-1), firstNo: Math.min(...bills.map((b) => b.no)), lastNo: Math.max(...bills.map((b) => b.no)),
    updated: bills.filter((b) => existingKeys.has(b.key)).length,
    columnTotal, skipped, conflicts,
    lineMismatches: bills.filter((b) => Math.abs(lineTotal(b) - b.gross) > 2).length,
    missingNos: gaps.slice(0, 20), missingCount: gaps.length,
    totalMismatches: mismatched.length, explainedByDiscount: mismatched.filter((b) => Math.abs(off(b) + b.discount) <= 2).length,
    places: similarPlaces(bills).filter((p) => !decidedPairs.has([p.from, p.to].sort().join('|'))),
  };
}
