import { Timestamp } from 'firebase/firestore';

export type UserRole =
  | 'OWNER'
  | 'MANAGER'
  | 'CASHIER'
  | 'STOCK'
  | 'SALESPERSON'
  | 'DRIVER'
  | 'PENDING';

export type NavSectionId =
  | 'dashboard'
  | 'daily_sheet'
  | 'pos'
  | 'orders'
  | 'deliveries'
  | 'fleet'
  | 'customers'
  | 'products'
  | 'stock'
  | 'purchases'
  | 'suppliers'
  | 'financial'
  | 'cash_register'
  | 'fiscal'
  | 'marketing'
  | 'reports'
  | 'staff'
  | 'audit'
  | 'settings';

export type ProductCategory =
  | 'GLP_P13'
  | 'GLP_P20'
  | 'GLP_P45'
  | 'AGUA'
  | 'GARRAFA'
  | 'REGULADOR'
  | 'MANGUEIRA'
  | 'KIT_INSTALACAO'
  | 'VASILHAME'
  | 'ACESSORIO'
  | 'OUTRO';

export type MovementType =
  | 'ENTRADA'
  | 'SAIDA'
  | 'DEVOLUCAO'
  | 'AJUSTE'
  | 'INVENTARIO'
  | 'ESTORNO'
  | 'TROCA_VASILHAME';

export type ContainerState =
  | 'CHEIO'
  | 'VAZIO'
  | 'DANIFICADO'
  | 'MANUTENCAO'
  | 'COM_CLIENTE'
  | 'COM_FORNECEDOR'
  | 'UNITARIO';

export type PaymentMethod =
  | 'DINHEIRO'
  | 'PIX'
  | 'DEBITO'
  | 'CREDITO'
  | 'TRANSFERENCIA';

export type SaleChannel = 'PRESENCIAL' | 'ENTREGA' | 'WHATSAPP';

export type DeliveryStatus =
  | 'AGUARDANDO'
  | 'EM_SEPARACAO'
  | 'PRONTO_DESPACHO'
  | 'SAIU_ENTREGA'
  | 'EM_ROTA'
  | 'ENTREGUE'
  | 'TENTATIVA_SEM_SUCESSO'
  | 'CANCELADO';

export type FinancialCategory =
  | 'FORNECEDOR'
  | 'ALUGUEL'
  | 'ENERGIA'
  | 'AGUA'
  | 'COMBUSTIVEL'
  | 'MANUTENCAO'
  | 'VENDA_PRAZO'
  | 'OUTRAS_DESPESAS'
  | 'OUTRAS_RECEITAS';

export type FiscalModel = '55' | '65' | 'ENTRADA';
export type FiscalEnvironment = 'HOMOLOGACAO' | 'PRODUCAO';
export type FiscalStatus =
  | 'PENDENTE'
  | 'PROCESSANDO'
  | 'AUTORIZADO'
  | 'REJEITADO'
  | 'CANCELADO'
  | 'CONTINGENCIA';

