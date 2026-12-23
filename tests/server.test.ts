import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import http from 'node:http';
import { test } from 'node:test';
import type { Job, StartJobRequest } from '../shared/types';
import { createApp } from '../server/app';
import { TimeoutError } from '../server/lib/timeout';
import { Dispatcher, type MessageSender } from '../server/queue/dispatcher';
import type { JobStore } from '../server/queue/store';
import { parseStartRequest, ValidationError } from '../server/validation';
import { WhatsAppManager } from '../server/whatsapp/manager';

class FakeSender implements MessageSender {
  ready = true;
  sent: string[] = [];
  inFlight = 0;
  maxInFlight = 0;
  isReady = () => this.ready;
  resolveNumber = async (phone: string) => (phone.endsWith('0000') ? null : `${phone}@c.us`);
  sendText = async (chatId: string) => {
    this.maxInFlight = Math.max(this.maxInFlight, ++this.inFlight);
    await sleep(5);
    this.inFlight -= 1;
    if (chatId.startsWith('5511900001111')) throw new Error('falha de rede');
    if (chatId.startsWith('5511900002222')) throw new TimeoutError('sem confirmação');
    this.sent.push(chatId);
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const memoryStore = (initial: Job | null = null): JobStore => ({ load: () => initial, save: () => {} });

const request = (...phones: (string | null)[]): StartJobRequest => ({
  fileName: 'a.csv',
  headers: ['nome'],
  delimiter: ';',
  template: 'Oi {{nome}}',
  minDelay: 10,
  maxDelay: 20,
  leads: phones.map((phone) => ({ row: { nome: 'A' }, phone, skipReason: phone ? null : 'inválido' })),
});

async function until(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 400; i += 1) {
    if (condition()) return;
    await sleep(5);
  }
  assert.fail('condição não atingida');
}

const statuses = (dispatcher: Dispatcher) => dispatcher.getJob()?.leads.map((lead) => lead.status);

test('fila: sequencial e falhas não abortam o lote', async () => {
  const sender = new FakeSender();
  const dispatcher = new Dispatcher(sender, memoryStore(), { secondMs: 2 });
  dispatcher.start(request('5511911111111', '5511900000000', null, '5511900001111', '5511922222222'));
  assert.throws(() => dispatcher.start(request('5511911111111')), /em andamento/);
  await until(() => dispatcher.getJob()?.status === 'concluido');
  assert.deepEqual(statuses(dispatcher), ['enviado', 'erro', 'ignorado', 'erro', 'enviado']);
  assert.equal(sender.maxInFlight, 1);
});

test('fila: pausa de 45s a cada 5 enviadas, sem contar falhas', async () => {
  const secondMs = 4;
  const dispatcher = new Dispatcher(new FakeSender(), memoryStore(), { secondMs });
  const waits: { activity: string; seconds: number }[] = [];
  dispatcher.on('progress', (progress) => {
    if (progress.nextSendAt === null) return;
    waits.push({ activity: progress.activity, seconds: (progress.nextSendAt - Date.now()) / secondMs });
  });
  const ok = Array.from({ length: 11 }, (_, i) => `55119111111${10 + i}`);
  // A falha na segunda posição não conta para o ciclo.
  dispatcher.start(request(ok[0]!, '5511900000000', ...ok.slice(1)));
  await until(() => dispatcher.getJob()?.status === 'concluido');
  const breaks = waits.flatMap((wait, index) => (wait.activity.startsWith('Pausa do ciclo') ? [index] : []));
  // Esperas antes da 7ª e da 12ª tentativa.
  assert.deepEqual(breaks, [6, 11]);
  for (const [index, wait] of waits.entries()) {
    if (breaks.includes(index)) assert.ok(wait.seconds > 40 && wait.seconds <= 45);
    else assert.ok(wait.seconds <= 20);
  }
});

test('fila: pausar, retomar e cancelar', async () => {
  const sender = new FakeSender();
  const dispatcher = new Dispatcher(sender, memoryStore(), { secondMs: 20 });
  dispatcher.start(request('5511911111111', '5511922222222'));
  dispatcher.pause();
  await sleep(350);
  assert.equal(sender.sent.length, 0);
  dispatcher.resume();
  await until(() => sender.sent.length === 1);
  dispatcher.cancel();
  await sleep(350);
  assert.deepEqual(statuses(dispatcher), ['enviado', 'pendente']);
});

test('fila: pausar e retomar imediatamente não duplica envios', async () => {
  const sender = new FakeSender();
  const dispatcher = new Dispatcher(sender, memoryStore(), { secondMs: 5 });
  dispatcher.start(request('5511911111111', '5511922222222'));
  dispatcher.pause();
  dispatcher.resume();
  await until(() => dispatcher.getJob()?.status === 'concluido');
  assert.equal(sender.sent.length, 2);
  assert.equal(sender.maxInFlight, 1);
});

test('fila: queda do WhatsApp pausa sem marcar erro; timeout também pausa', async () => {
  const sender = new FakeSender();
  const dispatcher = new Dispatcher(sender, memoryStore(), { secondMs: 2 });
  dispatcher.start(request('5511911111111'));
  sender.ready = false;
  await until(() => dispatcher.getJob()?.status === 'pausado');
  assert.deepEqual(statuses(dispatcher), ['pendente']);
  assert.throws(() => dispatcher.resume(), /Conecte/);
  sender.ready = true;
  dispatcher.cancel();
  dispatcher.start(request('5511900002222', '5511922222222'));
  await until(() => dispatcher.getJob()?.status === 'pausado');
  assert.deepEqual(statuses(dispatcher), ['erro', 'pendente']);
});

test('fila: reinício recupera lote pausado sem reenviar o que estava em voo', () => {
  const sender = new FakeSender();
  const first = new Dispatcher(sender, memoryStore(), { secondMs: 1000 });
  const job = structuredClone(first.start(request('5511911111111', '5511922222222')));
  first.cancel();
  job.leads[0]!.status = 'enviando';
  const restored = new Dispatcher(sender, memoryStore(job));
  assert.equal(restored.getJob()?.status, 'pausado');
  assert.deepEqual(statuses(restored), ['erro', 'pendente']);
});

test('validação: intervalo, variáveis e duplicados', () => {
  const base = request('5511911111111', '5511911111111');
  assert.equal(parseStartRequest(base).leads[1]?.skipReason, 'Número duplicado');
  for (const patch of [{ minDelay: 9 }, { maxDelay: 21 }, { minDelay: 15, maxDelay: 12 }, { template: 'Oi {{x}}' }, { template: ' ' }]) {
    assert.throws(() => parseStartRequest({ ...base, ...patch }), ValidationError);
  }
});

test('api: bloqueia origem externa e responde erros sem cair', async () => {
  const dispatcher = new Dispatcher(new FakeSender(), memoryStore());
  const server = createApp(new WhatsAppManager(), dispatcher).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const call = (path: string, headers: Record<string, string>, body = '{}') =>
    new Promise<number>((resolve, reject) => {
      const req = http.request({ port, host: '127.0.0.1', path, method: 'POST', headers }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end(body);
    });
  const json = { 'Content-Type': 'application/json' };
  try {
    assert.equal(await call('/api/job/cancel', { ...json, Origin: 'https://malicioso.com' }), 403);
    assert.equal(await call('/api/job/cancel', { ...json, Host: 'malicioso.com' }), 403);
    assert.equal(await call('/api/job/cancel', { 'Content-Type': 'text/plain' }), 415);
    assert.equal(await call('/api/job/start', json, '{quebrado'), 400);
    assert.equal(await call('/api/job/start', json), 400);
    assert.equal(await call('/api/job/cancel', { ...json, Origin: 'http://localhost:5173' }), 409);
  } finally {
    server.close();
  }
});
