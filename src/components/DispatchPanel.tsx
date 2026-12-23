import {
  BATCH_BREAK_SECONDS,
  BATCH_SIZE,
  DELAY_MAX_SECONDS,
  DELAY_MIN_SECONDS,
} from '../../shared/limits';
import type { Job } from '../../shared/types';
import { useAction } from '../hooks/useAction';
import { post } from '../lib/api';
import { Alert, Card } from './Card';

export interface DelayRange {
  min: number;
  max: number;
}

interface Props {
  job: Job | null;
  delay: DelayRange;
  onDelayChange: (delay: DelayRange) => void;
  /** Motivos que impedem iniciar um novo disparo. */
  blockers: string[];
  validCount: number;
  online: boolean;
  onStart: () => Promise<void>;
}

const SECONDS = Array.from(
  { length: DELAY_MAX_SECONDS - DELAY_MIN_SECONDS + 1 },
  (_, i) => DELAY_MIN_SECONDS + i,
);

export function DispatchPanel({ job, delay, onDelayChange, blockers, validCount, online, onStart }: Props) {
  const { pending, error, run } = useAction();
  const running = job?.status === 'em_andamento';
  const paused = job?.status === 'pausado';
  const active = running || paused;
  const busy = pending || !online;

  const start = () => {
    const ok = window.confirm(`Enviar a mensagem para ${validCount} contato(s)?`);
    if (ok) void run(onStart);
  };
  const cancel = () => {
    if (window.confirm('Cancelar o disparo? Os pendentes não serão enviados.')) {
      void run(() => post('/job/cancel'));
    }
  };

  return (
    <Card step={4} title="Intervalo e disparo">
      <div className="grid max-w-md grid-cols-2 gap-3">
        {(['min', 'max'] as const).map((key) => (
          <label key={key} className="text-sm">
            Intervalo {key === 'min' ? 'mínimo' : 'máximo'}
            <select
              className="field mt-1"
              disabled={active}
              value={delay[key]}
              onChange={(e) => {
                const value = Number(e.target.value);
                // Mantém mínimo <= máximo.
                onDelayChange(
                  key === 'min'
                    ? { min: value, max: Math.max(value, delay.max) }
                    : { min: Math.min(value, delay.min), max: value },
                );
              }}
            >
              {SECONDS.map((second) => (
                <option key={second} value={second}>{second}s</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p className="mt-2 text-sm text-zinc-400">
        A cada {BATCH_SIZE} mensagens enviadas, a fila espera {BATCH_BREAK_SECONDS}s e repete o ciclo.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn-primary" disabled={busy || active || job?.busy || blockers.length > 0} onClick={start}>
          Iniciar Disparo
        </button>
        {paused ? (
          <button className="btn" disabled={busy} onClick={() => void run(() => post('/job/resume'))}>Retomar</button>
        ) : (
          <button className="btn" disabled={busy || !running} onClick={() => void run(() => post('/job/pause'))}>Pausar</button>
        )}
        <button className="btn text-red-300" disabled={busy || !active} onClick={cancel}>Cancelar / Parar</button>
      </div>
      {!active && blockers.length > 0 && (
        <ul className="mt-3 list-inside list-disc text-sm text-zinc-400">
          {blockers.map((blocker) => (
            <li key={blocker}>{blocker}</li>
          ))}
        </ul>
      )}
      {error && <Alert>{error}</Alert>}
    </Card>
  );
}