export type MarketingChannel =
  | 'GOOGLE_ADS'
  | 'META_ADS'
  | 'WHATSAPP'
  | 'QR_CODE'
  | 'LOCAL';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  branchId: string;
  active: boolean;
  lastActivityAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface BranchConfig {
  id: string;
  companyName: string;
  branchName: string;
  cnpj?: string;
  stateRegistration?: string;
  taxRegime: 'SIMPLES_NACIONAL' | 'LUCRO_PRESUMIDO' | 'LUCRO_REAL' | 'NAO_DEFINIDO';
  cnae?: string;
  address?: string;
  city?: string;
  uf?: string;
  phone?: string;
  fiscalEnvironment: FiscalEnvironment;
  fiscalValidated: boolean;
  fiscalProvider?: string;
  defaultNcm?: string;
  defaultCfop?: string;
  defaultCest?: string;
  defaultCsosn?: string;
  defaultCardFee?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Product {
  id: string;
  branchId: string;
  name: string;
  sku: string;
  barcode?: string;
  category: ProductCategory;
  costPrice: number;
  salePrice: number;
  minStock: number;
  unit: string;
  status: 'ATIVO' | 'INATIVO';
  isCylinderControlled: boolean;
  fullQty: number;
  emptyQty: number;
  damagedQty: number;
  maintenanceQty: number;
  withCustomersQty: number;
  withSuppliersQty: number;
  depotOwnedQty: number;
  thirdPartyQty: number;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StockMovement {
  id: string;
  branchId: string;
  productId: string;
  productName: string;
  movementType: MovementType;
  containerState: ContainerState;
  quantity: number;
  origin: string;
  destination: string;
  reason: string;
  userId: string;
  userName: string;
  referenceId?: string;
  isDemo: boolean;
  createdAt: Timestamp;
}

export interface Customer {
  id: string;
  branchId: string;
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
  lastPurchaseAt?: string;
  totalSpent: number;
  ordersCount: number;
  active: boolean;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Supplier {
  id: string;
  branchId: string;
  name: string;
  cnpj: string;
  phone: string;
  email?: string;
  address?: string;
  contactName?: string;
  active: boolean;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
}

export interface Purchase {
  id: string;
  branchId: string;
  supplierId: string;
  supplierName: string;
  invoiceNumber?: string;
  status: 'PENDENTE' | 'RECEBIDA' | 'CANCELADA';
  items: PurchaseItem[];
  totalAmount: number;
  notes?: string;
  createdBy: string;
  receivedBy?: string;
  receivedAt?: string;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CashRegister {
  id: string;
  branchId: string;
  operatorId: string;
  operatorName: string;
  status: 'ABERTO' | 'FECHADO';
  openingBalance: number;
  closingBalanceDeclared?: number;
  expectedBalance: number;
  difference?: number;
  totalIn: number;
  totalOut: number;
  notes?: string;
  openedAt: Timestamp;
  closedAt?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CashMovement {
  id: string;
  branchId: string;
  registerId: string;
  type: 'ENTRADA' | 'SAIDA' | 'SANGRIA' | 'REFORCO' | 'ESTORNO';
  paymentMethod: PaymentMethod;
  amount: number;
  description: string;
  referenceId?: string;
  userId: string;
  userName: string;
  createdAt: Timestamp;
}

export interface SaleItem {
  productId: string;
  productName: string;
  sku: string;
  category: ProductCategory;
  isCylinderControlled: boolean;
  exchangeEmptyCylinder: boolean;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  totalPrice: number;
}

export interface SalePaymentSplit {
  method: PaymentMethod;
  amount: number;
  cardFee?: number;
}

export interface Sale {
  id: string;
  branchId: string;
  saleNumber: string;
  channel: SaleChannel;
  customerId?: string;
  customerName: string;
  customerSegment: 'RESIDENCIAL' | 'COMERCIAL';
  sellerId: string;
  sellerName: string;
  registerId?: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  cardFeeTotal?: number;
  netTotal?: number;
  costTotal: number;
  payments: SalePaymentSplit[];
  paymentStatus: 'PAGO' | 'PENDENTE' | 'PARCIAL' | 'ESTORNADO';
  status: 'CONFIRMADA' | 'CANCELADA';
  cancelReason?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  notes?: string;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DeliveryOrder {
  id: string;
  branchId: string;
  saleId: string;
  saleNumber: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  address: string;
  neighborhood: string;
  city: string;
  driverId?: string;
  driverName?: string;
  status: DeliveryStatus;
  itemsSummary: string;
  totalAmount: number;
  locationConsent: boolean;
  lat?: number;
  lng?: number;
  proofNote?: string;
  receiverName?: string;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DeliveryEvent {
  id: string;
  branchId: string;
  deliveryId: string;
  status: DeliveryStatus;
  note: string;
  lat?: number;
  lng?: number;
  userId: string;
  userName: string;
  createdAt: Timestamp;
}

export interface FinancialEntry {
  id: string;
  branchId: string;
  kind: 'PAGAR' | 'RECEBER';
  category: FinancialCategory;
  description: string;
  counterpartyName: string;
  referenceId?: string;
  amount: number;
  dueDate: string;
  paidAt?: string;
  status: 'PENDENTE' | 'PAGO' | 'ATRASADO' | 'CANCELADO';
  paymentMethod?: string;
  cardFeeAmount?: number;
  createdBy: string;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface FiscalDocument {
  id: string;
  branchId: string;
  saleId: string;
  saleNumber: string;
  model: FiscalModel;
  environment: FiscalEnvironment;
  status: FiscalStatus;
  series?: string;
  number?: string;
  accessKey?: string;
  protocol?: string;
  totalAmount: number;
  rejectionReason?: string;
  providerName?: string;
  createdBy: string;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MarketingCampaign {
  id: string;
  branchId: string;
  name: string;
  channel: MarketingChannel;
  utmSource?: string;
  utmCampaign?: string;
  budget: number;
  leadsCount: number;
  convertedOrders: number;
  revenueGenerated: number;
  active: boolean;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type VehicleType = 'MOTO' | 'UTILITARIO' | 'CAMINHAO_LEVE' | 'CAMINHAO' | 'CARRO';
export type VehicleStatus = 'ATIVO' | 'EM_MANUTENCAO' | 'INATIVO';
export type FleetLogType = 'ABASTECIMENTO' | 'MANUTENCAO' | 'TROCA_OLEO' | 'PNEUS' | 'DOCUMENTACAO';

export interface FleetVehicle {
  id: string;
  branchId: string;
  plate: string;
  model: string;
  vehicleType: VehicleType;
  year: number;
  currentKm: number;
  capacityCylinders: number;
  driverId?: string;
  driverName?: string;
  status: VehicleStatus;
  notes?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface FleetLog {
  id: string;
  branchId: string;
  vehicleId: string;
  vehiclePlate: string;
  logType: FleetLogType;
  odometerKm: number;
  liters?: number;
  costAmount: number;
  description: string;
  supplierOrStation: string;
  date: string;
  financialEntryId?: string;
  userId: string;
  userName: string;
  createdAt: Timestamp;
}

export interface DailySheetDriverSlot {
  driverId?: string;
  driverName: string;
  p13Out: number;
  p13Return: number;
  p20Out: number;
  p20Return: number;
  p45Out: number;
  p45Return: number;
  aguaOut: number;
  aguaReturn: number;
  regulatorsOut: number;
  regulatorsReturn: number;
  kitClickOut: number;
  kitClickReturn: number;
  salesTotal: number;
  profitTotal: number;
}

export interface DailySheetStockLine {
  key: 'P13' | 'P20' | 'P45' | 'AGUA' | 'REGULADORES' | 'KIT_CLICK';
  label: string;
  initialFull: number;
  initialEmpty: number;
  finalFull: number;
  finalEmpty: number;
  entriesQty: number;
}

export interface DailySheet {
  id: string;
  branchId: string;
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
  closedById?: string;
  closedByName?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AuditLog {
  id: string;
  branchId: string;
  userId: string;
  userName: string;
  userRole: string;
  operation: string;
  tableName: string;
  recordId: string;
  beforeSummary?: string;
  afterSummary?: string;
  reason: string;
  createdAt: Timestamp;
}
