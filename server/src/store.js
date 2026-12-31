import { DB_FILE, MONGODB_DB, MONGODB_PASSWORD, MONGODB_URI } from './config.js';
import { sqliteStore } from './sqlite-store.js';

/** Opens MongoDB when MONGODB_URI is set, otherwise the file on this computer. Stops with a clear message when MongoDB cannot be used. */
export async function openStore() {
  if (!MONGODB_URI) return { store: sqliteStore(DB_FILE), where: 'a file on this computer' };
  const placeholder = /<(db_)?password>/;
  if (placeholder.test(MONGODB_URI) && !MONGODB_PASSWORD) fail('MONGODB_PASSWORD is empty. Add the database password to the .env file.');
  const uri = MONGODB_URI.replace(placeholder, encodeURIComponent(MONGODB_PASSWORD));
  const { mongoStore } = await import('./mongo-store.js');
  try {
    return { store: await mongoStore(uri, MONGODB_DB), where: `MongoDB (${MONGODB_DB})` };
  } catch (err) {
    // The driver's own text can include the connection string, so only known causes are printed.
    if (err.code === 8000 || err.code === 18) fail('MongoDB refused the username or password. Check MONGODB_URI and MONGODB_PASSWORD in the .env file.');
    if (err.name === 'MongoParseError') fail('MONGODB_URI is not a valid connection string. Copy it again from Atlas: Connect, then Drivers.');
    if (err.name === 'MongoServerSelectionError' || err.syscall) fail('Cannot reach MongoDB. In Atlas, open Network Access and allow this computer\'s IP address. Also check the address in MONGODB_URI.');
    fail(`MongoDB could not be opened (${err.codeName ?? err.name}).`);
  }
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
