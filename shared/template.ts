import { toKey } from './text';
import type { CsvRow } from './types';

/** {{nome}} ou {{nome|texto usado quando a coluna estiver vazia}} */
const VARIABLE = /\{\{\s*([^{}|]+?)\s*(?:\|([^{}]*))?\}\}/g;

const ALIAS_GROUPS: readonly (readonly string[])[] = [
  ['telefone', 'celular', 'whatsapp', 'fone', 'phone', 'numero', 'contato_telefone', 'tel'],
  ['nome', 'name', 'nome_completo', 'cliente', 'contato'],
  ['empresa', 'company', 'razao_social', 'nome_fantasia'],
];

function findColumn(name: string, headers: readonly string[]): string | undefined {
  const key = toKey(name);
  const direct = headers.find((header) => toKey(header) === key);
  if (direct !== undefined) return direct;
  const aliases = ALIAS_GROUPS.find((group) => group.includes(key));
  for (const alias of aliases ?? []) {
    const match = headers.find((header) => toKey(header) === alias);
    if (match !== undefined) return match;
  }
  return undefined;
}

/** Substituição em passagem única: valores do CSV nunca são reinterpretados. */
export function renderTemplate(template: string, row: CsvRow, phone: string | null): string {
  const headers = Object.keys(row);
  return template.replace(VARIABLE, (_match, name: string, fallback: string | undefined) => {
    const column = findColumn(name, headers);
    let value = column === undefined ? '' : (row[column] ?? '').trim();
    if (toKey(name) === 'telefone' && phone) value = phone;
    return value || (fallback ?? '');
  });
}

/** Variáveis usadas na mensagem que não correspondem a nenhuma coluna. */
export function unknownVariables(template: string, headers: readonly string[]): string[] {
  const unknown = new Set<string>();
  for (const match of template.matchAll(VARIABLE)) {
    const name = match[1] ?? '';
    if (toKey(name) !== 'telefone' && findColumn(name, headers) === undefined) unknown.add(name);
  }
  return [...unknown];
}

/** Chaves {{ }} que sobraram por erro de digitação. */
export function hasMalformedBraces(template: string): boolean {
  return /\{\{|\}\}/.test(template.replace(VARIABLE, ''));
}
