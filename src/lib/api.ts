export async function post(path: string, body: unknown = {}): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Sem comunicação com o servidor local. O "npm run dev" está rodando?');
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? `Servidor local indisponível (HTTP ${response.status}).`);
  }
}
