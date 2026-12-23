import path from 'node:path';

try {
  process.loadEnvFile();
} catch {
  // .env é opcional
}

const root = path.resolve(import.meta.dirname, '..');

export const config = {
  host: '127.0.0.1',
  port: Number(process.env.API_PORT) || 3001,
  chromePath: process.env.CHROME_PATH?.trim() || undefined,
  headless: process.env.HEADLESS !== 'false',
  authDir: path.join(root, '.wwebjs_auth'),
  webCacheDir: path.join(root, '.wwebjs_cache'),
  dataDir: path.join(root, 'data'),
  logDir: path.join(root, 'logs'),
} as const;
