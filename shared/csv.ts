import Papa from 'papaparse';
import { toKey } from './text';
import type { CsvRow } from './types';

export interface ParsedCsv {
  headers: string[];
  rows: CsvRow[];
  delimiter: string;
  /** Coluna de telefone detectada, se houver. */
  phoneColumn: string | null;
  warnings: string[];
}

export class CsvError extends Error {}

const PHONE_PRIORITY = [
  'whatsapp', 'celular', 'telefone', 'telefone_celular', 'numero_whatsapp',
  'phone', 'fone', 'numero', 'tel', 'mobile',
];

export function detectPhoneColumn(headers: readonly string[]): string | null {
  const keys = headers.map(toKey);
  for (const candidate of PHONE_PRIORITY) {
    const index = keys.indexOf(candidate);
    if (index >= 0) return headers[index] ?? null;
  }
  const index = keys.findIndex((key) => /whats|celular|telefone|phone|fone/.test(key));
  return index >= 0 ? (headers[index] ?? null) : null;
}

/** LibreOffice em PT-BR pode exportar em UTF-8 ou Windows-1252. */
export function decodeCsv(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

function uniqueHeaders(raw: readonly string[]): string[] {
  const used = new Set<string>();
  return raw.map((header, index) => {
    const base = header.trim() || `coluna_${index + 1}`;
    let name = base;
    for (let n = 2; used.has(name); n += 1) name = `${base}_${n}`;
    used.add(name);
    return name;
  });
}

export function parseCsv(text: string): ParsedCsv {
  const content = text.replace(/^﻿/, '');
  if (!content.trim()) throw new CsvError('O arquivo está vazio.');
  if (content.includes('\u0000')) {
    throw new CsvError('Arquivo não parece ser texto. Exporte como CSV (UTF-8) no LibreOffice.');
  }

  const result = Papa.parse<string[]>(content, {
    delimiter: '',
    delimitersToGuess: [';', ',', '\t'],
    skipEmptyLines: 'greedy',
  });

  const [headerRow, ...dataRows] = result.data;
  if (!headerRow) throw new CsvError('Cabeçalho não encontrado.');
  if (result.errors.some((error) => error.type === 'Quotes')) {
    throw new CsvError('CSV malformado: há aspas não fechadas.');
  }
  if (dataRows.length === 0) throw new CsvError('O CSV tem cabeçalho, mas nenhuma linha de dados.');

  const headers = uniqueHeaders(headerRow);
  const warnings: string[] = [];
  if (dataRows.some((cells) => cells.slice(headers.length).some((cell) => cell.trim()))) {
    warnings.push('Há linhas com mais células que o cabeçalho; as células extras foram descartadas.');
  }

  const rows = dataRows.map((cells) =>
    Object.fromEntries(headers.map((header, i) => [header, cells[i] ?? ''])),
  );

  return {
    headers,
    rows,
    delimiter: result.meta.delimiter,
    phoneColumn: detectPhoneColumn(headers),
    warnings,
  };
}
