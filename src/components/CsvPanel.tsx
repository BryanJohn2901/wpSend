import { useMemo, useState } from 'react';
import type { CsvImport } from '../hooks/useCsvImport';
import { Alert, Card } from './Card';
import { Pager, usePagination } from './Pager';

const DELIMITERS: Record<string, string> = { ';': 'ponto e vírgula', ',': 'vírgula', '\t': 'tabulação' };

export function CsvPanel({ data }: { data: CsvImport }) {
  const { csv, leads, phoneColumn } = data;
  const [onlyInvalid, setOnlyInvalid] = useState(false);
  const rows = useMemo(() => {
    const indexed = leads.map((lead, index) => ({ lead, index }));
    return onlyInvalid ? indexed.filter(({ lead }) => lead.skipReason) : indexed;
  }, [leads, onlyInvalid]);
  const pagination = usePagination(rows);
  const valid = leads.filter((lead) => !lead.skipReason).length;
  const otherColumns = csv?.headers.filter((header) => header !== phoneColumn) ?? [];

  return (
    <Card step={2} title="Planilha CSV do LibreOffice">
      <label
        className="block cursor-pointer rounded-lg border-2 border-dashed border-line p-6 text-center text-sm hover:border-brand"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const file = event.dataTransfer.files[0];
          if (file) void data.load(file);
        }}
      >
        <input
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void data.load(file);
            event.target.value = '';
          }}
        />
        {data.loading ? 'Lendo arquivo...' : csv ? `${csv.fileName} (clique para trocar)` : 'Clique ou arraste o arquivo .csv aqui'}
      </label>
      {data.error && <Alert>{data.error}</Alert>}

      {csv && (
        <>
          {csv.warnings.map((warning) => (
            <Alert key={warning} tone="warn">{warning}</Alert>
          ))}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Coluna do telefone
              <select className="field mt-1" value={phoneColumn} onChange={(e) => data.setPhoneColumn(e.target.value)}>
                <option value="">Selecione...</option>
                {csv.headers.map((header) => (
                  <option key={header}>{header}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              DDI para números com 10 ou 11 dígitos
              <input
                className="field mt-1"
                inputMode="numeric"
                maxLength={3}
                value={data.countryCode}
                onChange={(e) => data.setCountryCode(e.target.value.replace(/\D/g, ''))}
              />
            </label>
          </div>
          {!phoneColumn && <Alert tone="warn">Não identifiquei a coluna de telefone. Selecione acima.</Alert>}
        </>
      )}

      {leads.length > 0 && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
            <span>{leads.length} linhas</span>
            <span className="text-brand">{valid} válidas</span>
            <span className="text-red-400">{leads.length - valid} serão ignoradas</span>
            <span className="text-zinc-500">Separador: {DELIMITERS[csv?.delimiter ?? ''] ?? csv?.delimiter}</span>
            <label className="ml-auto flex items-center gap-2">
              <input type="checkbox" checked={onlyInvalid} onChange={(e) => setOnlyInvalid(e.target.checked)} />
              Mostrar só ignoradas
            </label>
          </div>
          <div className="mt-2 max-h-96 overflow-auto rounded-lg border border-line">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="sticky top-0 bg-surface text-zinc-400">
                <tr>
                  {['Linha', 'Telefone (editável)', 'Será enviado para', 'Situação', ...otherColumns].map((title) => (
                    <th key={title} className="px-3 py-2 font-medium">{title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pagination.visible.map(({ lead, index }) => (
                  <tr key={index} className={`border-t border-line ${lead.skipReason ? 'bg-red-500/10' : ''}`}>
                    <td className="px-3 py-1 text-zinc-500">{index + 2}</td>
                    <td className="px-3 py-1">
                      <input
                        aria-label={`Telefone da linha ${index + 2}`}
                        className="field w-44 py-1"
                        value={lead.rawPhone}
                        onChange={(e) => data.setOverride(index, e.target.value)}
                      />
                    </td>
                    <td className="px-3 py-1 font-mono">
                      {lead.phone ? `+${lead.phone}` : '—'}
                      {lead.addedCountryCode && <span className="ml-2 text-xs text-zinc-500">DDI adicionado</span>}
                    </td>
                    <td className={`px-3 py-1 ${lead.skipReason ? 'text-red-300' : 'text-brand'}`}>
                      {lead.skipReason ?? 'Válido'}
                    </td>
                    {otherColumns.map((header) => (
                      <td key={header} className="max-w-60 truncate px-3 py-1">{lead.row[header]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager {...pagination} />
          <p className="mt-2 text-xs text-zinc-500">
            Correções feitas aqui valem para o envio; o arquivo original e o relatório mantêm o texto original.
          </p>
        </>
      )}
    </Card>
  );
}
