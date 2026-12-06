import {
  collection,
  deleteField,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  computeSaleCardFee,
  DEFAULT_CARD_MACHINE_FEE,
  generateDocId,
  isCardPaymentMethod,
  roundMoney,
} from '../lib/formatters';
import {
  BranchConfig,
  CashRegister,
  ContainerState,
  Customer,
  DailySheet,
  DailySheetDriverSlot,
  DailySheetStockLine,
  DeliveryOrder,
  DeliveryStatus,
  FinancialCategory,
  FinancialEntry,
  FiscalEnvironment,
  FiscalModel,
  FleetLogType,
  FleetVehicle,
  MarketingChannel,
  MovementType,
  PaymentMethod,
  Product,
  ProductCategory,
  PurchaseItem,
  Sale,
  SaleChannel,
  SaleItem,
  SalePaymentSplit,
  UserProfile,
  VehicleStatus,
  VehicleType,
} from '../types/erp';

export const DEFAULT_BRANCH_ID = 'vista-alegre-gas';

export interface ActorContext {
  uid: string;
  name: string;
  role: string;
}

function cleanOptional<T extends Record<string, unknown>>(obj: T): T {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined && value !== '') {
      result[key] = value;
    }
  }
  return result as T;
}

export async function initializeBranchIfMissing(actor: ActorContext): Promise<void> {
  const branchRef = doc(db, 'branches', DEFAULT_BRANCH_ID);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(branchRef);
      if (!snap.exists()) {
        tx.set(branchRef, {
          id: DEFAULT_BRANCH_ID,
          companyName: 'Vista Alegre Gás Ltda',
          branchName: 'Vista Alegre Gás (GO)',
          cnae: '4784-9/00',
          city: 'Goiânia',
          uf: 'GO',
          taxRegime: 'NAO_DEFINIDO',
          fiscalEnvironment: 'HOMOLOGACAO',
          fiscalValidated: false,
          defaultNcm: '2711.19.10',
          defaultCfop: '5656',
          defaultCest: '06.011.00',
          defaultCsosn: '500',
          defaultCardFee: DEFAULT_CARD_MACHINE_FEE,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const logId = generateDocId('audit');
        tx.set(doc(db, 'audit_logs', logId), {
          id: logId,
          branchId: DEFAULT_BRANCH_ID,
          userId: actor.uid,
          userName: actor.name,
          userRole: actor.role,
          operation: 'INIT_BRANCH',
          tableName: 'branches',
          recordId: DEFAULT_BRANCH_ID,
          afterSummary: 'Unidade inicial Vista Alegre Gás provisionada.',
          reason: 'Configuração inicial da unidade',
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `branches/${DEFAULT_BRANCH_ID}`);
  }
}

export async function updateBranchConfig(
  actor: ActorContext,
  data: Partial<BranchConfig>,
  reason: string,
): Promise<void> {
  const branchRef = doc(db, 'branches', DEFAULT_BRANCH_ID);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(branchRef);
      if (!snap.exists()) {
        throw new Error('Configuração da unidade não encontrada.');
      }
      const payload = cleanOptional({
        companyName: data.companyName ?? snap.data().companyName,
        branchName: data.branchName ?? snap.data().branchName,
        cnpj: data.cnpj,
        stateRegistration: data.stateRegistration,
        taxRegime: data.taxRegime ?? snap.data().taxRegime,
        cnae: data.cnae,
        address: data.address,
        city: data.city,
        uf: data.uf,
        phone: data.phone,
        fiscalEnvironment: data.fiscalEnvironment ?? snap.data().fiscalEnvironment,
        fiscalValidated: data.fiscalValidated ?? snap.data().fiscalValidated,
        fiscalProvider: data.fiscalProvider,
        defaultNcm: data.defaultNcm ?? snap.data().defaultNcm,
        defaultCfop: data.defaultCfop ?? snap.data().defaultCfop,
        defaultCest: data.defaultCest ?? snap.data().defaultCest,
        defaultCsosn: data.defaultCsosn ?? snap.data().defaultCsosn,
        defaultCardFee:
          data.defaultCardFee !== undefined
            ? roundMoney(Math.max(0, data.defaultCardFee))
            : snap.data().defaultCardFee,
        updatedAt: serverTimestamp(),
      });
      tx.update(branchRef, payload);

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'UPDATE_BRANCH',
        tableName: 'branches',
        recordId: DEFAULT_BRANCH_ID,
        afterSummary: `Ambiente: ${String(payload.fiscalEnvironment)} · Validado: ${String(payload.fiscalValidated)}`,
        reason,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `branches/${DEFAULT_BRANCH_ID}`);
  }
}

export async function updateStaffMember(
  actor: ActorContext,
  targetUid: string,
  updates: { role: UserProfile['role']; active: boolean; name?: string; phone?: string },
  reason: string,
): Promise<void> {
  const userRef = doc(db, 'users', targetUid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) throw new Error('Usuário não encontrado.');
      const prev = snap.data();
      tx.update(
        userRef,
        cleanOptional({
          role: updates.role,
          active: updates.active,
          name: updates.name ?? prev.name,
          phone: updates.phone ?? prev.phone,
          updatedAt: serverTimestamp(),
        }),
      );
      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'UPDATE_STAFF_ROLE',
        tableName: 'users',
        recordId: targetUid,
        beforeSummary: `role=${prev.role}, active=${String(prev.active)}`,
        afterSummary: `role=${updates.role}, active=${String(updates.active)}`,
        reason,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export interface CreateProductInput {
  name: string;
  sku: string;
  barcode?: string;
  category: ProductCategory;
  costPrice: number;
  salePrice: number;
  minStock: number;
  unit: string;
  isCylinderControlled: boolean;
  fullQty: number;
  emptyQty: number;
  damagedQty: number;
  maintenanceQty: number;
  withCustomersQty: number;
  withSuppliersQty: number;
  depotOwnedQty: number;
  thirdPartyQty: number;
  isDemo?: boolean;
}

export async function createProductTx(actor: ActorContext, input: CreateProductInput): Promise<string> {
  const productId = generateDocId('prod');
  const productRef = doc(db, 'products', productId);
  try {
    await runTransaction(db, async (tx) => {
      const data = cleanOptional({
        id: productId,
        branchId: DEFAULT_BRANCH_ID,
        name: input.name.trim(),
        sku: input.sku.trim().toUpperCase(),
        barcode: input.barcode?.trim(),
        category: input.category,
        costPrice: roundMoney(input.costPrice),
        salePrice: roundMoney(input.salePrice),
        minStock: Math.max(0, Math.floor(input.minStock)),
        unit: input.unit.trim() || 'UN',
        status: 'ATIVO',
        isCylinderControlled: input.isCylinderControlled,
        fullQty: Math.max(0, Math.floor(input.fullQty)),
        emptyQty: Math.max(0, Math.floor(input.emptyQty)),
        damagedQty: Math.max(0, Math.floor(input.damagedQty)),
        maintenanceQty: Math.max(0, Math.floor(input.maintenanceQty)),
        withCustomersQty: Math.max(0, Math.floor(input.withCustomersQty)),
        withSuppliersQty: Math.max(0, Math.floor(input.withSuppliersQty)),
        depotOwnedQty: Math.max(0, Math.floor(input.depotOwnedQty)),
        thirdPartyQty: Math.max(0, Math.floor(input.thirdPartyQty)),
        isDemo: Boolean(input.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(productRef, data);

      if (data.fullQty > 0) {
        const movId = generateDocId('mov');
        tx.set(doc(db, 'stock_movements', movId), {
          id: movId,
          branchId: DEFAULT_BRANCH_ID,
          productId,
          productName: data.name,
          movementType: 'ENTRADA',
          containerState: data.isCylinderControlled ? 'CHEIO' : 'UNITARIO',
          quantity: data.fullQty,
          origin: 'Saldo Inicial',
          destination: 'Depósito Vista Alegre Gás',
          reason: 'Cadastro inicial de produto',
          userId: actor.uid,
          userName: actor.name,
          isDemo: Boolean(input.isDemo),
          createdAt: serverTimestamp(),
        });
      }

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'CREATE_PRODUCT',
        tableName: 'products',
        recordId: productId,
        afterSummary: `${data.name} (${data.sku}) · Preço ${data.salePrice}`,
        reason: 'Cadastro de produto no estoque',
        createdAt: serverTimestamp(),
      });
    });
    return productId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `products/${productId}`);
  }
}

export async function updateProductDetailsTx(
  actor: ActorContext,
  productId: string,
  updates: Partial<CreateProductInput> & { status?: 'ATIVO' | 'INATIVO' },
  reason: string,
): Promise<void> {
  const cleanReason = reason.trim() || 'Atualização cadastral e de saldo';
  if (cleanReason.length < 3) {
    throw new Error('Informe um motivo com pelo menos 3 caracteres.');
  }
  if (updates.name !== undefined && updates.name.trim().length < 2) {
    throw new Error('O nome do produto deve ter pelo menos 2 caracteres.');
  }
  if (updates.sku !== undefined && updates.sku.trim().length < 1) {
    throw new Error('Informe o SKU do produto.');
  }
  if (updates.costPrice !== undefined && (!Number.isFinite(updates.costPrice) || updates.costPrice < 0)) {
    throw new Error('O preço de custo não pode ser negativo.');
  }
  if (updates.salePrice !== undefined && (!Number.isFinite(updates.salePrice) || updates.salePrice < 0)) {
    throw new Error('O preço de venda não pode ser negativo.');
  }

  const productRef = doc(db, 'products', productId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(productRef);
      if (!snap.exists()) throw new Error('Produto não encontrado.');
      const prev = snap.data() as Product;

      const nextCylinderControlled = updates.isCylinderControlled ?? prev.isCylinderControlled;
      const nextFullQty = updates.fullQty !== undefined ? Math.max(0, Math.floor(updates.fullQty)) : prev.fullQty;
      const nextEmptyQty = updates.emptyQty !== undefined ? Math.max(0, Math.floor(updates.emptyQty)) : prev.emptyQty;
      const nextDamagedQty = updates.damagedQty !== undefined ? Math.max(0, Math.floor(updates.damagedQty)) : prev.damagedQty;
      const nextMaintenanceQty = updates.maintenanceQty !== undefined ? Math.max(0, Math.floor(updates.maintenanceQty)) : prev.maintenanceQty;
      const nextWithCustomersQty = updates.withCustomersQty !== undefined ? Math.max(0, Math.floor(updates.withCustomersQty)) : prev.withCustomersQty;
      const nextWithSuppliersQty = updates.withSuppliersQty !== undefined ? Math.max(0, Math.floor(updates.withSuppliersQty)) : prev.withSuppliersQty;
      const nextDepotOwnedQty = updates.depotOwnedQty !== undefined ? Math.max(0, Math.floor(updates.depotOwnedQty)) : prev.depotOwnedQty;
      const nextThirdPartyQty = updates.thirdPartyQty !== undefined ? Math.max(0, Math.floor(updates.thirdPartyQty)) : prev.thirdPartyQty;
      const nextName = updates.name?.trim() ?? prev.name;

      tx.update(
        productRef,
        cleanOptional({
          name: nextName,
          sku: updates.sku?.trim().toUpperCase() ?? prev.sku,
          barcode: updates.barcode !== undefined ? updates.barcode.trim() : prev.barcode,
          category: updates.category ?? prev.category,
          costPrice: updates.costPrice !== undefined ? roundMoney(updates.costPrice) : prev.costPrice,
          salePrice: updates.salePrice !== undefined ? roundMoney(updates.salePrice) : prev.salePrice,
          minStock: updates.minStock !== undefined ? Math.max(0, Math.floor(updates.minStock)) : prev.minStock,
          unit: updates.unit?.trim() || prev.unit,
          status: updates.status ?? prev.status,
          isCylinderControlled: nextCylinderControlled,
          fullQty: nextFullQty,
          emptyQty: nextEmptyQty,
          damagedQty: nextDamagedQty,
          maintenanceQty: nextMaintenanceQty,
          withCustomersQty: nextWithCustomersQty,
          withSuppliersQty: nextWithSuppliersQty,
          depotOwnedQty: nextDepotOwnedQty,
          thirdPartyQty: nextThirdPartyQty,
          updatedAt: serverTimestamp(),
        }),
      );

      const trackedBalances: { state: ContainerState; prevVal: number; nextVal: number }[] = [
        { state: nextCylinderControlled ? 'CHEIO' : 'UNITARIO', prevVal: prev.fullQty, nextVal: nextFullQty },
        { state: 'VAZIO', prevVal: prev.emptyQty, nextVal: nextEmptyQty },
        { state: 'DANIFICADO', prevVal: prev.damagedQty, nextVal: nextDamagedQty },
        { state: 'MANUTENCAO', prevVal: prev.maintenanceQty, nextVal: nextMaintenanceQty },
        { state: 'COM_CLIENTE', prevVal: prev.withCustomersQty, nextVal: nextWithCustomersQty },
        { state: 'COM_FORNECEDOR', prevVal: prev.withSuppliersQty, nextVal: nextWithSuppliersQty },
      ];

      for (const item of trackedBalances) {
        const diff = item.nextVal - item.prevVal;
        if (diff !== 0) {
          const movId = generateDocId('mov');
          tx.set(doc(db, 'stock_movements', movId), {
            id: movId,
            branchId: DEFAULT_BRANCH_ID,
            productId,
            productName: nextName.slice(0, 120),
            movementType: 'AJUSTE',
            containerState: item.state,
            quantity: Math.abs(diff),
            origin: diff > 0 ? 'Edição Direta de Estoque' : 'Depósito Vista Alegre Gás',
            destination: diff > 0 ? 'Depósito Vista Alegre Gás' : 'Edição Direta de Estoque',
            reason: `${cleanReason} (Saldo ${item.prevVal} -> ${item.nextVal})`.slice(0, 240),
            userId: actor.uid,
            userName: actor.name,
            isDemo: prev.isDemo,
            createdAt: serverTimestamp(),
          });
        }
      }

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'UPDATE_PRODUCT',
        tableName: 'products',
        recordId: productId,
        beforeSummary: `Preço: ${prev.salePrice} · Custo: ${prev.costPrice} · Cheios: ${prev.fullQty} · Vazios: ${prev.emptyQty}`,
        afterSummary: `Preço: ${updates.salePrice ?? prev.salePrice} · Custo: ${updates.costPrice ?? prev.costPrice} · Cheios: ${nextFullQty} · Vazios: ${nextEmptyQty}`,
        reason: cleanReason.slice(0, 240),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
  }
}

export interface DirectStockEditInput {
  productId: string;
  fullQty: number;
  emptyQty: number;
  damagedQty: number;
  maintenanceQty: number;
  withCustomersQty: number;
  withSuppliersQty: number;
  depotOwnedQty: number;
  thirdPartyQty: number;
  minStock: number;
  costPrice: number;
  salePrice: number;
  reason: string;
}

export async function adjustProductBalancesTx(
  actor: ActorContext,
  input: DirectStockEditInput,
): Promise<void> {
  return updateProductDetailsTx(
    actor,
    input.productId,
    {
      fullQty: input.fullQty,
      emptyQty: input.emptyQty,
      damagedQty: input.damagedQty,
      maintenanceQty: input.maintenanceQty,
      withCustomersQty: input.withCustomersQty,
      withSuppliersQty: input.withSuppliersQty,
      depotOwnedQty: input.depotOwnedQty,
      thirdPartyQty: input.thirdPartyQty,
      minStock: input.minStock,
      costPrice: input.costPrice,
      salePrice: input.salePrice,
    },
    input.reason.trim() || 'Ajuste direto de estoque',
  );
}

export interface StockAdjustmentInput {
  productId: string;
  movementType: MovementType;
  containerState: ContainerState;
  direction: 'ADD' | 'SUBTRACT' | 'SET';
  quantity: number;
  origin: string;
  destination: string;
  reason: string;
}

export async function recordStockMovementTx(
  actor: ActorContext,
  input: StockAdjustmentInput,
): Promise<void> {
  if (input.direction !== 'SET' && input.quantity <= 0) {
    throw new Error('A quantidade da movimentação deve ser maior que zero.');
  }
  if (input.direction === 'SET' && (!Number.isFinite(input.quantity) || input.quantity < 0)) {
    throw new Error('A contagem de inventário não pode ser negativa.');
  }
  if (input.reason.trim().length < 3) {
    throw new Error('Informe uma justificativa válida para a movimentação.');
  }
  const productRef = doc(db, 'products', input.productId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(productRef);
      if (!snap.exists()) throw new Error('Produto não encontrado.');
      const product = snap.data() as Product;

      const fieldMap: Record<ContainerState, keyof Product> = {
        CHEIO: 'fullQty',
        VAZIO: 'emptyQty',
        DANIFICADO: 'damagedQty',
        MANUTENCAO: 'maintenanceQty',
        COM_CLIENTE: 'withCustomersQty',
        COM_FORNECEDOR: 'withSuppliersQty',
        UNITARIO: 'fullQty',
      };
      const targetField = fieldMap[input.containerState];
      const currentVal = Number(product[targetField] ?? 0);
      let nextVal = currentVal;
      let movementQty = Math.floor(input.quantity);

      if (input.direction === 'ADD') {
        nextVal = currentVal + movementQty;
      } else if (input.direction === 'SUBTRACT') {
        if (currentVal < movementQty) {
          throw new Error(
            `Saldo insuficiente em ${input.containerState} para ${product.name} (disponível: ${currentVal}).`,
          );
        }
        nextVal = currentVal - movementQty;
      } else {
        // Inventário físico: input.quantity representa a contagem apurada
        const counted = Math.floor(input.quantity);
        if (counted < 0) throw new Error('Contagem de inventário não pode ser negativa.');
        movementQty = Math.max(1, Math.abs(counted - currentVal));
        nextVal = counted;
      }

      tx.update(productRef, {
        [targetField]: nextVal,
        updatedAt: serverTimestamp(),
      });

      const movId = generateDocId('mov');
      tx.set(doc(db, 'stock_movements', movId), {
        id: movId,
        branchId: DEFAULT_BRANCH_ID,
        productId: product.id,
        productName: product.name,
        movementType: input.movementType,
        containerState: input.containerState,
        quantity: movementQty,
        origin: input.origin.trim(),
        destination: input.destination.trim(),
        reason: `${input.reason.trim()} (Saldo ${currentVal} -> ${nextVal})`,
        userId: actor.uid,
        userName: actor.name,
        isDemo: product.isDemo,
        createdAt: serverTimestamp(),
      });

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: `STOCK_${input.movementType}`,
        tableName: 'products',
        recordId: product.id,
        beforeSummary: `${String(targetField)}=${currentVal}`,
        afterSummary: `${String(targetField)}=${nextVal}`,
        reason: input.reason.trim(),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `stock_movements`);
  }
}

export interface CylinderTransferInput {
  productId: string;
  fromState: ContainerState;
  toState: ContainerState;
  quantity: number;
  reason: string;
}

export async function transferCylinderStateTx(
  actor: ActorContext,
  input: CylinderTransferInput,
): Promise<void> {
  const qty = Math.floor(input.quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Informe uma quantidade maior que zero para transferir.');
  }
  if (input.fromState === input.toState) {
    throw new Error('Escolha estados de origem e destino diferentes.');
  }
  if (input.reason.trim().length < 3) {
    throw new Error('Informe uma justificativa válida para a transferência.');
  }

  const productRef = doc(db, 'products', input.productId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(productRef);
      if (!snap.exists()) throw new Error('Produto não encontrado.');
      const product = snap.data() as Product;

      const fieldMap: Record<ContainerState, keyof Product> = {
        CHEIO: 'fullQty',
        VAZIO: 'emptyQty',
        DANIFICADO: 'damagedQty',
        MANUTENCAO: 'maintenanceQty',
        COM_CLIENTE: 'withCustomersQty',
        COM_FORNECEDOR: 'withSuppliersQty',
        UNITARIO: 'fullQty',
      };
      const fromField = fieldMap[input.fromState];
      const toField = fieldMap[input.toState];
      if (fromField === toField) {
        throw new Error('Os estados escolhidos correspondem ao mesmo saldo.');
      }

      const currentFrom = Number(product[fromField] ?? 0);
      const currentTo = Number(product[toField] ?? 0);
      if (currentFrom < qty) {
        throw new Error(
          `Saldo insuficiente em ${input.fromState} para ${product.name} (disponível: ${currentFrom}).`,
        );
      }

      const nextFrom = currentFrom - qty;
      const nextTo = currentTo + qty;

      tx.update(productRef, {
        [fromField]: nextFrom,
        [toField]: nextTo,
        updatedAt: serverTimestamp(),
      });

      const outMovId = generateDocId('mov');
      tx.set(doc(db, 'stock_movements', outMovId), {
        id: outMovId,
        branchId: DEFAULT_BRANCH_ID,
        productId: product.id,
        productName: product.name,
        movementType: 'TROCA_VASILHAME',
        containerState: input.fromState,
        quantity: qty,
        origin: input.fromState,
        destination: input.toState,
        reason: `Saída p/ transferência: ${input.reason.trim()} (Saldo ${currentFrom} -> ${nextFrom})`,
        userId: actor.uid,
        userName: actor.name,
        isDemo: product.isDemo,
        createdAt: serverTimestamp(),
      });

      const inMovId = generateDocId('mov');
      tx.set(doc(db, 'stock_movements', inMovId), {
        id: inMovId,
        branchId: DEFAULT_BRANCH_ID,
        productId: product.id,
        productName: product.name,
        movementType: 'TROCA_VASILHAME',
        containerState: input.toState,
        quantity: qty,
        origin: input.fromState,
        destination: input.toState,
        reason: `Entrada p/ transferência: ${input.reason.trim()} (Saldo ${currentTo} -> ${nextTo})`,
        userId: actor.uid,
        userName: actor.name,
        referenceId: outMovId,
        isDemo: product.isDemo,
        createdAt: serverTimestamp(),
      });

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'STOCK_TRANSFER_STATE',
        tableName: 'products',
        recordId: product.id,
        beforeSummary: `${String(fromField)}=${currentFrom}, ${String(toField)}=${currentTo}`,
        afterSummary: `${String(fromField)}=${nextFrom}, ${String(toField)}=${nextTo}`,
        reason: input.reason.trim(),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.WRITE, 'stock_movements');
  }
}

