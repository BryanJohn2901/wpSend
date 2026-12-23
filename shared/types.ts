export type WhatsAppStatus = 'desconectado' | 'aguardando_qr' | 'conectando' | 'conectado';

export interface WhatsAppState {
  status: WhatsAppStatus;
  /** QR Code já renderizado como data URL (PNG). */
  qrDataUrl: string | null;
  /** Texto de apoio para a interface (carregamento, motivo de queda etc.). */
  detail: string | null;
  error: string | null;
  /** Número da conta conectada. */
  phone: string | null;
  name: string | null;
}

export type LeadStatus = 'pendente' | 'enviando' | 'enviado' | 'erro' | 'ignorado';

/** Linha original do CSV: cabeçalho original -> valor. */
export type CsvRow = Record<string, string>;

export interface LeadInput {
  row: CsvRow;
  /** Telefone normalizado (somente dígitos, com DDI) ou null se inválido. */
  phone: string | null;
  /** Preenchido quando a linha não deve ser enviada. */
  skipReason: string | null;
}

export interface Lead extends LeadInput {
  id: number;
  status: LeadStatus;
  /** ISO 8601 do envio (ou da falha). */
  sentAt: string | null;
  error: string | null;
}

export type JobStatus = 'em_andamento' | 'pausado' | 'cancelado' | 'concluido';

export interface JobConfig {
  template: string;
  /** Segundos. */
  minDelay: number;
  maxDelay: number;
}

export interface StartJobRequest extends JobConfig {
  fileName: string;
  headers: string[];
  delimiter: string;
  leads: LeadInput[];
}

export interface JobProgress {
  id: string;
  fileName: string;
  status: JobStatus;
  /** Texto do que a fila está fazendo agora. */
  activity: string;
  /** Epoch ms do próximo envio, enquanto a fila aguarda o intervalo. */
  nextSendAt: number | null;
  /** Tempo ativo acumulado, sem contar pausas. */
  activeMs: number;
  /** Epoch ms do início do trecho ativo atual (null quando parado). */
  runningSince: number | null;
  /** true enquanto uma mensagem ainda está sendo processada. */
  busy: boolean;
}

export interface Job extends JobProgress, JobConfig {
  headers: string[];
  delimiter: string;
  leads: Lead[];
  /** Mensagens enviadas desde a última pausa do ciclo. */
  sentSinceBreak: number;
}

export type ServerEvent =
  | { type: 'whatsapp'; whatsapp: WhatsAppState }
  | { type: 'job'; job: Job | null }
  | { type: 'progress'; progress: JobProgress; lead: Lead | null };
