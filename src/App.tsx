import { useState } from 'react';
import { DELAY_MAX_SECONDS, DELAY_MIN_SECONDS } from '../shared/limits';
import { hasMalformedBraces, unknownVariables } from '../shared/template';
import type { StartJobRequest } from '../shared/types';
import { Alert } from './components/Card';
import { ConnectionPanel } from './components/ConnectionPanel';
import { CsvPanel } from './components/CsvPanel';
import { DispatchPanel, type DelayRange } from './components/DispatchPanel';
import { MessagePanel } from './components/MessagePanel';
import { ProgressPanel } from './components/ProgressPanel';
import { useCsvImport } from './hooks/useCsvImport';
import { useServerState } from './hooks/useServerState';
import { post } from './lib/api';

function templateProblem(template: string, headers: string[]): string | null {
  if (hasMalformedBraces(template)) return 'Há chaves {{ }} mal formadas na mensagem.';
  if (headers.length === 0) return null;
  const unknown = unknownVariables(template, headers);
  return unknown.length ? `Variáveis sem coluna no CSV: ${unknown.join(', ')}` : null;
}

export function App() {
  const { online, whatsapp, job } = useServerState();
  const data = useCsvImport();
  const [template, setTemplate] = useState('');
  const [delay, setDelay] = useState<DelayRange>({
    min: DELAY_MIN_SECONDS,
    max: DELAY_MAX_SECONDS,
  });

  const headers = data.csv?.headers ?? [];
  const validLeads = data.leads.filter((lead) => !lead.skipReason);
  const problem = templateProblem(template, headers);

  const blockers = [
    !online && 'Servidor local fora do ar.',
    whatsapp?.status !== 'conectado' && 'Conecte o WhatsApp (etapa 1).',
    validLeads.length === 0 && 'Carregue um CSV com telefones válidos (etapa 2).',
    !template.trim() && 'Escreva a mensagem (etapa 3).',
    problem,
  ].filter((item): item is string => Boolean(item));

  const start = async () => {
    if (!data.csv) return;
    const request: StartJobRequest = {
      fileName: data.csv.fileName,
      headers: data.csv.headers,
      delimiter: data.csv.delimiter,
      template,
      minDelay: delay.min,
      maxDelay: delay.max,
      leads: data.leads.map(({ row, phone, skipReason }) => ({ row, phone, skipReason })),
    };
    await post('/job/start', request);
  };

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-4 p-4">
      <header>
        <h1 className="text-2xl font-bold">
          wp<span className="text-brand">Send</span>
        </h1>
        <p className="text-sm text-zinc-500">Disparo via WhatsApp rodando somente neste computador.</p>
        {!online && <Alert>Sem comunicação com o servidor local. Tentando reconectar...</Alert>}
      </header>
      <ConnectionPanel whatsapp={whatsapp} />
      <CsvPanel data={data} />
      <MessagePanel
        template={template}
        onChange={setTemplate}
        headers={headers}
        sample={validLeads[0]}
        problem={problem}
      />
      <DispatchPanel
        job={job}
        delay={delay}
        onDelayChange={setDelay}
        blockers={blockers}
        validCount={validLeads.length}
        online={online}
        onStart={start}
      />
      {job && <ProgressPanel key={job.id} job={job} />}
    </main>
  );
}
