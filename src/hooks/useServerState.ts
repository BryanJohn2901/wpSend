import { useEffect, useState } from 'react';
import type { Job, ServerEvent, WhatsAppState } from '../../shared/types';

export interface ServerState {
  /** false enquanto o canal com o servidor local estiver fora do ar. */
  online: boolean;
  whatsapp: WhatsAppState | null;
  job: Job | null;
}

function reduce(state: ServerState, event: ServerEvent): ServerState {
  switch (event.type) {
    case 'whatsapp':
      return { ...state, whatsapp: event.whatsapp };
    case 'job':
      return { ...state, job: event.job };
    case 'progress': {
      const { job } = state;
      if (!job || job.id !== event.progress.id) return state;
      const { lead } = event;
      const leads = lead ? job.leads.map((item) => (item.id === lead.id ? lead : item)) : job.leads;
      return { ...state, job: { ...job, ...event.progress, leads } };
    }
  }
}

export function useServerState(): ServerState {
  const [state, setState] = useState<ServerState>({ online: false, whatsapp: null, job: null });

  useEffect(() => {
    let source: EventSource;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const open = () => {
      source = new EventSource('/api/events');
      source.onopen = () => setState((current) => ({ ...current, online: true }));
      source.onmessage = (message: MessageEvent<string>) => {
        const event = JSON.parse(message.data) as ServerEvent;
        setState((current) => reduce(current, event));
      };
      source.onerror = () => {
        setState((current) => ({ ...current, online: false }));
        // Após um erro HTTP o navegador desiste: recriamos a conexão.
        if (source.readyState === EventSource.CLOSED) retry = setTimeout(open, 2000);
      };
    };

    open();
    return () => {
      clearTimeout(retry);
      source.close();
    };
  }, []);

  return state;
}
