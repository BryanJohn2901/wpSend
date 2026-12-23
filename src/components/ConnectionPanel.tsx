import type { WhatsAppState, WhatsAppStatus } from '../../shared/types';
import { useAction } from '../hooks/useAction';
import { post } from '../lib/api';
import { Alert, Card } from './Card';

const LABELS: Record<WhatsAppStatus, { text: string; color: string }> = {
  desconectado: { text: 'Desconectado', color: 'bg-red-500' },
  aguardando_qr: { text: 'Aguardando QR Code', color: 'bg-amber-400' },
  conectando: { text: 'Conectando', color: 'bg-sky-400 animate-pulse' },
  conectado: { text: 'Conectado / Pronto', color: 'bg-brand' },
};

export function ConnectionPanel({ whatsapp }: { whatsapp: WhatsAppState | null }) {
  const { pending, error, run } = useAction();
  const status = whatsapp?.status ?? 'desconectado';
  const label = LABELS[status];

  const newSession = () => {
    const ok = window.confirm('Apagar a sessão salva e gerar um novo QR Code?');
    if (ok) void run(() => post('/whatsapp/new-session'));
  };

  return (
    <Card
      step={1}
      title="Conexão com o WhatsApp"
      aside={
        <span className="flex items-center gap-2 rounded-full border border-line px-3 py-1 text-sm">
          <span className={`size-2 rounded-full ${label.color}`} />
          {label.text}
        </span>
      }
    >
      {whatsapp?.qrDataUrl && (
        <div className="flex flex-col items-center gap-3 text-center">
          <img src={whatsapp.qrDataUrl} alt="QR Code do WhatsApp" className="rounded-lg bg-white p-2" />
          <p className="text-sm text-zinc-400">
            No celular: WhatsApp &gt; Aparelhos conectados &gt; Conectar um aparelho.
          </p>
        </div>
      )}
      {whatsapp?.detail && <p className="text-sm text-zinc-400">{whatsapp.detail}</p>}
      {status === 'conectado' && (
        <p className="text-sm">
          Conectado como <strong>{whatsapp?.name ?? 'conta sem nome'}</strong>
          {whatsapp?.phone && ` (+${whatsapp.phone})`}. A sessão fica salva neste computador.
        </p>
      )}
      <div className="mt-3 flex gap-2">
        {status === 'desconectado' && (
          <button className="btn-primary" disabled={pending || !whatsapp} onClick={() => void run(() => post('/whatsapp/connect'))}>
            Conectar
          </button>
        )}
        <button className="btn" disabled={pending || !whatsapp} onClick={newSession}>
          Desconectar / Nova Sessão
        </button>
      </div>
      {whatsapp?.error && <Alert>{whatsapp.error}</Alert>}
      {error && <Alert>{error}</Alert>}
    </Card>
  );
}