export async function openCashRegisterTx(actor: ActorContext, openingBalance: number, notes?: string): Promise<string> {
  const registerId = generateDocId('cx');
  try {
    const existingOpen = await getDocs(
      query(
        collection(db, 'cash_registers'),
        where('branchId', '==', DEFAULT_BRANCH_ID),
        where('status', '==', 'ABERTO'),
      ),
    );
    if (!existingOpen.empty) {
      throw new Error('Já existe um caixa aberto nesta unidade. Feche o caixa atual antes de abrir outro.');
    }

    await runTransaction(db, async (tx) => {
      const bal = roundMoney(Math.max(0, openingBalance));
      tx.set(
        doc(db, 'cash_registers', registerId),
        cleanOptional({
          id: registerId,
          branchId: DEFAULT_BRANCH_ID,
          operatorId: actor.uid,
          operatorName: actor.name,
          status: 'ABERTO',
          openingBalance: bal,
          expectedBalance: bal,
          totalIn: 0,
          totalOut: 0,
          notes: notes?.trim(),
          openedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'OPEN_CASH_REGISTER',
        tableName: 'cash_registers',
        recordId: registerId,
        afterSummary: `Saldo inicial: ${bal}`,
        reason: 'Abertura de caixa operacional',
        createdAt: serverTimestamp(),
      });
    });
    return registerId;
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.CREATE, `cash_registers/${registerId}`);
  }
}

