import { createApp } from './app';
import { config } from './config';
import { logger } from './lib/logger';
import { Dispatcher } from './queue/dispatcher';
import { createFileStore } from './queue/store';
import { WhatsAppManager } from './whatsapp/manager';

// O Puppeteer pode rejeitar promessas soltas; o servidor deve continuar de pé.
process.on('unhandledRejection', (error) => logger.error('Promessa rejeitada sem tratamento', error));
process.on('uncaughtException', (error) => logger.error('Exceção não tratada', error));

const whatsapp = new WhatsAppManager();
const dispatcher = new Dispatcher(whatsapp, createFileStore(config.dataDir));

whatsapp.on('state', (state) => {
  if (state.status !== 'conectado') dispatcher.handleDisconnect();
});

const server = createApp(whatsapp, dispatcher).listen(config.port, config.host, (error) => {
  if (error) return;
  logger.info(`API local em http://${config.host}:${config.port}`);
  // Só abre o navegador depois de garantir a porta: evita duas instâncias na mesma sessão.
  whatsapp.connect().catch((cause) => logger.error('Falha ao conectar', cause));
});

server.on('error', (error) => {
  logger.error(`Não foi possível abrir a porta ${config.port}. O sistema já está rodando?`, error);
  process.exit(1);
});

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    logger.info('Encerrando...');
    setTimeout(() => process.exit(1), 15_000).unref();
    void whatsapp.shutdown().finally(() => process.exit(0));
  });
}
