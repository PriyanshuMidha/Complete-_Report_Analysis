import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createApp } from '../src/app.js';
import { applyLogin } from '../src/auth.js';
import { sqliteStore } from '../src/sqlite-store.js';
import { bill, workbook } from './helpers.js';

// The MongoDB run needs a local replica set and uses a new database that is deleted afterwards:
// TEST_MONGODB_URI="mongodb://127.0.0.1:27018/?replicaSet=rs0" npm test
const MONGO = process.env.TEST_MONGODB_URI;
const testMongo = async () => {
  const { mongoStore } = await import('../src/mongo-store.js');
  const { MongoClient } = await import('mongodb');
  const name = `onaira_test_${process.pid}`;
  const store = await mongoStore(MONGO, name);
  return { ...store, close: async () => {
    await store.close();
    const client = await new MongoClient(MONGO).connect();
    await client.db(name).dropDatabase();
    await client.close();
  } };
};

for (const [name, open, skip] of [['file store', async () => sqliteStore(':memory:'), false], ['MongoDB store', testMongo, !MONGO && 'set TEST_MONGODB_URI to run']]) describe(name, { skip }, () => {
  let store, server, base, cookie = '';
  const call = async (path, { method = 'GET', body, file, name = 'report.xlsx', anon } = {}) => {
    const headers = anon ? {} : { cookie };
    let payload;
    if (file) {
      payload = new FormData();
      payload.append('file', new Blob([file]), name);
    } else if (body) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(base + path, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set && !anon) cookie = set.split(';')[0];
    return { status: res.status, headers: res.headers, data: res.headers.get('content-type')?.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  const load = async (rows, merges = {}) => {
    const up = await call('/api/uploads', { method: 'POST', file: workbook(rows) });
    assert.equal(up.status, 200, JSON.stringify(up.data));
    await call(`/api/uploads/${up.data.id}/import`, { method: 'POST', body: { merges } });
    return up.data.check;
  };

  before(async () => {
    store = await open();
    server = createApp(store).listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    server.closeAllConnections();
    server.close();
    await store.close();
  });

  test('account: one setup, then login only, and data needs a session', async () => {
    assert.equal((await call('/api/me')).data.needsSetup, true);
    assert.equal((await call('/api/overview')).status, 401);
    assert.equal((await call('/api/setup', { method: 'POST', body: { email: 'a@b.co', password: 'short' } })).status, 400);
    assert.equal((await call('/api/setup', { method: 'POST', body: { email: 'A@b.co', password: 'test-pass-1' } })).status, 200);
    assert.equal((await call('/api/setup', { method: 'POST', anon: true, body: { email: 'x@b.co', password: 'test-pass-2' } })).status, 409);
    assert.equal((await call('/api/login', { method: 'POST', anon: true, body: { email: 'a@b.co', password: 'wrong' } })).status, 401);
    assert.equal((await call('/api/login', { method: 'POST', body: { email: 'a@b.co', password: 'test-pass-1' } })).status, 200);
    assert.deepEqual((await call('/api/overview')).data, { empty: true });
  });

  test('a username works, and a second owner cannot be created at the same moment', async () => {
    assert.equal((await call('/api/setup', { method: 'POST', anon: true, body: { email: 'a b', password: 'test-pass-3' } })).status, 400);
    assert.equal(await store.createOwner('admin', 'x'), null);
    const owner = await store.userByName('a@b.co');
    await store.setPassword(owner.id, owner.password);
    assert.equal((await call('/api/overview')).status, 401, 'changing the password logs everyone out');
    assert.equal((await call('/api/login', { method: 'POST', body: { email: 'A@b.co', password: 'test-pass-1' } })).status, 200);
  });

  test('the login can come from settings', async () => {
    const login = async (email, password) => (await call('/api/login', { method: 'POST', body: { email, password } })).status;
    assert.equal(await applyLogin(store, '', ''), false, 'empty settings change nothing');
    await assert.rejects(applyLogin(store, 'boss', ''), /Set both/);
    await assert.rejects(applyLogin(store, 'boss', 'short'), /8 to 200/);
    assert.equal(await login('a@b.co', 'test-pass-1'), 200);
    assert.equal(await applyLogin(store, ' Boss ', 'test-pass-4'), true);
    assert.equal((await call('/api/overview')).status, 401, 'changing the login logs everyone out');
    assert.equal(await login('a@b.co', 'test-pass-1'), 401);
    assert.equal(await login('boss', 'test-pass-4'), 200);
    assert.equal(await applyLogin(store, 'boss', 'test-pass-4'), false);
    assert.equal((await call('/api/overview')).status, 200, 'a restart keeps people logged in');
  });

  test('bad files get a clear message', async () => {
    const send = (file) => call('/api/uploads', { method: 'POST', file });
    assert.match((await send(Buffer.from('not excel'))).data.error, /could not be opened/);
    assert.match((await send(workbook([], ['A', 'B']))).data.error, /No BILLNO/);
    assert.match((await send(workbook([], ['BILLNO', 'PARTY-NAME']))).data.error, /BILLDATE/);
    assert.match((await send(workbook([]))).data.error, /No bills/);
  });

  const FIRST = [
    ...bill(1, '01/10/2026', 'ASHA', 'HAZARIBAG', [['KURTI A', 2, 1000], ['KURTI B', 1, 500]]),
    ...bill(2, '02/10/2026', 'ASHA', 'HAZARIBAG', [['KURTI A', 1, 1000]]),
    ...bill(4, '12/10/2026', 'ASHA', 'HAZARIBAG', [['KURTI A', 1, 1000]]),
    ...bill(5, '20/11/2026', 'BINA', 'HAZARIBAGH', [['KURTI A', 4, 750]], { gst: '', amount: 3000, discount: 150 }),
    ['------', '--------', '-------', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '*****', '', '', 9, '', '', '', '', '', '', ''],
  ];

  test('checks: repeated bill amount, missing number, discount, GST and similar places', async () => {
    const c = await load(FIRST, { 0: true });
    assert.equal(c.sales, 2625 + 1050 + 1050 + 3000);
    assert.equal(c.columnTotal, 2625 * 2 + 1050 + 1050 + 3000);
    assert.deepEqual([c.bills, c.parties, c.lines, c.partiesWithGst, c.updated], [4, 2, 5, 1, 0]);
    assert.deepEqual(c.missingNos, [3]);
    assert.deepEqual([c.totalMismatches, c.explainedByDiscount, c.lineMismatches], [1, 1, 0]);
    assert.equal(c.places.length, 1);
    const { data } = await call('/api/items');
    assert.equal(data.places.length, 1, 'merged into one place');
  });

  test('uploading again updates bills and never doubles them', async () => {
    const c = await load([...FIRST, ...bill(6, '21/11/2026', 'BINA', 'HAZARIBAGH', [['KURTI A', 1, 100]])]);
    assert.equal(c.updated, 4);
    assert.equal(c.places.length, 0, 'place decision is remembered');
    const { data } = await call('/api/overview');
    assert.equal(data.totals.bills, 5);
    assert.equal(data.totals.sales, 7725 + 105);
  });

  test('same bill number in a new financial year is a different bill', async () => {
    await load(bill(1, '01/04/2027', 'CHARU', 'GAYA', [['KURTI A', 1, 200]]));
    assert.equal((await call('/api/overview')).data.totals.bills, 6);
    assert.equal((await call('/api/overview?to=2027-03-31')).data.totals.bills, 5);
  });

  test('status filter works with search, and counts cover every status', async () => {
    const all = (await call('/api/parties')).data;
    assert.equal(all.counts.All, all.rows.length);
    assert.equal(all.counts.Active + all.counts.Slowing + all.counts.Quiet, all.counts.All);
    const quiet = (await call('/api/parties?status=Quiet&q=asha')).data;
    assert.deepEqual(quiet.rows.map((p) => p.name), ['ASHA']);
    assert.deepEqual(quiet.counts, { All: 1, Active: 0, Slowing: 0, Quiet: 1 });
    assert.equal((await call('/api/parties?status=Active&q=asha')).data.rows.length, 0);
  });

  test('back-to-back days are one order', async () => {
    const { data } = await call('/api/party?name=ASHA');
    assert.equal(data.pattern.orders, 2);
    assert.deepEqual(data.pattern.gaps.map((g) => g.days), [10]);
    assert.equal(data.pattern.usual, null, 'too few orders to say what is usual');
  });

  test('targets save, validate and report progress', async () => {
    const put = (body) => call('/api/targets', { method: 'PUT', body });
    assert.equal((await put({ month: '2026-11', total: -5, parties: {} })).status, 400);
    assert.equal((await put({ month: '2026-11', total: 6000, parties: { BINA: 3000 } })).status, 200);
    const { data } = await call('/api/targets?month=2026-11');
    assert.equal(data.total, 6000);
    assert.equal(data.done, 3105);
    assert.equal(data.pace.at(-1).needed, 6000);
    assert.equal(data.parties.find((p) => p.name === 'BINA').done, 3105);
  });

  test('PDF is produced, and unknown or invalid requests are refused', async () => {
    const pdf = await call('/api/party/report.pdf?name=ASHA&sections=summary,months,items,pattern,bills,target,comparison');
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-');
    assert.equal((await call('/api/party?name=NOBODY')).status, 404);
    assert.equal((await call('/api/overview?from=2026-99-99')).status, 400);
  });

  test('same name in another town with another GST number is a different party', async () => {
    const c = await load([
      ...bill(10, '01/05/2027', 'DEEPA', 'GAYA', [['KURTI A', 1, 100]], { gst: 'G1' }),
      ...bill(11, '02/05/2027', 'Deepa', 'GAYA', [['KURTI A', 1, 100]], { gst: '' }),
      ...bill(12, '03/05/2027', 'DEEPA', 'RANCHI', [['KURTI A', 1, 100]], { gst: 'G2' }),
      ...bill(13, '04/05/2027', 'ESHA', 'GAYA', [['KURTI A', 1, 100]], { gst: 'G3' }),
      ...bill(14, '05/05/2027', 'ESHA', 'PATNA', [['KURTI A', 1, 100]], { gst: 'G3' }),
    ]);
    assert.equal(c.parties, 3);
    assert.deepEqual(c.sameName, ['DEEPA (GAYA)', 'DEEPA (RANCHI)']);
    assert.equal((await call(`/api/party?name=${encodeURIComponent('DEEPA (GAYA)')}`)).data.party.bills, 2);
    assert.equal((await call('/api/party?name=ESHA')).data.party.bills, 2);
  });

  test('shops named in Remarks are their own parties, and doubts can be answered', async () => {
    const line = [['KURTI A', 1, 100]];
    const c = await load([
      ...bill(20, '01/06/2027', 'AGENT', 'PATNA', line, { remarks: 'LOTUS DRS (GAYA)' }),
      ...bill(21, '02/06/2027', 'AGENT', 'PATNA', line, { remarks: 'LOTUS DRS GAYA' }),
      ...bill(22, '03/06/2027', 'AGENT', 'PATNA', line, { remarks: 'LOTUS DRESS GAYA' }),
      ...bill(23, '04/06/2027', 'AGENT', 'PATNA', line, { remarks: 'by hand' }),
      ...bill(24, '05/06/2027', 'AGENT', 'PATNA', line, { remarks: 'AGENT PATNA' }),
      ...bill(25, '06/06/2027', 'AGENT', 'PATNA', line, { remarks: 'ROSE STORE' }),
    ]);
    assert.deepEqual([c.remarkShops, c.remarkBills, c.toConfirm], [3, 4, 2]);
    const rows = async () => Object.fromEntries((await call('/api/parties?q=agent')).data.rows.map((p) => [p.name, p.bills]));
    assert.deepEqual(await rows(), { AGENT: 2, 'LOTUS DRS GAYA': 2, 'LOTUS DRESS GAYA': 1, 'ROSE STORE': 1 });
    const { remarks } = (await call('/api/questions')).data;
    const q = remarks.find((x) => x.text === 'LOTUS DRESS GAYA');
    assert.deepEqual([q.open, q.similar], [true, ['LOTUS DRS GAYA']]);
    const put = (kind, id, value) => call('/api/questions', { method: 'PUT', body: { kind, id, value } });
    assert.equal((await put('remark', q.id, { as: 'same', name: 'NOBODY' })).status, 400);
    assert.equal((await put('remark', 'x', { as: 'own' })).status, 404);
    assert.equal((await put('remark', q.id, { as: 'same', name: 'LOTUS DRS GAYA' })).status, 200);
    assert.deepEqual(await rows(), { AGENT: 2, 'LOTUS DRS GAYA': 3, 'ROSE STORE': 1 });
    await put('remark', remarks.find((x) => x.text === 'ROSE STORE').id, { as: 'note' });
    assert.deepEqual(await rows(), { AGENT: 3, 'LOTUS DRS GAYA': 3 });
    await put('remark', q.id, null);
    assert.equal((await rows())['LOTUS DRESS GAYA'], 1, 'a decision can be undone');
  });

  test('same-name and place doubts can be answered and undone', async () => {
    const line = [['KURTI A', 1, 100]];
    await load([...bill(30, '01/07/2027', 'FARAH', 'MADHUPUR', line, { gst: 'G9' }), ...bill(31, '02/07/2027', 'FARAH', 'MADHUPURA', line, { gst: '' })]);
    const get = async () => (await call('/api/questions')).data;
    const count = async () => (await call('/api/parties?q=farah')).data.rows.length;
    const put = (kind, id, value) => call('/api/questions', { method: 'PUT', body: { kind, id, value } });
    assert.equal(await count(), 2);
    assert.equal((await get()).names.find((n) => n.id === 'FARAH').open, true);
    await put('name', 'FARAH', 'different');
    assert.equal((await get()).names.find((n) => n.id === 'FARAH').open, false);
    await put('name', 'FARAH', 'same');
    assert.equal(await count(), 1);
    await put('name', 'FARAH', null);
    await put('place', 'MADHUPUR|MADHUPURA', 'merge');
    assert.equal(await count(), 1, 'one place makes it one shop');
    assert.equal((await get()).places.find((p) => p.id === 'MADHUPUR|MADHUPURA').answer, 'merge');
    await put('place', 'MADHUPUR|MADHUPURA', null);
    assert.equal(await count(), 2);
    // A "same as" answer must survive the chosen party being renamed by a place merge.
    await load(bill(32, '03/07/2027', 'AGENT', 'PATNA', line, { remarks: 'FARAH SHOP' }));
    const q = (await get()).remarks.find((x) => x.text === 'FARAH SHOP');
    await put('remark', q.id, { as: 'same', name: 'FARAH (MADHUPURA)' });
    await put('place', 'MADHUPUR|MADHUPURA', 'merge');
    const rows = (await call('/api/parties?q=farah')).data.rows;
    assert.deepEqual(rows.map((p) => [p.name, p.bills]), [['FARAH', 3]]);
  });

  test('names spelled differently in one town are asked about, and rows without a party are reported', async () => {
    const line = [['KURTI A', 1, 100]];
    const none = { gst: '' };
    const c = await load([
      ...bill(40, '01/08/2027', 'NEELAM COLLECTION', 'KODERMA', line, none), ...bill(41, '02/08/2027', 'NEELAM COLLECTION', 'KODERMA', line, none),
      ...bill(42, '03/08/2027', 'NEELAM COLLECYION', 'KODERMA', line, none),
      ...bill(43, '04/08/2027', 'NEELAM COLLECTIO', 'GIRIDIH', line, none),
      ...bill(44, '05/08/2027', 'NEW NAME', 'KODERMA', line, { gst: 'G7' }), ...bill(45, '06/08/2027', 'OLD NAME', 'KODERMA', line, { gst: 'G7' }),
      ...bill(46, '07/08/2027', '', 'KODERMA', line, none),
    ]);
    assert.equal(c.skipped, 1, 'a bill row without a party is reported, not dropped silently');
    const rows = async (q) => Object.fromEntries((await call(`/api/parties?q=${q}`)).data.rows.map((p) => [p.name, p.bills]));
    const spellings = async () => (await call('/api/questions')).data.spellings;
    const asked = (await spellings()).filter((q) => /NEELAM|NAME/.test(q.id));
    assert.deepEqual(asked.map((q) => [q.id, q.sharedGst, q.open]), [['NEELAM COLLECYION|NEELAM COLLECTION', false, true], ['OLD NAME|NEW NAME', true, true]]);
    assert.deepEqual(await rows('neelam'), { 'NEELAM COLLECTION': 2, 'NEELAM COLLECYION': 1, 'NEELAM COLLECTIO': 1 });
    const put = (value) => call('/api/questions', { method: 'PUT', body: { kind: 'spelling', id: asked[0].id, value } });
    assert.equal((await put('same')).status, 200);
    assert.deepEqual(await rows('neelam'), { 'NEELAM COLLECTION': 3, 'NEELAM COLLECTIO': 1 });
    await put(null);
    assert.equal((await rows('neelam'))['NEELAM COLLECTION'], 2, 'a decision can be undone');
  });
});
