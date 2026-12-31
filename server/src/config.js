import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DB_FILE = path.join(process.env.DATA_DIR ?? path.join(root, 'data'), 'onaira.db');
export const CLIENT_DIR = path.join(root, 'client/dist');
export const PORT = Number(process.env.PORT ?? 4000);
export const HOST = process.env.HOST ?? '127.0.0.1';
export const SECURE_COOKIES = process.env.SECURE_COOKIES === 'true';
export const ADMIN_USERNAME = process.env.ADMIN_USERNAME ?? '';
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? '';
export const MONGODB_URI = process.env.MONGODB_URI?.trim() ?? '';
export const MONGODB_PASSWORD = process.env.MONGODB_PASSWORD ?? '';
export const MONGODB_DB = process.env.MONGODB_DB || 'onaira';
