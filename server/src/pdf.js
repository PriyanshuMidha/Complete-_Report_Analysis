import { createRequire } from 'node:module';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { date, dateYear, inr, lakh, monthLabel, percent, titleCase } from './format.js';

const fonts = path.dirname(createRequire(import.meta.url).resolve('@expo-google-fonts/anek-latin/package.json'));
const INK = '#1C1A22', MUTED = '#66626F', LINE = '#E4E2E8', TRACK = '#EEECF1', BRAND = '#B5195F', BLUE = '#257DE0';
export const SECTIONS = ['summary', 'months', 'items', 'pattern', 'bills', 'target', 'comparison'];

/** Writes the party report to a stream. `d` is the result of partyDetail. */
export function partyReport(d, { sections, target, business }, stream) {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 40, left: 40, right: 40, bottom: 40 }, bufferPages: true, info: { Title: `${titleCase(d.name)} party report` } });
  doc.pipe(stream);
  for (const [name, file] of [['regular', '400Regular/AnekLatin_400Regular.ttf'], ['medium', '500Medium/AnekLatin_500Medium.ttf'], ['semi', '600SemiBold/AnekLatin_600SemiBold.ttf']]) doc.registerFont(name, path.join(fonts, file));
  const L = 40, W = 515, BOTTOM = 790;
  let y = 0;
  const put = (s, x, top, { font = 'regular', size = 10, color = INK, ...o } = {}) => doc.font(font).fontSize(size).fillColor(color).text(s, x, top, { lineBreak: false, ...o });
  const right = (s, x, top, w, o) => put(s, x, top, { ...o, width: w, align: 'right' });
  const rule = (top, color = LINE) => doc.moveTo(L, top).lineTo(L + W, top).lineWidth(0.7).strokeColor(color).stroke();
  const header = () => {
    put(business, L, 38, { font: 'semi', size: 13, color: BRAND });
    right(`${date(d.from)} to ${dateYear(d.asOf)}`, L, 41, W, { size: 9, color: MUTED });
    rule(62);
    y = 78;
  };
  const need = (h) => {
    if (y + h > BOTTOM) {
      doc.addPage();
      header();
    }
  };
  const heading = (s, h) => {
    need(h + 24);
    put(s, L, y, { font: 'semi', size: 13 });
    y += 24;
  };
  const bar = (x, top, w, v, color = BRAND) => {
    doc.roundedRect(x, top, w, 8, 3).fill(TRACK);
    if (v > 0) doc.roundedRect(x, top, Math.max(2, w * Math.min(v, 1)), 8, Math.min(3, (w * Math.min(v, 1)) / 2)).fill(color);
  };
  const columns = (cols, rows, rowHeight = 21) => {
    const line = (cells, font, color) => {
      let x = L;
      cells.forEach((c, i) => {
        put(c, x, y + 5, { font: Array.isArray(font) ? font[i] : font, size: 9.5, color, width: cols[i].w, align: cols[i].r ? 'right' : 'left', ellipsis: true });
        x += cols[i].w;
      });
      y += rowHeight;
      rule(y);
    };
    const head = () => line(cols.map((c) => c.t), 'regular', MUTED);
    head();
    for (const r of rows) {
      if (y + rowHeight > BOTTOM) {
        doc.addPage();
        header();
        head();
      }
      line(r, cols.map((c) => (c.b ? 'medium' : 'regular')), INK);
    }
    y += 16;
  };

  header();
  put(titleCase(d.name), L, y, { font: 'semi', size: 20, width: W, ellipsis: true });
  y += 28;
  put([titleCase(d.party.place), d.party.gst && `GST ${d.party.gst}`, d.party.via.length && `billed to ${d.party.via.map(titleCase).join(', ')}`].filter(Boolean).join(', '), L, y, { color: MUTED });
  y += 26;

  if (sections.includes('summary')) {
    [['Sales', inr(d.party.sales)], ['Bills', String(d.party.bills)], ['Pieces', d.party.pieces.toLocaleString('en-IN')], ['Average bill', inr(d.party.averageBill)]].forEach(([k, v], i) => {
      put(k, L + i * 130, y, { size: 9, color: MUTED });
      put(v, L + i * 130, y + 13, { font: 'semi', size: 13 });
    });
    y += 48;
  }
  if (sections.includes('target') && target) {
    heading('Target', 34);
    put(`${monthLabel({ month: target.month })}: ${inr(target.done)} of ${inr(target.target)}`, L, y);
    right(percent(target.done / target.target), L, y, W, { font: 'medium' });
    bar(L, y + 17, W, target.done / target.target);
    y += 42;
  }
  if (sections.includes('months')) {
    heading('Sales by month', 140);
    const shown = d.byMonth.slice(-12);
    const max = Math.max(...shown.map((m) => m.sales), 1);
    const slot = W / shown.length;
    const base = y + 112;
    shown.forEach((m, i) => {
      const h = (90 * m.sales) / max;
      const w = Math.min(44, slot * 0.6);
      if (h > 0) doc.rect(L + slot * i + (slot - w) / 2, base - h, w, h).fill(BRAND);
      put(m.sales ? lakh(m.sales) : 'None', L + slot * i, base - h - 14, { size: 8, width: slot, align: 'center' });
      put(monthLabel(m, shown.length > 6), L + slot * i, base + 5, { size: 8, color: MUTED, width: slot, align: 'center' });
    });
    rule(base);
    y = base + 34;
  }
  if (sections.includes('items')) {
    const top = d.items.slice(0, 10);
    heading('Items, before tax', top.length * 20);
    for (const i of top) {
      put(i.item, L, y, { width: 110, ellipsis: true });
      bar(L + 120, y + 2, 290, i.value / top[0].value);
      right(lakh(i.value), L + 420, y, 95, { font: 'medium' });
      y += 20;
    }
    y += 12;
  }
  if (sections.includes('pattern')) {
    const p = d.pattern;
    const lines = p.usual
      ? [`Usually orders every ${p.usual} days. The latest gap was ${p.latest.days} days.`, `Last bill was on ${dateYear(p.last)}. Next order expected around ${dateYear(p.next)}.`]
      : [`${p.orders} ${p.orders === 1 ? 'order' : 'orders'} so far. Last bill was on ${dateYear(p.last)}.`];
    const stopped = d.items.filter((i) => i.status === 'Quiet').slice(0, 3);
    if (stopped.length) lines.push(`Not bought recently: ${stopped.map((i) => `${i.item} (last on ${date(i.last)})`).join(', ')}.`);
    heading('Buying pattern', lines.length * 17);
    for (const s of lines) {
      put(s, L, y, { width: W, ellipsis: true });
      y += 17;
    }
    y += 14;
  }
  if (sections.includes('comparison') && d.similar) {
    heading('Compared with similar parties', 130);
    put(`Average of the ${d.similar.count} parties closest in sales`, L, y - 5, { size: 9, color: MUTED });
    y += 10;
    columns([{ t: '', w: 215 }, { t: 'This party', w: 150, r: 1, b: 1 }, { t: 'Similar parties', w: 150, r: 1 }], [
      ['Average bill', inr(d.party.averageBill), inr(d.similar.averageBill)],
      ['Pieces per bill', String(Math.round(d.party.pieces / d.party.bills)), String(Math.round(d.similar.piecesPerBill))],
      ['Average rate', inr(d.party.averageRate), inr(d.similar.averageRate)],
      ['Bills', String(d.party.bills), d.similar.billsPerParty.toFixed(1)],
    ]);
  }
  if (sections.includes('bills')) {
    heading('All bills', 80);
    const t = (k) => d.bills.reduce((s, b) => s + b[k], 0);
    columns(
      [{ t: 'Bill no.', w: 65 }, { t: 'Date', w: 90 }, { t: 'Pieces', w: 60, r: 1 }, { t: 'Before tax', w: 105, r: 1 }, { t: 'Tax', w: 85, r: 1 }, { t: 'Bill amount', w: 110, r: 1, b: 1 }],
      [...d.bills.map((b) => [String(b.no), dateYear(b.date), String(b.pieces), inr(b.gross), inr(b.tax), inr(b.amount)]), ['Total', '', t('pieces').toLocaleString('en-IN'), inr(t('gross')), inr(t('tax')), inr(t('amount'))]],
    );
  }
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i += 1) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    put(`Page ${i + 1} of ${count}`, L, 806, { size: 9, color: MUTED });
  }
  doc.end();
}
