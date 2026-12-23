/** Prepara o Chrome antes de iniciar (npm install e npm run dev). Nunca impede o início. */
import { config } from '../server/config';
import { ensureBrowser } from '../server/whatsapp/browser';

ensureBrowser(config.chromePath)
  .then((file) => console.log(`Navegador pronto: ${file}`))
  .catch((error: unknown) => console.warn(`\nAVISO: ${error instanceof Error ? error.message : error}\n`));
