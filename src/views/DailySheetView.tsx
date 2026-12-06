import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Truck,
  X,
} from 'lucide-react';
import { ProductEntryModal } from '../components/stock/ProductEntryModal';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, formatDateBR, getSaleNetProfit, roundMoney, toSaoPauloDateKey } from '../lib/formatters';
import { exportCSV, exportDailySheetPDF } from '../lib/pdfExport';
import { createFinancialEntryTx, saveDailySheetTx } from '../services/erpTransactions';
import {
  DailySheetDriverSlot,
  DailySheetStockLine,
  FinancialCategory,
  ProductCategory,
} from '../types/erp';

type StockLineKey = DailySheetStockLine['key'];

const STOCK_KEYS: { key: StockLineKey; label: string; categories: ProductCategory[] }[] = [
  { key: 'P13', label: 'P13', categories: ['GLP_P13'] },
  { key: 'P20', label: 'P20', categories: ['GLP_P20'] },
  { key: 'P45', label: 'P45', categories: ['GLP_P45'] },
  { key: 'AGUA', label: 'ÁGUA', categories: ['AGUA'] },
  { key: 'REGULADORES', label: 'REGULADORES', categories: ['REGULADOR'] },
  { key: 'KIT_CLICK', label: 'KIT CLICK', categories: ['KIT_INSTALACAO'] },
];

const PAYMENT_SHORT: Record<string, string> = {
  DINHEIRO: 'DIN',
  PIX: 'PIX',
  DEBITO: 'DÉB',
  CREDITO: 'CRÉD',
  TRANSFERENCIA: 'TED',
};

function emptyDriverSlot(name = '', driverId?: string): DailySheetDriverSlot {
  return {
    driverId,
    driverName: name,
    p13Out: 0,
    p13Return: 0,
    p20Out: 0,
    p20Return: 0,
    p45Out: 0,
    p45Return: 0,
    aguaOut: 0,
    aguaReturn: 0,
    regulatorsOut: 0,
    regulatorsReturn: 0,
    kitClickOut: 0,
    kitClickReturn: 0,
    salesTotal: 0,
    profitTotal: 0,
  };
}

