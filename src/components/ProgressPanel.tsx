import type { Job, JobStatus, LeadStatus } from '../../shared/types';
import { useNow } from '../hooks/useNow';
import { Card } from './Card';
import { Pager, usePagination } from './Pager';

const JOB_LABELS: Record<JobStatus, string> = {
  em_andamento: 'Em andamento',
  pausado: 'Pausado',
  cancelado: 'Cancelado',
  concluido: 'Concluído',
};

const LEAD_LABELS: Record<LeadStatus, { text: string; color: string }> = {
  pendente: { text: 'Pendente', color: 'text-zinc-400' },
  enviando: { text: 'Enviando...', color: 'text-sky-300' },
  enviado: { text: 'Enviado', color: 'text-brand' },
  erro: { text: 'Erro', color: 'text-red-400' },
  ignorado: { text: 'Ignorado', color: 'text-amber-300' },
};

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

export function ProgressPanel({ job }: { job: Job }) {
  const now = useNow(job.status === 'em_andamento');
  const pagination = usePagination(job.leads);

  const count = (status: LeadStatus) => job.leads.filter((lead) => lead.status === status).length;
  const sent = count('enviado');
  const failed = count('erro');
  const ignored = count('ignorado');
  const total = job.leads.length - ignored;
  const pending = count('pendente') + count('enviando');
  // A barra mede leads processados (enviados + com erro).
  const percent = total ? Math.floor(((sent + failed) / total) * 100) : 0;

  const elapsed = job.activeMs + (job.runningSince ? Math.max(0, now - job.runningSince) : 0);
  const activity = job.nextSendAt
    ? `${job.activity}: ${Math.max(0, Math.ceil((job.nextSendAt - now) / 1000))}s...`
    : job.activity;

  const stats = [
    { label: 'Enviados', value: `${sent} de ${total}`, color: 'text-brand' },
    { label: 'Pendentes', value: pending, color: 'text-zinc-200' },
    { label: 'Com erro', value: failed, color: 'text-red-400' },
    { label: 'Ignorados', value: ignored, color: 'text-amber-300' },
    { label: 'Tempo ativo', value: formatDuration(elapsed), color: 'text-zinc-200' },
  ];

  return (
    <Card
      step={5}
      title={`Progresso: ${job.fileName}`}
      aside={
        // Download direto: o navegador salva o anexo sem sair da página.
        <a className="btn hover:bg-white/5" href="/api/job/report.csv" download>
          Baixar CSV de resultado
        </a>
      }
    >
      <div className="flex justify-between text-sm">
        <span>{JOB_LABELS[job.status]}</span>
        <strong>{percent}% processado</strong>
      </div>
      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-1 h-3 overflow-hidden rounded-full bg-black/40"
      >
        <div className="h-full bg-brand transition-[width] duration-500" style={{ width: `${percent}%` }} />
      </div>
      <p aria-live="polite" className="mt-2 text-sm text-zinc-300">{activity}</p>
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-lg border border-line p-3">
            <dt className="text-xs text-zinc-500">{stat.label}</dt>
            <dd className={`text-lg font-semibold ${stat.color}`}>{stat.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 max-h-96 overflow-auto rounded-lg border border-line">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-surface text-zinc-400">
            <tr>
              {['#', 'Destino', 'Status', 'Horário', 'Motivo'].map((title) => (
                <th key={title} className="px-3 py-2 font-medium">{title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pagination.visible.map((lead) => (
              <tr key={lead.id} className="border-t border-line">
                <td className="px-3 py-1 text-zinc-500">{lead.id + 1}</td>
                <td className="px-3 py-1 font-mono">{lead.phone ? `+${lead.phone}` : '—'}</td>
                <td className={`px-3 py-1 ${LEAD_LABELS[lead.status].color}`}>{LEAD_LABELS[lead.status].text}</td>
                <td className="px-3 py-1">{lead.sentAt ? new Date(lead.sentAt).toLocaleTimeString('pt-BR') : ''}</td>
                <td className="px-3 py-1 text-zinc-400">{lead.error ?? lead.skipReason ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...pagination} />
    </Card>
  );
}
