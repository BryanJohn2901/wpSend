import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config';

type Level = 'info' | 'warn' | 'error';

function write(level: Level, message: string, error?: unknown): void {
  const detail = error === undefined ? '' : ` | ${errorMessage(error)}`;
  const now = new Date();
  const line = `${now.toISOString()} [${level.toUpperCase()}] ${message}${detail}`;
  console[level](line);
  try {
    fs.mkdirSync(config.logDir, { recursive: true });
    fs.appendFileSync(path.join(config.logDir, `${now.toISOString().slice(0, 10)}.log`), `${line}\n`);
  } catch {
    // Falha de log nunca deve derrubar o servidor.
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const logger = {
  info: (message: string) => write('info', message),
  warn: (message: string, error?: unknown) => write('warn', message, error),
  error: (message: string, error?: unknown) => write('error', message, error),
};
