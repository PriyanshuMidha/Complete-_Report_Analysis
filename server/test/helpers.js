import { strToU8, zipSync } from 'fflate';

const HEAD = ['BILLNO', 'BILLDATE', 'PARTY-NAME', 'PARTY-PLACE', 'GST NUMBER', 'PartyArea', 'BILL-AMT', 'DISCOUNT', 'ITEM', 'QTY', 'RATE', 'QTYDIS', '%DISC', 'GROSS-AMT', 'TAX', 'HSN', 'TAX%', 'REMARKS'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const col = (i) => String.fromCharCode(65 + i);

/** Builds a small .xlsx in the same shape as the billing software's sale report. */
export function workbook(rows, head = HEAD) {
  const xml = [['ONAIRA FASHION'], [], ['Date:31/12/26'], head, ...rows]
    .map((r, y) => `<row r="${y + 1}">${r.map((v, x) => (v === null ? '' : typeof v === 'number' ? `<c r="${col(x)}${y + 1}"><v>${v}</v></c>` : `<c r="${col(x)}${y + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`)).join('')}</row>`)
    .join('');
  return Buffer.from(zipSync({ 'xl/worksheets/sheet1.xml': strToU8(`<worksheet><sheetData>${xml}</sheetData></worksheet>`) }));
}

/** One bill: lines are [item, qty, rate]. Tax is 5%. */
export function bill(no, date, party, place, lines, over = {}) {
  const gross = lines.reduce((t, [, q, r]) => t + q * r, 0);
  const tax = gross * 0.05;
  return lines.map(([item, q, r]) => [no, date, `${party}   `, `${place}  `, over.gst ?? '20ABCDE1234F1Z5', '', over.amount ?? gross + tax, over.discount ?? 0, item, q, r, 0, 0, gross, tax, 620419, 5, over.remarks ?? '']);
}
