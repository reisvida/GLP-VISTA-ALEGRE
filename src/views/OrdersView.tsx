import React, { useMemo, useState } from 'react';
import { Ban, CheckCircle2, Eye, FileDown, Search, X, XCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, formatDateTimeBR, getSaleNetProfit } from '../lib/formatters';
import { exportSaleReceiptPDF } from '../lib/pdfExport';
import { canCancelSale } from '../lib/permissions';
import { cancelSaleTx } from '../services/erpTransactions';
import { Sale } from '../types/erp';

export function OrdersView() {
  const { profile, branch, effectiveRole } = useAuth();
  const { sales, deliveries, activeRegister } = useErpData();
  const allowCancel = canCancelSale(effectiveRole);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'CONFIRMADA' | 'CANCELADA'>('TODOS');
  const [selected, setSelected] = useState<Sale | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Sale | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (statusFilter !== 'TODOS' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.saleNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.sellerName.toLowerCase().includes(q)
      );
    });
  }, [sales, search, statusFilter]);

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !cancelTarget) return;
    setError(null);
    setCancelling(true);
    try {
      const relatedDelivery = deliveries.find((d) => d.saleId === cancelTarget.id);
      await cancelSaleTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        cancelTarget.id,
        cancelReason,
        activeRegister?.id,
        relatedDelivery?.id,
      );
      setCancelTarget(null);
      setCancelReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cancelar venda.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#10243A]">Pedidos e Histórico de Vendas</h2>
        <p className="text-sm text-[#64748B]">
          Vendas originais são preservadas permanentemente. Cancelamentos geram estorno auditável de estoque e caixa.
        </p>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nº pedido, cliente ou vendedor..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1769AA]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#F3F5F8] rounded-lg w-fit">
          {(['TODOS', 'CONFIRMADA', 'CANCELADA'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                statusFilter === st ? 'bg-white text-[#10243A] shadow-sm' : 'text-[#64748B]'
              }`}
            >
              {st === 'TODOS' ? 'Todos' : st === 'CONFIRMADA' ? 'Confirmadas' : 'Canceladas'}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs text-[#64748B]">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Pedido</th>
                <th className="text-left px-4 py-3 font-medium">Data/Hora</th>
                <th className="text-left px-4 py-3 font-medium">Cliente</th>
                <th className="text-left px-4 py-3 font-medium">Canal</th>
                <th className="text-right px-4 py-3 font-medium">Total</th>
                <th className="text-left px-4 py-3 font-medium">Situação</th>
                <th className="text-right px-4 py-3 font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#64748B]">
                    Nenhuma venda encontrada com os filtros atuais.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono-tabular font-semibold text-[#10243A]">
                      {s.saleNumber}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono-tabular text-[#475569]">
                      {formatDateTimeBR(s.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#10243A]">{s.customerName}</p>
                      <p className="text-xs text-[#64748B]">Vendedor: {s.sellerName}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#334155]">
                      {s.channel} · {s.customerSegment}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-bold text-[#10243A]">
                      {formatBRL(s.total)}
                      {(s.cardFeeTotal || 0) > 0 && (
                        <span className="block text-[10px] font-medium text-[#C2570D]">
                          Taxa -{formatBRL(s.cardFeeTotal || 0)} · Líq. {formatBRL(s.netTotal ?? s.total - (s.cardFeeTotal || 0))}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {s.status === 'CONFIRMADA' ? (
                        <span className="inline-flex items-center gap-1 text-[#16A36A] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> {s.paymentStatus}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#DC3545] font-medium">
                          <XCircle className="w-3.5 h-3.5" /> Cancelada
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelected(s)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#1769AA] hover:bg-[#1769AA]/10 rounded cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> Ver
                      </button>
                      <button
                        type="button"
                        onClick={() => exportSaleReceiptPDF(s, branch)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#334155] hover:bg-[#F3F5F8] rounded cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" /> PDF
                      </button>
                      {allowCancel && s.status === 'CONFIRMADA' && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTarget(s);
                            setError(null);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#DC3545] hover:bg-[#DC3545]/10 rounded cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" /> Cancelar
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Detalhes */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <h3 className="text-base font-bold text-[#10243A]">
                Detalhes do Pedido {selected.saleNumber}
              </h3>
              <button type="button" onClick={() => setSelected(null)} className="cursor-pointer">
                <X className="w-5 h-5 text-[#64748B]" />
              </button>
            </div>
            <div className="text-xs space-y-1 text-[#334155]">
              <p><strong>Cliente:</strong> {selected.customerName} ({selected.customerSegment})</p>
              <p><strong>Data/Hora:</strong> {formatDateTimeBR(selected.createdAt)}</p>
              <p><strong>Vendedor:</strong> {selected.sellerName}</p>
              <p><strong>Canal:</strong> {selected.channel}</p>
            </div>
            <div className="border-t border-b border-[#E2E8F0] py-3 space-y-2 text-xs">
              {selected.items.map((item, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>
                    {item.quantity}× {item.productName}
                  </span>
                  <span className="font-mono-tabular font-semibold">{formatBRL(item.totalPrice)}</span>
                </div>
              ))}
            </div>
            <div className="text-xs space-y-1">
              <div className="flex justify-between"><span>Subtotal</span><span className="font-mono-tabular">{formatBRL(selected.subtotal)}</span></div>
              <div className="flex justify-between"><span>Desconto</span><span className="font-mono-tabular">-{formatBRL(selected.discount)}</span></div>
              <div className="flex justify-between"><span>Taxa Entrega</span><span className="font-mono-tabular">{formatBRL(selected.deliveryFee)}</span></div>
              <div className="flex justify-between text-sm font-bold text-[#10243A] pt-1">
                <span>Total Bruto</span>
                <span className="font-mono-tabular">{formatBRL(selected.total)}</span>
              </div>
              {(selected.cardFeeTotal || 0) > 0 && (
                <>
                  <div className="flex justify-between text-[#DC3545]">
                    <span>Taxa Máquina Cartão</span>
                    <span className="font-mono-tabular">-{formatBRL(selected.cardFeeTotal || 0)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-[#10243A]">
                    <span>Valor Líquido Recebido</span>
                    <span className="font-mono-tabular">{formatBRL(selected.netTotal ?? selected.total - (selected.cardFeeTotal || 0))}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between font-semibold text-[#16A36A] pt-1 border-t border-[#F1F5F9]">
                <span>Lucro Líquido Estimado</span>
                <span className="font-mono-tabular">{formatBRL(getSaleNetProfit(selected))}</span>
              </div>
            </div>
            {selected.payments.length > 0 && (
              <div className="text-xs bg-[#F8FAFC] p-3 rounded-lg space-y-1">
                <p className="font-semibold text-[#10243A]">Pagamentos:</p>
                {selected.payments.map((p, i) => (
                  <p key={i} className="font-mono-tabular">
                    {p.method}: {formatBRL(p.amount)}
                    {(p.cardFee || 0) > 0 ? ` (taxa máq. -${formatBRL(p.cardFee || 0)})` : ''}
                  </p>
                ))}
              </div>
            )}
            {selected.status === 'CANCELADA' && (
              <div className="text-xs bg-[#DC3545]/10 text-[#DC3545] p-3 rounded-lg">
                <strong>Cancelada:</strong> {selected.cancelReason}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Cancelamento */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-md w-full p-6">
            <h3 className="text-base font-bold text-[#DC3545] mb-2">
              Cancelar Venda {cancelTarget.saleNumber}
            </h3>
            <p className="text-xs text-[#475569] mb-4">
              Esta operação irá gerar estorno automático de estoque, cancelar eventual entrega em aberto e lançar estorno no caixa aberto. O registro original será mantido para auditoria.
            </p>
            {error && (
              <div className="mb-3 p-2.5 bg-[#DC3545]/10 text-[#DC3545] text-xs rounded-lg">{error}</div>
            )}
            <form onSubmit={handleCancel} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Justificativa do Cancelamento *
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Informe o motivo detalhado (mínimo 5 caracteres)..."
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 text-xs font-medium border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={cancelling}
                  className="px-4 py-2 text-xs font-medium bg-[#DC3545] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {cancelling ? 'Estornando...' : 'Confirmar Cancelamento e Estorno'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
