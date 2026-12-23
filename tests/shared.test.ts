import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeCsv, parseCsv, CsvError } from '../shared/csv';
import { buildLeads } from '../shared/leads';
import { normalizePhone } from '../shared/phone';
import { buildReportCsv } from '../shared/report';
import { hasMalformedBraces, renderTemplate, unknownVariables } from '../shared/template';

const options = { defaultCountryCode: '55' };
const phoneOf = (raw: string) => {
  const result = normalizePhone(raw, options);
  return result.ok ? result.phone : null;
};

test('telefone: formatos válidos', () => {
  assert.equal(phoneOf('(11) 98888-7777'), '5511988887777');
  assert.equal(phoneOf('11 3333-4444'), '551133334444');
  assert.equal(phoneOf('011 98888-7777'), '5511988887777');
  assert.equal(phoneOf('+55 11 98888-7777'), '5511988887777');
  assert.equal(phoneOf('5511988887777'), '5511988887777');
  assert.equal(phoneOf('55 98888-7777'), '5555988887777', 'DDD 55 recebe o DDI');
  assert.equal(phoneOf('+1 202 555 0108'), '12025550108');
});

test('telefone: inválidos', () => {
  for (const raw of ['', 'abc', '98888-7777', '5,51199E+12', '(01) 98888-7777', '11 88888-77777', '11 8888-7777 / 11 9999-0000']) {
    assert.equal(phoneOf(raw), null, raw);
  }
});

test('csv: separadores ; e , com BOM, aspas e acentos', () => {
  const semi = parseCsv('﻿Nome;Celular;Empresa\r\n"Ana; Maria";(11) 98888-7777;Pão\r\n\r\n');
  assert.equal(semi.delimiter, ';');
  assert.equal(semi.phoneColumn, 'Celular');
  assert.deepEqual(semi.rows, [{ Nome: 'Ana; Maria', Celular: '(11) 98888-7777', Empresa: 'Pão' }]);
  const comma = parseCsv('nome,WhatsApp\nBia,11988887777\n');
  assert.equal(comma.delimiter, ',');
  assert.equal(comma.phoneColumn, 'WhatsApp');
});

test('csv: erros claros e Windows-1252', () => {
  assert.throws(() => parseCsv(''), CsvError);
  assert.throws(() => parseCsv('nome;telefone\n'), CsvError);
  assert.throws(() => parseCsv('nome;telefone\n"Ana;1\n'), CsvError);
  assert.equal(decodeCsv(new Uint8Array([0x4a, 0x6f, 0xe3, 0x6f]).buffer), 'João');
});

test('leads: marca duplicados e aceita correção manual', () => {
  const rows = [{ t: '11988887777' }, { t: '+55 11 98888-7777' }, { t: 'x' }];
  const leads = buildLeads(rows, 't', options);
  assert.equal(leads[0]?.skipReason, null);
  assert.equal(leads[1]?.skipReason, 'Duplicado da linha 2');
  assert.equal(leads[2]?.phone, null);
  assert.equal(buildLeads(rows, 't', options, { 2: '21977776666' })[2]?.phone, '5521977776666');
});

test('mensagem: variáveis, alternativa e passagem única', () => {
  const row = { Nome: '{{empresa}}', Empresa: '' };
  assert.equal(
    renderTemplate('Oi {{ nome }} da {{empresa|sua empresa}} ({{telefone}})', row, '5511'),
    'Oi {{empresa}} da sua empresa (5511)',
  );
  assert.deepEqual(unknownVariables('{{nome}} {{cidade}}', ['Nome']), ['cidade']);
  assert.equal(hasMalformedBraces('Oi {{nome}'), true);
  assert.equal(hasMalformedBraces('Oi {{nome}}'), false);
});

test('relatório: colunas extras e proteção contra fórmulas', () => {
  const csv = buildReportCsv({
    headers: ['nome', 'telefone'],
    delimiter: ';',
    leads: [{ id: 0, row: { nome: '=HYPERLINK("x")', telefone: '+55 11 98888-7777' }, phone: '5511988887777', skipReason: null, status: 'erro', sentAt: null, error: 'Falhou' }],
  });
  assert.match(csv, /nome;telefone;status_envio;horario_envio;motivo_erro/);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /;\+55 11 98888-7777;Erro;;Falhou/);
});
