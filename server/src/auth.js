import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const SESSION_DAYS = 30;
const hashToken = (t) => createHash('sha256').update(t).digest('hex');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(password, salt, 64)).toString('hex')}`;
}
async function verify(password, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await scryptAsync(password, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'));
}

const badUsername = (name) => !/^\S{3,100}$/.test(name) && 'Use a username or email of at least 3 characters, without spaces.';
const badPassword = (password) => (password.length < 8 || password.length > 200) && 'Use a password of 8 to 200 characters.';

/** Makes the login match ADMIN_USERNAME and ADMIN_PASSWORD. Does nothing when both are empty. Returns true when the login changed. */
export async function applyLogin(store, username, password) {
  const name = username.trim().toLowerCase();
  if (!name && !password) return false;
  if (!name || !password) throw new Error('Set both ADMIN_USERNAME and ADMIN_PASSWORD, or leave both empty.');
  const problem = badUsername(name) || badPassword(password);
  if (problem) throw new Error(`ADMIN_USERNAME or ADMIN_PASSWORD cannot be used. ${problem}`);
  const user = await store.userByName(name);
  if (user && (await verify(password, user.password))) return false;
  const hash = await hashPassword(password);
  if ((await store.createOwner(name, hash)) === null) await store.setOwner(name, hash);
  return true;
}

export function authRoutes(app, store, { secureCookies }) {
  const failures = new Map();
  let dummy;
  const cookie = { httpOnly: true, sameSite: 'strict', secure: secureCookies, path: '/', maxAge: SESSION_DAYS * 86400000 };
  const start = async (res, userId) => {
    const token = randomBytes(32).toString('hex');
    await store.addSession(hashToken(token), userId, Date.now() + cookie.maxAge);
    res.cookie('session', token, cookie);
  };
  const tokenOf = (req) => /(?:^|;\s*)session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
  const credentials = (body) => ({
    email: typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '',
    password: typeof body?.password === 'string' ? body.password : '',
  });
  const userOf = async (req) => {
    const token = tokenOf(req);
    return token && store.sessionUser(hashToken(token));
  };

  app.get('/api/me', async (req, res) => res.json({ user: (await userOf(req)) ?? null, needsSetup: !(await store.hasUsers()) }));

  app.post('/api/setup', async (req, res) => {
    const { email, password } = credentials(req.body);
    const problem = badUsername(email) || badPassword(password);
    if (problem) return res.status(400).json({ error: problem });
    const id = (await store.hasUsers()) ? null : await store.createOwner(email, await hashPassword(password));
    if (id === null) return res.status(409).json({ error: 'An account already exists. Log in instead.' });
    await start(res, id);
    res.json({ ok: true });
  });

  app.post('/api/login', async (req, res) => {
    const { email, password } = credentials(req.body);
    const now = Date.now();
    const recent = (failures.get(req.ip) ?? []).filter((t) => now - t < 15 * 60000);
    if (recent.length >= 10) return res.status(429).json({ error: 'Too many tries. Wait 15 minutes and try again.' });
    const user = await store.userByName(email);
    dummy ??= await hashPassword('unused');
    const ok = await verify(password.slice(0, 200), user?.password ?? dummy);
    if (!user || !ok) {
      failures.set(req.ip, [...recent, now]);
      return res.status(401).json({ error: 'Username or password is wrong.' });
    }
    failures.delete(req.ip);
    await start(res, user.id);
    res.json({ ok: true });
  });

  app.post('/api/logout', async (req, res) => {
    const token = tokenOf(req);
    if (token) await store.deleteSession(hashToken(token));
    res.clearCookie('session', { path: '/' });
    res.json({ ok: true });
  });

  app.use('/api', async (req, res, next) => {
    if (!(await userOf(req))) return res.status(401).json({ error: 'Log in to continue.' });
    next();
  });
}