export function DailySheetView() {
  const { profile, branch } = useAuth();
  const {
    products,
    stockMovements,
    sales,
    deliveries,
    financialEntries,
    cashMovements,
    fleetLogs,
    staff,
    dailySheets,
  } = useErpData();

  const todayKey = toSaoPauloDateKey(new Date()) || new Date().toISOString().slice(0, 10);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [unitName, setUnitName] = useState(branch?.branchName || 'Vista Alegre Gás');
  const [status, setStatus] = useState<'ABERTA' | 'FECHADA'>('ABERTA');

  const [portariaPrice, setPortariaPrice] = useState('0');
  const [portariaP13Qty, setPortariaP13Qty] = useState('0');
  const [portariaProfit, setPortariaProfit] = useState('0');
  const [stockLines, setStockLines] = useState<DailySheetStockLine[]>([]);
  const [drivers, setDrivers] = useState<DailySheetDriverSlot[]>([
    emptyDriverSlot(),
    emptyDriverSlot(),
    emptyDriverSlot(),
  ]);
  const [comodatoNotes, setComodatoNotes] = useState('');
  const [notes, setNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [syncAfterEntry, setSyncAfterEntry] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    category: 'OUTRAS_DESPESAS' as FinancialCategory,
    description: '',
    counterpartyName: 'Caixa / Despesa do Dia',
    amount: '',
  });

  const savedSheet = useMemo(
    () => dailySheets.find((s) => s.date === selectedDate) ?? null,
    [dailySheets, selectedDate],
  );

  const daySales = useMemo(
    () =>
      sales.filter(
        (s) => s.status === 'CONFIRMADA' && toSaoPauloDateKey(s.createdAt) === selectedDate,
      ),
    [sales, selectedDate],
  );

  const dayDeliveries = useMemo(() => {
    const map = new Map(deliveries.map((d) => [d.saleId, d]));
    return map;
  }, [deliveries]);

  const dayExpenses = useMemo(() => {
    const list: { id: string; source: string; description: string; amount: number }[] = [];
    const coveredFleetLogIds = new Set<string>();

    for (const f of financialEntries) {
      if (f.kind !== 'PAGAR' || f.status === 'CANCELADO') continue;
      const dKey = f.paidAt ? toSaoPauloDateKey(f.paidAt) : f.dueDate || toSaoPauloDateKey(f.createdAt);
      if (dKey === selectedDate) {
        if (f.referenceId) coveredFleetLogIds.add(f.referenceId);
        list.push({
          id: f.id,
          source: 'Financeiro',
          description: `${f.category} · ${f.description}`,
          amount: roundMoney(f.amount + (f.cardFeeAmount || 0)),
        });
      }
    }

    for (const cm of cashMovements) {
      if ((cm.type === 'SAIDA' || cm.type === 'SANGRIA') && toSaoPauloDateKey(cm.createdAt) === selectedDate) {
        if (cm.referenceId && list.some((x) => x.id === cm.referenceId)) continue;
        list.push({
          id: cm.id,
          source: 'Caixa',
          description: `${cm.type} (${cm.paymentMethod}) · ${cm.description}`,
          amount: roundMoney(cm.amount),
        });
      }
    }

    for (const fl of fleetLogs) {
      if (fl.date === selectedDate && fl.costAmount > 0 && !coveredFleetLogIds.has(fl.id)) {
        list.push({
          id: fl.id,
          source: 'Frota',
          description: `${fl.vehiclePlate} · ${fl.description}`,
          amount: roundMoney(fl.costAmount),
        });
      }
    }

    return list;
  }, [financialEntries, cashMovements, fleetLogs, selectedDate]);

  // Cálculo automático a partir dos dados reais do ERP para a data escolhida
  const computedFromErp = useMemo(() => {
    const p13Prod = products.find((p) => p.category === 'GLP_P13' && p.status === 'ATIVO');
    const defaultP13Price = p13Prod?.salePrice ?? 0;

    // Entradas e saídas do dia por categoria
    const productCatMap = new Map(products.map((p) => [p.id, p.category]));
    const dayMovs = stockMovements.filter((m) => toSaoPauloDateKey(m.createdAt) === selectedDate);

    const nextStockLines: DailySheetStockLine[] = STOCK_KEYS.map((sk) => {
      const catProducts = products.filter((p) => sk.categories.includes(p.category));
      const finalFull = catProducts.reduce((acc, p) => acc + p.fullQty, 0);
      const finalEmpty = catProducts.reduce((acc, p) => acc + p.emptyQty, 0);

      let entriesQty = 0;
      let soldOutQty = 0;
      let returnedEmptyQty = 0;

      for (const m of dayMovs) {
        const cat = productCatMap.get(m.productId);
        if (!cat || !sk.categories.includes(cat)) continue;
        if (m.movementType === 'ENTRADA' && (m.containerState === 'CHEIO' || m.containerState === 'UNITARIO')) {
          entriesQty += m.quantity;
        }
        if (m.movementType === 'SAIDA' && (m.containerState === 'CHEIO' || m.containerState === 'UNITARIO')) {
          soldOutQty += m.quantity;
        }
        if (m.movementType === 'DEVOLUCAO' && m.containerState === 'VAZIO') {
          returnedEmptyQty += m.quantity;
        }
      }

      // Estimativa de estoque inicial no dia (se hoje: atual - entradas + saídas)
      const initialFull = selectedDate === todayKey ? Math.max(0, finalFull - entriesQty + soldOutQty) : 0;
      const initialEmpty =
        selectedDate === todayKey ? Math.max(0, finalEmpty - soldOutQty - returnedEmptyQty) : 0;

      return {
        key: sk.key,
        label: sk.label,
        initialFull,
        initialEmpty,
        finalFull: selectedDate === todayKey ? finalFull : 0,
        finalEmpty: selectedDate === todayKey ? finalEmpty : 0,
        entriesQty,
      };
    });

    // Portaria (vendas presenciais no balcão, já descontando taxa de cartão)
    const portariaSales = daySales.filter((s) => s.channel === 'PRESENCIAL');
    let p13PortariaCount = 0;
    let portariaProfitCalc = 0;
    for (const s of portariaSales) {
      portariaProfitCalc = roundMoney(portariaProfitCalc + getSaleNetProfit(s));
      for (const item of s.items) {
        if (item.category === 'GLP_P13') p13PortariaCount += item.quantity;
      }
    }

    // Entregadores do dia (a partir das entregas vinculadas às vendas do dia + cadastro de entregadores)
    const driverBuckets = new Map<string, DailySheetDriverSlot>();
    for (const s of daySales) {
      const del = dayDeliveries.get(s.id);
      if (!del) continue;
      const dKey = del.driverId || del.driverName || 'SEM_ENTREGADOR';
      const dName = del.driverName || 'Sem vínculo';
      const slot = driverBuckets.get(dKey) ?? emptyDriverSlot(dName, del.driverId);

      slot.salesTotal = roundMoney(slot.salesTotal + s.total);
      slot.profitTotal = roundMoney(slot.profitTotal + getSaleNetProfit(s));

      for (const item of s.items) {
        if (item.category === 'GLP_P13') {
          slot.p13Out += item.quantity;
          if (item.exchangeEmptyCylinder) slot.p13Return += item.quantity;
        } else if (item.category === 'GLP_P20') {
          slot.p20Out += item.quantity;
          if (item.exchangeEmptyCylinder) slot.p20Return += item.quantity;
        } else if (item.category === 'GLP_P45') {
          slot.p45Out += item.quantity;
          if (item.exchangeEmptyCylinder) slot.p45Return += item.quantity;
        } else if (item.category === 'AGUA') {
          slot.aguaOut += item.quantity;
          if (item.exchangeEmptyCylinder) slot.aguaReturn += item.quantity;
        } else if (item.category === 'REGULADOR') {
          slot.regulatorsOut += item.quantity;
        } else if (item.category === 'KIT_INSTALACAO') {
          slot.kitClickOut += item.quantity;
        }
      }
      driverBuckets.set(dKey, slot);
    }

    const activeStaffDrivers = staff.filter((u) => u.active && u.role === 'DRIVER');
    for (const drv of activeStaffDrivers) {
      if (!driverBuckets.has(drv.uid)) {
        driverBuckets.set(drv.uid, emptyDriverSlot(drv.name, drv.uid));
      }
    }

    const computedDrivers = Array.from(driverBuckets.values());
    while (computedDrivers.length < 3) {
      computedDrivers.push(emptyDriverSlot());
    }

    // Comodatos / venda sem casco no dia
    const comodatoItems: string[] = [];
    for (const s of daySales) {
      for (const item of s.items) {
        if ((item.isCylinderControlled && !item.exchangeEmptyCylinder) || item.category === 'VASILHAME') {
          comodatoItems.push(`${item.quantity}x ${item.productName} (${s.customerName} · ${formatBRL(item.totalPrice)})`);
        }
      }
    }

    return {
      defaultP13Price,
      p13PortariaCount,
      portariaProfitCalc,
      nextStockLines,
      computedDrivers: computedDrivers.slice(0, 6),
      comodatoAutoText: comodatoItems.join(' | '),
    };
  }, [products, stockMovements, daySales, dayDeliveries, staff, selectedDate, todayKey]);

  const applyErpSync = () => {
    setUnitName(branch?.branchName || 'Vista Alegre Gás');
    setPortariaPrice(String(computedFromErp.defaultP13Price));
    setPortariaP13Qty(String(computedFromErp.p13PortariaCount));
    setPortariaProfit(String(computedFromErp.portariaProfitCalc));
    setStockLines(computedFromErp.nextStockLines);
    setDrivers(computedFromErp.computedDrivers);
    if (computedFromErp.comodatoAutoText) {
      setComodatoNotes(computedFromErp.comodatoAutoText);
    }
    setFeedback('Dados sincronizados com estoque, vendas, entregas e compras do dia.');
  };

  useEffect(() => {
    if (savedSheet) {
      setUnitName(savedSheet.unitName);
      setStatus(savedSheet.status);
      setPortariaPrice(String(savedSheet.portariaPrice));
      setPortariaP13Qty(String(savedSheet.portariaP13Qty));
      setPortariaProfit(String(savedSheet.portariaProfit));
      setStockLines(savedSheet.stockLines.length > 0 ? savedSheet.stockLines : computedFromErp.nextStockLines);
      setDrivers(savedSheet.drivers.length > 0 ? savedSheet.drivers : computedFromErp.computedDrivers);
      setComodatoNotes(savedSheet.comodatoNotes || '');
      setNotes(savedSheet.notes || '');
    } else {
      setStatus('ABERTA');
      setUnitName(branch?.branchName || 'Vista Alegre Gás');
      setPortariaPrice(String(computedFromErp.defaultP13Price));
      setPortariaP13Qty(String(computedFromErp.p13PortariaCount));
      setPortariaProfit(String(computedFromErp.portariaProfitCalc));
      setStockLines(computedFromErp.nextStockLines);
      setDrivers(computedFromErp.computedDrivers);
      setComodatoNotes(computedFromErp.comodatoAutoText);
      setNotes('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, savedSheet?.id]);

  useEffect(() => {
    if (!syncAfterEntry) return;
    setStockLines(computedFromErp.nextStockLines);
    setSyncAfterEntry(false);
  }, [syncAfterEntry, computedFromErp.nextStockLines]);

  // Relatório de vendas total por linha do papel
  const salesReportSummary = useMemo(() => {
    const counts: Record<string, { label: string; qty: number; amount: number }> = {
      P13: { label: 'P13', qty: 0, amount: 0 },
      P20: { label: 'P20', qty: 0, amount: 0 },
      P45: { label: 'P45', qty: 0, amount: 0 },
      GARRAFA: { label: 'GARRAFA', qty: 0, amount: 0 },
      KIT_CLICK: { label: 'KIT CLICK', qty: 0, amount: 0 },
      AGUA: { label: 'ÁGUA', qty: 0, amount: 0 },
      VASILHAME: { label: 'VASILHAME', qty: 0, amount: 0 },
    };

    for (const s of daySales) {
      for (const item of s.items) {
        if (item.category === 'GLP_P13') {
          counts.P13.qty += item.quantity;
          counts.P13.amount = roundMoney(counts.P13.amount + item.totalPrice);
        } else if (item.category === 'GLP_P20') {
          counts.P20.qty += item.quantity;
          counts.P20.amount = roundMoney(counts.P20.amount + item.totalPrice);
        } else if (item.category === 'GLP_P45') {
          counts.P45.qty += item.quantity;
          counts.P45.amount = roundMoney(counts.P45.amount + item.totalPrice);
        } else if (item.category === 'GARRAFA') {
          counts.GARRAFA.qty += item.quantity;
          counts.GARRAFA.amount = roundMoney(counts.GARRAFA.amount + item.totalPrice);
        } else if (item.category === 'KIT_INSTALACAO' || item.category === 'REGULADOR' || item.category === 'MANGUEIRA') {
          counts.KIT_CLICK.qty += item.quantity;
          counts.KIT_CLICK.amount = roundMoney(counts.KIT_CLICK.amount + item.totalPrice);
        } else if (item.category === 'AGUA') {
          counts.AGUA.qty += item.quantity;
          counts.AGUA.amount = roundMoney(counts.AGUA.amount + item.totalPrice);
        } else if (item.category === 'VASILHAME') {
          counts.VASILHAME.qty += item.quantity;
          counts.VASILHAME.amount = roundMoney(counts.VASILHAME.amount + item.totalPrice);
        }
      }
    }

    return {
      rows: Object.values(counts),
      counts,
    };
  }, [daySales]);

  // Demais Vendas (tabela com QNT | PREÇO | PG | ENDEREÇO/CLIENTE | LUCRO)
  const demaisVendas = useMemo(
    () =>
      daySales.map((s) => {
        const del = dayDeliveries.get(s.id);
        const qty = s.items.reduce((acc, i) => acc + i.quantity, 0);
        const pgBase =
          s.payments.length > 0
            ? s.payments.map((p) => PAYMENT_SHORT[p.method] || p.method).join('+')
            : 'PRAZO';
        const pg =
          (s.cardFeeTotal || 0) > 0
            ? `${pgBase} (-${formatBRL(s.cardFeeTotal || 0)})`
            : pgBase;
        const customerOrAddress = del
          ? `${del.address} (${del.neighborhood}) — ${s.customerName}`
          : `${s.customerName} (${s.channel})`;
        return {
          id: s.id,
          saleNumber: s.saleNumber,
          qty,
          price: s.total,
          pg,
          customerOrAddress,
          profit: getSaleNetProfit(s),
        };
      }),
    [daySales, dayDeliveries],
  );

  // Totais financeiros do dia
  const totals = useMemo(() => {
    const totalSalesFromErp = roundMoney(daySales.reduce((acc, s) => acc + s.total, 0));
    const driversSalesSum = roundMoney(drivers.reduce((acc, d) => acc + (Number(d.salesTotal) || 0), 0));
    const portariaEstimatedSales = roundMoney(
      daySales.filter((s) => s.channel === 'PRESENCIAL').reduce((acc, s) => acc + s.total, 0),
    );
    const totalSalesAmount = Math.max(totalSalesFromErp, roundMoney(driversSalesSum + portariaEstimatedSales));

    const driversProfitSum = roundMoney(drivers.reduce((acc, d) => acc + (Number(d.profitTotal) || 0), 0));
    const portariaProfVal = roundMoney(Number(portariaProfit) || 0);
    const nonDeliverySalesProfit = roundMoney(
      daySales
        .filter((s) => s.channel !== 'PRESENCIAL' && !dayDeliveries.has(s.id))
        .reduce((acc, s) => acc + getSaleNetProfit(s), 0),
    );

    const totalGrossProfit = roundMoney(portariaProfVal + driversProfitSum + nonDeliverySalesProfit);
    const totalExpensesAmount = roundMoney(dayExpenses.reduce((acc, e) => acc + e.amount, 0));
    const netDayProfit = roundMoney(totalGrossProfit - totalExpensesAmount);

    return {
      totalSalesAmount,
      totalGrossProfit,
      totalExpensesAmount,
      netDayProfit,
    };
  }, [daySales, dayDeliveries, drivers, portariaProfit, dayExpenses]);

  const updateStockCell = (
    idx: number,
    field: 'initialFull' | 'initialEmpty' | 'finalFull' | 'finalEmpty' | 'entriesQty',
    val: string,
  ) => {
    const num = Math.max(0, Math.floor(Number(val) || 0));
    setStockLines((prev) => prev.map((line, i) => (i === idx ? { ...line, [field]: num } : line)));
  };

  const updateDriverField = (
    dIdx: number,
    field: keyof DailySheetDriverSlot,
    value: string,
  ) => {
    setDrivers((prev) =>
      prev.map((d, i) => {
        if (i !== dIdx) return d;
        if (field === 'driverName' || field === 'driverId') {
          return { ...d, [field]: value };
        }
        const num = field === 'salesTotal' || field === 'profitTotal'
          ? roundMoney(Number(value) || 0)
          : Math.max(0, Math.floor(Number(value) || 0));
        return { ...d, [field]: num };
      }),
    );
  };

  const getDriverPair = (d: DailySheetDriverSlot, key: StockLineKey): [keyof DailySheetDriverSlot, keyof DailySheetDriverSlot, number, number] => {
    switch (key) {
      case 'P13':
        return ['p13Out', 'p13Return', d.p13Out, d.p13Return];
      case 'P20':
        return ['p20Out', 'p20Return', d.p20Out, d.p20Return];
      case 'P45':
        return ['p45Out', 'p45Return', d.p45Out, d.p45Return];
      case 'AGUA':
        return ['aguaOut', 'aguaReturn', d.aguaOut, d.aguaReturn];
      case 'REGULADORES':
        return ['regulatorsOut', 'regulatorsReturn', d.regulatorsOut, d.regulatorsReturn];
      case 'KIT_CLICK':
        return ['kitClickOut', 'kitClickReturn', d.kitClickOut, d.kitClickReturn];
    }
  };

  const handleSaveSheet = async (targetStatus: 'ABERTA' | 'FECHADA') => {
    if (!profile) return;
    setBusy(true);
    setFeedback(null);
    try {
      await saveDailySheetTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          date: selectedDate,
          unitName,
          status: targetStatus,
          portariaPrice: Number(portariaPrice) || 0,
          portariaP13Qty: Number(portariaP13Qty) || 0,
          portariaProfit: Number(portariaProfit) || 0,
          comodatoNotes,
          notes,
          stockLines,
          drivers,
          totalSalesAmount: totals.totalSalesAmount,
          totalGrossProfit: totals.totalGrossProfit,
          totalExpensesAmount: totals.totalExpensesAmount,
          netDayProfit: totals.netDayProfit,
        },
      );
      setStatus(targetStatus);
      setFeedback(
        targetStatus === 'FECHADA'
          ? `Folha Diária de ${formatDateBR(`${selectedDate}T12:00:00`)} fechada e gravada no banco de dados!`
          : `Folha Diária de ${formatDateBR(`${selectedDate}T12:00:00`)} salva com sucesso.`,
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao salvar Folha Diária.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    try {
      await createFinancialEntryTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          kind: 'PAGAR',
          category: expenseForm.category,
          description: expenseForm.description,
          counterpartyName: expenseForm.counterpartyName,
          amount: Number(expenseForm.amount),
          dueDate: selectedDate,
        },
      );
      setExpenseModalOpen(false);
      setExpenseForm({
        category: 'OUTRAS_DESPESAS',
        description: '',
        counterpartyName: 'Caixa / Despesa do Dia',
        amount: '',
      });
      setFeedback('Despesa lançada no financeiro e somada na Folha Diária.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao lançar despesa.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho estilo Folha Diária */}
      <div className="bg-[#10243A] text-white rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 text-[11px] font-bold bg-[#F47721] text-white rounded">
              BOAS VENDAS!
            </span>
            <span className="text-xs text-slate-300 font-medium">
              Folha Diária de Controle do Depósito
            </span>
            {status === 'FECHADA' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-[#16A36A] text-white rounded">
                <Lock className="w-3 h-3" /> DIA FECHADO
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-300">UNIDADE:</span>
              <input
                type="text"
                value={unitName}
                onChange={(e) => setUnitName(e.target.value)}
                className="px-2.5 py-1 text-xs font-semibold bg-white/10 border border-white/20 rounded text-white focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-300">DATA:</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-2.5 py-1 text-xs font-semibold bg-white text-[#10243A] rounded"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEntryModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold bg-[#F47721] hover:bg-[#DC6616] text-white rounded-lg cursor-pointer"
          >
            <Truck className="w-3.5 h-3.5" /> Entrada de Produto
          </button>
          <button
            type="button"
            onClick={applyErpSync}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Sincronizar Sistema
          </button>
          <button
            type="button"
            onClick={() =>
              exportDailySheetPDF({
                date: selectedDate,
                unitName,
                status,
                portariaPrice: Number(portariaPrice) || 0,
                portariaP13Qty: Number(portariaP13Qty) || 0,
                portariaProfit: Number(portariaProfit) || 0,
                stockLines,
                drivers,
                salesSummaryRows: salesReportSummary.rows,
                demaisVendas: demaisVendas.map((d) => ({
                  qty: d.qty,
                  price: d.price,
                  pg: d.pg,
                  customerOrAddress: d.customerOrAddress,
                  profit: d.profit,
                })),
                expenses: dayExpenses.map((e) => ({ description: e.description, amount: e.amount })),
                comodatoNotes,
                notes,
                totalSalesAmount: totals.totalSalesAmount,
                totalGrossProfit: totals.totalGrossProfit,
                totalExpensesAmount: totals.totalExpensesAmount,
                netDayProfit: totals.netDayProfit,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white text-[#10243A] hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" /> Imprimir / PDF Folha
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSaveSheet('ABERTA')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1769AA] hover:bg-[#13558A] text-white rounded-lg cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" /> Salvar Rascunho
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSaveSheet('FECHADA')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-[#16A36A] hover:bg-[#15803D] text-white rounded-lg cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Fechar Dia
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-[#1769AA]/10 border border-[#1769AA]/25 rounded-lg text-xs text-[#10243A] font-medium">
          {feedback}
        </div>
      )}

      {/* 1. ESTOQUE INICIAL / FINAL (CHEIO / VAZIO) + ENTRADAS + ENTREGADORES */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#1769AA]" />
            <h3 className="text-xs font-bold text-[#10243A]">
              ESTOQUE INICIAL / FINAL (CHEIO · VAZIO), ENTRADA DE PRODUTO E ACERTO POR ENTREGADOR (SAÍDA / RETORNO)
            </h3>
          </div>
          {drivers.length < 6 && (
            <button
              type="button"
              onClick={() => setDrivers([...drivers, emptyDriverSlot()])}
              className="text-xs font-medium text-[#1769AA] hover:underline cursor-pointer"
            >
              + Adicionar Entregador
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
              <tr>
                <th className="text-left px-3 py-2.5 font-bold text-[#10243A] border-r border-[#E2E8F0]">
                  PRODUTO
                </th>
                <th className="text-center px-2 py-2.5 font-semibold border-r border-[#E2E8F0]">
                  EST. INICIAL<br />
                  <span className="text-[10px] font-normal">CHEIO / VAZIO</span>
                </th>
                <th className="text-center px-2 py-2.5 font-semibold border-r border-[#E2E8F0]">
                  EST. FINAL<br />
                  <span className="text-[10px] font-normal">CHEIO / VAZIO</span>
                </th>
                <th className="text-center px-2 py-2.5 font-semibold border-r border-[#E2E8F0]">
                  ENTRADA<br />
                  <span className="text-[10px] font-normal">NO DIA</span>
                </th>
                {drivers.map((d, dIdx) => (
                  <th key={dIdx} className="text-center px-2 py-2 font-semibold border-r border-[#E2E8F0] min-w-[130px]">
                    <div className="flex items-center gap-1 justify-center">
                      <span className="text-[10px] text-[#64748B]">ENTR:</span>
                      <input
                        type="text"
                        value={d.driverName}
                        onChange={(e) => updateDriverField(dIdx, 'driverName', e.target.value)}
                        placeholder={`Entregador ${dIdx + 1}`}
                        className="w-24 px-1.5 py-0.5 text-[11px] font-semibold border border-[#CBD5E1] rounded bg-white text-[#10243A]"
                      />
                    </div>
                    <span className="text-[10px] font-normal text-[#64748B]">Saída / Retorno</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {stockLines.map((line, idx) => (
                <tr key={line.key} className="hover:bg-[#F8FAFC]">
                  <td className="px-3 py-2 font-bold text-[#10243A] border-r border-[#E2E8F0] whitespace-nowrap">
                    {line.label}
                  </td>
                  <td className="px-2 py-1.5 border-r border-[#E2E8F0]">
                    <div className="flex items-center justify-center gap-1">
                      <input
                        type="number"
                        min="0"
                        value={line.initialFull}
                        onChange={(e) => updateStockCell(idx, 'initialFull', e.target.value)}
                        className="w-12 px-1 py-1 text-center border border-[#CBD5E1] rounded font-mono-tabular"
                        title="Cheio inicial"
                      />
                      <span className="text-[#94A3B8]">/</span>
                      <input
                        type="number"
                        min="0"
                        value={line.initialEmpty}
                        onChange={(e) => updateStockCell(idx, 'initialEmpty', e.target.value)}
                        className="w-12 px-1 py-1 text-center border border-[#CBD5E1] rounded font-mono-tabular"
                        title="Vazio inicial"
                      />
                    </div>
                  </td>
                  <td className="px-2 py-1.5 border-r border-[#E2E8F0]">
                    <div className="flex items-center justify-center gap-1">
                      <input
                        type="number"
                        min="0"
                        value={line.finalFull}
                        onChange={(e) => updateStockCell(idx, 'finalFull', e.target.value)}
                        className="w-12 px-1 py-1 text-center border border-[#CBD5E1] rounded font-mono-tabular"
                        title="Cheio final"
                      />
                      <span className="text-[#94A3B8]">/</span>
                      <input
                        type="number"
                        min="0"
                        value={line.finalEmpty}
                        onChange={(e) => updateStockCell(idx, 'finalEmpty', e.target.value)}
                        className="w-12 px-1 py-1 text-center border border-[#CBD5E1] rounded font-mono-tabular"
                        title="Vazio final"
                      />
                    </div>
                  </td>
                  <td className="px-2 py-1.5 border-r border-[#E2E8F0] text-center">
                    <input
                      type="number"
                      min="0"
                      value={line.entriesQty}
                      onChange={(e) => updateStockCell(idx, 'entriesQty', e.target.value)}
                      className="w-14 px-1 py-1 text-center border border-[#CBD5E1] rounded font-mono-tabular bg-[#F8FAFC]"
                    />
                  </td>
                  {drivers.map((d, dIdx) => {
                    const [outKey, retKey, outVal, retVal] = getDriverPair(d, line.key);
                    return (
                      <td key={dIdx} className="px-2 py-1.5 border-r border-[#E2E8F0]">
                        <div className="flex items-center justify-center gap-1">
                          <input
                            type="number"
                            min="0"
                            value={outVal}
                            onChange={(e) => updateDriverField(dIdx, outKey, e.target.value)}
                            className="w-11 px-1 py-1 text-center border border-[#CBD5E1] rounded font-mono-tabular"
                            title="Saída com entregador"
                          />
                          <span className="text-[#94A3B8]">/</span>
                          <input
                            type="number"
                            min="0"
                            value={retVal}
                            onChange={(e) => updateDriverField(dIdx, retKey, e.target.value)}
                            className="w-11 px-1 py-1 text-center border border-[#CBD5E1] rounded font-mono-tabular"
                            title="Retorno"
                          />
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-[#F8FAFC] border-t-2 border-[#CBD5E1]">
              <tr>
                <td colSpan={4} className="px-3 py-2.5 text-right font-bold text-[#10243A] border-r border-[#E2E8F0]">
                  VENDAS | LUCRO POR ENTREGADOR (R$)
                </td>
                {drivers.map((d, dIdx) => (
                  <td key={dIdx} className="px-2 py-2 border-r border-[#E2E8F0]">
                    <div className="grid grid-cols-2 gap-1 text-[10px]">
                      <div>
                        <span className="block text-[#64748B]">VENDAS</span>
                        <input
                          type="number"
                          step="0.01"
                          value={d.salesTotal}
                          onChange={(e) => updateDriverField(dIdx, 'salesTotal', e.target.value)}
                          className="w-full px-1 py-1 border border-[#CBD5E1] rounded font-mono-tabular font-semibold bg-white"
                        />
                      </div>
                      <div>
                        <span className="block text-[#16A36A] font-semibold">LUCRO</span>
                        <input
                          type="number"
                          step="0.01"
                          value={d.profitTotal}
                          onChange={(e) => updateDriverField(dIdx, 'profitTotal', e.target.value)}
                          className="w-full px-1 py-1 border border-[#16A36A]/40 rounded font-mono-tabular font-bold text-[#16A36A] bg-white"
                        />
                      </div>
                    </div>
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* 2. PORTARIA + COMODATO/VASILHAMES + RELATÓRIO DE VENDAS TOTAL */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Portaria + Comodato */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
            <h3 className="text-xs font-bold text-[#10243A] border-b border-[#E2E8F0] pb-2">
              PORTARIA (VENDA NO BALCÃO)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block text-[#64748B] font-medium mb-1">
                  PREÇO PRATICADO NA PORTARIA (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={portariaPrice}
                  onChange={(e) => setPortariaPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-bold font-mono-tabular border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#64748B] font-medium mb-1">TOTAL P13 (PORTARIA)</label>
                <input
                  type="number"
                  min="0"
                  value={portariaP13Qty}
                  onChange={(e) => setPortariaP13Qty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-bold font-mono-tabular border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#16A36A] font-semibold mb-1">LUCRO DA PORTARIA (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={portariaProfit}
                  onChange={(e) => setPortariaProfit(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-bold font-mono-tabular text-[#16A36A] border border-[#16A36A]/40 rounded-lg bg-[#16A36A]/5"
                />
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <h3 className="text-xs font-bold text-[#10243A]">
                ENTRADA DE PRODUTO (CARGA DO DIA)
              </h3>
              <button
                type="button"
                onClick={() => setEntryModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-[#16A36A] text-white rounded-md hover:bg-[#15803D] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Lançar Entrada
              </button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs">
              {stockLines.map((line) => (
                <div
                  key={line.key}
                  className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-center"
                >
                  <span className="block text-[10px] font-bold text-[#64748B]">{line.label}</span>
                  <span className="text-base font-bold font-mono-tabular text-[#16A36A]">
                    +{line.entriesQty}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
            <h3 className="text-xs font-bold text-[#10243A] border-b border-[#E2E8F0] pb-2">
              COMODATO E VENDAS DE VASILHAMES
            </h3>
            <textarea
              rows={3}
              value={comodatoNotes}
              onChange={(e) => setComodatoNotes(e.target.value)}
              placeholder="Vendas sem retorno de casco (comodato) e vendas avulsas de vasilhame..."
              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
            />
          </div>
        </div>

        {/* Relatório de Vendas Total */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0]">
            <h3 className="text-xs font-bold text-[#10243A]">RELATÓRIO DE VENDAS — TOTAL DO DIA</h3>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="text-left px-4 py-2 font-medium">ITEM</th>
                <th className="text-right px-4 py-2 font-medium">QUANTIDADE</th>
                <th className="text-right px-4 py-2 font-medium">TOTAL (R$)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {salesReportSummary.rows.map((row) => (
                <tr key={row.label} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2 font-semibold text-[#10243A]">{row.label}</td>
                  <td className="px-4 py-2 text-right font-mono-tabular font-bold text-[#1769AA]">
                    {row.qty}
                  </td>
                  <td className="px-4 py-2 text-right font-mono-tabular font-semibold text-[#10243A]">
                    {formatBRL(row.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. DEMAIS VENDAS (QNT | PREÇO | PG | ENDEREÇO/CLIENTE | LUCRO) */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-[#10243A]">
            DEMAIS VENDAS DO DIA ({demaisVendas.length} pedido(s))
          </h3>
          <button
            type="button"
            onClick={() =>
              exportCSV(
                ['Pedido', 'QNT', 'PREÇO', 'PG', 'ENDEREÇO / CLIENTE', 'LUCRO'],
                demaisVendas.map((v) => [v.saleNumber, v.qty, v.price, v.pg, v.customerOrAddress, v.profit]),
                `demais-vendas-${selectedDate}.csv`,
              )
            }
            className="text-xs font-medium text-[#1769AA] hover:underline cursor-pointer"
          >
            Exportar CSV
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="text-center px-3 py-2.5 font-medium">QNT</th>
                <th className="text-right px-3 py-2.5 font-medium">PREÇO</th>
                <th className="text-center px-3 py-2.5 font-medium">PG</th>
                <th className="text-left px-4 py-2.5 font-medium">ENDEREÇO / CLIENTE</th>
                <th className="text-right px-4 py-2.5 font-medium">LUCRO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {demaisVendas.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-[#64748B]">
                    Nenhuma venda registrada nesta data. As vendas lançadas no PDV aparecem aqui automaticamente.
                  </td>
                </tr>
              ) : (
                demaisVendas.map((v) => (
                  <tr key={v.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-3 py-2 text-center font-mono-tabular font-bold text-[#10243A]">{v.qty}</td>
                    <td className="px-3 py-2 text-right font-mono-tabular font-semibold">{formatBRL(v.price)}</td>
                    <td className="px-3 py-2 text-center font-mono-tabular text-[#1769AA] font-semibold">{v.pg}</td>
                    <td className="px-4 py-2 text-[#334155]">
                      <span className="font-mono-tabular text-[11px] text-[#64748B] mr-1.5">{v.saleNumber}</span>
                      {v.customerOrAddress}
                    </td>
                    <td className="px-4 py-2 text-right font-mono-tabular font-bold text-[#16A36A]">
                      {formatBRL(v.profit)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {/* Barra resumo idêntica à folha */}
        <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-wrap gap-4 text-xs font-mono-tabular font-bold text-[#10243A]">
          <span>P13: {salesReportSummary.counts.P13.qty}</span>
          <span>P20: {salesReportSummary.counts.P20.qty}</span>
          <span>P45: {salesReportSummary.counts.P45.qty}</span>
          <span>GAR: {salesReportSummary.counts.GARRAFA.qty}</span>
          <span>CLICK: {salesReportSummary.counts.KIT_CLICK.qty}</span>
          <span>ÁGUA: {salesReportSummary.counts.AGUA.qty}</span>
          <span>VAS: {salesReportSummary.counts.VASILHAME.qty}</span>
        </div>
      </div>

      {/* 4. DESPESAS TOTAIS DO DIA + CAMPO DE OBS + LUCRO TOTAL DO DIA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-[#10243A]">CAMPO DE OBSERVAÇÕES</h3>
            <textarea
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anotações gerais do fechamento do dia, diferenças de caixa, ocorrências..."
              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
            />
          </div>

          <div className="p-4 rounded-xl bg-[#10243A] text-white space-y-2">
            <div className="flex justify-between text-xs text-slate-300">
              <span>Faturamento do Dia</span>
              <span className="font-mono-tabular font-semibold">{formatBRL(totals.totalSalesAmount)}</span>
            </div>
            <div className="flex justify-between text-xs text-slate-300">
              <span>Lucro Bruto (Portaria + Entregadores)</span>
              <span className="font-mono-tabular font-semibold text-[#4ADE80]">
                {formatBRL(totals.totalGrossProfit)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-slate-300">
              <span>(-) Despesas Totais do Dia</span>
              <span className="font-mono-tabular font-semibold text-[#F87171]">
                -{formatBRL(totals.totalExpensesAmount)}
              </span>
            </div>
            <div className="pt-2 border-t border-white/15 flex items-center justify-between">
              <span className="text-xs font-bold">LUCRO TOTAL DO DIA</span>
              <span
                className={`text-xl font-bold font-mono-tabular ${
                  totals.netDayProfit >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                }`}
              >
                {formatBRL(totals.netDayProfit)}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-[#10243A]">DESPESAS TOTAIS DO DIA</h3>
              <p className="text-[11px] text-[#64748B]">
                Soma automática do Financeiro, Saídas/Sangrias do Caixa e Frota nesta data
              </p>
            </div>
            <button
              type="button"
              onClick={() => setExpenseModalOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Lançar Despesa
            </button>
          </div>
          <div className="flex-1 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Origem</th>
                  <th className="text-left px-4 py-2 font-medium">Descrição</th>
                  <th className="text-right px-4 py-2 font-medium">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {dayExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-[#64748B]">
                      Nenhuma despesa registrada nesta data.
                    </td>
                  </tr>
                ) : (
                  dayExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-2 font-semibold text-[#475569]">{exp.source}</td>
                      <td className="px-4 py-2 text-[#10243A]">{exp.description}</td>
                      <td className="px-4 py-2 text-right font-mono-tabular font-bold text-[#DC3545]">
                        {formatBRL(exp.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex justify-between text-xs font-bold text-[#DC3545]">
            <span>TOTAL DE DESPESAS DO DIA</span>
            <span className="font-mono-tabular">{formatBRL(totals.totalExpensesAmount)}</span>
          </div>
        </div>
      </div>

      <p className="text-center text-xs italic text-[#64748B]">
        “O sucesso é a soma de pequenos esforços repetidos dia após dia.”
      </p>

      {/* Modal Lançamento Rápido de Despesa do Dia */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <h3 className="text-base font-bold text-[#10243A]">Lançar Despesa do Dia</h3>
              <button type="button" onClick={() => setExpenseModalOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-[#64748B]" />
              </button>
            </div>
            <form onSubmit={handleQuickExpense} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#334155] mb-1">Categoria</label>
                <select
                  value={expenseForm.category}
                  onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value as FinancialCategory })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                >
                  <option value="COMBUSTIVEL">Combustível</option>
                  <option value="MANUTENCAO">Manutenção</option>
                  <option value="ALUGUEL">Aluguel</option>
                  <option value="ENERGIA">Energia</option>
                  <option value="AGUA">Água</option>
                  <option value="FORNECEDOR">Fornecedor</option>
                  <option value="OUTRAS_DESPESAS">Outras Despesas</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Descrição *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={expenseForm.description}
                  onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                  placeholder="Ex: Almoço equipe / Vale / Gasolina moto"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Beneficiário / Fornecedor *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={expenseForm.counterpartyName}
                  onChange={(e) => setExpenseForm({ ...expenseForm, counterpartyName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Valor (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-4 py-2 text-xs border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Gravando...' : 'Salvar Despesa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ProductEntryModal
        open={entryModalOpen}
        onClose={() => setEntryModalOpen(false)}
        onSuccess={(msg) => {
          setSyncAfterEntry(true);
          setFeedback(msg);
        }}
      />
    </div>
  );
}
