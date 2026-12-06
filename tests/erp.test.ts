import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CARD_MACHINE_FEE,
  computeSaleCardFee,
  escapeCsvCell,
  formatBRL,
  generateDocId,
  getSaleNetProfit,
  isCardPaymentMethod,
  roundMoney,
  toDate,
  toSaoPauloDateKey,
  validateDocumentDigits,
} from '../src/lib/formatters.ts';
import {
  canAccessSection,
  canAdjustStock,
  canCancelSale,
  canLogFleet,
  canManageFiscal,
  canManageFleet,
  canManageUsers,
  getDefaultSectionForRole,
} from '../src/lib/permissions.ts';
import { buildSpreadsheetXml } from '../src/lib/pdfExport.ts';

test('roundMoney evita erro de ponto flutuante em operações financeiras e pagamento dividido', () => {
  const card = 110.0;
  const cash = 60.0;
  assert.equal(roundMoney(card + cash), 170);
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
  assert.equal(roundMoney(115.335), 115.34);
});

test('formatBRL e escapeCsvCell formatam moeda brasileira e CSV com segurança', () => {
  const formatted = formatBRL(170.5);
  assert.ok(formatted.includes('170,50'));
  assert.equal(escapeCsvCell('Gás "P13"'), '"Gás ""P13"""');
});

test('toDate preserva contexto this de Timestamp do Firestore e aceita objetos seconds', () => {
  class FakeTimestamp {
    private ms: number;
    constructor(ms: number) {
      this.ms = ms;
    }
    toMillis() {
      return this.ms;
    }
    toDate() {
      return new Date(this.toMillis());
    }
  }
  const expectedMs = 1765000000000;
  assert.equal(toDate(new FakeTimestamp(expectedMs))?.getTime(), expectedMs);
  assert.equal(toDate({ seconds: 1765000000 })?.getTime(), expectedMs);
});

test('toSaoPauloDateKey respeita fuso America/Sao_Paulo', () => {
  // 2026-12-06T01:30:00Z é 2026-12-05 22:30 em São Paulo (-03:00)
  const key = toSaoPauloDateKey('2026-12-06T01:30:00.000Z');
  assert.equal(key, '2026-12-05');
});

test('validateDocumentDigits aceita CPF (11) e CNPJ (14)', () => {
  assert.equal(validateDocumentDigits('123.456.789-01'), true);
  assert.equal(validateDocumentDigits('12.345.678/0001-90'), true);
  assert.equal(validateDocumentDigits('12345'), false);
});

test('generateDocId produz identificadores compatíveis com isValidId()', () => {
  const id = generateDocId('vnd');
  assert.match(id, /^[a-zA-Z0-9_-]{1,128}$/);
});

