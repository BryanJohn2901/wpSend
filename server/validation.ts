import { DELAY_MAX_SECONDS, DELAY_MIN_SECONDS, MAX_LEADS, MAX_MESSAGE_LENGTH } from '../shared/limits';
import { hasMalformedBraces, unknownVariables } from '../shared/template';
import type { LeadInput, StartJobRequest } from '../shared/types';

export class ValidationError extends Error {}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ValidationError(message);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseDelay(value: unknown): number {
  check(
    typeof value === 'number' && Number.isInteger(value) &&
      value >= DELAY_MIN_SECONDS && value <= DELAY_MAX_SECONDS,
    `Intervalo deve ser um número inteiro entre ${DELAY_MIN_SECONDS} e ${DELAY_MAX_SECONDS} segundos.`,
  );
  return value;
}

function parseLead(value: unknown): LeadInput {
  check(isObject(value) && isObject(value.row), 'Lead em formato inválido.');
  check(Object.values(value.row).every((cell) => typeof cell === 'string'), 'Células devem ser texto.');
  const { phone, skipReason } = value;
  check(phone === null || (typeof phone === 'string' && /^\d{8,15}$/.test(phone)), 'Telefone inválido.');
  check(skipReason === null || typeof skipReason === 'string', 'Motivo inválido.');
  return { row: value.row as Record<string, string>, phone, skipReason };
}

/** Nunca confia no cliente: revalida tudo que controla o disparo. */
export function parseStartRequest(body: unknown): StartJobRequest {
  check(isObject(body), 'Corpo da requisição inválido.');
  const { template, fileName, headers, delimiter, leads } = body;

  check(typeof template === 'string' && template.trim(), 'Escreva a mensagem.');
  check(template.length <= MAX_MESSAGE_LENGTH, `Mensagem acima de ${MAX_MESSAGE_LENGTH} caracteres.`);
  check(typeof fileName === 'string', 'Nome do arquivo ausente.');
  check(Array.isArray(headers) && headers.every((h) => typeof h === 'string'), 'Cabeçalhos inválidos.');
  check(typeof delimiter === 'string' && [',', ';', '\t'].includes(delimiter), 'Separador inválido.');
  check(Array.isArray(leads) && leads.length > 0, 'Nenhum lead recebido.');
  check(leads.length <= MAX_LEADS, `Limite de ${MAX_LEADS} linhas por disparo.`);

  const minDelay = parseDelay(body.minDelay);
  const maxDelay = parseDelay(body.maxDelay);
  check(minDelay <= maxDelay, 'O intervalo mínimo não pode ser maior que o máximo.');

  check(!hasMalformedBraces(template), 'Há chaves {{ }} mal formadas na mensagem.');
  const unknown = unknownVariables(template, headers as string[]);
  check(unknown.length === 0, `Variáveis sem coluna no CSV: ${unknown.join(', ')}`);

  const seen = new Set<string>();
  const parsed = leads.map((value) => {
    const lead = parseLead(value);
    if (lead.phone && !lead.skipReason) {
      if (seen.has(lead.phone)) return { ...lead, skipReason: 'Número duplicado' };
      seen.add(lead.phone);
    }
    return lead;
  });

  return {
    template,
    fileName: fileName.slice(0, 200),
    headers: headers as string[],
    delimiter,
    minDelay,
    maxDelay,
    leads: parsed,
  };
}
