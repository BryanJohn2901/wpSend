import { Router, type Response } from 'express';
import type { ServerEvent } from '../../shared/types';
import type { Dispatcher } from '../queue/dispatcher';
import type { WhatsAppManager } from '../whatsapp/manager';

/** Canal Server-Sent Events com o estado do WhatsApp e o progresso da fila. */
export function eventsRouter(whatsapp: WhatsAppManager, dispatcher: Dispatcher): Router {
  const clients = new Set<Response>();

  const send = (response: Response, event: ServerEvent) =>
    response.write(`data: ${JSON.stringify(event)}\n\n`);
  const broadcast = (event: ServerEvent) => clients.forEach((client) => send(client, event));

  whatsapp.on('state', (state) => broadcast({ type: 'whatsapp', whatsapp: state }));
  dispatcher.on('job', (job) => broadcast({ type: 'job', job }));
  dispatcher.on('progress', (progress, lead) => broadcast({ type: 'progress', progress, lead }));

  setInterval(() => clients.forEach((client) => client.write(': ping\n\n')), 15_000).unref();

  const router = Router();
  router.get('/events', (request, response) => {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    clients.add(response);
    // Retrato completo a cada (re)conexão.
    send(response, { type: 'whatsapp', whatsapp: whatsapp.getState() });
    send(response, { type: 'job', job: dispatcher.getJob() });
    request.on('close', () => clients.delete(response));
  });
  return router;
}
