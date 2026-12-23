import { randomInt, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  BATCH_BREAK_SECONDS,
  BATCH_SIZE,
  DELAY_MAX_SECONDS,
  DELAY_MIN_SECONDS,
} from '../../shared/limits';
import { renderTemplate } from '../../shared/template';
import type { Job, JobProgress, Lead, StartJobRequest } from '../../shared/types';
import { errorMessage, logger } from '../lib/logger';
import { TimeoutError } from '../lib/timeout';
import type { JobStore } from './store';

/** O que a fila precisa do WhatsApp (permite testar com um dublê). */
export interface MessageSender {
  isReady(): boolean;
  resolveNumber(phone: string): Promise<string | null>;
  sendText(chatId: string, message: string): Promise<void>;
}

/** Erro de uso da fila (ex.: iniciar com disparo em andamento). */
export class QueueError extends Error {}

type DispatcherEvents = { job: [Job | null]; progress: [JobProgress, Lead | null] };

export interface DispatcherOptions {
  /** Duração de um "segundo" em ms; reduzido apenas nos testes. */
  secondMs?: number;
}

export function toProgress(job: Job): JobProgress {
  const { id, fileName, status, activity, nextSendAt, activeMs, runningSince, busy } = job;
  return { id, fileName, status, activity, nextSendAt, activeMs, runningSince, busy };
}

export class Dispatcher extends EventEmitter<DispatcherEvents> {
  private job: Job | null;
  /** Interrompe a espera atual (pausa ou cancelamento). */
  private interrupt: AbortController | null = null;
  /** Garante um único laço de envio por vez. */
  private looping = false;
  /** Restante do intervalo interrompido por uma pausa. */
  private remainingDelayMs: number | null = null;
  private readonly secondMs: number;

  constructor(
    private readonly sender: MessageSender,
    private readonly store: JobStore,
    options: DispatcherOptions = {},
  ) {
    super();
    this.secondMs = options.secondMs ?? 1000;
    this.job = this.recover(store.load());
  }

  getJob(): Job | null {
    return this.job;
  }

  start(request: StartJobRequest): Job {
    if (this.looping || this.isActive()) {
      throw new QueueError('Já existe um disparo em andamento. Cancele-o antes de iniciar outro.');
    }
    this.requireConnection();
    const leads: Lead[] = request.leads.map((lead, id) => ({
      ...lead,
      id,
      status: lead.skipReason || !lead.phone ? 'ignorado' : 'pendente',
      sentAt: null,
      error: null,
    }));
    if (!leads.some((lead) => lead.status === 'pendente')) {
      throw new QueueError('Nenhum lead válido para enviar.');
    }
    this.remainingDelayMs = null;
    this.job = {
      ...request,
      leads,
      id: randomUUID(),
      status: 'em_andamento',
      activity: 'Iniciando...',
      nextSendAt: null,
      activeMs: 0,
      runningSince: Date.now(),
      busy: false,
      sentSinceBreak: 0,
    };
    logger.info(`Disparo ${this.job.id} iniciado com ${leads.length} linhas`);
    this.store.save(this.job);
    this.emit('job', this.job);
    void this.loop();
    return this.job;
  }

  pause(reason = 'Pausado pelo usuário'): void {
    const job = this.job;
    if (!job || job.status !== 'em_andamento') throw new QueueError('Não há disparo em andamento.');
    job.status = 'pausado';
    job.activity = reason;
    this.stopClock(job);
    this.interrupt?.abort();
    this.publish(null);
  }

  resume(): void {
    const job = this.job;
    if (!job || job.status !== 'pausado') throw new QueueError('Não há disparo pausado.');
    this.requireConnection();
    job.status = 'em_andamento';
    job.activity = 'Retomando...';
    job.runningSince = Date.now();
    this.publish(null);
    // Se um envio ainda está terminando, o laço atual continua sozinho.
    void this.loop();
  }

  cancel(): void {
    const job = this.job;
    if (!job || !this.isActive()) throw new QueueError('Não há disparo para cancelar.');
    job.status = 'cancelado';
    job.activity = job.busy
      ? 'Cancelado. Concluindo a mensagem que já estava em envio...'
      : 'Disparo cancelado';
    this.stopClock(job);
    this.remainingDelayMs = null;
    this.interrupt?.abort();
    logger.info(`Disparo ${job.id} cancelado`);
    this.publish(null);
  }

  /** Chamado quando o WhatsApp cai: pausa sem queimar os leads restantes. */
  handleDisconnect(): void {
    if (this.job?.status === 'em_andamento') {
      this.pause('Pausado: WhatsApp desconectado. Reconecte e clique em Retomar.');
    }
  }

  private isActive(): boolean {
    return this.job?.status === 'em_andamento' || this.job?.status === 'pausado';
  }

  private requireConnection(): void {
    if (!this.sender.isReady()) {
      throw new QueueError('Conecte o WhatsApp antes de disparar.');
    }
  }

