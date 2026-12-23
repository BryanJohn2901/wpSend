import Papa from 'papaparse';
import type { Job, LeadStatus } from './types';

const STATUS_LABEL: Record<LeadStatus, string> = {
  pendente: 'Pendente',
  enviando: 'Enviando',
  enviado: 'Enviado',
  erro: 'Erro',
  ignorado: 'Ignorado',
};

const EXTRA_COLUMNS = ['status_envio', 'horario_envio', 'motivo_erro'];

/** Bloqueia injeção de fórmulas, sem alterar telefones como "+55 11 ...". */
const FORMULA = /^(?![+-]?[\d\s().-]+$)[=+\-@\t\r]/;

export function buildReportCsv(job: Pick<Job, 'headers' | 'delimiter' | 'leads'>): string {
  const original = job.headers.filter((header) => !EXTRA_COLUMNS.includes(header));
  const fields = [...original, ...EXTRA_COLUMNS];
  const data = job.leads.map((lead) => [
    ...original.map((header) => lead.row[header] ?? ''),
    STATUS_LABEL[lead.status],
    lead.sentAt ? new Date(lead.sentAt).toLocaleString('pt-BR') : '',
    lead.error ?? lead.skipReason ?? '',
  ]);
  // BOM para o LibreOffice reconhecer UTF-8.
  return `﻿${Papa.unparse({ fields, data }, { delimiter: job.delimiter, escapeFormulae: FORMULA })}`;
}
