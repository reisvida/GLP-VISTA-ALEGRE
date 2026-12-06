import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { toDate } from '../lib/formatters';
import { DEFAULT_BRANCH_ID } from '../services/erpTransactions';
import {
  AuditLog,
  CashMovement,
  CashRegister,
  Customer,
  DailySheet,
  DeliveryEvent,
  DeliveryOrder,
  FinancialEntry,
  FiscalDocument,
  FleetLog,
  FleetVehicle,
  MarketingCampaign,
  Product,
  Purchase,
  Sale,
  StockMovement,
  Supplier,
  UserProfile,
} from '../types/erp';
import { useAuth } from './AuthContext';

interface ErpDataContextValue {
  staff: UserProfile[];
  products: Product[];
  stockMovements: StockMovement[];
  customers: Customer[];
  suppliers: Supplier[];
  purchases: Purchase[];
  cashRegisters: CashRegister[];
  cashMovements: CashMovement[];
  sales: Sale[];
  deliveries: DeliveryOrder[];
  deliveryEvents: DeliveryEvent[];
  financialEntries: FinancialEntry[];
  fiscalDocuments: FiscalDocument[];
  campaigns: MarketingCampaign[];
  fleetVehicles: FleetVehicle[];
  fleetLogs: FleetLog[];
  dailySheets: DailySheet[];
  auditLogs: AuditLog[];
  activeRegister: CashRegister | null;
  loadingData: boolean;
}

const ErpDataContext = createContext<ErpDataContextValue | null>(null);

function sortByCreatedDesc<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = toDate(a.createdAt)?.getTime() ?? 0;
    const tb = toDate(b.createdAt)?.getTime() ?? 0;
    return tb - ta;
  });
}

