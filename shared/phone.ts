export interface PhoneOptions {
  /** DDI aplicado a números nacionais. Padrão: "55". */
  defaultCountryCode: string;
}

export type PhoneResult =
  | { ok: true; phone: string; addedCountryCode: boolean }
  | { ok: false; reason: string };

const fail = (reason: string): PhoneResult => ({ ok: false, reason });

/** Valida DDD e nono dígito de um número brasileiro sem o DDI. */
function brazilError(national: string): string | null {
  if (national.length !== 10 && national.length !== 11) {
    return 'Número brasileiro deve ter DDD + 8 ou 9 dígitos';
  }
  if (!/^[1-9][1-9]/.test(national)) return 'DDD inválido';
  if (national.length === 11 && national[2] !== '9') {
    return 'Celular com 9 dígitos deve começar com 9';
  }
  return null;
}

export function normalizePhone(raw: string, options: PhoneOptions): PhoneResult {
  const value = raw.trim();
  if (!value) return fail('Telefone vazio');
  if (/\d[.,]?\d*e\+\d+/i.test(value)) {
    return fail('Número em notação científica: formate a coluna como Texto no LibreOffice');
  }
  if (!/^[+\d\s().\-]+$/.test(value)) return fail('Telefone contém caracteres inválidos');

  // "(01)" não é zero de tronco: é um DDD digitado errado.
  if (/^\(0\d\)/.test(value)) return fail('DDD inválido');

  let digits = value.replace(/\D/g, '');
  let international = value.startsWith('+');
  if (!international && digits.startsWith('00')) {
    digits = digits.slice(2);
    international = true;
  }
  // Zero de tronco: 011 98888-7777
  if (!international) digits = digits.replace(/^0/, '');

  const ddi = options.defaultCountryCode.replace(/\D/g, '');
  const isNational = !international && (digits.length === 10 || digits.length === 11);
  if (isNational && !ddi) return fail('Número sem DDI e nenhum DDI padrão definido');
  const full = isNational ? ddi + digits : digits;

  if (full.length < 8 || full.length > 15 || full.startsWith('0')) {
    return fail('Quantidade de dígitos inválida');
  }
  if (!international && !isNational) {
    if (full.length < 12) return fail('Número incompleto: falta DDD ou DDI');
    // Sem "+", só aceita DDI conhecido: evita tratar erro de digitação como outro país.
    if (!full.startsWith('55') && !(ddi && full.startsWith(ddi))) {
      return fail('Dígitos a mais ou DDI desconhecido: para outro país, comece com "+"');
    }
  }
  if (full.startsWith('55')) {
    const error = brazilError(full.slice(2));
    if (error) return fail(error);
  }
  return { ok: true, phone: full, addedCountryCode: isNational };
}
