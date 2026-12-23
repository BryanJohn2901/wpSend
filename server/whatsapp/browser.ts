import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import puppeteer from 'puppeteer';
import { errorMessage, logger } from '../lib/logger';

const require = createRequire(import.meta.url);

/** Navegadores já instalados no sistema, usados antes de baixar qualquer coisa. */
const SYSTEM_BROWSERS = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const exists = (file: string | undefined): file is string => Boolean(file && fs.existsSync(file));

function puppeteerChrome(): string | undefined {
  try {
    const file = puppeteer.executablePath();
    return exists(file) ? file : undefined;
  } catch {
    return undefined;
  }
}

/** Caminho de um navegador utilizável agora, ou undefined se não houver nenhum. */
export function findBrowser(configured?: string): string | undefined {
  if (configured) {
    if (!exists(configured)) throw new Error(`CHROME_PATH aponta para um arquivo que não existe: ${configured}`);
    return configured;
  }
  return puppeteerChrome() ?? SYSTEM_BROWSERS.find(exists);
}

function download(): Promise<void> {
  const cli = require.resolve('puppeteer/lib/cjs/puppeteer/node/cli.js');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, 'browsers', 'install', 'chrome'], { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`Download do Chrome falhou (código ${code})`)),
    );
  });
}

/**
 * Em algumas versões do Node o extrator do Puppeteer para no meio sem avisar.
 * O zip já baixado é então extraído com ferramentas do sistema.
 */
function repairExtraction(): void {
  const executable = puppeteer.executablePath();
  const parts = executable.split(path.sep);
  const index = parts.findIndex((part) => /^(linux|mac|mac_arm|win32|win64)-\d+\./.test(part));
  const folderName = parts[index];
  if (index < 0 || !folderName) return;
  const folder = parts.slice(0, index + 1).join(path.sep);
  const archive = path.join(path.dirname(folder), `${folderName.slice(folderName.indexOf('-') + 1)}-${parts[index + 1]}.zip`);
  if (!fs.existsSync(archive)) return;
  logger.info(`Extraindo o Chrome manualmente: ${archive}`);
  const result =
    process.platform === 'win32'
      ? spawnSync('tar', ['-xf', archive, '-C', folder], { stdio: 'inherit' })
      : spawnSync('unzip', ['-oq', archive, '-d', folder], { stdio: 'inherit' });
  if (result.error) logger.warn('Não foi possível extrair o zip do Chrome', result.error);
}

let pending: Promise<string> | null = null;

/**
 * Garante que existe um navegador: usa o configurado, o do Puppeteer ou um do
 * sistema e, se não houver nenhum, baixa o Chrome sozinho (só na primeira vez).
 */
export function ensureBrowser(configured?: string, onDownload?: () => void): Promise<string> {
  pending ??= (async () => {
    const found = findBrowser(configured);
    if (found) return found;
    logger.info('Nenhum navegador encontrado: baixando o Chrome (só na primeira vez)...');
    onDownload?.();
    try {
      await download();
      let installed = puppeteerChrome();
      if (!installed) {
        repairExtraction();
        installed = puppeteerChrome();
      }
      if (!installed) throw new Error('Chrome baixado, mas não foi possível extraí-lo.');
      return installed;
    } catch (error) {
      throw new Error(
        `Não foi possível preparar o Chrome (${errorMessage(error)}). ` +
          'Instale o Google Chrome ou defina CHROME_PATH no arquivo .env.',
      );
    }
  })().finally(() => {
    pending = null;
  });
  return pending;
}
