import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import wwebjs, { type Client as WClient } from 'whatsapp-web.js';
import type { WhatsAppState } from '../../shared/types';
import { config } from '../config';
import { errorMessage, logger } from '../lib/logger';
import { withTimeout } from '../lib/timeout';

const { Client, LocalAuth } = wwebjs;

const IDLE: WhatsAppState = {
  status: 'desconectado',
  qrDataUrl: null,
  detail: null,
  error: null,
  phone: null,
  name: null,
};

/**
 * Dono da única instância do whatsapp-web.js.
 * Eventos de instâncias antigas são descartados comparando com `this.client`.
 */
export class WhatsAppManager extends EventEmitter<{ state: [WhatsAppState] }> {
  private client: WClient | null = null;
  private state: WhatsAppState = IDLE;
  /** Serializa operações de ciclo de vida (conectar, desconectar, encerrar). */
  private chain: Promise<void> = Promise.resolve();

  getState(): WhatsAppState {
    return this.state;
  }

  isReady(): boolean {
    return this.state.status === 'conectado' && this.client !== null;
  }

  /** Inicia a conexão. Chamadas repetidas não abrem um segundo navegador. */
  connect(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.client) this.launch();
    });
  }

  /** Encerra a sessão, apaga as credenciais locais e pede um novo QR Code. */
  newSession(): Promise<void> {
    return this.enqueue(async () => {
      const client = this.client;
      const wasReady = this.isReady();
      this.client = null;
      this.update({ ...IDLE, detail: 'Encerrando sessão...' });
      if (client && wasReady) {
        await withTimeout(client.logout(), 20_000, 'Tempo esgotado ao desconectar').catch((error) =>
          logger.warn('Falha no logout; a sessão local será apagada mesmo assim', error),
        );
      }
      await this.dispose(client);
      await this.removeSession();
      this.launch();
    });
  }

  shutdown(): Promise<void> {
    return this.enqueue(async () => {
      const client = this.client;
      this.client = null;
      await this.dispose(client);
    });
  }

  /** Retorna o ID do chat, ou null se o número não tiver WhatsApp. */
  async resolveNumber(phone: string): Promise<string | null> {
    const id = await withTimeout(
      this.requireClient().getNumberId(phone),
      30_000,
      'Tempo esgotado ao verificar o número',
    );
    return id?._serialized ?? null;
  }

  async sendText(chatId: string, message: string): Promise<void> {
    const sent = await withTimeout(
      this.requireClient().sendMessage(chatId, message, { sendSeen: false }),
      60_000,
      'Envio sem confirmação em 60s: confira no celular antes de reenviar',
    );
    if (!sent) throw new Error('O WhatsApp não confirmou o envio: confira no celular');
  }

  private requireClient(): WClient {
    if (!this.client || !this.isReady()) throw new Error('WhatsApp não está conectado');
    return this.client;
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.chain.then(task);
    this.chain = run.catch((error) => logger.error('Erro no ciclo de vida do WhatsApp', error));
    return run;
  }

  private update(patch: Partial<WhatsAppState>): void {
    this.state = { ...this.state, ...patch };
    this.emit('state', this.state);
  }

  private launch(): void {
    const client = new Client({
      authStrategy: new LocalAuth({ dataPath: config.authDir }),
      webVersionCache: { type: 'local', path: config.webCacheDir },
      puppeteer: {
        headless: config.headless,
        executablePath: config.chromePath,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
        // O encerramento é controlado pelo próprio servidor.
        handleSIGINT: false,
        handleSIGTERM: false,
        handleSIGHUP: false,
      },
    });
    this.client = client;
    this.update({ ...IDLE, status: 'conectando', detail: 'Abrindo o navegador local...' });

    const current = (handler: () => void) => {
      if (this.client === client) handler();
    };

    client.on('qr', (qr) => {
      QRCode.toDataURL(qr, { width: 320, margin: 2 })
        .then((qrDataUrl) =>
          current(() => {
            if (this.state.status === 'conectado') return;
            this.update({ status: 'aguardando_qr', qrDataUrl, detail: null, error: null });
          }),
        )
        .catch((error) => logger.error('Falha ao gerar a imagem do QR Code', error));
    });

    client.on('loading_screen', (percent) =>
      current(() => {
        if (this.state.status === 'conectado') return;
        this.update({ status: 'conectando', qrDataUrl: null, detail: `Carregando WhatsApp: ${percent}%` });
      }),
    );

    client.on('authenticated', () =>
      current(() => {
        if (this.state.status === 'conectado') return;
        this.update({ status: 'conectando', qrDataUrl: null, detail: 'Autenticado. Sincronizando...' });
      }),
    );

    client.on('ready', () =>
      current(() => {
        logger.info('WhatsApp conectado');
        this.update({
          status: 'conectado',
          qrDataUrl: null,
          detail: null,
          error: null,
          phone: client.info?.wid?.user ?? null,
          name: client.info?.pushname ?? null,
        });
      }),
    );

    client.on('auth_failure', (message) =>
      current(() => this.fail(client, `Falha de autenticação: ${message}`)),
    );

    client.on('disconnected', (reason) =>
      current(() => this.fail(client, `WhatsApp desconectado (${reason})`)),
    );

    client.initialize().then(
      () => {
        // A instância pode ter sido descartada enquanto o navegador ainda abria.
        if (this.client !== client) void this.dispose(client);
      },
      (error) => {
        logger.error('Falha ao inicializar o WhatsApp', error);
        if (this.client === client) {
          this.fail(client, `Não foi possível iniciar o WhatsApp: ${errorMessage(error)}`);
        } else {
          void this.dispose(client);
        }
      },
    );
  }

  private fail(client: WClient, message: string): void {
    logger.warn(message);
    this.client = null;
    this.update({ ...IDLE, error: message });
    // Pequena espera para a biblioteca concluir a limpeza dela antes de fecharmos.
    void this.enqueue(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await this.dispose(client);
    });
  }

  private async dispose(client: WClient | null): Promise<void> {
    if (!client) return;
    await withTimeout(client.destroy(), 10_000, 'Tempo esgotado ao fechar o navegador').catch(
      (error) => {
        logger.warn('Falha ao fechar o navegador', error);
        client.pupBrowser?.process()?.kill('SIGKILL');
      },
    );
  }

  private async removeSession(): Promise<void> {
    await fs.promises.rm(path.join(config.authDir, 'session'), {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 300,
    });
  }
}
