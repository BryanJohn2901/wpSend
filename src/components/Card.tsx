import type { ReactNode } from 'react';

interface Props {
  step: number;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}

export function Card({ step, title, aside, children }: Props) {
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <span className="grid size-7 place-items-center rounded-full bg-brand text-sm font-bold text-black">
          {step}
        </span>
        <h2 className="flex-1 text-base font-semibold">{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function Alert({ tone = 'error', children }: { tone?: 'error' | 'warn'; children: ReactNode }) {
  const color =
    tone === 'error'
      ? 'border-red-500/40 bg-red-500/10 text-red-300'
      : 'border-amber-500/40 bg-amber-500/10 text-amber-200';
  return (
    <p role="alert" className={`mt-3 rounded-lg border px-3 py-2 text-sm ${color}`}>
      {children}
    </p>
  );
}
