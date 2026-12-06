import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, formatDateBR, roundMoney } from '../lib/formatters';
import { createFinancialEntryTx, settleFinancialEntryTx } from '../services/erpTransactions';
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
  const { profile } = useAuth();
  const { financialEntries, sales, activeRegister } = useErpData();

  const [tab, setTab] = useState<'PAGAR' | 'RECEBER' | 'DRE'>('PAGAR');
  const [modalOpen, setModalOpen] = useState(false);
  const [settleTarget, setSettleTarget] = useState<FinancialEntry | null>(null);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('PIX');
  const [cardFee, setCardFee] = useState('0');
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    kind: 'PAGAR' as 'PAGAR' | 'RECEBER',
    category: 'COMBUSTIVEL' as FinancialCategory,
    description: '',
    counterpartyName: '',
    amount: '',
    dueDate: new Date().toISOString().slice(0, 10),
  });

  const todayKey = new Date().toISOString().slice(0, 10);

  const dre = useMemo(() => {
    const validSales = sales.filter((s) => s.status === 'CONFIRMADA');
    const receitaBruta = roundMoney(validSales.reduce((acc, s) => acc + s.subtotal + s.deliveryFee, 0));
    const descontos = roundMoney(validSales.reduce((acc, s) => acc + s.discount, 0));
    const receitaLiquida = roundMoney(receitaBruta - descontos);
    const cpv = roundMoney(validSales.reduce((acc, s) => acc + s.costTotal, 0));
    const despesasOperacionais = roundMoney(
      financialEntries
        .filter((f) => f.kind === 'PAGAR' && f.status !== 'CANCELADO')
        .reduce((acc, f) => acc + f.amount, 0),
    );
    const taxasCartao = roundMoney(
      financialEntries.reduce((acc, f) => acc + (f.cardFeeAmount || 0), 0),
    );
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

  const listEntries = useMemo(() => {
    if (tab === 'DRE') return [];
    return financialEntries.filter((f) => f.kind === tab);
  }, [financialEntries, tab]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    try {
      await createFinancialEntryTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          kind: form.kind,
          category: form.category,
          description: form.description,
          counterpartyName: form.counterpartyName,
          amount: Number(form.amount),
          dueDate: form.dueDate,
        },
      );
      setModalOpen(false);
      setForm({ ...form, description: '', counterpartyName: '', amount: '' });
    } finally {
      setBusy(false);
    }
  };

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !settleTarget) return;
    setBusy(true);
    try {
      await settleFinancialEntryTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        settleTarget.id,
        settleMethod,
        Number(cardFee || 0),
        activeRegister?.id,
      );
      setSettleTarget(null);
      setCardFee('0');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Financeiro e Resultado Operacional</h2>
          <p className="text-sm text-[#64748B]">
            Contas a pagar, contas a receber, taxas de cartão e demonstrativo operacional (faturamento nunca confundido com lucro).
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({ ...form, kind: tab === 'RECEBER' ? 'RECEBER' : 'PAGAR' });
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#1769AA] text-white text-sm font-medium rounded-lg hover:bg-[#13558A] cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Novo Lançamento
        </button>
      </div>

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
                  <th className="text-right px-4 py-3 font-medium">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {listEntries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">
                      Nenhum título cadastrado em {tab === 'PAGAR' ? 'Contas a Pagar' : 'Contas a Receber'}.
                    </td>
                  </tr>
                ) : (
                  listEntries.map((item) => {
                    const overdue = item.status === 'PENDENTE' && item.dueDate < todayKey;
                    return (
                      <tr key={item.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-mono-tabular text-[#475569]">
                          {formatDateBR(item.dueDate)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#10243A]">{item.description}</td>
                        <td className="px-4 py-3 text-[#475569]">{item.category}</td>
                        <td className="px-4 py-3 text-[#334155]">{item.counterpartyName}</td>
                        <td className="px-4 py-3 text-right font-mono-tabular font-bold text-[#10243A]">
                          {formatBRL(item.amount)}
                        </td>
                        <td className="px-4 py-3">
                          {item.status === 'PAGO' ? (
                            <span className="inline-flex items-center gap-1 text-[#16A36A] font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Pago ({item.paymentMethod})
                            </span>
                          ) : overdue ? (
                            <span className="text-[#DC3545] font-semibold">Vencido</span>
                          ) : (
                            <span className="text-[#C2570D] font-medium">Pendente</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {item.status === 'PENDENTE' && (
                            <button
                              type="button"
                              onClick={() => setSettleTarget(item)}
                              className="px-2.5 py-1 text-xs font-medium bg-[#16A36A] text-white rounded-md cursor-pointer"
                            >
                              Dar Baixa
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 mb-4">
              <h3 className="text-base font-bold text-[#10243A]">Novo Título Financeiro</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-[#64748B]" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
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
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs bg-[#1769AA] text-white rounded-lg cursor-pointer"
                >
                  {busy ? 'Salvando...' : 'Salvar Título'}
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
            <form onSubmit={handleSettle} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#334155] mb-1">Meio de Pagamento</label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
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
                  className="px-4 py-2 text-xs bg-[#16A36A] text-white rounded-lg cursor-pointer"
                >
                  {busy ? 'Confirmando...' : 'Confirmar Liquidação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
