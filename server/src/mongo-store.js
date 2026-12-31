import { MongoClient } from 'mongodb';
import { pairsOf, targetRows, targetsByMonth } from './places.js';

/** Keeps data in MongoDB. Has the same methods as the file store. Needs a replica set, which Atlas always is. */
export async function mongoStore(uri, dbName) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, ignoreUndefined: true });
  await client.connect();
  const db = client.db(dbName);
  await db.command({ ping: 1 });
  const [users, sessions, uploads, bills, pairs, targets, answers] = ['users', 'sessions', 'uploads', 'bills', 'place_pairs', 'targets', 'answers'].map((n) => db.collection(n));
  await sessions.createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
  const transaction = (fn) => client.withSession((session) => session.withTransaction(() => fn({ session })));
  const user = (u) => u && { id: u._id, email: u.email, password: u.password };

  return {
    close: () => client.close(),

    hasUsers: async () => (await users.findOne({}, { projection: { _id: 1 } })) !== null,
    userByName: async (name) => user(await users.findOne({ email: name })),
    /** Creates the owner. The fixed id means there can only ever be one. Returns null when an account already exists. */
    createOwner: async (name, password) => {
      try {
        await users.insertOne({ _id: 'owner', email: name, password });
        return 'owner';
      } catch (err) {
        if (err.code === 11000) return null;
        throw err;
      }
    },
    setPassword: (id, password) => transaction(async (o) => {
      await users.updateOne({ _id: id }, { $set: { password } }, o);
      await sessions.deleteMany({ userId: id }, o);
    }),
    /** Changes the owner's username and password, and logs out every device. */
    setOwner: (name, password) => transaction(async (o) => {
      await users.updateOne({}, { $set: { email: name, password } }, o);
      await sessions.deleteMany({}, o);
    }),
    addSession: async (token, userId, expires) => void (await sessions.insertOne({ _id: token, userId, expires: new Date(expires) })),
    sessionUser: async (token) => {
      const s = await sessions.findOne({ _id: token, expires: { $gt: new Date() } });
      const u = s && (await users.findOne({ _id: s.userId }));
      return u ? { id: u._id, email: u.email } : undefined;
    },
    deleteSession: async (token) => void (await sessions.deleteOne({ _id: token })),

    uploads: async () => (await uploads.find().sort({ uploaded_at: -1 }).toArray()).map(({ _id, ...u }) => ({ id: String(_id), ...u })),
    billKeys: async () => new Set((await bills.find({}, { projection: { _id: 1 } }).toArray()).map((b) => b._id)),
    placePairs: () => pairs.find({}, { projection: { _id: 0 } }).toArray(),
    /** What was decided on the To confirm page, by kind and id. Saving null removes the decision. */
    answers: async () => {
      const out = {};
      for (const a of await answers.find().toArray()) (out[a.kind] ??= {})[a.id] = a.value;
      return out;
    },
    saveAnswer: async (kind, id, value) => {
      const _id = `${kind}|${id}`;
      if (value === null) await answers.deleteOne({ _id });
      else await answers.replaceOne({ _id }, { kind, id, value }, { upsert: true });
    },
    /** merge_into: the name to use, null to keep both, undefined to remove the decision. */
    savePlacePair: async (a, b, mergeInto) => {
      const _id = `${a}|${b}`;
      if (mergeInto === undefined) await pairs.deleteOne({ _id });
      else await pairs.replaceOne({ _id }, { a, b, merge_into: mergeInto }, { upsert: true });
    },
    /** Saves all bills or none. A bill that already exists is replaced, never added twice. */
    importBills: (name, check, list, decisions) => transaction(async (o) => {
      const { insertedId } = await uploads.insertOne({
        file: name, date_from: check.from, date_to: check.to, bills: check.bills, parties: check.parties, sales: check.sales, uploaded_at: new Date().toISOString(),
      }, o);
      await bills.bulkWrite(list.map(({ key, ...b }) => ({ replaceOne: { filter: { _id: key }, replacement: { ...b, upload_id: insertedId }, upsert: true } })), o);
      for (const p of pairsOf(decisions)) await pairs.replaceOne({ _id: `${p.a}|${p.b}` }, p, { ...o, upsert: true });
    }),
    /** All bills with their lines, exactly as uploaded. */
    savedBills: async () => {
      const list = await bills.find({}, { projection: { upload_id: 0 } }).toArray();
      list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.no - b.no));
      return list.map(({ _id, ...b }) => ({
        remarks: '', ...b, key: _id, qty: b.lines.reduce((t, l) => t + l.qty, 0), value: b.lines.reduce((t, l) => t + l.qty * l.rate, 0),
      }));
    },

    targets: async () => targetsByMonth(await targets.find().toArray()),
    saveTargets: (month, total, parties) => transaction(async (o) => {
      await targets.deleteMany({ month }, o);
      const rows = targetRows(month, total, parties);
      if (rows.length) await targets.insertMany(rows, o);
    }),
  };
}
