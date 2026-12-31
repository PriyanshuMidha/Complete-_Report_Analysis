// Usage: npm run reset-password -- admin   (asks for the new password)
import readline from 'node:readline/promises';
import { hashPassword } from './auth.js';
import { ADMIN_PASSWORD } from './config.js';
import { openStore } from './store.js';

if (ADMIN_PASSWORD) {
  console.error('The login comes from ADMIN_USERNAME and ADMIN_PASSWORD. Change them there and restart the website.');
  process.exit(1);
}
const name = process.argv[2]?.trim().toLowerCase();
const { store } = await openStore();
const user = name && (await store.userByName(name));
if (!user) {
  console.error(name ? 'No account has that name.' : 'Add the username or email after the command.');
  process.exit(1);
}
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const password = await rl.question('New password (at least 8 characters): ');
rl.close();
if (password.length < 8 || password.length > 200) {
  console.error('Password must be 8 to 200 characters. Nothing changed.');
  process.exit(1);
}
await store.setPassword(user.id, await hashPassword(password));
await store.close();
console.log('Password changed. Log in with the new one.');
