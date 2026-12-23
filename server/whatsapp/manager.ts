import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import wwebjs, { type Client as WClient } from 'whatsapp-web.js';
import type { WhatsAppState } from '../../shared/types';
import { config } from '../config';
import { errorMessage, logger } from '../lib/logger';
import { withTimeout } from '../lib/timeout';
import { ensureBrowser } from './browser';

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
  /** Identifica a preparação do navegador em andamento (invalida se for cancelada). */
  private preparing: symbol | null = null;
  /** true depois de uma limpeza automática da sessão, para nunca entrar em laço. */
  private recovered = false;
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
      if (!this.client && !this.preparing) this.launch();
    });
  }

  /** Encerra a sessão, apaga as credenciais locais e pede um novo QR Code. */
  newSession(): Promise<void> {
    return this.enqueue(async () => {
      const client = this.client;
      const wasReady = this.isReady();
      this.client = null;
      this.preparing = null;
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
      this.preparing = null;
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

  /** Prepara o navegador (baixa o Chrome se faltar) e só então abre o WhatsApp. */
  private launch(): void {
    const token = Symbol('launch');
    this.preparing = token;
    this.update({ ...IDLE, status: 'conectando', detail: 'Preparando o navegador...' });
    ensureBrowser(config.chromePath, () =>
      this.update({ detail: 'Baixando o Chrome (só na primeira vez, pode levar alguns minutos)...' }),
    ).then(
      (executablePath) => {
        if (this.preparing !== token) return;
        this.preparing = null;
        this.start(executablePath);
      },
      (error) => {
        if (this.preparing !== token) return;
        this.preparing = null;
        logger.error('Navegador indisponível', error);
        this.update({ ...IDLE, error: errorMessage(error) });
      },
    );
  }

  private start(executablePath: string): void {
    const client = new Client({
      authStrategy: new LocalAuth({ dataPath: config.authDir }),
      webVersionCache: { type: 'none' },
      // Computadores lentos ou internet fraca levam mais que os 30s padrão para carregar o WhatsApp Web.
      authTimeoutMs: 60_000,
      puppeteer: {
        headless: config.headless,
        executablePath,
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
            this.recovered = false;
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
        this.recovered = false;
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
          void this.handleInitFailure(client, error);
        } else {
          void this.dispose(client);
        }
      },
    );
  }

  /**
   * Perfil de sessão corrompido (por exemplo, após o computador desligar no meio
   * da conexão) faz o WhatsApp Web nunca carregar. Com internet funcionando, apaga
   * a sessão local uma única vez e pede um novo QR Code automaticamente.
   */
  private async handleInitFailure(client: WClient, error: unknown): Promise<void> {
    const message = `Não foi possível iniciar o WhatsApp: ${errorMessage(error)}`;
    const stalled = /timeout|exceeded/i.test(errorMessage(error));
    if (!stalled || this.recovered || !(await this.internetWorks())) {
      if (this.client === client) this.fail(client, message);
      return;
    }
    if (this.client !== client) return;
    this.recovered = true;
    logger.warn('A sessão salva não carregou: apagando e gerando um novo QR Code');
    this.client = null;
    this.update({ ...IDLE, status: 'conectando', detail: 'A sessão anterior não carregou. Preparando um novo QR Code...' });
    await this.enqueue(async () => {
      await this.dispose(client);
      await this.removeSession();
      if (!this.client && !this.preparing) this.launch();
    }).catch((cause) => this.update({ ...IDLE, error: errorMessage(cause) }));
  }

  private async internetWorks(): Promise<boolean> {
    try {
      const response = await fetch('https://web.whatsapp.com/', { signal: AbortSignal.timeout(8000) });
      return response.ok;
    } catch {
      return false;
    }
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
