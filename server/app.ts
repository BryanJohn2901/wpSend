import express, { type ErrorRequestHandler, type Express } from 'express';
import { errorMessage, logger } from './lib/logger';
import { localOnly } from './lib/security';
import { QueueError, type Dispatcher } from './queue/dispatcher';
import { eventsRouter } from './routes/events';
import { jobRouter } from './routes/job';
import { whatsappRouter } from './routes/whatsapp';
import { ValidationError } from './validation';
import type { WhatsAppManager } from './whatsapp/manager';

const handleError: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof ValidationError) {
    response.status(400).json({ error: error.message });
  } else if (error instanceof QueueError) {
    response.status(409).json({ error: error.message });
  } else {
    // Erros do express.json trazem o status (JSON inválido, corpo grande demais).
    const status: unknown = (error as { status?: unknown }).status;
    logger.error('Erro na API', error);
    response
      .status(typeof status === 'number' ? status : 500)
      .json({ error: status === 413 ? 'Arquivo grande demais.' : errorMessage(error) });
  }
};

export function createApp(whatsapp: WhatsAppManager, dispatcher: Dispatcher): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', localOnly, express.json({ limit: '15mb' }));
  app.use('/api', eventsRouter(whatsapp, dispatcher));
  app.use('/api/whatsapp', whatsappRouter(whatsapp, dispatcher));
  app.use('/api/job', jobRouter(dispatcher));
  app.use(handleError);
  return app;
}
