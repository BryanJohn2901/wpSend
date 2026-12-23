import type { RequestHandler } from 'express';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/**
 * Impede que outro site aberto no navegador use a API local para enviar
 * mensagens (CSRF) ou ler os dados (DNS rebinding).
 */
export const localOnly: RequestHandler = (request, response, next) => {
  const host = hostnameOf(`http://${request.headers.host ?? ''}`);
  const { origin } = request.headers;
  const originHost = origin === undefined ? null : hostnameOf(origin);
  const crossSite = request.headers['sec-fetch-site'] === 'cross-site';
  if (
    !host || !LOCAL_HOSTS.has(host) || crossSite ||
    (origin !== undefined && (!originHost || !LOCAL_HOSTS.has(originHost)))
  ) {
    response.status(403).json({ error: 'Acesso permitido somente pela interface local.' });
    return;
  }
  // Exigir JSON força preflight em chamadas de outras origens.
  if (request.method === 'POST' && !request.is('application/json')) {
    response.status(415).json({ error: 'Use Content-Type application/json.' });
    return;
  }
  next();
};
