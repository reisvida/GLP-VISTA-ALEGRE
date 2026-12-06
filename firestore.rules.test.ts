import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesContent = fs.readFileSync(rulesPath, 'utf8');

test('firestore.rules inicia com rules_version = 2 e bloqueio padrão', () => {
  assert.ok(rulesContent.includes("rules_version = '2';"));
  assert.ok(rulesContent.includes('match /{document=**} {\n      allow read, write: if false;\n    }'));
});

test('firestore.rules exige email_verified == true e nunca confia em custom claims', () => {
  assert.ok(rulesContent.includes('request.auth.token.email_verified == true'));
  assert.equal(rulesContent.includes('request.auth.token.role'), false);
  assert.equal(rulesContent.includes('request.auth.token.admin'), false);
});

test('firestore.rules impede auto-promoção para OWNER/MANAGER no cadastro de usuários', () => {
  assert.ok(rulesContent.includes("incoming().role == 'PENDING' && incoming().active == false"));
});

test('firestore.rules garante imutabilidade de audit_logs, stock_movements e cash_movements', () => {
  assert.match(rulesContent, /match \/audit_logs\/\{logId\}[\s\S]*allow update: if false;\s*allow delete: if false;/);
  assert.match(rulesContent, /match \/stock_movements\/\{movementId\}[\s\S]*allow update: if false;/);
  assert.match(rulesContent, /match \/cash_movements\/\{movementId\}[\s\S]*allow update: if false;/);
});

test('firestore.rules isola entregas para DRIVER via resource.data.driverId == request.auth.uid', () => {
  assert.ok(rulesContent.includes("currentRole() == 'DRIVER' && resource.data.driverId == request.auth.uid"));
});

test('firestore.rules bloqueia emissão fiscal em PRODUCAO sem fiscalValidated == true', () => {
  assert.ok(rulesContent.includes("incoming().environment == 'HOMOLOGACAO'"));
  assert.ok(rulesContent.includes('.data.fiscalValidated == true'));
});

test('firestore.rules exige justificativa no cancelamento de venda e trava vendas canceladas', () => {
  assert.ok(rulesContent.includes("existing().status != 'CANCELADA'"));
  assert.ok(rulesContent.includes('incoming().cancelReason.size() >= 5'));
});

test('firestore.rules usa existsAfter() para criações atômicas pai+filho em transações', () => {
  assert.ok(rulesContent.includes('existsAfter(/databases/$(database)/documents/products/$(incoming().productId))'));
  assert.ok(rulesContent.includes('existsAfter(/databases/$(database)/documents/sales/$(incoming().saleId))'));
  assert.ok(rulesContent.includes('existsAfter(/databases/$(database)/documents/delivery_orders/$(incoming().deliveryId))'));
  assert.ok(rulesContent.includes('existsAfter(/databases/$(database)/documents/fleet_vehicles/$(incoming().vehicleId))'));
});

test('firestore.rules protege frota: fleet_logs imutáveis e apenas OWNER/MANAGER criam veículos', () => {
  assert.match(rulesContent, /match \/fleet_vehicles\/\{vehicleId\}[\s\S]*allow create: if hasAnyRole\(\['OWNER', 'MANAGER'\]\)/);
  assert.match(rulesContent, /match \/fleet_vehicles\/\{vehicleId\}[\s\S]*allow delete: if false;/);
  assert.match(rulesContent, /match \/fleet_logs\/\{logId\}[\s\S]*allow update: if false;\s*allow delete: if false;/);
});

test('firestore.rules aceita categorias AGUA, GARRAFA e VASILHAME em isValidProduct', () => {
  assert.ok(rulesContent.includes("'AGUA'"));
  assert.ok(rulesContent.includes("'GARRAFA'"));
  assert.ok(rulesContent.includes("'VASILHAME'"));
});

test('firestore.rules protege daily_sheets com RBAC, listas limitadas e bloqueio de exclusão', () => {
  assert.match(
    rulesContent,
    /match \/daily_sheets\/\{sheetId\}[\s\S]*allow get: if isValidId\(sheetId\) && hasAnyRole\(\['OWNER', 'MANAGER', 'CASHIER'\]\);/
  );
  assert.ok(rulesContent.includes('data.stockLines.size() <= 10'));
  assert.ok(rulesContent.includes('data.drivers.size() <= 8'));
  assert.match(rulesContent, /match \/daily_sheets\/\{sheetId\}[\s\S]*allow delete: if false;/);
});

test('firestore.rules valida defaultCardFee em branches e cardFeeTotal/netTotal em sales', () => {
  assert.ok(rulesContent.includes("'defaultCardFee'"));
  assert.ok(rulesContent.includes('cardFeeTotal'));
  assert.ok(rulesContent.includes('netTotal'));
});

test('firestore.rules permite editar títulos em financial_entries mantendo imutabilidade de origem', () => {
  assert.match(
    rulesContent,
    /match \/financial_entries\/\{entryId\}[\s\S]*'kind', 'category', 'description', 'counterpartyName', 'amount'/
  );
});
