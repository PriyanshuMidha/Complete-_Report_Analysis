import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pairsOf, targetRows, targetsByMonth } from './places.js';

/** Keeps data in one file on this computer. Has the same methods as the MongoDB store. */
export function sqliteStore(file) {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS uploads (id INTEGER PRIMARY KEY, file TEXT NOT NULL, date_from TEXT, date_to TEXT, bills INTEGER, parties INTEGER, sales REAL, uploaded_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS bills (key TEXT PRIMARY KEY, no INTEGER NOT NULL, date TEXT NOT NULL, party TEXT NOT NULL, place TEXT NOT NULL, area TEXT NOT NULL,
      gst TEXT NOT NULL, amount REAL NOT NULL, gross REAL NOT NULL, tax REAL NOT NULL, discount REAL NOT NULL, upload_id INTEGER REFERENCES uploads(id));
    CREATE TABLE IF NOT EXISTS lines (bill_key TEXT NOT NULL REFERENCES bills(key) ON DELETE CASCADE, item TEXT NOT NULL, hsn TEXT NOT NULL, qty REAL NOT NULL, rate REAL NOT NULL);
    CREATE INDEX IF NOT EXISTS lines_bill ON lines(bill_key);
    CREATE TABLE IF NOT EXISTS place_pairs (a TEXT NOT NULL, b TEXT NOT NULL, merge_into TEXT, PRIMARY KEY (a, b));
    CREATE TABLE IF NOT EXISTS targets (month TEXT NOT NULL, party TEXT NOT NULL, amount REAL NOT NULL, PRIMARY KEY (month, party));
    CREATE TABLE IF NOT EXISTS answers (kind TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (kind, id));
  `);

  // Added after the first version.
  if (!db.prepare('PRAGMA table_info(bills)').all().some((c) => c.name === 'remarks')) db.exec("ALTER TABLE bills ADD COLUMN remarks TEXT NOT NULL DEFAULT ''");
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const transaction = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      fn();
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };

  return {
    close: async () => db.close(),

    hasUsers: async () => all('SELECT id FROM users LIMIT 1').length > 0,
    userByName: async (name) => db.prepare('SELECT * FROM users WHERE email = ?').get(name),
    /** Creates the owner. Returns null when an account already exists. */
    createOwner: async (name, password) => {
      const r = run('INSERT INTO users (email, password) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM users)', name, password);
      return r.changes ? Number(r.lastInsertRowid) : null;
    },
    setPassword: async (id, password) => transaction(() => {
      run('UPDATE users SET password = ? WHERE id = ?', password, id);
      run('DELETE FROM sessions WHERE user_id = ?', id);
    }),
    /** Changes the owner's username and password, and logs out every device. */
    setOwner: async (name, password) => transaction(() => {
      run('UPDATE users SET email = ?, password = ?', name, password);
      run('DELETE FROM sessions');
    }),
    addSession: async (token, userId, expires) => {
      run('DELETE FROM sessions WHERE expires < ?', Date.now());
      run('INSERT INTO sessions VALUES (?,?,?)', token, userId, expires);
    },
    sessionUser: async (token) => db.prepare('SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?').get(token, Date.now()),
    deleteSession: async (token) => void run('DELETE FROM sessions WHERE token = ?', token),

    uploads: async () => all('SELECT * FROM uploads ORDER BY id DESC'),
    billKeys: async () => new Set(all('SELECT key FROM bills').map((b) => b.key)),
    placePairs: async () => all('SELECT * FROM place_pairs'),
    /** What was decided on the To confirm page, by kind and id. Saving null removes the decision. */
    answers: async () => {
      const out = {};
      for (const a of all('SELECT * FROM answers')) (out[a.kind] ??= {})[a.id] = JSON.parse(a.value);
      return out;
    },
    saveAnswer: async (kind, id, value) => void (value === null ? run('DELETE FROM answers WHERE kind = ? AND id = ?', kind, id) : run('INSERT OR REPLACE INTO answers VALUES (?,?,?)', kind, id, JSON.stringify(value))),
    /** merge_into: the name to use, null to keep both, undefined to remove the decision. */
    savePlacePair: async (a, b, mergeInto) => void (mergeInto === undefined ? run('DELETE FROM place_pairs WHERE a = ? AND b = ?', a, b) : run('INSERT OR REPLACE INTO place_pairs VALUES (?,?,?)', a, b, mergeInto)),
    /** Saves all bills or none. A bill that already exists is replaced, never added twice. */
    importBills: async (name, check, bills, decisions) => transaction(() => {
      const id = Number(run('INSERT INTO uploads (file, date_from, date_to, bills, parties, sales, uploaded_at) VALUES (?,?,?,?,?,?,?)',
        name, check.from, check.to, check.bills, check.parties, check.sales, new Date().toISOString()).lastInsertRowid);
      const del = db.prepare('DELETE FROM bills WHERE key = ?');
      const bill = db.prepare(`INSERT INTO bills VALUES (@key,@no,@date,@party,@place,@area,@gst,@amount,@gross,@tax,@discount,${id},@remarks)`);
      const line = db.prepare('INSERT INTO lines VALUES (?,?,?,?,?)');
      for (const { lines, ...b } of bills) {
        del.run(b.key);
        bill.run(b);
        for (const l of lines) line.run(b.key, l.item, l.hsn, l.qty, l.rate);
      }
      for (const p of pairsOf(decisions)) run('INSERT OR REPLACE INTO place_pairs VALUES (?,?,?)', p.a, p.b, p.merge_into);
    }),
    /** All bills with their lines, exactly as uploaded. */
    savedBills: async () => {
      const byKey = new Map();
      for (const b of all('SELECT * FROM bills ORDER BY date, no')) byKey.set(b.key, { ...b, lines: [], qty: 0, value: 0 });
      for (const l of db.prepare('SELECT * FROM lines ORDER BY rowid').iterate()) {
        const b = byKey.get(l.bill_key);
        b.lines.push({ item: l.item, hsn: l.hsn, qty: l.qty, rate: l.rate });
        b.qty += l.qty;
        b.value += l.qty * l.rate;
      }
      return [...byKey.values()];
    },

    targets: async () => targetsByMonth(all('SELECT * FROM targets')),
    saveTargets: async (month, total, parties) => transaction(() => {
      run('DELETE FROM targets WHERE month = ?', month);
      for (const t of targetRows(month, total, parties)) run('INSERT INTO targets VALUES (?,?,?)', t.month, t.party, t.amount);
    }),
  };
}