export function ErpDataProvider({ children }: { children: React.ReactNode }) {
  const { authReady, firebaseUser, effectiveRole } = useAuth();
  const [loadingData, setLoadingData] = useState(true);

  const [staff, setStaff] = useState<UserProfile[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [cashRegisters, setCashRegisters] = useState<CashRegister[]>([]);
  const [cashMovements, setCashMovements] = useState<CashMovement[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryOrder[]>([]);
  const [deliveryEvents, setDeliveryEvents] = useState<DeliveryEvent[]>([]);
  const [financialEntries, setFinancialEntries] = useState<FinancialEntry[]>([]);
  const [fiscalDocuments, setFiscalDocuments] = useState<FiscalDocument[]>([]);
  const [campaigns, setCampaigns] = useState<MarketingCampaign[]>([]);
  const [fleetVehicles, setFleetVehicles] = useState<FleetVehicle[]>([]);
  const [fleetLogs, setFleetLogs] = useState<FleetLog[]>([]);
  const [dailySheets, setDailySheets] = useState<DailySheet[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    if (!authReady || !firebaseUser || effectiveRole === 'PENDING') {
      setStaff([]);
      setProducts([]);
      setStockMovements([]);
      setCustomers([]);
      setSuppliers([]);
      setPurchases([]);
      setCashRegisters([]);
      setCashMovements([]);
      setSales([]);
      setDeliveries([]);
      setDeliveryEvents([]);
      setFinancialEntries([]);
      setFiscalDocuments([]);
      setCampaigns([]);
      setFleetVehicles([]);
      setFleetLogs([]);
      setDailySheets([]);
      setAuditLogs([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    const unsubs: (() => void)[] = [];
    const uid = firebaseUser.uid;
    const role = effectiveRole;

    const subscribe = <T,>(
      colName: string,
      qRef: ReturnType<typeof query>,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sort = true,
    ) => {
      const unsub = onSnapshot(
        qRef,
        (snap) => {
          const list = snap.docs.map((d) => d.data() as T);
          setter(sort ? (sortByCreatedDesc(list as { createdAt?: unknown }[]) as T[]) : list);
          setLoadingData(false);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, colName);
        },
      );
      unsubs.push(unsub);
    };

    const branchWhere = where('branchId', '==', DEFAULT_BRANCH_ID);

    // Produtos: todos os funcionários ativos
    subscribe<Product>(
      'products',
      query(collection(db, 'products'), branchWhere, limit(150)),
      setProducts,
    );

    if (role === 'OWNER' || role === 'MANAGER') {
      subscribe<UserProfile>(
        'users',
        query(collection(db, 'users'), limit(100)),
        setStaff,
      );
      subscribe<AuditLog>(
        'audit_logs',
        query(collection(db, 'audit_logs'), branchWhere, limit(200)),
        setAuditLogs,
      );
    }

    if (role !== 'DRIVER') {
      subscribe<StockMovement>(
        'stock_movements',
        query(collection(db, 'stock_movements'), branchWhere, limit(200)),
        setStockMovements,
      );
    }

    if (['OWNER', 'MANAGER', 'CASHIER', 'SALESPERSON', 'DRIVER'].includes(role)) {
      subscribe<Customer>(
        'customers',
        query(collection(db, 'customers'), branchWhere, limit(200)),
        setCustomers,
      );
    }

    if (['OWNER', 'MANAGER', 'STOCK', 'CASHIER'].includes(role)) {
      subscribe<Supplier>(
        'suppliers',
        query(collection(db, 'suppliers'), branchWhere, limit(120)),
        setSuppliers,
      );
      subscribe<Purchase>(
        'purchases',
        query(collection(db, 'purchases'), branchWhere, limit(150)),
        setPurchases,
      );
    }

    if (['OWNER', 'MANAGER', 'CASHIER', 'SALESPERSON'].includes(role)) {
      subscribe<CashRegister>(
        'cash_registers',
        query(collection(db, 'cash_registers'), branchWhere, limit(100)),
        setCashRegisters,
      );
      subscribe<Sale>(
        'sales',
        query(collection(db, 'sales'), branchWhere, limit(200)),
        setSales,
      );
      subscribe<DeliveryOrder>(
        'delivery_orders',
        query(collection(db, 'delivery_orders'), branchWhere, limit(150)),
        setDeliveries,
      );
      subscribe<DeliveryEvent>(
        'delivery_events',
        query(collection(db, 'delivery_events'), branchWhere, limit(200)),
        setDeliveryEvents,
      );
    } else if (role === 'DRIVER') {
      subscribe<DeliveryOrder>(
        'delivery_orders',
        query(collection(db, 'delivery_orders'), where('driverId', '==', uid), limit(100)),
        setDeliveries,
      );
      subscribe<DeliveryEvent>(
        'delivery_events',
        query(collection(db, 'delivery_events'), where('userId', '==', uid), limit(150)),
        setDeliveryEvents,
      );
    }

    if (['OWNER', 'MANAGER', 'CASHIER'].includes(role)) {
      subscribe<CashMovement>(
        'cash_movements',
        query(collection(db, 'cash_movements'), branchWhere, limit(200)),
        setCashMovements,
      );
      subscribe<FinancialEntry>(
        'financial_entries',
        query(collection(db, 'financial_entries'), branchWhere, limit(200)),
        setFinancialEntries,
      );
      subscribe<FiscalDocument>(
        'fiscal_documents',
        query(collection(db, 'fiscal_documents'), branchWhere, limit(150)),
        setFiscalDocuments,
      );
      subscribe<DailySheet>(
        'daily_sheets',
        query(collection(db, 'daily_sheets'), branchWhere, limit(90)),
        setDailySheets,
      );
    }

    if (['OWNER', 'MANAGER', 'SALESPERSON'].includes(role)) {
      subscribe<MarketingCampaign>(
        'marketing_campaigns',
        query(collection(db, 'marketing_campaigns'), branchWhere, limit(100)),
        setCampaigns,
      );
    }

    if (['OWNER', 'MANAGER', 'CASHIER', 'SALESPERSON', 'DRIVER'].includes(role)) {
      subscribe<FleetVehicle>(
        'fleet_vehicles',
        query(collection(db, 'fleet_vehicles'), branchWhere, limit(60)),
        setFleetVehicles,
      );
    }

    if (['OWNER', 'MANAGER', 'CASHIER', 'DRIVER'].includes(role)) {
      subscribe<FleetLog>(
        'fleet_logs',
        query(collection(db, 'fleet_logs'), branchWhere, limit(150)),
        setFleetLogs,
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, effectiveRole]);

  const onlyReal = <T extends { isDemo?: boolean }>(items: T[]): T[] =>
    items.filter((item) => !item.isDemo);

  const filteredProducts = useMemo(() => onlyReal(products), [products]);
  const filteredMovements = useMemo(() => onlyReal(stockMovements), [stockMovements]);
  const filteredCustomers = useMemo(() => onlyReal(customers), [customers]);
  const filteredSuppliers = useMemo(() => onlyReal(suppliers), [suppliers]);
  const filteredPurchases = useMemo(() => onlyReal(purchases), [purchases]);
  const filteredSales = useMemo(() => onlyReal(sales), [sales]);
  const filteredDeliveries = useMemo(() => onlyReal(deliveries), [deliveries]);
  const filteredFinancial = useMemo(() => onlyReal(financialEntries), [financialEntries]);
  const filteredFiscal = useMemo(() => onlyReal(fiscalDocuments), [fiscalDocuments]);
  const filteredCampaigns = useMemo(() => onlyReal(campaigns), [campaigns]);

  const activeRegister = useMemo(
    () => cashRegisters.find((r) => r.status === 'ABERTO') ?? null,
    [cashRegisters],
  );

  return (
    <ErpDataContext.Provider
      value={{
        staff,
        products: filteredProducts,
        stockMovements: filteredMovements,
        customers: filteredCustomers,
        suppliers: filteredSuppliers,
        purchases: filteredPurchases,
        cashRegisters,
        cashMovements,
        sales: filteredSales,
        deliveries: filteredDeliveries,
        deliveryEvents,
        financialEntries: filteredFinancial,
        fiscalDocuments: filteredFiscal,
        campaigns: filteredCampaigns,
        fleetVehicles,
        fleetLogs,
        dailySheets,
        auditLogs,
        activeRegister,
        loadingData,
      }}
    >
      {children}
    </ErpDataContext.Provider>
  );
}

export function useErpData(): ErpDataContextValue {
  const ctx = useContext(ErpDataContext);
  if (!ctx) throw new Error('useErpData deve ser usado dentro de ErpDataProvider');
  return ctx;
}