  private recover(job: Job | null): Job | null {
    if (!job) return null;
    // Histórico salvo com regras antigas passa a respeitar os limites atuais.
    const clamp = (seconds: number) =>
      Math.min(DELAY_MAX_SECONDS, Math.max(DELAY_MIN_SECONDS, seconds));
    job.minDelay = clamp(job.minDelay);
    job.maxDelay = clamp(job.maxDelay);
    job.sentSinceBreak ??= 0;
    for (const lead of job.leads) {
      if (lead.status === 'enviando') {
        lead.status = 'erro';
        lead.error = 'Servidor encerrado durante o envio: confira no celular antes de reenviar';
      }
    }
    if (job.status === 'em_andamento' || job.status === 'pausado') {
      job.status = 'pausado';
      job.activity = 'Pausado: o servidor foi reiniciado. Clique em Retomar para continuar.';
      // O tempo com o servidor desligado não conta como ativo.
      job.runningSince = null;
    }
    job.nextSendAt = null;
    job.busy = false;
    this.store.save(job);
    return job;
  }

  private stopClock(job: Job): void {
    if (job.runningSince !== null) job.activeMs += Date.now() - job.runningSince;
    job.runningSince = null;
    job.nextSendAt = null;
  }

  private publish(lead: Lead | null): void {
    if (!this.job) return;
    this.store.save(this.job);
    this.emit('progress', toProgress(this.job), lead);
  }

  private async loop(): Promise<void> {
    const job = this.job;
    if (this.looping || !job) return;
    this.looping = true;
    try {
      while (job.status === 'em_andamento') {
        const lead = job.leads.find((item) => item.status === 'pendente');
        if (!lead) {
          job.status = 'concluido';
          job.activity = 'Disparo concluído';
          this.stopClock(job);
          logger.info(`Disparo ${job.id} concluído`);
          this.publish(null);
          break;
        }
        if (!(await this.waitInterval(job))) continue;
        if (!this.sender.isReady()) {
          this.handleDisconnect();
          continue;
        }
        await this.deliver(job, lead);
      }
    } catch (error) {
      logger.error('Erro inesperado na fila', error);
      if (job.status === 'em_andamento') this.pause(`Pausado por erro interno: ${errorMessage(error)}`);
    } finally {
      this.looping = false;
    }
  }

  /**
   * Aguarda o intervalo aleatório ou, ao fechar um ciclo, a pausa longa
   * (que substitui o intervalo). Retorna false se foi interrompido.
   */
  private async waitInterval(job: Job): Promise<boolean> {
    const isBatchBreak = job.sentSinceBreak >= BATCH_SIZE;
    const delayMs =
      this.remainingDelayMs ??
      (isBatchBreak
        ? BATCH_BREAK_SECONDS * this.secondMs
        : randomInt(job.minDelay * this.secondMs, job.maxDelay * this.secondMs + 1));
    this.remainingDelayMs = null;
    const deadline = Date.now() + delayMs;
    job.nextSendAt = deadline;
    job.activity = isBatchBreak
      ? `Pausa do ciclo após ${BATCH_SIZE} envios`
      : 'Aguardando o próximo envio';
    this.publish(null);

    const controller = new AbortController();
    this.interrupt = controller;
    const completed = await new Promise<boolean>((resolve) => {
      const onAbort = () => {
        clearTimeout(timer);
        resolve(false);
      };
      const timer = setTimeout(() => {
        controller.signal.removeEventListener('abort', onAbort);
        resolve(true);
      }, delayMs);
      controller.signal.addEventListener('abort', onAbort, { once: true });
    });
    this.interrupt = null;
    if (!completed && job.status !== 'cancelado') {
      this.remainingDelayMs = Math.max(0, deadline - Date.now());
    }
    if (completed && isBatchBreak) job.sentSinceBreak = 0;
    return completed;
  }

  private async deliver(job: Job, lead: Lead): Promise<void> {
    lead.status = 'enviando';
    job.busy = true;
    job.nextSendAt = null;
    job.activity = `Verificando e enviando para ${lead.phone}...`;
    this.publish(lead);

    let sending = false;
    let pauseReason: string | null = null;
    try {
      const chatId = await this.sender.resolveNumber(lead.phone ?? '');
      // Pausa/cancelamento durante a verificação: nada foi enviado ainda.
      if (job.status !== 'em_andamento') {
        lead.status = 'pendente';
        return;
      }
      if (!chatId) throw new Error('Número não possui WhatsApp');
      const message = renderTemplate(job.template, lead.row, lead.phone).trim();
      if (!message) throw new Error('Mensagem ficou vazia após substituir as variáveis');
      sending = true;
      await this.sender.sendText(chatId, message);
      lead.status = 'enviado';
      job.sentSinceBreak += 1;
      lead.sentAt = new Date().toISOString();
      logger.info(`Lead ${lead.id + 1}: enviado`);
    } catch (error) {
      if (!sending && !this.sender.isReady()) {
        lead.status = 'pendente';
        pauseReason = 'Pausado: WhatsApp desconectado. Reconecte e clique em Retomar.';
      } else {
        lead.status = 'erro';
        lead.sentAt = new Date().toISOString();
        lead.error = errorMessage(error);
        logger.warn(`Lead ${lead.id + 1}: falha`, error);
        // Um envio travado ainda pode sair depois: não dispara o próximo por cima.
        if (sending && error instanceof TimeoutError) {
          pauseReason = 'Pausado: um envio ficou sem confirmação. Confira o celular antes de retomar.';
        }
      }
    } finally {
      job.busy = false;
      if (job.status === 'cancelado') job.activity = 'Disparo cancelado';
      if (pauseReason && job.status === 'em_andamento') this.pause(pauseReason);
      this.publish(lead);
    }
  }
}
