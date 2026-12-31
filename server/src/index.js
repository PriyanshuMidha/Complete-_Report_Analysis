import { createApp } from './app.js';
import { CLIENT_DIR, HOST, PORT, SECURE_COOKIES } from './config.js';
import { openStore } from './store.js';

const { store, where } = await openStore();
createApp(store, { secureCookies: SECURE_COOKIES, clientDir: CLIENT_DIR }).listen(PORT, HOST, (err) => {
  if (err) throw err;
  console.log(`Onaira analytics is running at http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}`);
  console.log(`Data is saved in ${where}`);
});
