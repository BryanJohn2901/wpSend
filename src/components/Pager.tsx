import { useState } from 'react';

const PAGE_SIZE = 50;

export function usePagination<T>(items: readonly T[]) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  return {
    visible: items.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE),
    page: current,
    pages,
    setPage,
  };
}

interface Props {
  page: number;
  pages: number;
  setPage: (page: number) => void;
}

export function Pager({ page, pages, setPage }: Props) {
  if (pages <= 1) return null;
  return (
    <div className="mt-3 flex items-center justify-end gap-3 text-sm text-zinc-400">
      <button className="btn" disabled={page === 0} onClick={() => setPage(page - 1)}>
        Anterior
      </button>
      Página {page + 1} de {pages}
      <button className="btn" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
        Próxima
      </button>
    </div>
  );
}