export async function recordCashAdjustmentTx(
  actor: ActorContext,
  registerId: string,
  type: 'SANGRIA' | 'REFORCO',
  amount: number,
  description: string,
): Promise<void> {
  if (amount <= 0) throw new Error('O valor deve ser maior que zero.');
  if (description.trim().length < 3) throw new Error('Informe o motivo do lançamento.');
  const regRef = doc(db, 'cash_registers', registerId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(regRef);
      if (!snap.exists()) throw new Error('Caixa não encontrado.');
      const reg = snap.data() as CashRegister;
      if (reg.status !== 'ABERTO') throw new Error('Caixa fechado não pode receber movimentações.');

      const val = roundMoney(amount);
      const nextExpected =
        type === 'REFORCO' ? roundMoney(reg.expectedBalance + val) : roundMoney(reg.expectedBalance - val);
      if (nextExpected < 0) {
        throw new Error('Saldo em dinheiro insuficiente no caixa para esta sangria.');
      }

      tx.update(regRef, {
        expectedBalance: nextExpected,
        totalIn: type === 'REFORCO' ? roundMoney(reg.totalIn + val) : reg.totalIn,
        totalOut: type === 'SANGRIA' ? roundMoney(reg.totalOut + val) : reg.totalOut,
        updatedAt: serverTimestamp(),
      });

      const movId = generateDocId('cxm');
      tx.set(doc(db, 'cash_movements', movId), {
        id: movId,
        branchId: DEFAULT_BRANCH_ID,
        registerId,
        type,
        paymentMethod: 'DINHEIRO',
        amount: val,
        description: description.trim(),
        userId: actor.uid,
        userName: actor.name,
        createdAt: serverTimestamp(),
      });

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: `CASH_${type}`,
        tableName: 'cash_registers',
        recordId: registerId,
        afterSummary: `${type}: R$ ${val.toFixed(2)} (${description.trim()})`,
        reason: description.trim(),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `cash_registers/${registerId}`);
  }
}

export async function closeCashRegisterTx(
  actor: ActorContext,
  registerId: string,
  closingBalanceDeclared: number,
  notes?: string,
): Promise<void> {
  const regRef = doc(db, 'cash_registers', registerId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(regRef);
      if (!snap.exists()) throw new Error('Caixa não encontrado.');
      const reg = snap.data() as CashRegister;
      if (reg.status !== 'ABERTO') throw new Error('Este caixa já está fechado.');

      const declared = roundMoney(Math.max(0, closingBalanceDeclared));
      const difference = roundMoney(declared - reg.expectedBalance);

      tx.update(
        regRef,
        cleanOptional({
          status: 'FECHADO',
          closingBalanceDeclared: declared,
          difference,
          notes: notes?.trim() ?? reg.notes,
          closedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        }),
      );

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'CLOSE_CASH_REGISTER',
        tableName: 'cash_registers',
        recordId: registerId,
        afterSummary: `Esperado: ${reg.expectedBalance} · Conferido: ${declared} · Diferença: ${difference}`,
        reason: notes?.trim() || 'Fechamento de caixa com conferência',
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `cash_registers/${registerId}`);
  }
}

export interface ConfirmSaleInput {
  channel: SaleChannel;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  customerNeighborhood?: string;
  customerCity?: string;
  customerSegment: 'RESIDENCIAL' | 'COMERCIAL';
  registerId?: string;
  items: SaleItem[];
  discount: number;
  deliveryFee: number;
  payments: SalePaymentSplit[];
  defaultCardFee?: number;
  notes?: string;
  isDemo?: boolean;
}

