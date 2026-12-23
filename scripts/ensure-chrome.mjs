/**
 * Confere se o Chrome do Puppeteer foi extraído por completo.
 * Em algumas versões do Node o extrator do Puppeteer 24 para no meio sem avisar;
 * nesse caso o zip já baixado é extraído com o "unzip" do sistema.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer';

try {
  process.loadEnvFile();
} catch {
  // .env é opcional
}

function expectedPath() {
  try {
    return puppeteer.executablePath();
  } catch {
    return null;
  }
}

function repair(executable) {
  // <cache>/chrome/<plataforma>-<versão>/chrome-<plataforma>/...
  const parts = executable.split(path.sep);
  const index = parts.findIndex((part) => /^(linux|mac|mac_arm|win32|win64)-\d+\./.test(part));
  if (index < 0) return false;
  const folder = parts.slice(0, index + 1).join(path.sep);
  const version = parts[index].slice(parts[index].indexOf('-') + 1);
  const archive = path.join(path.dirname(folder), `${version}-${parts[index + 1]}.zip`);
  if (!fs.existsSync(archive)) return false;
  console.log(`Extraindo o Chrome com unzip: ${archive}`);
  return spawnSync('unzip', ['-oq', archive, '-d', folder], { stdio: 'inherit' }).status === 0;
}

if (!process.env.CHROME_PATH?.trim()) {
  const executable = expectedPath();
  if (executable && !fs.existsSync(executable)) {
    if (!repair(executable) || !fs.existsSync(executable)) {
      console.warn(
        '\nAVISO: o Chrome do Puppeteer não está disponível.\n' +
          'Rode "npx puppeteer browsers install chrome" ou defina CHROME_PATH no .env.\n',
      );
    }
  }
}
