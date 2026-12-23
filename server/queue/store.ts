import fs from 'node:fs';
import path from 'node:path';
import type { Job } from '../../shared/types';
import { logger } from '../lib/logger';

export interface JobStore {
  load(): Job | null;
  save(job: Job): void;
}

/** Guarda o último lote em disco para o relatório sobreviver a reinícios. */
export function createFileStore(directory: string): JobStore {
  const file = path.join(directory, 'ultimo-disparo.json');
  return {
    load() {
      if (!fs.existsSync(file)) return null;
      try {
        return JSON.parse(fs.readFileSync(file, 'utf8')) as Job;
      } catch (error) {
        logger.error('Histórico do último disparo está corrompido', error);
        return null;
      }
    },
    save(job) {
      try {
        fs.mkdirSync(directory, { recursive: true });
        // Escrita atômica: nunca deixa o arquivo pela metade.
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(job), { mode: 0o600 });
        fs.renameSync(`${file}.tmp`, file);
      } catch (error) {
        logger.error('Não foi possível salvar o progresso', error);
      }
    },
  };
}