export async function confirmSaleTx(actor: ActorContext, input: ConfirmSaleInput): Promise<Sale> {
  if (input.items.length === 0) {
    throw new Error('Adicione pelo menos um item válido antes de confirmar a venda.');
  }

  const saleId = generateDocId('vnd');
  const saleNumber = `VG-${Date.now().toString().slice(-6)}`;
  const subtotal = roundMoney(input.items.reduce((acc, item) => acc + roundMoney(item.unitPrice * item.quantity), 0));
  const discount = roundMoney(Math.max(0, Math.min(input.discount, subtotal)));
  const deliveryFee = roundMoney(Math.max(0, input.deliveryFee));
  const total = roundMoney(subtotal - discount + deliveryFee);
  const costTotal = roundMoney(input.items.reduce((acc, item) => acc + roundMoney(item.unitCost * item.quantity), 0));

  const fallbackCardFee = roundMoney(Math.max(0, input.defaultCardFee ?? DEFAULT_CARD_MACHINE_FEE));
  const normalizedPayments: SalePaymentSplit[] = input.payments
    .filter((p) => (Number(p.amount) || 0) > 0)
    .map((p) => {
      const amount = roundMoney(Number(p.amount) || 0);
      if (isCardPaymentMethod(p.method)) {
        const fee =
          p.cardFee !== undefined ? roundMoney(Math.max(0, Number(p.cardFee) || 0)) : fallbackCardFee;
        return { method: p.method, amount, cardFee: fee };
      }
      return { method: p.method, amount };
    });

  const paidAmount = roundMoney(normalizedPayments.reduce((acc, p) => acc + p.amount, 0));
  const cardFeeTotal = computeSaleCardFee(normalizedPayments, fallbackCardFee);
  const netTotal = roundMoney(Math.max(0, total - cardFeeTotal));

  if (paidAmount > roundMoney(total + 0.01)) {
    throw new Error('A soma dos pagamentos não pode ultrapassar o valor total da venda.');
  }
  if (paidAmount > 0 && !input.registerId) {
    throw new Error('É necessário abrir um caixa antes de registrar recebimentos.');
  }

  const paymentStatus: Sale['paymentStatus'] =
    paidAmount >= roundMoney(total - 0.01) ? 'PAGO' : paidAmount > 0 ? 'PARCIAL' : 'PENDENTE';

  let createdSale: Sale | null = null;

  try {
    await runTransaction(db, async (tx) => {
      // 1. TODAS AS LEITURAS ANTES DE QUALQUER ESCRITA
      const uniqueProductIds = Array.from(new Set(input.items.map((i) => i.productId)));
      const productSnaps = await Promise.all(
        uniqueProductIds.map((pid) => tx.get(doc(db, 'products', pid))),
      );
      const productMap = new Map<string, Product>();
      for (const snap of productSnaps) {
        if (!snap.exists()) throw new Error('Um dos produtos selecionados não existe mais.');
        productMap.set(snap.id, snap.data() as Product);
      }

      let customerData: Customer | null = null;
      const customerRef = input.customerId ? doc(db, 'customers', input.customerId) : null;
      if (customerRef) {
        const cSnap = await tx.get(customerRef);
        if (cSnap.exists()) customerData = cSnap.data() as Customer;
      }

      let registerData: CashRegister | null = null;
      const registerRef = input.registerId ? doc(db, 'cash_registers', input.registerId) : null;
      if (registerRef) {
        const rSnap = await tx.get(registerRef);
        if (!rSnap.exists()) throw new Error('Caixa informado não encontrado.');
        registerData = rSnap.data() as CashRegister;
        if (registerData.status !== 'ABERTO' && paidAmount > 0) {
          throw new Error('O caixa selecionado está fechado e não pode receber pagamentos.');
        }
      }

      // 2. VALIDAÇÕES E CÁLCULOS DE ESTOQUE POR PRODUTO
      const productAdjustments = new Map<string, { fullDelta: number; emptyDelta: number; custDelta: number }>();
      for (const item of input.items) {
        if (item.quantity <= 0) throw new Error(`Quantidade inválida para ${item.productName}.`);
        const prev = productAdjustments.get(item.productId) ?? { fullDelta: 0, emptyDelta: 0, custDelta: 0 };
        prev.fullDelta += item.quantity;
        if (item.isCylinderControlled) {
          if (item.exchangeEmptyCylinder) {
            prev.emptyDelta += item.quantity;
          } else {
            prev.custDelta += item.quantity;
          }
        }
        productAdjustments.set(item.productId, prev);
      }

      for (const [pid, adj] of productAdjustments.entries()) {
        const prod = productMap.get(pid)!;
        if (prod.fullQty < adj.fullDelta) {
          throw new Error(
            `Estoque insuficiente para ${prod.name}: disponível ${prod.fullQty}, solicitado ${adj.fullDelta}.`,
          );
        }
      }

      // 3. ESCRITAS ATÔMICAS
      for (const [pid, adj] of productAdjustments.entries()) {
        const prod = productMap.get(pid)!;
        tx.update(doc(db, 'products', pid), {
          fullQty: prod.fullQty - adj.fullDelta,
          emptyQty: prod.emptyQty + adj.emptyDelta,
          withCustomersQty: prod.withCustomersQty + adj.custDelta,
          updatedAt: serverTimestamp(),
        });

        const movId = generateDocId('mov');
        tx.set(doc(db, 'stock_movements', movId), {
          id: movId,
          branchId: DEFAULT_BRANCH_ID,
          productId: pid,
          productName: prod.name,
          movementType: 'SAIDA',
          containerState: prod.isCylinderControlled ? 'CHEIO' : 'UNITARIO',
          quantity: adj.fullDelta,
          origin: 'Depósito Vista Alegre Gás',
          destination: `Venda ${saleNumber} (${input.customerName})`,
          reason: `Saída automática por venda ${saleNumber}`,
          userId: actor.uid,
          userName: actor.name,
          referenceId: saleId,
          isDemo: Boolean(input.isDemo),
          createdAt: serverTimestamp(),
        });
      }

      const salePayload = cleanOptional({
        id: saleId,
        branchId: DEFAULT_BRANCH_ID,
        saleNumber,
        channel: input.channel,
        customerId: input.customerId,
        customerName: input.customerName.trim(),
        customerSegment: input.customerSegment,
        sellerId: actor.uid,
        sellerName: actor.name,
        registerId: input.registerId,
        items: input.items,
        subtotal,
        discount,
        deliveryFee,
        total,
        cardFeeTotal,
        netTotal,
        costTotal,
        payments: normalizedPayments,
        paymentStatus,
        status: 'CONFIRMADA' as const,
        notes: input.notes?.trim(),
        isDemo: Boolean(input.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'sales', saleId), salePayload);

      if (registerRef && registerData && paidAmount > 0) {
        let cashInDelta = 0;
        for (const split of normalizedPayments) {
          if (split.amount <= 0) continue;
          if (split.method === 'DINHEIRO') {
            cashInDelta = roundMoney(cashInDelta + split.amount);
          }
          const cmId = generateDocId('cxm');
          const feeInfo =
            split.cardFee && split.cardFee > 0
              ? ` [Taxa máq. -R$ ${split.cardFee.toFixed(2)} · Líq. R$ ${roundMoney(Math.max(0, split.amount - split.cardFee)).toFixed(2)}]`
              : '';
          tx.set(doc(db, 'cash_movements', cmId), {
            id: cmId,
            branchId: DEFAULT_BRANCH_ID,
            registerId: registerData.id,
            type: 'ENTRADA',
            paymentMethod: split.method,
            amount: roundMoney(split.amount),
            description: `Recebimento venda ${saleNumber} (${input.customerName})${feeInfo}`.slice(0, 240),
            referenceId: saleId,
            userId: actor.uid,
            userName: actor.name,
            createdAt: serverTimestamp(),
          });
        }

        tx.update(registerRef, {
          totalIn: roundMoney(registerData.totalIn + paidAmount),
          expectedBalance: roundMoney(registerData.expectedBalance + cashInDelta),
          updatedAt: serverTimestamp(),
        });
      }

      if (paymentStatus === 'PENDENTE' || paymentStatus === 'PARCIAL') {
        const pendingAmount = roundMoney(total - paidAmount);
        const finId = generateDocId('fin');
        const dueDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
        tx.set(doc(db, 'financial_entries', finId), {
          id: finId,
          branchId: DEFAULT_BRANCH_ID,
          kind: 'RECEBER',
          category: 'VENDA_PRAZO',
          description: `Saldo pendente venda ${saleNumber}`,
          counterpartyName: input.customerName.trim(),
          referenceId: saleId,
          amount: pendingAmount,
          dueDate,
          status: 'PENDENTE',
          createdBy: actor.uid,
          isDemo: Boolean(input.isDemo),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (input.channel === 'ENTREGA' || input.channel === 'WHATSAPP') {
        const delId = generateDocId('del');
        const summary = input.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ').slice(0, 230);
        tx.set(
          doc(db, 'delivery_orders', delId),
          cleanOptional({
            id: delId,
            branchId: DEFAULT_BRANCH_ID,
            saleId,
            saleNumber,
            customerId: input.customerId,
            customerName: input.customerName.trim(),
            customerPhone: input.customerPhone?.trim() || customerData?.phone || 'Não informado',
            address: input.customerAddress?.trim() || customerData?.street || 'Endereço a confirmar',
            neighborhood: input.customerNeighborhood?.trim() || customerData?.neighborhood || 'Vista Alegre',
            city: input.customerCity?.trim() || customerData?.city || 'Cidade local',
            status: 'AGUARDANDO',
            itemsSummary: summary,
            totalAmount: total,
            locationConsent: false,
            isDemo: Boolean(input.isDemo),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        );

        const evId = generateDocId('dev');
        tx.set(doc(db, 'delivery_events', evId), {
          id: evId,
          branchId: DEFAULT_BRANCH_ID,
          deliveryId: delId,
          status: 'AGUARDANDO',
          note: `Pedido ${saleNumber} enviado para fila de despacho (${input.channel}).`,
          userId: actor.uid,
          userName: actor.name,
          createdAt: serverTimestamp(),
        });
      }

      if (customerRef && customerData) {
        tx.update(customerRef, {
          totalSpent: roundMoney(customerData.totalSpent + total),
          ordersCount: customerData.ordersCount + 1,
          lastPurchaseAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
      }

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'CREATE_SALE',
        tableName: 'sales',
        recordId: saleId,
        afterSummary: `${saleNumber} · ${input.customerName} · Total R$ ${total.toFixed(2)}${cardFeeTotal > 0 ? ` · Taxa cartão R$ ${cardFeeTotal.toFixed(2)}` : ''} (${paymentStatus})`,
        reason: `Venda confirmada via ${input.channel}`,
        createdAt: serverTimestamp(),
      });

      createdSale = {
        ...salePayload,
        createdAt: new Date() as unknown as Sale['createdAt'],
        updatedAt: new Date() as unknown as Sale['updatedAt'],
      } as Sale;
    });

    return createdSale!;
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.CREATE, `sales/${saleId}`);
  }
}

export async function cancelSaleTx(
  actor: ActorContext,
  saleId: string,
  reason: string,
  activeRegisterId?: string,
  relatedDeliveryId?: string,
): Promise<void> {
  if (reason.trim().length < 5) {
    throw new Error('Informe uma justificativa com pelo menos 5 caracteres para cancelar a venda.');
  }

  const saleRef = doc(db, 'sales', saleId);
  try {
    await runTransaction(db, async (tx) => {
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) throw new Error('Venda não encontrada.');
      const sale = saleSnap.data() as Sale;
      if (sale.status === 'CANCELADA') throw new Error('Esta venda já foi cancelada.');

      const uniqueProductIds = Array.from(new Set(sale.items.map((i) => i.productId)));
      const productSnaps = await Promise.all(
        uniqueProductIds.map((pid) => tx.get(doc(db, 'products', pid))),
      );
      const productMap = new Map<string, Product>();
      for (const snap of productSnaps) {
        if (snap.exists()) productMap.set(snap.id, snap.data() as Product);
      }

      let regData: CashRegister | null = null;
      const regRef = activeRegisterId ? doc(db, 'cash_registers', activeRegisterId) : null;
      if (regRef) {
        const regSnap = await tx.get(regRef);
        if (regSnap.exists()) {
          const r = regSnap.data() as CashRegister;
          if (r.status === 'ABERTO') regData = r;
        }
      }

      let delData: DeliveryOrder | null = null;
      const delRef = relatedDeliveryId ? doc(db, 'delivery_orders', relatedDeliveryId) : null;
      if (delRef) {
        const delSnap = await tx.get(delRef);
        if (delSnap.exists()) delData = delSnap.data() as DeliveryOrder;
      }

      // Reverter venda (nunca deletar!)
      tx.update(saleRef, {
        status: 'CANCELADA',
        paymentStatus: 'ESTORNADO',
        cancelReason: reason.trim(),
        cancelledBy: actor.uid,
        cancelledAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });

      // Estorno de estoque
      for (const item of sale.items) {
        const prod = productMap.get(item.productId);
        if (!prod) continue;
        const nextFull = prod.fullQty + item.quantity;
        const nextEmpty =
          item.isCylinderControlled && item.exchangeEmptyCylinder
            ? Math.max(0, prod.emptyQty - item.quantity)
            : prod.emptyQty;
        const nextCust =
          item.isCylinderControlled && !item.exchangeEmptyCylinder
            ? Math.max(0, prod.withCustomersQty - item.quantity)
            : prod.withCustomersQty;

        tx.update(doc(db, 'products', prod.id), {
          fullQty: nextFull,
          emptyQty: nextEmpty,
          withCustomersQty: nextCust,
          updatedAt: serverTimestamp(),
        });

        const movId = generateDocId('mov');
        tx.set(doc(db, 'stock_movements', movId), {
          id: movId,
          branchId: DEFAULT_BRANCH_ID,
          productId: prod.id,
          productName: prod.name,
          movementType: 'ESTORNO',
          containerState: item.isCylinderControlled ? 'CHEIO' : 'UNITARIO',
          quantity: item.quantity,
          origin: `Estorno ${sale.saleNumber}`,
          destination: 'Depósito Vista Alegre Gás',
          reason: `Cancelamento de venda: ${reason.trim()}`,
          userId: actor.uid,
          userName: actor.name,
          referenceId: sale.id,
          isDemo: sale.isDemo,
          createdAt: serverTimestamp(),
        });
      }

      // Estorno financeiro no caixa aberto
      if (regRef && regData && sale.payments.length > 0) {
        let totalRefund = 0;
        let cashRefund = 0;
        for (const p of sale.payments) {
          if (p.amount <= 0) continue;
          totalRefund = roundMoney(totalRefund + p.amount);
          if (p.method === 'DINHEIRO') cashRefund = roundMoney(cashRefund + p.amount);
          const cmId = generateDocId('cxm');
          tx.set(doc(db, 'cash_movements', cmId), {
            id: cmId,
            branchId: DEFAULT_BRANCH_ID,
            registerId: regData.id,
            type: 'ESTORNO',
            paymentMethod: p.method,
            amount: roundMoney(p.amount),
            description: `Estorno venda ${sale.saleNumber}: ${reason.trim()}`,
            referenceId: sale.id,
            userId: actor.uid,
            userName: actor.name,
            createdAt: serverTimestamp(),
          });
        }
        tx.update(regRef, {
          totalOut: roundMoney(regData.totalOut + totalRefund),
          expectedBalance: roundMoney(regData.expectedBalance - cashRefund),
          updatedAt: serverTimestamp(),
        });
      }

      if (delRef && delData && delData.status !== 'CANCELADO') {
        tx.update(delRef, {
          status: 'CANCELADO',
          proofNote: `Cancelado com venda ${sale.saleNumber}: ${reason.trim()}`,
          updatedAt: serverTimestamp(),
        });
      }

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'CANCEL_SALE',
        tableName: 'sales',
        recordId: sale.id,
        beforeSummary: `${sale.saleNumber} CONFIRMADA (${sale.total})`,
        afterSummary: `${sale.saleNumber} CANCELADA / ESTORNADO`,
        reason: reason.trim(),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `sales/${saleId}`);
  }
}

export interface SaveCustomerInput {
  id?: string;
  personType: 'PF' | 'PJ';
  customerSegment: 'RESIDENCIAL' | 'COMERCIAL';
  name: string;
  tradeName?: string;
  document?: string;
  stateRegistration?: string;
  phone: string;
  email?: string;
  street: string;
  neighborhood: string;
  city: string;
  state?: string;
  zipCode?: string;
  notes?: string;
  origin?: string;
  campaign?: string;
  reorderIntervalDays?: number;
  active?: boolean;
  isDemo?: boolean;
}

export async function saveCustomerTx(actor: ActorContext, input: SaveCustomerInput): Promise<string> {
  const customerId = input.id || generateDocId('cli');
  const ref = doc(db, 'customers', customerId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        tx.update(
          ref,
          cleanOptional({
            personType: input.personType,
            customerSegment: input.customerSegment,
            name: input.name.trim(),
            tradeName: input.tradeName?.trim(),
            document: input.document?.trim(),
            stateRegistration: input.stateRegistration?.trim(),
            phone: input.phone.trim(),
            email: input.email?.trim(),
            street: input.street.trim(),
            neighborhood: input.neighborhood.trim(),
            city: input.city.trim(),
            state: input.state?.trim().toUpperCase(),
            zipCode: input.zipCode?.trim(),
            notes: input.notes?.trim(),
            origin: input.origin?.trim(),
            campaign: input.campaign?.trim(),
            reorderIntervalDays: input.reorderIntervalDays,
            active: input.active ?? true,
            updatedAt: serverTimestamp(),
          }),
        );
      } else {
        tx.set(
          ref,
          cleanOptional({
            id: customerId,
            branchId: DEFAULT_BRANCH_ID,
            personType: input.personType,
            customerSegment: input.customerSegment,
            name: input.name.trim(),
            tradeName: input.tradeName?.trim(),
            document: input.document?.trim(),
            stateRegistration: input.stateRegistration?.trim(),
            phone: input.phone.trim(),
            email: input.email?.trim(),
            street: input.street.trim(),
            neighborhood: input.neighborhood.trim(),
            city: input.city.trim(),
            state: input.state?.trim().toUpperCase(),
            zipCode: input.zipCode?.trim(),
            notes: input.notes?.trim(),
            origin: input.origin?.trim() || 'Balcão / Direto',
            campaign: input.campaign?.trim(),
            reorderIntervalDays: input.reorderIntervalDays,
            totalSpent: 0,
            ordersCount: 0,
            active: true,
            isDemo: Boolean(input.isDemo),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        );
      }

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: snap.exists() ? 'UPDATE_CUSTOMER' : 'CREATE_CUSTOMER',
        tableName: 'customers',
        recordId: customerId,
        afterSummary: `${input.name.trim()} (${input.customerSegment})`,
        reason: snap.exists() ? 'Atualização cadastral CRM' : 'Cadastro de cliente CRM',
        createdAt: serverTimestamp(),
      });
    });
    return customerId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `customers/${customerId}`);
  }
}

export async function updateDeliveryStatusTx(
  actor: ActorContext,
  deliveryId: string,
  updates: {
    status: DeliveryStatus;
    driverId?: string;
    driverName?: string;
    note: string;
    receiverName?: string;
    locationConsent?: boolean;
    lat?: number;
    lng?: number;
  },
): Promise<void> {
  const delRef = doc(db, 'delivery_orders', deliveryId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(delRef);
      if (!snap.exists()) throw new Error('Entrega não encontrada.');
      const current = snap.data() as DeliveryOrder;
      if (current.status === 'CANCELADO') throw new Error('Entrega cancelada não pode ser alterada.');

      const payload: Record<string, unknown> = {
        status: updates.status,
        updatedAt: serverTimestamp(),
      };
      if (updates.driverId !== undefined) payload.driverId = updates.driverId;
      if (updates.driverName !== undefined) payload.driverName = updates.driverName;
      if (updates.receiverName) payload.receiverName = updates.receiverName.trim();
      if (updates.note) payload.proofNote = updates.note.trim();
      if (updates.locationConsent !== undefined) payload.locationConsent = updates.locationConsent;
      if (updates.locationConsent && updates.lat !== undefined && updates.lng !== undefined) {
        payload.lat = updates.lat;
        payload.lng = updates.lng;
      }

      tx.update(delRef, payload);

      const evId = generateDocId('dev');
      tx.set(
        doc(db, 'delivery_events', evId),
        cleanOptional({
          id: evId,
          branchId: DEFAULT_BRANCH_ID,
          deliveryId,
          status: updates.status,
          note: updates.note.trim() || `Status alterado para ${updates.status}`,
          lat: updates.locationConsent ? updates.lat : undefined,
          lng: updates.locationConsent ? updates.lng : undefined,
          userId: actor.uid,
          userName: actor.name,
          createdAt: serverTimestamp(),
        }),
      );

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'UPDATE_DELIVERY',
        tableName: 'delivery_orders',
        recordId: deliveryId,
        beforeSummary: current.status,
        afterSummary: `${updates.status}${updates.driverName ? ` · Entregador: ${updates.driverName}` : ''}`,
        reason: updates.note.trim() || 'Atualização logística de entrega',
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `delivery_orders/${deliveryId}`);
  }
}

