# wpSend

Disparo de mensagens via WhatsApp a partir de um CSV do LibreOffice, rodando só no seu computador.

Não há deploy, nuvem nem API paga. A internet continua necessária, porque as mensagens passam pelo WhatsApp Web.

> **Risco de bloqueio:** o `whatsapp-web.js` é uma biblioteca não oficial e automação em massa viola os
> termos do WhatsApp. O número pode ser banido, e o intervalo aleatório **não** elimina esse risco.
> Envie apenas para quem autorizou o contato, ofereça uma forma de sair da lista e respeite a LGPD.

## Como rodar

Requer Node.js 20.12 ou superior.

```bash
npm install
npm run dev
```

Abra <http://localhost:5173>: o QR Code do WhatsApp aparece sozinho, sem precisar clicar em nada. Escaneie e pronto.
Nas próximas vezes a sessão salva reconecta automaticamente.

Para usar um Chrome/Chromium já instalado, copie `.env.example` para `.env` e preencha `CHROME_PATH`.

## Teste de ponta a ponta

1. **Conexão:** espere o QR Code e escaneie em *WhatsApp > Aparelhos conectados*. O status passa a *Conectado / Pronto*.
2. **CSV:** use `exemplos/leads-exemplo.csv`. Os números dele são fictícios: **troque por números seus**
   na própria tabela antes de enviar. As linhas sem telefone válido aparecem como ignoradas.
3. **Mensagem:** por exemplo `Olá {{nome|tudo bem}}! Novidade para {{empresa|sua empresa}}.`
4. **Disparo:** inicie, teste Pausar, Retomar e Cancelar.
5. **Relatório:** baixe o CSV de resultado e abra no LibreOffice.
6. **Sessão:** pare com `Ctrl+C`, rode de novo e confira que conecta sem pedir QR Code.

## CSV

No LibreOffice Calc: *Salvar como > Texto CSV*, UTF-8, separador `;` ou `,`.
Formate a coluna de telefone como **Texto** para evitar notação científica.

- Coluna de telefone detectada por nomes como `telefone`, `celular`, `whatsapp`; pode ser trocada na tela.
- Números com 10 ou 11 dígitos recebem o DDI padrão (`55`). Para outros países, escreva com `+`.
- Telefones inválidos ou repetidos são ignorados. Limite: 5.000 linhas / 5 MB.

## Comportamento da fila

- Um envio por vez, com espera sorteada entre o mínimo e o máximo (10 a 20 s) antes de cada um.
- A cada 5 mensagens enviadas, a espera seguinte é de 45 s (no lugar da sorteada) e o ciclo recomeça.
  Falhas e linhas ignoradas não contam. Valores em `shared/limits.ts`.
- Número sem WhatsApp ou falha de envio é registrado e a fila continua.
- A fila **pausa** se o WhatsApp cair ou se um envio ficar sem confirmação.
- Não há reenvio automático, para evitar mensagem duplicada.
- Se o servidor reiniciar, o último disparo volta pausado. Só o último disparo é guardado:
  baixe o relatório antes de iniciar outro.

## Dados locais (todos no `.gitignore`)

| Pasta | Conteúdo |
| --- | --- |
| `.wwebjs_auth/` | Sessão do WhatsApp. Trate como senha. |
| `data/` | Último disparo, com os dados dos leads |
| `logs/` | Logs diários (sem o texto das mensagens) |

A API e a interface escutam apenas em `127.0.0.1` e a API recusa chamadas vindas de outros sites.

## Estrutura

```
shared/            lógica pura usada pela interface e pelo servidor
  csv.ts phone.ts leads.ts template.ts report.ts types.ts limits.ts
server/
  whatsapp/        cliente único do whatsapp-web.js
  queue/           fila de disparo e persistência
  routes/          API e eventos em tempo real (SSE)
  lib/             log, timeout, proteção da API
src/               interface React (components/, hooks/, lib/)
scripts/           prepara o Chrome antes de iniciar
tests/             testes automatizados
```

`npm test` roda os testes (sem enviar mensagens) e `npm run typecheck` confere os tipos.

## Problemas comuns

- **Navegador não abre / "Could not find Chrome":** o sistema usa o Chrome/Chromium/Edge instalado ou baixa um sozinho na primeira vez (precisa de internet e, no Linux, do `unzip`). Se nada funcionar, instale o Google Chrome ou defina `CHROME_PATH` no `.env`.
- **WhatsApp não carrega ("auth timeout"):** a sessão salva pode estar corrompida. Com internet funcionando, o sistema apaga a sessão sozinho uma vez e mostra um novo QR Code.
- **"The browser is already running":** feche outra execução do wpSend ou o Chrome que ficou aberto.
- **"Porta ... em uso":** o sistema já está rodando em outro terminal (portas 3001 e 5173).
- **QR Code não aparece:** use `HEADLESS=false` no `.env` para ver o navegador.

O `npm audit` aponta alertas em dependências do Puppeteer trazidas pelo `whatsapp-web.js`.
Não rode `npm audit fix --force`: ele rebaixa a biblioteca.
