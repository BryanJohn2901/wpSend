import { useRef } from 'react';
import { MAX_MESSAGE_LENGTH } from '../../shared/limits';
import type { LeadPreview } from '../../shared/leads';
import { renderTemplate } from '../../shared/template';
import { Alert, Card } from './Card';

interface Props {
  template: string;
  onChange: (template: string) => void;
  headers: string[];
  sample: LeadPreview | undefined;
  problem: string | null;
}

export function MessagePanel({ template, onChange, headers, sample, problem }: Props) {
  const textarea = useRef<HTMLTextAreaElement>(null);

  const insert = (name: string) => {
    const element = textarea.current;
    const start = element?.selectionStart ?? template.length;
    const end = element?.selectionEnd ?? template.length;
    onChange(`${template.slice(0, start)}{{${name}}}${template.slice(end)}`);
    element?.focus();
  };

  return (
    <Card step={3} title="Mensagem">
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <textarea
            ref={textarea}
            className="field min-h-48"
            aria-label="Mensagem"
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder="Olá {{nome|tudo bem}}! Falo sobre a {{empresa|sua empresa}}..."
            value={template}
            onChange={(e) => onChange(e.target.value)}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {headers.map((header) => (
              <button key={header} className="btn px-2 py-1 text-xs" onClick={() => insert(header)}>
                {`{{${header}}}`}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            Texto alternativo para coluna vazia: {'{{nome|cliente}}'}. {template.length}/{MAX_MESSAGE_LENGTH}
          </p>
        </div>
        <div>
          <p className="mb-2 text-sm text-zinc-400">
            Prévia do primeiro lead válido{sample?.phone && ` (+${sample.phone})`}
          </p>
          <div className="min-h-48 rounded-lg bg-[#005c4b] p-3 text-sm break-words whitespace-pre-wrap text-white">
            {sample
              ? renderTemplate(template, sample.row, sample.phone).trim() || '(mensagem vazia)'
              : 'Carregue um CSV com ao menos um telefone válido.'}
          </div>
        </div>
      </div>
      {problem && <Alert tone="warn">{problem}</Alert>}
    </Card>
  );
}
