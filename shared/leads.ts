import { normalizePhone, type PhoneOptions } from './phone';
import type { CsvRow, LeadInput } from './types';

export interface LeadPreview extends LeadInput {
  rawPhone: string;
  addedCountryCode: boolean;
}

/**
 * Converte linhas do CSV em leads, marcando inválidos e duplicados.
 * `overrides` guarda telefones corrigidos manualmente (índice da linha -> texto).
 */
export function buildLeads(
  rows: readonly CsvRow[],
  phoneColumn: string,
  options: PhoneOptions,
  overrides: Readonly<Record<number, string>> = {},
): LeadPreview[] {
  const firstSeen = new Map<string, number>();
  return rows.map((row, index) => {
    const rawPhone = overrides[index] ?? row[phoneColumn] ?? '';
    const result = normalizePhone(rawPhone, options);
    if (!result.ok) {
      return { row, rawPhone, phone: null, skipReason: result.reason, addedCountryCode: false };
    }
    const original = firstSeen.get(result.phone);
    if (original === undefined) firstSeen.set(result.phone, index);
    return {
      row,
      rawPhone,
      phone: result.phone,
      // +2: cabeçalho e numeração iniciada em 1, como no LibreOffice.
      skipReason: original === undefined ? null : `Duplicado da linha ${original + 2}`,
      addedCountryCode: result.addedCountryCode,
    };
  });
}
