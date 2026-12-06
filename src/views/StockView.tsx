import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ClipboardCheck,
  Download,
  Edit3,
  PackagePlus,
  PlusCircle,
  Repeat,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { ProductEntryModal } from '../components/stock/ProductEntryModal';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatDateTimeBR } from '../lib/formatters';
import { exportCSV } from '../lib/pdfExport';
import { canAccessSection, canAdjustStock } from '../lib/permissions';
import {
  adjustProductBalancesTx,
  recordStockMovementTx,
  transferCylinderStateTx,
} from '../services/erpTransactions';
import { ContainerState, MovementType, NavSectionId, Product } from '../types/erp';

const STATE_LABELS: Record<ContainerState, string> = {
  CHEIO: 'Cheio / Disp.',
  VAZIO: 'Vazio',
  DANIFICADO: 'Danificado',
  MANUTENCAO: 'Manutenção',
  COM_CLIENTE: 'Com Cliente',
  COM_FORNECEDOR: 'Com Fornecedor',
  UNITARIO: 'Unitário (Acessório)',
};

export function StockView({ onNavigate }: { onNavigate?: (id: NavSectionId) => void }) {
  const { profile, effectiveRole } = useAuth();
  const { products, stockMovements } = useErpData();
  const canEdit = canAdjustStock(effectiveRole);

  const [tab, setTab] = useState<'SALDOS' | 'MOVIMENTACOES' | 'INVENTARIO'>('SALDOS');
  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [movTypeFilter, setMovTypeFilter] = useState<string>('TODOS');

  const [modalOpen, setModalOpen] = useState(false);
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [editStockTarget, setEditStockTarget] = useState<Product | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [editStockForm, setEditStockForm] = useState({
    fullQty: '0',
    emptyQty: '0',
    damagedQty: '0',
    maintenanceQty: '0',
    withCustomersQty: '0',
    withSuppliersQty: '0',
    depotOwnedQty: '0',
    thirdPartyQty: '0',
    minStock: '0',
    costPrice: '0',
    salePrice: '0',
    reason: 'Ajuste direto de estoque',
  });

  const [movForm, setMovForm] = useState({
    productId: '',
    movementType: 'ENTRADA' as MovementType,
    containerState: 'CHEIO' as ContainerState,
    direction: 'ADD' as 'ADD' | 'SUBTRACT' | 'SET',
    quantity: '1',
    origin: 'Distribuidora / Carga',
    destination: 'Depósito Vista Alegre Gás',
    reason: 'Movimentação operacional de estoque',
  });

  const [transferForm, setTransferForm] = useState({
    productId: '',
    fromState: 'VAZIO' as ContainerState,
    toState: 'COM_FORNECEDOR' as ContainerState,
    quantity: '1',
    reason: 'Transferência de estado de vasilhame',
  });

  const [invForm, setInvForm] = useState({
    productId: '',
    containerState: 'CHEIO' as ContainerState,
    countedQty: '0',
    reason: 'Contagem física periódica',
  });

  const cylinderProducts = useMemo(
    () => products.filter((p) => p.isCylinderControlled),
    [products],
  );

  const totals = useMemo(() => {
    return cylinderProducts.reduce(
      (acc, p) => ({
        full: acc.full + p.fullQty,
        empty: acc.empty + p.emptyQty,
        damaged: acc.damaged + p.damagedQty,
        maintenance: acc.maintenance + p.maintenanceQty,
        withCustomers: acc.withCustomers + p.withCustomersQty,
        withSuppliers: acc.withSuppliers + p.withSuppliersQty,
        depotOwned: acc.depotOwned + p.depotOwnedQty,
        thirdParty: acc.thirdParty + p.thirdPartyQty,
      }),
      {
        full: 0,
        empty: 0,
        damaged: 0,
        maintenance: 0,
        withCustomers: 0,
        withSuppliers: 0,
        depotOwned: 0,
        thirdParty: 0,
      },
    );
  }, [cylinderProducts]);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.status === 'ATIVO' && p.fullQty <= p.minStock).length,
    [products],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (onlyLowStock && p.fullQty > p.minStock) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, onlyLowStock]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockMovements.filter((m) => {
      if (movTypeFilter !== 'TODOS' && m.movementType !== movTypeFilter) return false;
      if (!q) return true;
      return (
        m.productName.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q) ||
        m.userName.toLowerCase().includes(q)
      );
    });
  }, [stockMovements, movTypeFilter, search]);

  const inventoryMovements = useMemo(
    () => stockMovements.filter((m) => m.movementType === 'INVENTARIO'),
    [stockMovements],
  );

  const openDirectEditModal = (product: Product) => {
    setModalError(null);
    setEditStockTarget(product);
    setEditStockForm({
      fullQty: String(product.fullQty),
      emptyQty: String(product.emptyQty),
      damagedQty: String(product.damagedQty),
      maintenanceQty: String(product.maintenanceQty),
      withCustomersQty: String(product.withCustomersQty),
      withSuppliersQty: String(product.withSuppliersQty),
      depotOwnedQty: String(product.depotOwnedQty),
      thirdPartyQty: String(product.thirdPartyQty),
      minStock: String(product.minStock),
      costPrice: String(product.costPrice),
      salePrice: String(product.salePrice),
      reason: 'Ajuste direto de estoque',
    });
  };

  const handleDirectEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editStockTarget) return;
    setSubmitting(true);
    setModalError(null);
    setFeedback(null);
    try {
      await adjustProductBalancesTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          productId: editStockTarget.id,
          fullQty: Number(editStockForm.fullQty || 0),
          emptyQty: Number(editStockForm.emptyQty || 0),
          damagedQty: Number(editStockForm.damagedQty || 0),
          maintenanceQty: Number(editStockForm.maintenanceQty || 0),
          withCustomersQty: Number(editStockForm.withCustomersQty || 0),
          withSuppliersQty: Number(editStockForm.withSuppliersQty || 0),
          depotOwnedQty: Number(editStockForm.depotOwnedQty || 0),
          thirdPartyQty: Number(editStockForm.thirdPartyQty || 0),
          minStock: Number(editStockForm.minStock || 0),
          costPrice: Number(editStockForm.costPrice || 0),
          salePrice: Number(editStockForm.salePrice || 0),
          reason: editStockForm.reason,
        },
      );
      setFeedback(`Saldos e preços de "${editStockTarget.name}" atualizados com sucesso.`);
      setEditStockTarget(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erro ao atualizar estoque do produto.');
    } finally {
      setSubmitting(false);
    }
  };

  const openMovementModal = (productId?: string) => {
    const targetId = productId || products[0]?.id || '';
    const targetProd = products.find((p) => p.id === targetId);
    setModalError(null);
    setMovForm({
      productId: targetId,
      movementType: 'ENTRADA',
      containerState: targetProd?.isCylinderControlled === false ? 'UNITARIO' : 'CHEIO',
      direction: 'ADD',
      quantity: '1',
      origin: 'Distribuidora / Carga',
      destination: 'Depósito Vista Alegre Gás',
      reason: 'Movimentação operacional de estoque',
    });
    setModalOpen(true);
  };

  const openTransferModal = (productId?: string) => {
    const targetId = productId || cylinderProducts[0]?.id || products[0]?.id || '';
    setModalError(null);
    setTransferForm({
      productId: targetId,
      fromState: 'VAZIO',
      toState: 'COM_FORNECEDOR',
      quantity: '1',
      reason: 'Transferência de estado de vasilhame',
    });
    setTransferOpen(true);
  };

  const handleCreateMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await recordStockMovementTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          productId: movForm.productId,
          movementType: movForm.movementType,
          containerState: movForm.containerState,
          direction: movForm.direction,
          quantity: Number(movForm.quantity),
          origin: movForm.origin,
          destination: movForm.destination,
          reason: movForm.reason,
        },
      );
      setModalOpen(false);
      setFeedback('Movimentação registrada com sucesso e saldo atualizado de forma atômica.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao registrar movimentação.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await transferCylinderStateTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          productId: transferForm.productId,
          fromState: transferForm.fromState,
          toState: transferForm.toState,
          quantity: Number(transferForm.quantity),
          reason: transferForm.reason,
        },
      );
      setTransferOpen(false);
      setFeedback(
        `Transferência registrada: ${transferForm.quantity} un. de ${STATE_LABELS[transferForm.fromState]} para ${STATE_LABELS[transferForm.toState]}.`,
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao transferir estado do vasilhame.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInventorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !invForm.productId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await recordStockMovementTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          productId: invForm.productId,
          movementType: 'INVENTARIO',
          containerState: invForm.containerState,
          direction: 'SET',
          quantity: Number(invForm.countedQty),
          origin: 'Conferência Física',
          destination: 'Depósito Vista Alegre Gás',
          reason: invForm.reason,
        },
      );
      setFeedback('Inventário físico aplicado e divergência registrada no histórico.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao aplicar inventário.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedInvProd = products.find((p) => p.id === invForm.productId);
  const currentSystemQty = useMemo(() => {
    if (!selectedInvProd) return 0;
    const map: Record<ContainerState, number> = {
      CHEIO: selectedInvProd.fullQty,
      VAZIO: selectedInvProd.emptyQty,
      DANIFICADO: selectedInvProd.damagedQty,
      MANUTENCAO: selectedInvProd.maintenanceQty,
      COM_CLIENTE: selectedInvProd.withCustomersQty,
      COM_FORNECEDOR: selectedInvProd.withSuppliersQty,
      UNITARIO: selectedInvProd.fullQty,
    };
    return map[invForm.containerState] ?? 0;
  }, [selectedInvProd, invForm.containerState]);

  const divergence = Number(invForm.countedQty || 0) - currentSystemQty;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Estoque e Controle de Vasilhames</h2>
          <p className="text-sm text-[#64748B]">
            Toda alteração de saldo exige justificativa e gera histórico imutável auditável.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportCSV(
                ['Data/Hora', 'Produto', 'Tipo', 'Estado', 'Qtd', 'Origem', 'Destino', 'Motivo', 'Usuário'],
                stockMovements.map((m) => [
                  formatDateTimeBR(m.createdAt),
                  m.productName,
                  m.movementType,
                  m.containerState,
                  m.quantity,
                  m.origin,
                  m.destination,
                  m.reason,
                  m.userName,
                ]),
                'movimentacoes-estoque.csv',
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#CBD5E1] bg-white text-[#10243A] rounded-lg hover:bg-[#F8FAFC] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setEntryModalOpen(true)}
                disabled={products.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#16A36A] text-white rounded-lg hover:bg-[#15803D] disabled:opacity-50 cursor-pointer"
              >
                <Truck className="w-4 h-4" />
                Entrada de Produto (Carga)
              </button>
              <button
                type="button"
                onClick={() => openTransferModal()}
                disabled={products.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#1769AA] text-[#1769AA] bg-white rounded-lg hover:bg-[#1769AA]/5 disabled:opacity-50 cursor-pointer"
              >
                <Repeat className="w-4 h-4" />
                Transferir Estado
              </button>
              <button
                type="button"
                onClick={() => openMovementModal()}
                disabled={products.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] disabled:opacity-50 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                Nova Movimentação
              </button>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-[#1769AA]/10 border border-[#1769AA]/25 rounded-lg text-xs text-[#10243A] font-medium">
          {feedback}
        </div>
      )}

      {products.length === 0 && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#1769AA]/10 text-[#1769AA] flex items-center justify-center shrink-0">
              <PackagePlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#10243A]">Nenhum produto no catálogo ainda</h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Cadastre primeiro os botijões (P13, P20, P45) e acessórios em Produtos para movimentar entradas, saídas e vasilhames.
              </p>
            </div>
          </div>
          {onNavigate && canAccessSection(effectiveRole, 'products') && (
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] whitespace-nowrap cursor-pointer"
            >
              Cadastrar Produtos
            </button>
          )}
        </div>
      )}

      {/* Resumo de Vasilhames */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {[
          ['Cheios', totals.full, 'text-[#16A36A]'],
          ['Vazios', totals.empty, 'text-[#10243A]'],
          ['Danificados', totals.damaged, 'text-[#DC3545]'],
          ['Manutenção', totals.maintenance, 'text-[#C2570D]'],
          ['Com Clientes', totals.withCustomers, 'text-[#1769AA]'],
          ['Com Fornec.', totals.withSuppliers, 'text-[#475569]'],
          ['Próprios', totals.depotOwned, 'text-[#10243A]'],
          ['Terceiros', totals.thirdParty, 'text-[#475569]'],
        ].map(([label, val, color]) => (
          <div key={String(label)} className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
            <p className="text-[11px] text-[#64748B] font-medium">{label}</p>
            <p className={`text-lg font-bold font-mono-tabular mt-1 ${color}`}>{val}</p>
          </div>
        ))}
      </div>

      {/* Abas e Filtros */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-lg w-fit">
          {(
            [
              ['SALDOS', 'Mapa de Saldos'],
              ['MOVIMENTACOES', 'Histórico de Movimentações'],
              ['INVENTARIO', 'Inventário Físico & Divergências'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === id ? 'bg-[#10243A] text-white' : 'text-[#475569] hover:text-[#10243A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar produto, SKU ou motivo..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1769AA]"
            />
          </div>

          {tab === 'SALDOS' && (
            <button
              type="button"
              onClick={() => setOnlyLowStock(!onlyLowStock)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                onlyLowStock
                  ? 'bg-[#DC3545]/10 border-[#DC3545]/40 text-[#DC3545]'
                  : 'bg-white border-[#E2E8F0] text-[#475569]'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Estoque baixo ({lowStockCount})
            </button>
          )}

          {tab === 'MOVIMENTACOES' && (
            <select
              value={movTypeFilter}
              onChange={(e) => setMovTypeFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#10243A]"
            >
              <option value="TODOS">Todos os tipos</option>
              <option value="ENTRADA">ENTRADA</option>
              <option value="SAIDA">SAIDA</option>
              <option value="TROCA_VASILHAME">TROCA_VASILHAME</option>
              <option value="DEVOLUCAO">DEVOLUCAO</option>
              <option value="AJUSTE">AJUSTE</option>
              <option value="INVENTARIO">INVENTARIO</option>
              <option value="ESTORNO">ESTORNO</option>
            </select>
          )}
        </div>
      </div>

      {tab === 'SALDOS' && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Produto</th>
                  <th className="text-right px-3 py-3 font-medium">Cheios</th>
                  <th className="text-right px-3 py-3 font-medium">Vazios</th>
                  <th className="text-right px-3 py-3 font-medium">Danif.</th>
                  <th className="text-right px-3 py-3 font-medium">Manut.</th>
                  <th className="text-right px-3 py-3 font-medium">Clientes</th>
                  <th className="text-right px-3 py-3 font-medium">Fornec.</th>
                  <th className="text-right px-3 py-3 font-medium">Próprios</th>
                  <th className="text-right px-3 py-3 font-medium">Terceiros</th>
                  {canEdit && <th className="text-right px-4 py-3 font-medium">Ações</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={canEdit ? 10 : 9} className="px-4 py-8 text-center text-[#64748B]">
                      Nenhum item encontrado no estoque.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-medium text-[#10243A]">
                        {p.name}
                        <span className="block text-[11px] text-[#64748B] font-mono-tabular">
                          {p.sku} · Mín: {p.minStock}
                          {p.fullQty <= p.minStock ? ' · ABAIXO DO MÍNIMO' : ''}
                        </span>
                      </td>
                      <td className={`px-3 py-3 text-right font-mono-tabular font-bold ${p.fullQty <= p.minStock ? 'text-[#DC3545]' : 'text-[#16A36A]'}`}>
                        {p.fullQty}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular">{p.emptyQty}</td>
                      <td className="px-3 py-3 text-right font-mono-tabular">{p.damagedQty}</td>
                      <td className="px-3 py-3 text-right font-mono-tabular">{p.maintenanceQty}</td>
                      <td className="px-3 py-3 text-right font-mono-tabular text-[#1769AA]">{p.withCustomersQty}</td>
                      <td className="px-3 py-3 text-right font-mono-tabular">{p.withSuppliersQty}</td>
                      <td className="px-3 py-3 text-right font-mono-tabular">{p.depotOwnedQty}</td>
                      <td className="px-3 py-3 text-right font-mono-tabular">{p.thirdPartyQty}</td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openDirectEditModal(p)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#1769AA] bg-[#1769AA]/10 hover:bg-[#1769AA]/20 rounded cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => openMovementModal(p.id)}
                              className="px-2 py-1 text-[11px] font-medium text-[#10243A] hover:bg-[#E2E8F0]/60 rounded cursor-pointer"
                            >
                              Movimentar
                            </button>
                            {p.isCylinderControlled && (
                              <button
                                type="button"
                                onClick={() => openTransferModal(p.id)}
                                className="px-2 py-1 text-[11px] font-medium text-[#10243A] hover:bg-[#E2E8F0]/60 rounded cursor-pointer"
                              >
                                Transferir
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setInvForm({
                                  productId: p.id,
                                  containerState: p.isCylinderControlled ? 'CHEIO' : 'UNITARIO',
                                  countedQty: String(p.fullQty),
                                  reason: 'Conferência física periódica',
                                });
                                setTab('INVENTARIO');
                              }}
                              className="px-2 py-1 text-[11px] font-medium text-[#475569] hover:bg-[#E2E8F0]/60 rounded cursor-pointer"
                            >
                              Inventário
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'MOVIMENTACOES' && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Data/Hora</th>
                  <th className="text-left px-4 py-3 font-medium">Produto</th>
                  <th className="text-left px-4 py-3 font-medium">Tipo · Estado</th>
                  <th className="text-right px-4 py-3 font-medium">Qtd</th>
                  <th className="text-left px-4 py-3 font-medium">Origem → Destino</th>
                  <th className="text-left px-4 py-3 font-medium">Justificativa</th>
                  <th className="text-left px-4 py-3 font-medium">Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">
                      Nenhuma movimentação registrada ainda.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((m) => (
                    <tr key={m.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-mono-tabular text-[#475569] whitespace-nowrap">
                        {formatDateTimeBR(m.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#10243A]">{m.productName}</td>
                      <td className="px-4 py-3 text-[#334155]">
                        {m.movementType} · {m.containerState}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-[#10243A]">
                        {m.quantity}
                      </td>
                      <td className="px-4 py-3 text-[#475569]">
                        {m.origin} → {m.destination}
                      </td>
                      <td className="px-4 py-3 text-[#334155]">{m.reason}</td>
                      <td className="px-4 py-3 text-[#475569]">{m.userName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'INVENTARIO' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-6 h-fit">
            <div className="flex items-center gap-2.5 mb-4">
              <ClipboardCheck className="w-5 h-5 text-[#1769AA]" />
              <h3 className="text-base font-bold text-[#10243A]">Lançamento de Inventário Físico</h3>
            </div>
            {!canEdit ? (
              <p className="text-xs text-[#64748B]">
                Apenas Proprietário, Gerente e Estoquista podem aplicar inventário físico.
              </p>
            ) : (
              <form onSubmit={handleInventorySubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#334155] mb-1">Produto</label>
                    <select
                      required
                      value={invForm.productId}
                      onChange={(e) => setInvForm({ ...invForm, productId: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="">Selecione...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#334155] mb-1">Estado do Vasilhame</label>
                    <select
                      value={invForm.containerState}
                      onChange={(e) => setInvForm({ ...invForm, containerState: e.target.value as ContainerState })}
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="CHEIO">Botijões Cheios / Unitário</option>
                      <option value="VAZIO">Botijões Vazios</option>
                      <option value="DANIFICADO">Danificados</option>
                      <option value="MANUTENCAO">Em Manutenção</option>
                      <option value="COM_CLIENTE">Com Clientes</option>
                      <option value="COM_FORNECEDOR">Com Fornecedores</option>
                    </select>
                  </div>
                </div>

                {selectedInvProd && (
                  <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg grid grid-cols-3 gap-4 text-xs">
                    <div>
                      <p className="text-[#64748B]">Saldo no Sistema</p>
                      <p className="text-lg font-bold font-mono-tabular text-[#10243A]">{currentSystemQty}</p>
                    </div>
                    <div>
                      <p className="text-[#64748B]">Contagem Física</p>
                      <input
                        type="number"
                        min="0"
                        required
                        value={invForm.countedQty}
                        onChange={(e) => setInvForm({ ...invForm, countedQty: e.target.value })}
                        className="w-24 px-2 py-1 text-sm border border-[#CBD5E1] rounded-md bg-white font-mono-tabular mt-0.5"
                      />
                    </div>
                    <div>
                      <p className="text-[#64748B]">Divergência Apurada</p>
                      <p
                        className={`text-lg font-bold font-mono-tabular ${
                          divergence === 0
                            ? 'text-[#16A36A]'
                            : divergence > 0
                              ? 'text-[#1769AA]'
                              : 'text-[#DC3545]'
                        }`}
                      >
                        {divergence > 0 ? `+${divergence}` : divergence}
                      </p>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Justificativa da Conferência *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={invForm.reason}
                    onChange={(e) => setInvForm({ ...invForm, reason: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || !invForm.productId}
                  className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Aplicando...' : 'Confirmar Inventário e Gravar Divergência'}
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-bold text-[#10243A]">Relatório de Divergências de Inventário</h3>
              <p className="text-xs text-[#64748B]">Registro das contagens físicas aplicadas e diferenças apuradas.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium">Data/Hora</th>
                    <th className="text-left px-4 py-3 font-medium">Produto · Estado</th>
                    <th className="text-left px-4 py-3 font-medium">Detalhe da Divergência</th>
                    <th className="text-left px-4 py-3 font-medium">Responsável</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {inventoryMovements.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-[#64748B]">
                        Nenhum inventário físico registrado até o momento.
                      </td>
                    </tr>
                  ) : (
                    inventoryMovements.map((m) => (
                      <tr key={m.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-mono-tabular text-[#475569] whitespace-nowrap">
                          {formatDateTimeBR(m.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#10243A]">
                          {m.productName}
                          <span className="block text-[11px] text-[#64748B]">{m.containerState}</span>
                        </td>
                        <td className="px-4 py-3 text-[#334155]">{m.reason}</td>
                        <td className="px-4 py-3 text-[#475569]">{m.userName}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Movimentação Auditável */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#E2E8F0]">
              <ArrowLeftRight className="w-5 h-5 text-[#1769AA]" />
              <h3 className="text-base font-bold text-[#10243A]">Registrar Movimentação de Estoque</h3>
            </div>
            <form onSubmit={handleCreateMovement} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Produto *</label>
                <select
                  required
                  value={movForm.productId}
                  onChange={(e) => setMovForm({ ...movForm, productId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Cheios: {p.fullQty} / Vazios: {p.emptyQty})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Tipo</label>
                  <select
                    value={movForm.movementType}
                    onChange={(e) => {
                      const t = e.target.value as MovementType;
                      const dir = t === 'SAIDA' ? 'SUBTRACT' : 'ADD';
                      setMovForm({ ...movForm, movementType: t, direction: dir });
                    }}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="ENTRADA">Entrada de Mercadoria</option>
                    <option value="SAIDA">Saída de Mercadoria</option>
                    <option value="DEVOLUCAO">Devolução</option>
                    <option value="AJUSTE">Ajuste de Estoque</option>
                    <option value="TROCA_VASILHAME">Troca / Movimento Vasilhame</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Estado</label>
                  <select
                    value={movForm.containerState}
                    onChange={(e) => setMovForm({ ...movForm, containerState: e.target.value as ContainerState })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="CHEIO">Cheio</option>
                    <option value="VAZIO">Vazio</option>
                    <option value="DANIFICADO">Danificado</option>
                    <option value="MANUTENCAO">Manutenção</option>
                    <option value="COM_CLIENTE">Com Cliente</option>
                    <option value="COM_FORNECEDOR">Com Fornecedor</option>
                    <option value="UNITARIO">Unitário (Acessório)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Operação no Saldo</label>
                  <select
                    value={movForm.direction}
                    onChange={(e) => setMovForm({ ...movForm, direction: e.target.value as 'ADD' | 'SUBTRACT' })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="ADD">Somar (+)</option>
                    <option value="SUBTRACT">Subtrair (−)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Quantidade *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={movForm.quantity}
                    onChange={(e) => setMovForm({ ...movForm, quantity: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Origem *</label>
                  <input
                    type="text"
                    required
                    value={movForm.origin}
                    onChange={(e) => setMovForm({ ...movForm, origin: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Destino *</label>
                  <input
                    type="text"
                    required
                    value={movForm.destination}
                    onChange={(e) => setMovForm({ ...movForm, destination: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Justificativa Obrigatória *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={movForm.reason}
                  onChange={(e) => setMovForm({ ...movForm, reason: e.target.value })}
                  placeholder="Ex: Envio para requalificação / retorno de comodato"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Gravando...' : 'Confirmar Movimentação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Transferência de Estado de Vasilhame */}
      {transferOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#E2E8F0]">
              <Repeat className="w-5 h-5 text-[#1769AA]" />
              <h3 className="text-base font-bold text-[#10243A]">Transferir Estado de Vasilhames</h3>
            </div>
            <form onSubmit={handleTransferSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Produto *</label>
                <select
                  required
                  value={transferForm.productId}
                  onChange={(e) => setTransferForm({ ...transferForm, productId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Cheios: {p.fullQty} · Vazios: {p.emptyQty} · Fornec.: {p.withSuppliersQty})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">De (Estado Atual)</label>
                  <select
                    value={transferForm.fromState}
                    onChange={(e) => setTransferForm({ ...transferForm, fromState: e.target.value as ContainerState })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="VAZIO">Vazio</option>
                    <option value="CHEIO">Cheio</option>
                    <option value="COM_FORNECEDOR">Com Fornecedor</option>
                    <option value="COM_CLIENTE">Com Cliente</option>
                    <option value="DANIFICADO">Danificado</option>
                    <option value="MANUTENCAO">Em Manutenção</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Para (Novo Estado)</label>
                  <select
                    value={transferForm.toState}
                    onChange={(e) => setTransferForm({ ...transferForm, toState: e.target.value as ContainerState })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="COM_FORNECEDOR">Com Fornecedor</option>
                    <option value="CHEIO">Cheio</option>
                    <option value="VAZIO">Vazio</option>
                    <option value="COM_CLIENTE">Com Cliente</option>
                    <option value="DANIFICADO">Danificado</option>
                    <option value="MANUTENCAO">Em Manutenção</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Quantidade *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={transferForm.quantity}
                  onChange={(e) => setTransferForm({ ...transferForm, quantity: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Justificativa Obrigatória *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={transferForm.reason}
                  onChange={(e) => setTransferForm({ ...transferForm, reason: e.target.value })}
                  placeholder="Ex: Envio de cascos vazios para engarrafadora / retorno de comodato"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setTransferOpen(false)}
                  className="px-4 py-2 text-xs font-medium border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Transferindo...' : 'Confirmar Transferência'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edição Direta de Saldos e Preços */}
      {editStockTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-2xl w-full p-6 my-8">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-[#1769AA]" />
                <div>
                  <h3 className="text-base font-bold text-[#10243A]">
                    Editar Estoque — {editStockTarget.name}
                  </h3>
                  <p className="text-[11px] text-[#64748B] font-mono-tabular">
                    SKU: {editStockTarget.sku} · Todas as alterações geram histórico automático
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditStockTarget(null)}
                className="p-1 text-[#64748B] hover:text-[#10243A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="mb-4 p-3 rounded-lg bg-[#DC3545]/10 border border-[#DC3545]/25 text-xs text-[#DC3545]">
                {modalError}
              </div>
            )}

            <form onSubmit={handleDirectEditSubmit} className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#334155] mb-1">
                    {editStockTarget.isCylinderControlled ? 'Cheios / Disp.' : 'Qtd Disponível'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editStockForm.fullQty}
                    onChange={(e) => setEditStockForm({ ...editStockForm, fullQty: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#334155] mb-1">Vazios</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editStockForm.emptyQty}
                    onChange={(e) => setEditStockForm({ ...editStockForm, emptyQty: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#334155] mb-1">Com Clientes</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editStockForm.withCustomersQty}
                    onChange={(e) => setEditStockForm({ ...editStockForm, withCustomersQty: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#334155] mb-1">Com Fornecedores</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editStockForm.withSuppliersQty}
                    onChange={(e) => setEditStockForm({ ...editStockForm, withSuppliersQty: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#334155] mb-1">Danificados</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editStockForm.damagedQty}
                    onChange={(e) => setEditStockForm({ ...editStockForm, damagedQty: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#334155] mb-1">Em Manutenção</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editStockForm.maintenanceQty}
                    onChange={(e) => setEditStockForm({ ...editStockForm, maintenanceQty: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#334155] mb-1">Cascos Próprios</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editStockForm.depotOwnedQty}
                    onChange={(e) => setEditStockForm({ ...editStockForm, depotOwnedQty: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#334155] mb-1">Cascos Terceiros</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editStockForm.thirdPartyQty}
                    onChange={(e) => setEditStockForm({ ...editStockForm, thirdPartyQty: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#F1F5F9]">
                <div>
                  <label className="block text-[11px] font-medium text-[#334155] mb-1">Estoque Mínimo</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editStockForm.minStock}
                    onChange={(e) => setEditStockForm({ ...editStockForm, minStock: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#334155] mb-1">Preço de Custo (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editStockForm.costPrice}
                    onChange={(e) => setEditStockForm({ ...editStockForm, costPrice: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#334155] mb-1">Preço de Venda (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editStockForm.salePrice}
                    onChange={(e) => setEditStockForm({ ...editStockForm, salePrice: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Motivo / Observação *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={editStockForm.reason}
                  onChange={(e) => setEditStockForm({ ...editStockForm, reason: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setEditStockTarget(null)}
                  className="px-4 py-2 text-xs font-medium border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Salvando...' : 'Salvar Estoque'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ProductEntryModal
        open={entryModalOpen}
        onClose={() => setEntryModalOpen(false)}
        onSuccess={(msg) => setFeedback(msg)}
      />
    </div>
  );
}