export async function createSupplierTx(
  actor: ActorContext,
  input: { name: string; cnpj: string; phone: string; email?: string; address?: string; contactName?: string; isDemo?: boolean },
): Promise<string> {
  if (input.name.trim().length < 2) throw new Error('Informe o nome ou razão social do fornecedor.');
  if (input.cnpj.trim().length < 8) throw new Error('Informe um CNPJ/CPF válido.');
  if (input.phone.trim().length < 6) throw new Error('Informe um telefone válido.');
  const supplierId = generateDocId('for');
  try {
    await setDoc(
      doc(db, 'suppliers', supplierId),
      cleanOptional({
        id: supplierId,
        branchId: DEFAULT_BRANCH_ID,
        name: input.name.trim(),
        cnpj: input.cnpj.trim(),
        phone: input.phone.trim(),
        email: input.email?.trim(),
        address: input.address?.trim(),
        contactName: input.contactName?.trim(),
        active: true,
        isDemo: Boolean(input.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return supplierId;
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.CREATE, `suppliers/${supplierId}`);
  }
}

export async function updateSupplierTx(
  actor: ActorContext,
  supplierId: string,
  input: {
    name: string;
    cnpj: string;
    phone: string;
    email?: string;
    address?: string;
    contactName?: string;
    active?: boolean;
  },
): Promise<void> {
  if (input.name.trim().length < 2) throw new Error('Informe o nome ou razão social do fornecedor.');
  if (input.cnpj.trim().length < 8) throw new Error('Informe um CNPJ/CPF válido.');
  if (input.phone.trim().length < 6) throw new Error('Informe um telefone válido.');
  const supRef = doc(db, 'suppliers', supplierId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(supRef);
      if (!snap.exists()) throw new Error('Fornecedor não encontrado.');
      const prev = snap.data() as { name: string; active: boolean };
      tx.update(supRef, {
        name: input.name.trim(),
        cnpj: input.cnpj.trim(),
        phone: input.phone.trim(),
        email: (input.email ?? '').trim(),
        address: (input.address ?? '').trim(),
        contactName: (input.contactName ?? '').trim(),
        active: input.active ?? prev.active,
        updatedAt: serverTimestamp(),
      });
      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'UPDATE_SUPPLIER',
        tableName: 'suppliers',
        recordId: supplierId,
        beforeSummary: prev.name,
        afterSummary: input.name.trim(),
        reason: 'Atualização cadastral de fornecedor',
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `suppliers/${supplierId}`);
  }
}

export async function createPurchaseOrderTx(
  actor: ActorContext,
  input: {
    supplierId: string;
    supplierName: string;
    invoiceNumber?: string;
    items: PurchaseItem[];
    notes?: string;
    isDemo?: boolean;
  },
): Promise<string> {
  if (input.items.length === 0) throw new Error('Informe ao menos um item no pedido de compra.');
  const purchaseId = generateDocId('cmp');
  const totalAmount = roundMoney(input.items.reduce((acc, i) => acc + roundMoney(i.totalCost), 0));
  try {
    await runTransaction(db, async (tx) => {
      tx.set(
        doc(db, 'purchases', purchaseId),
        cleanOptional({
          id: purchaseId,
          branchId: DEFAULT_BRANCH_ID,
          supplierId: input.supplierId,
          supplierName: input.supplierName,
          invoiceNumber: input.invoiceNumber?.trim(),
          status: 'PENDENTE',
          items: input.items,
          totalAmount,
          notes: input.notes?.trim(),
          createdBy: actor.uid,
          isDemo: Boolean(input.isDemo),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'CREATE_PURCHASE_ORDER',
        tableName: 'purchases',
        recordId: purchaseId,
        afterSummary: `${input.supplierName} · Total R$ ${totalAmount.toFixed(2)} (PENDENTE)`,
        reason: 'Criação de pedido de compra (sem entrada automática em estoque)',
        createdAt: serverTimestamp(),
      });
    });
    return purchaseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `purchases/${purchaseId}`);
  }
}

export async function receivePurchaseTx(
  actor: ActorContext,
  purchaseId: string,
  invoiceNumber: string,
  generatePayable: boolean,
  dueDate: string,
): Promise<void> {
  const purchaseRef = doc(db, 'purchases', purchaseId);
  try {
    await runTransaction(db, async (tx) => {
      const pSnap = await tx.get(purchaseRef);
      if (!pSnap.exists()) throw new Error('Pedido de compra não encontrado.');
      const purchase = pSnap.data() as {
        id: string;
        supplierName: string;
        status: string;
        items: PurchaseItem[];
        totalAmount: number;
        isDemo: boolean;
      };
      if (purchase.status !== 'PENDENTE') {
        throw new Error('Somente pedidos pendentes podem ser recebidos.');
      }

      const prodSnaps = await Promise.all(
        purchase.items.map((item) => tx.get(doc(db, 'products', item.productId))),
      );
      const prodMap = new Map<string, Product>();
      for (const s of prodSnaps) {
        if (s.exists()) prodMap.set(s.id, s.data() as Product);
      }

      for (const item of purchase.items) {
        const prod = prodMap.get(item.productId);
        if (!prod) continue;
        const currentQty = Math.max(0, prod.fullQty);
        const newQty = currentQty + item.quantity;
        // Custo médio ponderado
        const newCost =
          newQty > 0
            ? roundMoney((currentQty * prod.costPrice + item.quantity * item.unitCost) / newQty)
            : roundMoney(item.unitCost);

        tx.update(doc(db, 'products', prod.id), {
          fullQty: newQty,
          costPrice: newCost,
          updatedAt: serverTimestamp(),
        });

        const movId = generateDocId('mov');
        tx.set(doc(db, 'stock_movements', movId), {
          id: movId,
          branchId: DEFAULT_BRANCH_ID,
          productId: prod.id,
          productName: prod.name,
          movementType: 'ENTRADA',
          containerState: prod.isCylinderControlled ? 'CHEIO' : 'UNITARIO',
          quantity: item.quantity,
          origin: `Fornecedor: ${purchase.supplierName}`,
          destination: 'Depósito Vista Alegre Gás',
          reason: `Recebimento de compra ${invoiceNumber ? `NF ${invoiceNumber}` : purchase.id}`,
          userId: actor.uid,
          userName: actor.name,
          referenceId: purchase.id,
          isDemo: purchase.isDemo,
          createdAt: serverTimestamp(),
        });
      }

      tx.update(
        purchaseRef,
        cleanOptional({
          status: 'RECEBIDA',
          invoiceNumber: invoiceNumber.trim() || undefined,
          receivedBy: actor.uid,
          receivedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        }),
      );

      if (generatePayable && purchase.totalAmount > 0) {
        const finId = generateDocId('fin');
        tx.set(doc(db, 'financial_entries', finId), {
          id: finId,
          branchId: DEFAULT_BRANCH_ID,
          kind: 'PAGAR',
          category: 'FORNECEDOR',
          description: `Compra ${purchase.supplierName}${invoiceNumber ? ` · NF ${invoiceNumber}` : ''}`,
          counterpartyName: purchase.supplierName,
          referenceId: purchase.id,
          amount: roundMoney(purchase.totalAmount),
          dueDate: dueDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
          status: 'PENDENTE',
          createdBy: actor.uid,
          isDemo: purchase.isDemo,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'RECEIVE_PURCHASE',
        tableName: 'purchases',
        recordId: purchase.id,
        afterSummary: `RECEBIDA · NF ${invoiceNumber || 'S/N'} · Total R$ ${purchase.totalAmount.toFixed(2)}`,
        reason: 'Conferência e entrada física de compra',
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `purchases/${purchaseId}`);
  }
}

export interface BatchProductEntryItem {
  productId: string;
  quantity: number;
  unitCost: number;
  returnEmptyQty: number;
}

export interface BatchProductEntryInput {
  items: BatchProductEntryItem[];
  origin: string;
  supplierId?: string;
  supplierName?: string;
  invoiceNumber?: string;
  reason: string;
  generatePayable: boolean;
  dueDate?: string;
}

export async function registerBatchProductEntryTx(
  actor: ActorContext,
  input: BatchProductEntryInput,
): Promise<void> {
  const validItems = input.items.filter((i) => Math.floor(i.quantity) > 0);
  if (validItems.length === 0) {
    throw new Error('Informe a quantidade de entrada para pelo menos um produto.');
  }
  const cleanOrigin = input.origin.trim() || input.supplierName?.trim() || 'Distribuidora / Carga';
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    throw new Error('Informe uma observação ou justificativa para a entrada de produto.');
  }

  const canUpdateCost = ['OWNER', 'MANAGER', 'STOCK'].includes(actor.role);
  const canCreatePurchase = canUpdateCost && Boolean(input.supplierId && input.supplierName);
  const purchaseId = canCreatePurchase ? generateDocId('cmp') : null;

  try {
    await runTransaction(db, async (tx) => {
      const uniqueIds = Array.from(new Set(validItems.map((i) => i.productId)));
      const snaps = await Promise.all(uniqueIds.map((pid) => tx.get(doc(db, 'products', pid))));
      const prodMap = new Map<string, Product>();
      for (const s of snaps) {
        if (!s.exists()) throw new Error('Um dos produtos selecionados não foi encontrado.');
        prodMap.set(s.id, s.data() as Product);
      }

      if (canCreatePurchase && input.supplierId) {
        const supSnap = await tx.get(doc(db, 'suppliers', input.supplierId));
        if (!supSnap.exists()) {
          throw new Error('Fornecedor selecionado não encontrado.');
        }
      }

      const aggregated = new Map<
        string,
        { addFull: number; returnEmpty: number; totalCost: number; unitCost: number }
      >();
      for (const item of validItems) {
        const qty = Math.floor(item.quantity);
        const retEmpty = Math.max(0, Math.floor(item.returnEmptyQty || 0));
        const unitCost = roundMoney(Math.max(0, Number(item.unitCost) || 0));
        const prev = aggregated.get(item.productId) ?? {
          addFull: 0,
          returnEmpty: 0,
          totalCost: 0,
          unitCost,
        };
        prev.addFull += qty;
        prev.returnEmpty += retEmpty;
        prev.totalCost = roundMoney(prev.totalCost + roundMoney(qty * unitCost));
        prev.unitCost = unitCost;
        aggregated.set(item.productId, prev);
      }

      for (const [pid, agg] of aggregated.entries()) {
        const prod = prodMap.get(pid)!;
        if (agg.returnEmpty > prod.emptyQty) {
          throw new Error(
            `Cascos vazios insuficientes para ${prod.name}: disponível ${prod.emptyQty}, retorno informado ${agg.returnEmpty}.`,
          );
        }
      }

      let grandTotalCost = 0;
      const purchaseItems: PurchaseItem[] = [];
      const summaryParts: string[] = [];

      for (const [pid, agg] of aggregated.entries()) {
        const prod = prodMap.get(pid)!;
        const nextFull = prod.fullQty + agg.addFull;
        const nextEmpty = Math.max(0, prod.emptyQty - agg.returnEmpty);
        const weightedCost =
          nextFull > 0 && agg.totalCost > 0
            ? roundMoney((prod.fullQty * prod.costPrice + agg.totalCost) / nextFull)
            : prod.costPrice;

        const productUpdate: Record<string, unknown> = {
          fullQty: nextFull,
          emptyQty: nextEmpty,
          updatedAt: serverTimestamp(),
        };
        if (canUpdateCost && agg.totalCost > 0) {
          productUpdate.costPrice = weightedCost;
        }
        tx.update(doc(db, 'products', pid), productUpdate);

        const nfTag = input.invoiceNumber?.trim() ? ` · NF ${input.invoiceNumber.trim()}` : '';
        const movId = generateDocId('mov');
        tx.set(doc(db, 'stock_movements', movId), {
          id: movId,
          branchId: DEFAULT_BRANCH_ID,
          productId: prod.id,
          productName: prod.name,
          movementType: 'ENTRADA',
          containerState: prod.isCylinderControlled ? 'CHEIO' : 'UNITARIO',
          quantity: agg.addFull,
          origin: cleanOrigin.slice(0, 120),
          destination: 'Depósito Vista Alegre Gás',
          reason: `Entrada de produto${nfTag}: ${cleanReason} (Cheio ${prod.fullQty} -> ${nextFull})`.slice(0, 240),
          userId: actor.uid,
          userName: actor.name,
          referenceId: purchaseId ?? undefined,
          isDemo: prod.isDemo,
          createdAt: serverTimestamp(),
        });

        if (agg.returnEmpty > 0) {
          const retMovId = generateDocId('mov');
          tx.set(doc(db, 'stock_movements', retMovId), {
            id: retMovId,
            branchId: DEFAULT_BRANCH_ID,
            productId: prod.id,
            productName: prod.name,
            movementType: 'TROCA_VASILHAME',
            containerState: 'VAZIO',
            quantity: agg.returnEmpty,
            origin: 'Depósito Vista Alegre Gás',
            destination: cleanOrigin.slice(0, 120),
            reason: `Retorno de casco vazio na carga de entrada${nfTag} (Vazio ${prod.emptyQty} -> ${nextEmpty})`.slice(0, 240),
            userId: actor.uid,
            userName: actor.name,
            referenceId: movId,
            isDemo: prod.isDemo,
            createdAt: serverTimestamp(),
          });
        }

        grandTotalCost = roundMoney(grandTotalCost + agg.totalCost);
        purchaseItems.push({
          productId: prod.id,
          productName: prod.name,
          quantity: agg.addFull,
          unitCost: agg.unitCost || prod.costPrice,
          totalCost: agg.totalCost > 0 ? agg.totalCost : roundMoney(agg.addFull * prod.costPrice),
        });
        summaryParts.push(`+${agg.addFull} ${prod.name}`);
      }

      if (purchaseId && input.supplierId && input.supplierName) {
        tx.set(
          doc(db, 'purchases', purchaseId),
          cleanOptional({
            id: purchaseId,
            branchId: DEFAULT_BRANCH_ID,
            supplierId: input.supplierId,
            supplierName: input.supplierName,
            invoiceNumber: input.invoiceNumber?.trim(),
            status: 'RECEBIDA',
            items: purchaseItems,
            totalAmount: grandTotalCost > 0 ? grandTotalCost : roundMoney(purchaseItems.reduce((a, b) => a + b.totalCost, 0)),
            notes: cleanReason.slice(0, 300),
            createdBy: actor.uid,
            receivedBy: actor.uid,
            receivedAt: new Date().toISOString(),
            isDemo: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        );
      }

      if (input.generatePayable && grandTotalCost > 0) {
        const finId = generateDocId('fin');
        tx.set(doc(db, 'financial_entries', finId), {
          id: finId,
          branchId: DEFAULT_BRANCH_ID,
          kind: 'PAGAR',
          category: 'FORNECEDOR',
          description: `Entrada de Produto · ${cleanOrigin}${input.invoiceNumber?.trim() ? ` · NF ${input.invoiceNumber.trim()}` : ''}`.slice(0, 220),
          counterpartyName: cleanOrigin.slice(0, 140),
          referenceId: purchaseId ?? validItems[0].productId,
          amount: grandTotalCost,
          dueDate: input.dueDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
          status: 'PENDENTE',
          createdBy: actor.uid,
          isDemo: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'BATCH_PRODUCT_ENTRY',
        tableName: 'products',
        recordId: validItems[0].productId,
        afterSummary: `${cleanOrigin} · ${summaryParts.join(', ')}`.slice(0, 400),
        reason: cleanReason.slice(0, 240),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.WRITE, 'stock_movements');
  }
}

export async function createFinancialEntryTx(
  actor: ActorContext,
  input: {
    kind: 'PAGAR' | 'RECEBER';
    category: FinancialCategory;
    description: string;
    counterpartyName: string;
    amount: number;
    dueDate: string;
    cardFeeAmount?: number;
    isDemo?: boolean;
  },
): Promise<string> {
  if (input.description.trim().length < 3) {
    throw new Error('A descrição deve ter pelo menos 3 caracteres.');
  }
  if (input.counterpartyName.trim().length < 2) {
    throw new Error('Informe o fornecedor ou cliente (mínimo 2 caracteres).');
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('O valor do lançamento deve ser maior que zero.');
  }
  if (!input.dueDate || input.dueDate.trim().length < 8) {
    throw new Error('Informe uma data de vencimento válida.');
  }

  const finId = generateDocId('fin');
  try {
    await runTransaction(db, async (tx) => {
      tx.set(
        doc(db, 'financial_entries', finId),
        cleanOptional({
          id: finId,
          branchId: DEFAULT_BRANCH_ID,
          kind: input.kind,
          category: input.category,
          description: input.description.trim().slice(0, 220),
          counterpartyName: input.counterpartyName.trim().slice(0, 140),
          amount: roundMoney(input.amount),
          dueDate: input.dueDate.trim(),
          status: 'PENDENTE',
          cardFeeAmount: input.cardFeeAmount ? roundMoney(Math.max(0, input.cardFeeAmount)) : undefined,
          createdBy: actor.uid,
          isDemo: Boolean(input.isDemo),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'CREATE_FINANCIAL_ENTRY',
        tableName: 'financial_entries',
        recordId: finId,
        afterSummary: `${input.kind} · ${input.description.trim()} · R$ ${roundMoney(input.amount).toFixed(2)}`,
        reason: 'Lançamento financeiro manual',
        createdAt: serverTimestamp(),
      });
    });
    return finId;
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.CREATE, `financial_entries/${finId}`);
  }
}

export async function updateFinancialEntryTx(
  actor: ActorContext,
  entryId: string,
  updates: {
    kind: 'PAGAR' | 'RECEBER';
    category: FinancialCategory;
    description: string;
    counterpartyName: string;
    amount: number;
    dueDate: string;
    status?: 'PENDENTE' | 'PAGO' | 'ATRASADO';
    paymentMethod?: PaymentMethod;
    cardFeeAmount?: number;
  },
  reason = 'Edição de título financeiro',
): Promise<void> {
  if (updates.description.trim().length < 3) {
    throw new Error('A descrição deve ter pelo menos 3 caracteres.');
  }
  if (updates.counterpartyName.trim().length < 2) {
    throw new Error('Informe o fornecedor ou cliente (mínimo 2 caracteres).');
  }
  if (!Number.isFinite(updates.amount) || updates.amount <= 0) {
    throw new Error('O valor do título deve ser maior que zero.');
  }
  if (!updates.dueDate || updates.dueDate.trim().length < 8) {
    throw new Error('Informe uma data de vencimento válida.');
  }

  const finRef = doc(db, 'financial_entries', entryId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(finRef);
      if (!snap.exists()) throw new Error('Lançamento financeiro não encontrado.');
      const prev = snap.data() as FinancialEntry;
      if (prev.status === 'CANCELADO') {
        throw new Error('Lançamentos cancelados não podem ser editados.');
      }

      const nextStatus = updates.status ?? prev.status;
      const payload: Record<string, unknown> = {
        kind: updates.kind,
        category: updates.category,
        description: updates.description.trim().slice(0, 220),
        counterpartyName: updates.counterpartyName.trim().slice(0, 140),
        amount: roundMoney(updates.amount),
        dueDate: updates.dueDate.trim(),
        status: nextStatus,
        cardFeeAmount: roundMoney(Math.max(0, updates.cardFeeAmount ?? prev.cardFeeAmount ?? 0)),
        updatedAt: serverTimestamp(),
      };

      if (nextStatus === 'PENDENTE' || nextStatus === 'ATRASADO') {
        if (prev.paidAt !== undefined) payload.paidAt = deleteField();
        if (prev.paymentMethod !== undefined) payload.paymentMethod = deleteField();
      } else if (nextStatus === 'PAGO') {
        payload.paidAt = prev.paidAt || new Date().toISOString();
        if (updates.paymentMethod) payload.paymentMethod = updates.paymentMethod;
      }

      tx.update(finRef, payload);

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'UPDATE_FINANCIAL_ENTRY',
        tableName: 'financial_entries',
        recordId: entryId,
        beforeSummary: `${prev.kind} · ${prev.description} · R$ ${prev.amount.toFixed(2)} (${prev.status})`,
        afterSummary: `${updates.kind} · ${updates.description.trim()} · R$ ${roundMoney(updates.amount).toFixed(2)} (${nextStatus})`,
        reason: (reason.trim() || 'Edição de título financeiro').slice(0, 240),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `financial_entries/${entryId}`);
  }
}

export async function cancelFinancialEntryTx(
  actor: ActorContext,
  entryId: string,
  reason = 'Cancelamento de título financeiro',
): Promise<void> {
  const finRef = doc(db, 'financial_entries', entryId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(finRef);
      if (!snap.exists()) throw new Error('Lançamento financeiro não encontrado.');
      const prev = snap.data() as FinancialEntry;
      if (prev.status === 'CANCELADO') {
        throw new Error('Este lançamento já está cancelado.');
      }

      tx.update(finRef, {
        status: 'CANCELADO',
        updatedAt: serverTimestamp(),
      });

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'CANCEL_FINANCIAL_ENTRY',
        tableName: 'financial_entries',
        recordId: entryId,
        beforeSummary: `${prev.kind} · ${prev.description} · R$ ${prev.amount.toFixed(2)} (${prev.status})`,
        afterSummary: 'CANCELADO',
        reason: (reason.trim() || 'Cancelamento de título financeiro').slice(0, 240),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `financial_entries/${entryId}`);
  }
}

export async function settleFinancialEntryTx(
  actor: ActorContext,
  entryId: string,
  paymentMethod: PaymentMethod,
  cardFeeAmount: number,
  activeRegisterId?: string,
): Promise<void> {
  const finRef = doc(db, 'financial_entries', entryId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(finRef);
      if (!snap.exists()) throw new Error('Lançamento financeiro não encontrado.');
      const entry = snap.data() as FinancialEntry;
      if (entry.status === 'PAGO' || entry.status === 'CANCELADO') {
        throw new Error('Este lançamento já foi liquidado ou cancelado.');
      }

      let regData: CashRegister | null = null;
      const regRef = activeRegisterId ? doc(db, 'cash_registers', activeRegisterId) : null;
      if (regRef) {
        const regSnap = await tx.get(regRef);
        if (regSnap.exists() && regSnap.data().status === 'ABERTO') {
          regData = regSnap.data() as CashRegister;
        }
      }

      tx.update(
        finRef,
        cleanOptional({
          status: 'PAGO',
          paidAt: new Date().toISOString(),
          paymentMethod,
          cardFeeAmount: roundMoney(Math.max(0, cardFeeAmount)),
          updatedAt: serverTimestamp(),
        }),
      );

      if (regRef && regData && paymentMethod === 'DINHEIRO') {
        const delta = entry.kind === 'RECEBER' ? entry.amount : -entry.amount;
        tx.update(regRef, {
          expectedBalance: roundMoney(regData.expectedBalance + delta),
          totalIn: entry.kind === 'RECEBER' ? roundMoney(regData.totalIn + entry.amount) : regData.totalIn,
          totalOut: entry.kind === 'PAGAR' ? roundMoney(regData.totalOut + entry.amount) : regData.totalOut,
          updatedAt: serverTimestamp(),
        });

        const cmId = generateDocId('cxm');
        tx.set(doc(db, 'cash_movements', cmId), {
          id: cmId,
          branchId: DEFAULT_BRANCH_ID,
          registerId: regData.id,
          type: entry.kind === 'RECEBER' ? 'ENTRADA' : 'SAIDA',
          paymentMethod,
          amount: roundMoney(entry.amount),
          description: `${entry.kind === 'RECEBER' ? 'Recebimento' : 'Pagamento'}: ${entry.description}`,
          referenceId: entry.id,
          userId: actor.uid,
          userName: actor.name,
          createdAt: serverTimestamp(),
        });
      }

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'SETTLE_FINANCIAL_ENTRY',
        tableName: 'financial_entries',
        recordId: entryId,
        beforeSummary: `${entry.kind} ${entry.status}`,
        afterSummary: `PAGO via ${paymentMethod} · R$ ${entry.amount.toFixed(2)}`,
        reason: 'Baixa de título financeiro',
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `financial_entries/${entryId}`);
  }
}

export async function createFiscalRequestTx(
  actor: ActorContext,
  sale: Sale,
  model: FiscalModel,
  environment: FiscalEnvironment,
  branch: BranchConfig | null,
): Promise<string> {
  if (environment === 'PRODUCAO' && !branch?.fiscalValidated) {
    throw new Error(
      'Emissão em PRODUÇÃO bloqueada: valide os dados fiscais da empresa (CNPJ, IE, Regime, CNAE, UF e provedor) antes de emitir em produção.',
    );
  }
  const docId = generateDocId('fis');
  try {
    await runTransaction(db, async (tx) => {
      tx.set(
        doc(db, 'fiscal_documents', docId),
        cleanOptional({
          id: docId,
          branchId: DEFAULT_BRANCH_ID,
          saleId: sale.id,
          saleNumber: sale.saleNumber,
          model,
          environment,
          status: 'PENDENTE',
          totalAmount: roundMoney(sale.total),
          providerName: branch?.fiscalProvider || 'Provedor não conectado (Camada Desacoplada)',
          createdBy: actor.uid,
          isDemo: sale.isDemo,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'QUEUE_FISCAL_DOCUMENT',
        tableName: 'fiscal_documents',
        recordId: docId,
        afterSummary: `Modelo ${model} · Ambiente ${environment} · Status PENDENTE`,
        reason: `Solicitação de documento fiscal para venda ${sale.saleNumber}`,
        createdAt: serverTimestamp(),
      });
    });
    return docId;
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.CREATE, `fiscal_documents/${docId}`);
  }
}

export async function createMarketingCampaignTx(
  actor: ActorContext,
  input: {
    name: string;
    channel: MarketingChannel;
    utmSource?: string;
    utmCampaign?: string;
    budget: number;
    leadsCount: number;
    isDemo?: boolean;
  },
): Promise<string> {
  const id = generateDocId('mkt');
  try {
    await setDoc(
      doc(db, 'marketing_campaigns', id),
      cleanOptional({
        id,
        branchId: DEFAULT_BRANCH_ID,
        name: input.name.trim(),
        channel: input.channel,
        utmSource: input.utmSource?.trim(),
        utmCampaign: input.utmCampaign?.trim(),
        budget: roundMoney(Math.max(0, input.budget)),
        leadsCount: Math.max(0, Math.floor(input.leadsCount)),
        convertedOrders: 0,
        revenueGenerated: 0,
        active: true,
        isDemo: Boolean(input.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `marketing_campaigns/${id}`);
  }
}

export async function createVehicleTx(
  actor: ActorContext,
  input: {
    plate: string;
    model: string;
    vehicleType: VehicleType;
    year: number;
    currentKm: number;
    capacityCylinders: number;
    driverId?: string;
    driverName?: string;
    notes?: string;
  },
): Promise<string> {
  const plate = input.plate.trim().toUpperCase();
  if (plate.length < 5) throw new Error('Informe uma placa válida.');
  if (input.model.trim().length < 2) throw new Error('Informe o modelo do veículo.');
  const vehicleId = generateDocId('vei');
  try {
    await runTransaction(db, async (tx) => {
      tx.set(
        doc(db, 'fleet_vehicles', vehicleId),
        cleanOptional({
          id: vehicleId,
          branchId: DEFAULT_BRANCH_ID,
          plate,
          model: input.model.trim(),
          vehicleType: input.vehicleType,
          year: Math.max(1980, Math.min(2100, Math.floor(input.year))),
          currentKm: Math.max(0, Math.floor(input.currentKm)),
          capacityCylinders: Math.max(0, Math.floor(input.capacityCylinders)),
          driverId: input.driverId || undefined,
          driverName: input.driverName || undefined,
          status: 'ATIVO',
          notes: input.notes?.trim(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'CREATE_VEHICLE',
        tableName: 'fleet_vehicles',
        recordId: vehicleId,
        afterSummary: `${plate} · ${input.model.trim()} (${input.vehicleType})`,
        reason: 'Cadastro de veículo na frota',
        createdAt: serverTimestamp(),
      });
    });
    return vehicleId;
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.CREATE, `fleet_vehicles/${vehicleId}`);
  }
}

export async function updateVehicleTx(
  actor: ActorContext,
  vehicleId: string,
  updates: {
    status: VehicleStatus;
    currentKm: number;
    driverId?: string;
    driverName?: string;
    notes?: string;
  },
  reason: string,
): Promise<void> {
  const ref = doc(db, 'fleet_vehicles', vehicleId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Veículo não encontrado.');
      const prev = snap.data() as FleetVehicle;
      const nextKm = Math.max(prev.currentKm, Math.floor(updates.currentKm));
      tx.update(
        ref,
        cleanOptional({
          status: updates.status,
          currentKm: nextKm,
          driverId: updates.driverId || undefined,
          driverName: updates.driverName || undefined,
          notes: updates.notes?.trim() ?? prev.notes,
          updatedAt: serverTimestamp(),
        }),
      );
      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: 'UPDATE_VEHICLE',
        tableName: 'fleet_vehicles',
        recordId: vehicleId,
        beforeSummary: `${prev.plate} · ${prev.status} · ${prev.currentKm} km`,
        afterSummary: `${prev.plate} · ${updates.status} · ${nextKm} km`,
        reason: reason.trim() || 'Atualização de veículo',
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `fleet_vehicles/${vehicleId}`);
  }
}

export async function recordFleetLogTx(
  actor: ActorContext,
  input: {
    vehicleId: string;
    logType: FleetLogType;
    odometerKm: number;
    liters?: number;
    costAmount: number;
    description: string;
    supplierOrStation: string;
    date: string;
    registerFinancialEntry: boolean;
    paidImmediately: boolean;
  },
): Promise<string> {
  if (input.description.trim().length < 3) {
    throw new Error('Informe a descrição do abastecimento ou manutenção.');
  }
  if (input.supplierOrStation.trim().length < 2) {
    throw new Error('Informe o posto ou oficina responsável.');
  }
  const logId = generateDocId('flt');
  const vehicleRef = doc(db, 'fleet_vehicles', input.vehicleId);
  try {
    await runTransaction(db, async (tx) => {
      const vSnap = await tx.get(vehicleRef);
      if (!vSnap.exists()) throw new Error('Veículo não encontrado.');
      const vehicle = vSnap.data() as FleetVehicle;

      const odometer = Math.max(0, Math.floor(input.odometerKm));
      const cost = roundMoney(Math.max(0, input.costAmount));
      const nextKm = Math.max(vehicle.currentKm, odometer);

      if (nextKm !== vehicle.currentKm) {
        tx.update(vehicleRef, {
          currentKm: nextKm,
          updatedAt: serverTimestamp(),
        });
      }

      let financialEntryId: string | undefined;
      if (input.registerFinancialEntry && cost > 0) {
        financialEntryId = generateDocId('fin');
        tx.set(
          doc(db, 'financial_entries', financialEntryId),
          cleanOptional({
            id: financialEntryId,
            branchId: DEFAULT_BRANCH_ID,
            kind: 'PAGAR' as const,
            category: input.logType === 'ABASTECIMENTO' ? ('COMBUSTIVEL' as const) : ('MANUTENCAO' as const),
            description: `Frota ${vehicle.plate} · ${input.description.trim()}`,
            counterpartyName: input.supplierOrStation.trim(),
            referenceId: logId,
            amount: cost,
            dueDate: input.date,
            paidAt: input.paidImmediately ? new Date().toISOString() : undefined,
            status: input.paidImmediately ? ('PAGO' as const) : ('PENDENTE' as const),
            paymentMethod: input.paidImmediately ? 'PIX' : undefined,
            createdBy: actor.uid,
            isDemo: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        );
      }

      tx.set(
        doc(db, 'fleet_logs', logId),
        cleanOptional({
          id: logId,
          branchId: DEFAULT_BRANCH_ID,
          vehicleId: vehicle.id,
          vehiclePlate: vehicle.plate,
          logType: input.logType,
          odometerKm: odometer,
          liters: input.liters && input.liters > 0 ? roundMoney(input.liters) : undefined,
          costAmount: cost,
          description: input.description.trim(),
          supplierOrStation: input.supplierOrStation.trim(),
          date: input.date,
          financialEntryId,
          userId: actor.uid,
          userName: actor.name,
          createdAt: serverTimestamp(),
        }),
      );

      const auditId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: `FLEET_${input.logType}`,
        tableName: 'fleet_logs',
        recordId: logId,
        afterSummary: `${vehicle.plate} · ${input.logType} · ${odometer} km · R$ ${cost.toFixed(2)}`,
        reason: input.description.trim(),
        createdAt: serverTimestamp(),
      });
    });
    return logId;
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.CREATE, `fleet_logs/${logId}`);
  }
}

export interface SaveDailySheetInput {
  date: string;
  unitName: string;
  status: 'ABERTA' | 'FECHADA';
  portariaPrice: number;
  portariaP13Qty: number;
  portariaProfit: number;
  comodatoNotes?: string;
  notes?: string;
  stockLines: DailySheetStockLine[];
  drivers: DailySheetDriverSlot[];
  totalSalesAmount: number;
  totalGrossProfit: number;
  totalExpensesAmount: number;
  netDayProfit: number;
}

export async function saveDailySheetTx(
  actor: ActorContext,
  input: SaveDailySheetInput,
): Promise<string> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error('Data da folha diária inválida.');
  }
  const sheetId = `sheet_${input.date}`;
  const ref = doc(db, 'daily_sheets', sheetId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const baseData = cleanOptional({
        id: sheetId,
        branchId: DEFAULT_BRANCH_ID,
        date: input.date,
        unitName: input.unitName.trim() || 'Vista Alegre Gás',
        status: input.status,
        portariaPrice: roundMoney(Math.max(0, input.portariaPrice)),
        portariaP13Qty: Math.max(0, Math.floor(input.portariaP13Qty)),
        portariaProfit: roundMoney(input.portariaProfit),
        comodatoNotes: input.comodatoNotes?.trim(),
        notes: input.notes?.trim(),
        stockLines: input.stockLines.slice(0, 10),
        drivers: input.drivers.slice(0, 8),
        totalSalesAmount: roundMoney(Math.max(0, input.totalSalesAmount)),
        totalGrossProfit: roundMoney(input.totalGrossProfit),
        totalExpensesAmount: roundMoney(Math.max(0, input.totalExpensesAmount)),
        netDayProfit: roundMoney(input.netDayProfit),
        closedById: input.status === 'FECHADA' ? actor.uid : undefined,
        closedByName: input.status === 'FECHADA' ? actor.name : undefined,
      });

      if (snap.exists()) {
        tx.update(ref, {
          ...baseData,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          ...baseData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const logId = generateDocId('audit');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        branchId: DEFAULT_BRANCH_ID,
        userId: actor.uid,
        userName: actor.name,
        userRole: actor.role,
        operation: input.status === 'FECHADA' ? 'CLOSE_DAILY_SHEET' : 'SAVE_DAILY_SHEET',
        tableName: 'daily_sheets',
        recordId: sheetId,
        afterSummary: `Folha ${input.date} (${input.status}) · Vendas R$ ${baseData.totalSalesAmount.toFixed(2)} · Lucro Líq. R$ ${baseData.netDayProfit.toFixed(2)}`,
        reason: input.status === 'FECHADA' ? 'Fechamento da Folha Diária do depósito' : 'Atualização da Folha Diária',
        createdAt: serverTimestamp(),
      });
    });
    return sheetId;
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `daily_sheets/${sheetId}`);
  }
}

export async function touchLastActivity(uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      lastActivityAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking activity touch
  }
}
