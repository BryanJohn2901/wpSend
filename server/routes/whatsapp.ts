import { Router } from 'express';
import { logger } from '../lib/logger';
import type { Dispatcher } from '../queue/dispatcher';
import type { WhatsAppManager } from '../whatsapp/manager';

export function whatsappRouter(whatsapp: WhatsAppManager, dispatcher: Dispatcher): Router {
  const router = Router();

  // Respondem na hora; o andamento chega pelo canal de eventos.
  router.post('/connect', (_request, response) => {
    whatsapp.connect().catch((error) => logger.error('Falha ao conectar', error));
    response.status(202).json({ ok: true });
  });

  router.post('/new-session', (_request, response) => {
    const job = dispatcher.getJob();
    if (job?.status === 'em_andamento' || job?.busy) {
      response.status(409).json({ error: 'Pause ou cancele o disparo antes de trocar de sessão.' });
      return;
    }
    // Um lote pausado não deve continuar em outro número.
    if (job?.status === 'pausado') dispatcher.cancel();
    whatsapp.newSession().catch((error) => logger.error('Falha ao trocar de sessão', error));
    response.status(202).json({ ok: true });
  });

  return router;
}
