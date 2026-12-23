import { Router } from 'express';
import { buildReportCsv } from '../../shared/report';
import type { Dispatcher } from '../queue/dispatcher';
import { parseStartRequest } from '../validation';

export function jobRouter(dispatcher: Dispatcher): Router {
  const router = Router();

  router.post('/start', (request, response) => {
    dispatcher.start(parseStartRequest(request.body));
    response.status(201).json({ ok: true });
  });

  for (const action of ['pause', 'resume', 'cancel'] as const) {
    router.post(`/${action}`, (_request, response) => {
      dispatcher[action]();
      response.json({ ok: true });
    });
  }

  router.get('/report.csv', (_request, response) => {
    const job = dispatcher.getJob();
    if (!job) {
      response.status(404).json({ error: 'Nenhum disparo registrado ainda.' });
      return;
    }
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    response.attachment(`resultado-disparo-${stamp}.csv`);
    response.type('text/csv; charset=utf-8').send(buildReportCsv(job));
  });

  return router;
}