test('RBAC: isolamento de perfis e permissões críticas', () => {
  assert.equal(canManageUsers('OWNER'), true);
  assert.equal(canManageUsers('MANAGER'), false);
  assert.equal(canManageUsers('CASHIER'), false);

  assert.equal(canCancelSale('OWNER'), true);
  assert.equal(canCancelSale('MANAGER'), true);
  assert.equal(canCancelSale('CASHIER'), true);
  assert.equal(canCancelSale('SALESPERSON'), false);
  assert.equal(canCancelSale('DRIVER'), false);

  assert.equal(canAdjustStock('STOCK'), true);
  assert.equal(canAdjustStock('DRIVER'), false);

  assert.equal(canManageFiscal('OWNER'), true);
  assert.equal(canManageFiscal('MANAGER'), true);
  assert.equal(canManageFiscal('SALESPERSON'), false);

  // Frota: gestão apenas OWNER/MANAGER; registros permitidos a DRIVER/CASHIER; STOCK não acessa
  assert.equal(canManageFleet('OWNER'), true);
  assert.equal(canManageFleet('MANAGER'), true);
  assert.equal(canManageFleet('DRIVER'), false);
  assert.equal(canLogFleet('DRIVER'), true);
  assert.equal(canLogFleet('SALESPERSON'), false);
  assert.equal(canAccessSection('DRIVER', 'fleet'), true);
  assert.equal(canAccessSection('STOCK', 'fleet'), false);

  // Entregador acessa apenas entregas e frota
  assert.equal(canAccessSection('DRIVER', 'deliveries'), true);
  assert.equal(canAccessSection('DRIVER', 'financial'), false);
  assert.equal(canAccessSection('DRIVER', 'audit'), false);
  assert.equal(getDefaultSectionForRole('DRIVER'), 'deliveries');

  // Folha Diária: OWNER, MANAGER e CASHIER têm acesso; DRIVER, STOCK e SALESPERSON não
  assert.equal(canAccessSection('OWNER', 'daily_sheet'), true);
  assert.equal(canAccessSection('MANAGER', 'daily_sheet'), true);
  assert.equal(canAccessSection('CASHIER', 'daily_sheet'), true);
  assert.equal(canAccessSection('DRIVER', 'daily_sheet'), false);
  assert.equal(canAccessSection('STOCK', 'daily_sheet'), false);
  assert.equal(canAccessSection('SALESPERSON', 'daily_sheet'), false);

  // Usuário pendente não acessa nenhum módulo
  assert.equal(canAccessSection('PENDING', 'dashboard'), false);
});

test('buildSpreadsheetXml gera planilha Excel multi-abas com escape XML seguro', () => {
  const xml = buildSpreadsheetXml([
    {
      name: 'Vendas & Caixa',
      headers: ['Pedido', 'Total'],
      rows: [['VND-01', 115]],
    },
    {
      name: 'Produtos',
      headers: ['Nome'],
      rows: [['Botijão <P13>']],
    },
  ]);
  assert.ok(xml.includes('<Worksheet ss:Name="Vendas &amp; Caixa">'));
  assert.ok(xml.includes('<Data ss:Type="Number">115</Data>'));
  assert.ok(xml.includes('Botijão &lt;P13&gt;'));
});

test('computeSaleCardFee aplica R$ 5,00 apenas em pagamentos no cartão (Débito/Crédito)', () => {
  assert.equal(DEFAULT_CARD_MACHINE_FEE, 5);
  assert.equal(isCardPaymentMethod('DEBITO'), true);
  assert.equal(isCardPaymentMethod('CREDITO'), true);
  assert.equal(isCardPaymentMethod('PIX'), false);
  assert.equal(isCardPaymentMethod('DINHEIRO'), false);
  assert.equal(isCardPaymentMethod('TRANSFERENCIA'), false);

  // Pagamentos sem cartão não recebem desconto
  assert.equal(computeSaleCardFee([{ method: 'PIX', amount: 115 }]), 0);
  assert.equal(computeSaleCardFee([{ method: 'DINHEIRO', amount: 115 }]), 0);
  assert.equal(computeSaleCardFee([{ method: 'TRANSFERENCIA', amount: 115 }]), 0);

  // Cartão único aplica R$ 5,00 padrão
  assert.equal(computeSaleCardFee([{ method: 'CREDITO', amount: 115 }]), 5);
  assert.equal(computeSaleCardFee([{ method: 'DEBITO', amount: 115 }]), 5);

  // Pagamento dividido Dinheiro + Cartão aplica R$ 5,00 apenas no split do cartão
  assert.equal(
    computeSaleCardFee([
      { method: 'DINHEIRO', amount: 60, cardFee: 5 },
      { method: 'DEBITO', amount: 55 },
    ]),
    5,
  );

  // Split de cartão com valor 0 não gera taxa
  assert.equal(computeSaleCardFee([{ method: 'CREDITO', amount: 0 }]), 0);

  // Lucro líquido desconta custo + taxa do cartão
  assert.equal(getSaleNetProfit({ total: 115, costTotal: 75, cardFeeTotal: 5 }), 35);
  assert.equal(getSaleNetProfit({ total: 115, costTotal: 75, cardFeeTotal: 0 }), 40);
});
