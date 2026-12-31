import { createApp } from './app.js';
import { applyLogin } from './auth.js';
import { ADMIN_PASSWORD, ADMIN_USERNAME, CLIENT_DIR, HOST, PORT, SECURE_COOKIES } from './config.js';
import { openStore } from './store.js';

const { store, where } = await openStore();
try {
  if (await applyLogin(store, ADMIN_USERNAME, ADMIN_PASSWORD)) console.log('Login updated from ADMIN_USERNAME and ADMIN_PASSWORD.');
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
createApp(store, { secureCookies: SECURE_COOKIES, clientDir: CLIENT_DIR }).listen(PORT, HOST, (err) => {
  if (err) throw err;
  console.log(`Onaira analytics is running at http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}`);
  console.log(`Data is saved in ${where}`);
});
