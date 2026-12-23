import { useMemo, useState } from 'react';
import { decodeCsv, parseCsv, type ParsedCsv } from '../../shared/csv';
import { buildLeads } from '../../shared/leads';
import { MAX_LEADS } from '../../shared/limits';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export interface LoadedCsv extends ParsedCsv {
  fileName: string;
}

/** Arquivo carregado, ajustes de telefone e leads derivados. */
export function useCsvImport() {
  const [csv, setCsv] = useState<LoadedCsv | null>(null);
  const [phoneColumn, setPhoneColumn] = useState('');
  const [countryCode, setCountryCode] = useState('55');
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async (file: File) => {
    setLoading(true);
    setError(null);
    setCsv(null);
    setOverrides({});
    try {
      if (!/\.csv$/i.test(file.name)) throw new Error('Selecione um arquivo .csv.');
      if (file.size > MAX_FILE_BYTES) throw new Error('Arquivo acima de 5 MB.');
      const parsed = parseCsv(decodeCsv(await file.arrayBuffer()));
      if (parsed.rows.length > MAX_LEADS) throw new Error(`Limite de ${MAX_LEADS} linhas por arquivo.`);
      setCsv({ ...parsed, fileName: file.name });
      setPhoneColumn(parsed.phoneColumn ?? '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível ler o arquivo.');
    } finally {
      setLoading(false);
    }
  };

  const leads = useMemo(
    () =>
      csv && phoneColumn
        ? buildLeads(csv.rows, phoneColumn, { defaultCountryCode: countryCode }, overrides)
        : [],
    [csv, phoneColumn, countryCode, overrides],
  );

  return {
    csv,
    leads,
    error,
    loading,
    load,
    phoneColumn,
    setPhoneColumn: (column: string) => {
      setPhoneColumn(column);
      setOverrides({});
    },
    countryCode,
    setCountryCode,
    setOverride: (index: number, value: string) =>
      setOverrides((current) => ({ ...current, [index]: value })),
  };
}

export type CsvImport = ReturnType<typeof useCsvImport>;
