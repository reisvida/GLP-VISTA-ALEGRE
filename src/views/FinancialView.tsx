import React, { useMemo, useState } from 'react';
import { Ban, CheckCircle2, Edit3, Plus, Search, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import {
  DEFAULT_CARD_MACHINE_FEE,
  formatBRL,
  formatDateBR,
  isCardPaymentMethod,
  roundMoney,
} from '../lib/formatters';
import { canManageFinancial } from '../lib/permissions';
import {
  cancelFinancialEntryTx,
  createFinancialEntryTx,
  settleFinancialEntryTx,
  updateFinancialEntryTx,
} from '../services/erpTransactions';
import { FinancialCategory, FinancialEntry, PaymentMethod } from '../types/erp';

const CATEGORIES: { value: FinancialCategory; label: string }[] = [
  { value: 'FORNECEDOR', label: 'Fornecedores' },
  { value: 'ALUGUEL', label: 'Aluguel' },
  { value: 'ENERGIA', label: 'Energia Elétrica' },
  { value: 'AGUA', label: 'Água' },
  { value: 'COMBUSTIVEL', label: 'Combustível' },
  { value: 'MANUTENCAO', label: 'Manutenção' },
  { value: 'VENDA_PRAZO', label: 'Venda a Prazo' },
  { value: 'OUTRAS_DESPESAS', label: 'Outras Despesas' },
  { value: 'OUTRAS_RECEITAS', label: 'Outras Receitas' },
];

export function FinancialView() {
  const { profile, effectiveRole, branch } = useAuth();
  const { financialEntries, sales, activeRegister } = useErpData();
  const defaultCardFee = branch?.defaultCardFee ?? DEFAULT_CARD_MACHINE_FEE;
  const canEdit = canManageFinancial(effectiveRole);

  const [tab, setTab] = useState<'PAGAR' | 'RECEBER' | 'DRE'>('PAGAR');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ATIVOS' | 'PENDENTE' | 'PAGO' | 'CANCELADO'>('ATIVOS');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FinancialEntry | null>(null);
  const [settleTarget, setSettleTarget] = useState<FinancialEntry | null>(null);
  const [cancelTarget, setCancelTarget] = useState<FinancialEntry | null>(null);
  const [cancelReason, setCancelReason] = useState('Lançamento cancelado pelo usuário');

  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('PIX');
  const [cardFee, setCardFee] = useState('0');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [form, setForm] = useState({
    kind: 'PAGAR' as 'PAGAR' | 'RECEBER',
    category: 'COMBUSTIVEL' as FinancialCategory,
    description: '',
    counterpartyName: '',
    amount: '',
    dueDate: new Date().toISOString().slice(0, 10),
    status: 'PENDENTE' as 'PENDENTE' | 'PAGO' | 'ATRASADO',
    paymentMethod: 'PIX' as PaymentMethod,
    cardFeeAmount: '0',
    reason: 'Atualização de lançamento financeiro',
  });

  const todayKey = new Date().toISOString().slice(0, 10);

  const dre = useMemo(() => {
    const validSales = sales.filter((s) => s.status === 'CONFIRMADA');
    const receitaBruta = roundMoney(validSales.reduce((acc, s) => acc + s.subtotal + s.deliveryFee, 0));
    const descontos = roundMoney(validSales.reduce((acc, s) => acc + s.discount, 0));
    const receitaLiquida = roundMoney(receitaBruta - descontos);
    const cpv = roundMoney(validSales.reduce((acc, s) => acc + s.costTotal, 0));
    const activeEntries = financialEntries.filter((f) => f.status !== 'CANCELADO');
    const despesasOperacionais = roundMoney(
      activeEntries.filter((f) => f.kind === 'PAGAR').reduce((acc, f) => acc + f.amount, 0),
    );
    const taxasCartaoVendas = roundMoney(
      validSales.reduce((acc, s) => acc + (s.cardFeeTotal || 0), 0),
    );
    const taxasCartaoTitulos = roundMoney(
      activeEntries.reduce((acc, f) => acc + (f.cardFeeAmount || 0), 0),
    );
    const taxasCartao = roundMoney(taxasCartaoVendas + taxasCartaoTitulos);
    const resultadoOperacional = roundMoney(receitaLiquida - cpv - despesasOperacionais - taxasCartao);
    return {
      receitaBruta,
      descontos,
      receitaLiquida,
      cpv,
      despesasOperacionais,
      taxasCartao,
      resultadoOperacional,
    };
  }, [sales, financialEntries]);

  const tabStats = useMemo(() => {
    if (tab === 'DRE') return { pending: 0, overdue: 0, paid: 0 };
    const entries = financialEntries.filter((f) => f.kind === tab && f.status !== 'CANCELADO');
    let pending = 0;
    let overdue = 0;
    let paid = 0;
    for (const item of entries) {
      if (item.status === 'PAGO') {
        paid = roundMoney(paid + item.amount);
      } else {
        pending = roundMoney(pending + item.amount);
        if (item.dueDate < todayKey || item.status === 'ATRASADO') {
          overdue = roundMoney(overdue + item.amount);
        }
      }
    }
    return { pending, overdue, paid };
  }, [financialEntries, tab, todayKey]);

  const listEntries = useMemo(() => {
    if (tab === 'DRE') return [];
    const q = search.trim().toLowerCase();
    return financialEntries.filter((f) => {
      if (f.kind !== tab) return false;
      if (statusFilter === 'ATIVOS' && f.status === 'CANCELADO') return false;
      if (statusFilter === 'PENDENTE' && f.status !== 'PENDENTE' && f.status !== 'ATRASADO') return false;
      if (statusFilter === 'PAGO' && f.status !== 'PAGO') return false;
      if (statusFilter === 'CANCELADO' && f.status !== 'CANCELADO') return false;
      if (!q) return true;
      return (
        f.description.toLowerCase().includes(q) ||
        f.counterpartyName.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      );
    });
  }, [financialEntries, tab, statusFilter, search]);

  const openCreateModal = () => {
    setEditingEntry(null);
    setModalError(null);
    setForm({
      kind: tab === 'RECEBER' ? 'RECEBER' : 'PAGAR',
      category: tab === 'RECEBER' ? 'VENDA_PRAZO' : 'COMBUSTIVEL',
      description: '',
      counterpartyName: '',
      amount: '',
      dueDate: new Date().toISOString().slice(0, 10),
      status: 'PENDENTE',
      paymentMethod: 'PIX',
      cardFeeAmount: '0',
      reason: 'Cadastro de título financeiro',
    });
    setModalOpen(true);
  };

  const openEditModal = (item: FinancialEntry) => {
    setEditingEntry(item);
    setModalError(null);
    const validMethods: PaymentMethod[] = ['PIX', 'DINHEIRO', 'TRANSFERENCIA', 'DEBITO', 'CREDITO'];
    const method = validMethods.includes(item.paymentMethod as PaymentMethod)
      ? (item.paymentMethod as PaymentMethod)
      : 'PIX';
    setForm({
      kind: item.kind,
      category: item.category,
      description: item.description,
      counterpartyName: item.counterpartyName,
      amount: String(item.amount),
      dueDate: item.dueDate,
      status: item.status === 'CANCELADO' ? 'PENDENTE' : item.status,
      paymentMethod: method,
      cardFeeAmount: String(item.cardFeeAmount ?? 0),
      reason: 'Correção / edição de lançamento financeiro',
    });
    setModalOpen(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    setModalError(null);
    setFeedback(null);
    try {
      const actor = { uid: profile.uid, name: profile.name, role: profile.role };
      if (editingEntry) {
        await updateFinancialEntryTx(
          actor,
          editingEntry.id,
          {
            kind: form.kind,
            category: form.category,
            description: form.description,
            counterpartyName: form.counterpartyName,
            amount: Number(form.amount),
            dueDate: form.dueDate,
            status: form.status,
            paymentMethod: form.status === 'PAGO' ? form.paymentMethod : undefined,
            cardFeeAmount: Number(form.cardFeeAmount || 0),
          },
          form.reason,
        );
        setFeedback(`Título "${form.description.trim()}" atualizado com sucesso.`);
      } else {
        await createFinancialEntryTx(actor, {
          kind: form.kind,
          category: form.category,
          description: form.description,
          counterpartyName: form.counterpartyName,
          amount: Number(form.amount),
          dueDate: form.dueDate,
          cardFeeAmount: Number(form.cardFeeAmount || 0),
        });
        setFeedback(`Título "${form.description.trim()}" cadastrado com sucesso.`);
      }
      setModalOpen(false);
      setEditingEntry(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erro ao salvar lançamento financeiro.');
    } finally {
      setBusy(false);
    }
  };

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !settleTarget) return;
    setBusy(true);
    setModalError(null);
    setFeedback(null);
    try {
      await settleFinancialEntryTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        settleTarget.id,
        settleMethod,
        Number(cardFee || 0),
        activeRegister?.id,
      );
      setFeedback(`Título "${settleTarget.description}" baixado como PAGO.`);
      setSettleTarget(null);
      setCardFee('0');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erro ao liquidar título.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !cancelTarget) return;
    setBusy(true);
    setModalError(null);
    setFeedback(null);
    try {
      await cancelFinancialEntryTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        cancelTarget.id,
        cancelReason,
      );
      setFeedback(`Título "${cancelTarget.description}" cancelado.`);
      setCancelTarget(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erro ao cancelar título.');
    } finally {
      setBusy(false);
    }
  };

  const categoryLabel = (cat: FinancialCategory) =>
    CATEGORIES.find((c) => c.value === cat)?.label || cat;

  const statusBadge = (item: FinancialEntry) => {
    if (item.status === 'CANCELADO') {
      return <span className="text-[#64748B] line-through font-medium">Cancelado</span>;
    }
    if (item.status === 'PAGO') {
      return (
        <span className="inline-flex items-center gap-1 text-[#16A36A] font-medium">
          <CheckCircle2 className="w-3.5 h-3.5" /> Pago ({item.paymentMethod || 'Liquidado'})
        </span>
      );
    }
    if (item.status === 'ATRASADO' || item.dueDate < todayKey) {
      return <span className="text-[#DC3545] font-semibold">Vencido</span>;
    }
    return <span className="text-[#C2570D] font-medium">Pendente</span>;
  };

  const statusOptions: { id: typeof statusFilter; label: string }[] = [
    { id: 'ATIVOS', label: 'Ativos' },
    { id: 'PENDENTE', label: 'Em Aberto' },
    { id: 'PAGO', label: 'Pagos' },
    { id: 'CANCELADO', label: 'Cancelados' },
  ];

  const canModifyEntry = (status: FinancialEntry['status']) => canEdit && status !== 'CANCELADO';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Financeiro e Resultado Operacional</h2>
          <p className="text-sm text-[#64748B]">
            Contas a pagar, contas a receber, edição rápida de títulos, taxas de cartão e demonstrativo operacional.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#1769AA] text-white text-sm font-medium rounded-lg hover:bg-[#13558A] cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Novo Lançamento
          </button>
        )}
      </div>

      {feedback && (
        <div className="p-3 bg-[#1769AA]/10 border border-[#1769AA]/25 rounded-lg text-xs text-[#10243A] font-medium flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-[#64748B] hover:text-[#10243A] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-lg w-fit">
          {(
            [
              ['PAGAR', 'Contas a Pagar'],
              ['RECEBER', 'Contas a Receber'],
              ['DRE', 'Demonstrativo Operacional'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === id ? 'bg-[#10243A] text-white' : 'text-[#475569]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab !== 'DRE' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar descrição ou contraparte..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1769AA]"
              />
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-white border border-[#E2E8F0] rounded-lg">
              {statusOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                    statusFilter === opt.id ? 'bg-[#1769AA] text-white' : 'text-[#475569] hover:text-[#10243A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {tab !== 'DRE' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
            <p className="text-[11px] text-[#64748B] font-medium">
              {tab === 'PAGAR' ? 'Total a Pagar (Em Aberto)' : 'Total a Receber (Em Aberto)'}
            </p>
            <p className="text-lg font-bold font-mono-tabular text-[#C2570D] mt-1">
              {formatBRL(tabStats.pending)}
            </p>
          </div>
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
            <p className="text-[11px] text-[#64748B] font-medium">Títulos Vencidos</p>
            <p className="text-lg font-bold font-mono-tabular text-[#DC3545] mt-1">
              {formatBRL(tabStats.overdue)}
            </p>
          </div>
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
            <p className="text-[11px] text-[#64748B] font-medium">
              {tab === 'PAGAR' ? 'Total Pago' : 'Total Recebido'}
            </p>
            <p className="text-lg font-bold font-mono-tabular text-[#16A36A] mt-1">
              {formatBRL(tabStats.paid)}
            </p>
          </div>
        </div>
      )}

      {tab === 'DRE' ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 max-w-2xl space-y-3 text-sm">
          <h3 className="text-base font-bold text-[#10243A] pb-3 border-b border-[#E2E8F0]">
            Resultado Operacional Estimado
          </h3>
          <div className="flex justify-between py-1">
            <span className="text-[#334155]">(+) Receita Bruta de Vendas e Entregas</span>
            <span className="font-mono-tabular font-semibold">{formatBRL(dre.receitaBruta)}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-[#64748B]">(−) Descontos Concedidos</span>
            <span className="font-mono-tabular text-[#DC3545]">-{formatBRL(dre.descontos)}</span>
          </div>
          <div className="flex justify-between py-2 border-t border-[#E2E8F0] font-semibold">
            <span>(=) Receita Líquida</span>
            <span className="font-mono-tabular text-[#10243A]">{formatBRL(dre.receitaLiquida)}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-[#64748B]">(−) Custo dos Produtos Vendidos (CPV)</span>
            <span className="font-mono-tabular text-[#DC3545]">-{formatBRL(dre.cpv)}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-[#64748B]">(−) Despesas Operacionais e Fornecedores</span>
            <span className="font-mono-tabular text-[#DC3545]">-{formatBRL(dre.despesasOperacionais)}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-[#64748B]">(−) Taxas de Cartão / Financeiras</span>
            <span className="font-mono-tabular text-[#DC3545]">-{formatBRL(dre.taxasCartao)}</span>
          </div>
          <div className="flex justify-between py-3 border-t-2 border-[#10243A] text-base font-bold">
            <span>(=) Resultado Operacional</span>
            <span className={`font-mono-tabular ${dre.resultadoOperacional >= 0 ? 'text-[#16A36A]' : 'text-[#DC3545]'}`}>
              {formatBRL(dre.resultadoOperacional)}
            </span>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Vencimento</th>
                  <th className="text-left px-4 py-3 font-medium">Descrição</th>
                  <th className="text-left px-4 py-3 font-medium">Categoria</th>
                  <th className="text-left px-4 py-3 font-medium">Contraparte</th>
                  <th className="text-right px-4 py-3 font-medium">Valor</th>
                  <th className="text-left px-4 py-3 font-medium">Situação</th>
                  <th className="text-right px-4 py-3 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {listEntries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">
                      Nenhum título encontrado em {tab === 'PAGAR' ? 'Contas a Pagar' : 'Contas a Receber'}.
                    </td>
                  </tr>
                ) : (
                  listEntries.map((item) => (
                    <tr key={item.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-mono-tabular text-[#475569] whitespace-nowrap">
                        {formatDateBR(item.dueDate)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#10243A]">
                        {item.description}
                        {(item.cardFeeAmount ?? 0) > 0 && (
                          <span className="block text-[11px] font-normal text-[#64748B] font-mono-tabular">
                            Taxa/Tarifa: {formatBRL(item.cardFeeAmount || 0)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#475569]">{categoryLabel(item.category)}</td>
                      <td className="px-4 py-3 text-[#334155]">{item.counterpartyName}</td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-bold text-[#10243A] whitespace-nowrap">
                        {formatBRL(item.amount)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{statusBadge(item)}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canModifyEntry(item.status) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#1769AA] bg-[#1769AA]/10 hover:bg-[#1769AA]/20 rounded-md cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" /> Editar
                            </button>
                          )}
                          {canEdit && (item.status === 'PENDENTE' || item.status === 'ATRASADO') && (
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setSettleMethod('PIX');
                                setCardFee('0');
                                setSettleTarget(item);
                              }}
                              className="px-2.5 py-1 text-[11px] font-medium bg-[#16A36A] text-white rounded-md hover:bg-[#138A58] cursor-pointer"
                            >
                              Dar Baixa
                            </button>
                          )}
                          {canModifyEntry(item.status) && (
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setCancelReason('Lançamento cancelado pelo usuário');
                                setCancelTarget(item);
                              }}
                              title="Cancelar título"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#DC3545] hover:bg-[#DC3545]/10 rounded-md cursor-pointer"
                            >
                              <Ban className="w-3 h-3" /> Cancelar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-lg w-full p-6 my-8">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 mb-4">
              <h3 className="text-base font-bold text-[#10243A]">
                {editingEntry ? 'Editar Título Financeiro' : 'Novo Título Financeiro'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setEditingEntry(null);
                }}
                className="cursor-pointer"
              >
                <X className="w-5 h-5 text-[#64748B]" />
              </button>
            </div>

            {modalError && (
              <div className="mb-3 p-2.5 rounded-lg bg-[#DC3545]/10 border border-[#DC3545]/25 text-xs text-[#DC3545]">
                {modalError}
              </div>
            )}

            <form onSubmit={handleSaveEntry} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Tipo</label>
                  <select
                    value={form.kind}
                    onChange={(e) => setForm({ ...form, kind: e.target.value as 'PAGAR' | 'RECEBER' })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="PAGAR">Conta a Pagar</option>
                    <option value="RECEBER">Conta a Receber</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Categoria</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as FinancialCategory })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Descrição *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Fornecedor / Cliente *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={form.counterpartyName}
                  onChange={(e) => setForm({ ...form, counterpartyName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Valor (R$) *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Vencimento *</label>
                  <input
                    type="date"
                    required
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>

              {editingEntry && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#F1F5F9]">
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Situação</label>
                    <select
                      value={form.status}
                      onChange={(e) =>
                        setForm({ ...form, status: e.target.value as 'PENDENTE' | 'PAGO' | 'ATRASADO' })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="PENDENTE">Pendente</option>
                      <option value="ATRASADO">Em Atraso</option>
                      <option value="PAGO">Pago</option>
                    </select>
                  </div>
                  {form.status === 'PAGO' && (
                    <div>
                      <label className="block font-medium text-[#334155] mb-1">Meio de Pgto</label>
                      <select
                        value={form.paymentMethod}
                        onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })}
                        className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                      >
                        <option value="PIX">Pix</option>
                        <option value="DINHEIRO">Dinheiro</option>
                        <option value="TRANSFERENCIA">Transferência</option>
                        <option value="DEBITO">Cartão Débito</option>
                        <option value="CREDITO">Cartão Crédito</option>
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Taxa Cartão (R$)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.cardFeeAmount}
                      onChange={(e) => setForm({ ...form, cardFeeAmount: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                    />
                  </div>
                </div>
              )}

              {editingEntry && (
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Motivo da edição</label>
                  <input
                    type="text"
                    value={form.reason}
                    onChange={(e) => setForm({ ...form, reason: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setEditingEntry(null);
                  }}
                  className="px-4 py-2 text-xs border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs bg-[#1769AA] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Salvando...' : editingEntry ? 'Salvar Alterações' : 'Salvar Título'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {settleTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-[#10243A]">Baixar Título: {settleTarget.description}</h3>
            <p className="text-xs text-[#475569]">
              Valor: <strong className="font-mono-tabular">{formatBRL(settleTarget.amount)}</strong>
            </p>
            {modalError && (
              <div className="p-2.5 rounded-lg bg-[#DC3545]/10 border border-[#DC3545]/25 text-xs text-[#DC3545]">
                {modalError}
              </div>
            )}
            <form onSubmit={handleSettle} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#334155] mb-1">Meio de Pagamento</label>
                <select
                  value={settleMethod}
                  onChange={(e) => {
                    const nextMethod = e.target.value as PaymentMethod;
                    setSettleMethod(nextMethod);
                    setCardFee(isCardPaymentMethod(nextMethod) ? String(defaultCardFee) : '0');
                  }}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                >
                  <option value="PIX">Pix</option>
                  <option value="DINHEIRO">Dinheiro (atualiza caixa aberto)</option>
                  <option value="TRANSFERENCIA">Transferência</option>
                  <option value="DEBITO">Cartão Débito</option>
                  <option value="CREDITO">Cartão Crédito</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Taxa de Cartão / Tarifa (R$)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={cardFee}
                  onChange={(e) => setCardFee(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setSettleTarget(null)}
                  className="px-4 py-2 text-xs border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs bg-[#16A36A] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Confirmando...' : 'Confirmar Liquidação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-[#10243A]">Cancelar Título Financeiro</h3>
            <p className="text-xs text-[#475569]">
              Deseja cancelar <strong>{cancelTarget.description}</strong> ({formatBRL(cancelTarget.amount)})? O título não entrará mais nos totais nem no DRE.
            </p>
            {modalError && (
              <div className="p-2.5 rounded-lg bg-[#DC3545]/10 border border-[#DC3545]/25 text-xs text-[#DC3545]">
                {modalError}
              </div>
            )}
            <form onSubmit={handleCancelEntry} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#334155] mb-1">Motivo do cancelamento</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 text-xs border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs bg-[#DC3545] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Cancelando...' : 'Confirmar Cancelamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
