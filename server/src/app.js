import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import * as A from './analytics.js';
import { authRoutes } from './auth.js';
import { loadData } from './parties.js';
import { isDate, isMonth, monthOf } from './dates.js';
import { SECTIONS, partyReport } from './pdf.js';
import { ReportError, checkReport, parseReport } from './report.js';

const BUSINESS = process.env.BUSINESS_NAME ?? 'Onaira Fashion';
const PENDING_MINUTES = 60;

export function createApp(store, { secureCookies = false, clientDir } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'same-origin' });
    if (req.path.startsWith('/api')) res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  authRoutes(app, store, { secureCookies });

  let cache = null;
  const data = () => (cache ??= loadData(store).catch((err) => {
    cache = null;
    throw err;
  }));
  const all = async () => (await data()).bills;
  const filterOf = (q) => {
    for (const k of ['from', 'to']) if (q[k] && !isDate(q[k])) throw Object.assign(new Error('That date is not valid.'), { status: 400 });
    return { from: q.from || undefined, to: q.to || undefined };
  };
  const EMPTY = { empty: true };

  // Uploads: check first, import only when confirmed.
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024, files: 1 } });
  const pending = new Map();
  app.get('/api/uploads', async (req, res) => res.json({ uploads: await store.uploads() }));
  app.post('/api/uploads', upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Choose a file first.' });
    const report = parseReport(req.file.buffer);
    const check = checkReport(report, await store.billKeys(), new Set((await store.placePairs()).map((p) => `${p.a}|${p.b}`)), await store.answers());
    const now = Date.now();
    for (const [k, p] of pending) if (now - p.at > PENDING_MINUTES * 60000) pending.delete(k);
    while (pending.size >= 5) pending.delete(pending.keys().next().value);
    const id = randomUUID();
    const file = path.basename(Buffer.from(req.file.originalname, 'latin1').toString('utf8')).slice(0, 200);
    pending.set(id, { at: now, file, check, bills: report.bills });
    res.json({ id, file, check });
  });
  app.get('/api/uploads/:id', async (req, res) => {
    const p = pending.get(req.params.id);
    if (!p) return res.status(404).json({ error: 'This check has expired. Upload the file again.' });
    res.json({ id: req.params.id, file: p.file, check: p.check });
  });
  app.post('/api/uploads/:id/import', async (req, res) => {
    const p = pending.get(req.params.id);
    if (!p) return res.status(404).json({ error: 'This check has expired. Upload the file again.' });
    const merges = req.body?.merges ?? {};
    const decisions = p.check.places.filter((_, i) => typeof merges[i] === 'boolean').map((pl) => ({ ...pl, merge: merges[p.check.places.indexOf(pl)] }));
    await store.importBills(p.file, p.check, p.bills, decisions);
    pending.delete(req.params.id);
    cache = null;
    res.json({ ok: true });
  });

  app.get('/api/range', async (req, res) => res.json(A.range(await all()) ?? EMPTY));

  // Everything below needs at least one bill.
  app.use('/api', async (req, res, next) => ((await all()).length ? next() : res.json(EMPTY)));

  const targetsOf = async () => {
    const saved = await store.targets();
    return (month) => saved[month] ?? { total: 0, parties: {} };
  };
  const partyTarget = async (name, asOf) => {
    const month = monthOf(asOf);
    const target = (await targetsOf())(month).parties[name];
    if (!target) return null;
    return { month, target, done: (await all()).filter((b) => b.party === name && monthOf(b.date) === month).reduce((t, b) => t + b.amount, 0) };
  };

  app.get('/api/overview', async (req, res) => {
    const o = A.overview(A.select(await all(), filterOf(req.query)));
    const month = monthOf(o.asOf);
    const done = (await all()).filter((b) => monthOf(b.date) === month).reduce((t, b) => t + b.amount, 0);
    res.json({ ...o, target: { month, target: (await targetsOf())(month).total, done } });
  });

  app.get('/api/parties', async (req, res) => {
    const { q = '', place = '', status = '', min = '', max = '' } = req.query;
    const table = A.partyTable(A.select(await all(), filterOf(req.query)));
    const find = String(q).trim().toLowerCase();
    const found = table.filter((p) =>
      (!find || [p.name, p.place, p.gst, ...p.via].some((s) => s.toLowerCase().includes(find))) && (!place || p.place === place)
      && (!min || p.sales >= Number(min)) && (!max || p.sales < Number(max)));
    const counts = { All: found.length, Active: 0, Slowing: 0, Quiet: 0 };
    for (const p of found) counts[p.status] += 1;
    const rows = status ? found.filter((p) => p.status === status) : found;
    res.json({ total: table.length, places: [...new Set(table.map((p) => p.place).filter(Boolean))].sort(), counts, rows });
  });

  // Questions about parties and places that a person should confirm.
  app.get('/api/questions', async (req, res) => {
    const { bills, questions } = await data();
    res.json({ ...questions, parties: [...new Set(bills.map((b) => b.party))].sort() });
  });
  app.put('/api/questions', async (req, res) => {
    const { kind, id, value } = req.body ?? {};
    const { bills, questions } = await data();
    const q = { remark: questions.remarks, name: questions.names, spelling: questions.spellings, place: questions.places }[kind]?.find((x) => x.id === id);
    if (!q) return res.status(404).json({ error: 'This question has changed. Reload the page.' });
    const same = value?.as === 'same' && typeof value.name === 'string' && value.name !== q.label
      && (bills.some((b) => b.party === value.name) || questions.remarks.some((r) => r.label === value.name));
    const valid = value === null || (kind === 'remark' ? same || value?.as === 'own' || value?.as === 'note' : (kind === 'name' || kind === 'spelling' ? ['same', 'different'] : ['merge', 'separate']).includes(value));
    if (!valid) return res.status(400).json({ error: 'Choose a party from the list.' });
    if (kind === 'place') await store.savePlacePair(...[q.from, q.to].sort(), value === null ? undefined : value === 'merge' ? q.to : null);
    else await store.saveAnswer(kind, id, kind === 'remark' && value ? { as: value.as, ...(same && { name: value.name, bill: bills.find((b) => b.party === value.name && !b.via)?.key ?? null }) } : value);
    cache = null;
    res.json({ ok: true });
  });

  const partyMissing = async (name) => ((await all()).some((b) => b.via === name)
    ? 'Bills made out to this party name other shops in Remarks, so they are counted under those shops. Search this name on the Parties page to see them.'
    : 'No bills for this party in these dates.');
  app.get('/api/party', async (req, res) => {
    const d = A.partyDetail(await all(), filterOf(req.query), req.query.name);
    if (!d) return res.status(404).json({ error: await partyMissing(req.query.name) });
    res.json({ ...d, target: await partyTarget(d.name, d.asOf) });
  });
  app.get('/api/party/report.pdf', async (req, res) => {
    const d = A.partyDetail(await all(), filterOf(req.query), req.query.name);
    if (!d) return res.status(404).json({ error: await partyMissing(req.query.name) });
    const sections = String(req.query.sections ?? '').split(',').filter((s) => SECTIONS.includes(s));
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${d.name.replace(/[^A-Za-z0-9 -]/g, '').trim() || 'party'} report.pdf"` });
    partyReport(d, { sections, target: await partyTarget(d.name, d.asOf), business: BUSINESS }, res);
  });

  app.get('/api/bill', async (req, res) => {
    const b = (await all()).find((x) => x.key === req.query.key);
    if (!b) return res.status(404).json({ error: 'Bill not found.' });
    res.json(b);
  });
  app.get('/api/compare', async (req, res) => {
    const names = [req.query.party ?? []].flat().filter((n) => typeof n === 'string').slice(0, 3);
    res.json({ parties: A.compare(await all(), filterOf(req.query), names) });
  });
  app.get('/api/items', async (req, res) => {
    const s = A.select(await all(), filterOf(req.query));
    if (req.query.party) s.bills = s.bills.filter((b) => b.party === req.query.party);
    res.json(A.itemsAndPlaces(s));
  });

  app.get('/api/targets', async (req, res) => {
    const month = req.query.month || monthOf(A.range(await all()).to);
    if (!isMonth(month)) return res.status(400).json({ error: 'That month is not valid.' });
    res.json(A.targetProgress(await all(), month, await targetsOf()));
  });
  app.put('/api/targets', async (req, res) => {
    const { month, total, parties } = req.body ?? {};
    const valid = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e12;
    if (!isMonth(month) || !valid(total) || !parties || typeof parties !== 'object' || !Object.values(parties).every(valid)) {
      return res.status(400).json({ error: 'Enter targets as numbers.' });
    }
    await store.saveTargets(month, total, parties);
    res.json({ ok: true });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  if (clientDir && existsSync(clientDir)) {
    app.use(express.static(clientDir));
    app.use((req, res) => res.sendFile('index.html', { root: clientDir }));
  }
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof ReportError) return res.status(422).json({ error: err.message });
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'This file is over 30 MB.' });
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status < 500 ? err.message : 'Something went wrong. Try again.' });
  });
  return app;
}
