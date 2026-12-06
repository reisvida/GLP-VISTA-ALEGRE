import React, { useMemo, useState } from 'react';
import { PackageCheck, RefreshCw, Truck, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useErpData } from '../../contexts/ErpDataContext';
import { formatBRL, roundMoney } from '../../lib/formatters';
import { registerBatchProductEntryTx } from '../../services/erpTransactions';
import { ProductCategory } from '../../types/erp';

const CATEGORY_ORDER: Record<ProductCategory, number> = {
  GLP_P13: 1,
  GLP_P20: 2,
  GLP_P45: 3,
  AGUA: 4,
  KIT_INSTALACAO: 5,
  REGULADOR: 6,
  GARRAFA: 7,
  VASILHAME: 8,
  MANGUEIRA: 9,
  ACESSORIO: 10,
  OUTRO: 11,
};

interface EntryDraftRow {
  quantity: string;
  returnEmptyQty: string;
  unitCost: string;
}

export function ProductEntryModal({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess?: (summary: string) => void;
}) {
  const { profile, effectiveRole } = useAuth();
  const { products, suppliers } = useErpData();

  const canEditCost = ['OWNER', 'MANAGER', 'STOCK'].includes(effectiveRole);

  const orderedProducts = useMemo(() => {
    return [...products]
      .filter((p) => p.status === 'ATIVO')
      .sort((a, b) => {
        const oa = CATEGORY_ORDER[a.category] ?? 99;
        const ob = CATEGORY_ORDER[b.category] ?? 99;
        if (oa !== ob) return oa - ob;
        return a.name.localeCompare(b.name, 'pt-BR');
      });
  }, [products]);

  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.active),
    [suppliers],
  );

  const [drafts, setDrafts] = useState<Record<string, EntryDraftRow>>({});
  const [matchEmptyOneToOne, setMatchEmptyOneToOne] = useState(true);
  const [supplierId, setSupplierId] = useState('');
  const [customOrigin, setCustomOrigin] = useState('Distribuidora / Carga');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [reason, setReason] = useState('Entrada de carga diária');
  const [generatePayable, setGeneratePayable] = useState(false);
  const [dueDate, setDueDate] = useState(() =>
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const getRow = (productId: string, defaultCost: number): EntryDraftRow => {
    return (
      drafts[productId] ?? {
        quantity: '',
        returnEmptyQty: '',
        unitCost: String(defaultCost),
      }
    );
  };

  const updateRowQty = (productId: string, val: string, maxEmpty: number, isCylinder: boolean, defaultCost: number) => {
    const cleanQty = val.replace(/[^\d]/g, '');
    const numericQty = Math.max(0, Number(cleanQty) || 0);
    setDrafts((prev) => {
      const curr = prev[productId] ?? {
        quantity: '',
        returnEmptyQty: '',
        unitCost: String(defaultCost),
      };
      const nextReturn =
        isCylinder && matchEmptyOneToOne
          ? numericQty > 0
            ? String(Math.min(numericQty, maxEmpty))
            : ''
          : curr.returnEmptyQty;
      return {
        ...prev,
        [productId]: {
          ...curr,
          quantity: cleanQty,
          returnEmptyQty: nextReturn,
        },
      };
    });
  };

  const updateRowField = (
    productId: string,
    field: 'returnEmptyQty' | 'unitCost',
    value: string,
    defaultCost: number,
  ) => {
    setDrafts((prev) => {
      const curr = prev[productId] ?? {
        quantity: '',
        returnEmptyQty: '',
        unitCost: String(defaultCost),
      };
      return {
        ...prev,
        [productId]: {
          ...curr,
          [field]: value,
        },
      };
    });
  };

  const applyOneToOneAll = () => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const p of orderedProducts) {
        if (!p.isCylinderControlled) continue;
        const row = next[p.id];
        if (!row) continue;
        const qty = Math.max(0, Math.floor(Number(row.quantity) || 0));
        next[p.id] = {
          ...row,
          returnEmptyQty: qty > 0 ? String(Math.min(qty, p.emptyQty)) : '',
        };
      }
      return next;
    });
  };

  const selectedEntries = orderedProducts
    .map((p) => {
      const row = getRow(p.id, p.costPrice);
      const quantity = Math.max(0, Math.floor(Number(row.quantity) || 0));
      const returnEmptyQty = p.isCylinderControlled
        ? Math.max(0, Math.floor(Number(row.returnEmptyQty) || 0))
        : 0;
      const unitCost = canEditCost ? roundMoney(Math.max(0, Number(row.unitCost) || 0)) : p.costPrice;
      return {
        product: p,
        quantity,
        returnEmptyQty,
        unitCost,
        totalCost: roundMoney(quantity * unitCost),
      };
    })
    .filter((entry) => entry.quantity > 0);

  const totalUnits = selectedEntries.reduce((acc, e) => acc + e.quantity, 0);
  const totalReturnedEmpty = selectedEntries.reduce((acc, e) => acc + e.returnEmptyQty, 0);
  const totalEstimatedCost = roundMoney(selectedEntries.reduce((acc, e) => acc + e.totalCost, 0));

  const selectedSupplier = activeSuppliers.find((s) => s.id === supplierId);
  const effectiveOrigin = selectedSupplier ? selectedSupplier.name : customOrigin;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setError(null);

    if (selectedEntries.length === 0) {
      setError('Informe a quantidade de entrada para pelo menos um produto.');
      return;
    }

    for (const entry of selectedEntries) {
      if (entry.returnEmptyQty > entry.product.emptyQty) {
        setError(
          `Retorno de casco vazio (${entry.returnEmptyQty}) excede o saldo vazio disponível (${entry.product.emptyQty}) de ${entry.product.name}.`,
        );
        return;
      }
    }

    setBusy(true);
    try {
      await registerBatchProductEntryTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          items: selectedEntries.map((entry) => ({
            productId: entry.product.id,
            quantity: entry.quantity,
            unitCost: entry.unitCost,
            returnEmptyQty: entry.returnEmptyQty,
          })),
          origin: effectiveOrigin,
          supplierId: selectedSupplier?.id,
          supplierName: selectedSupplier?.name,
          invoiceNumber,
          reason,
          generatePayable: generatePayable && totalEstimatedCost > 0,
          dueDate,
        },
      );

      const summary = selectedEntries
        .map((entry) => `+${entry.quantity} ${entry.product.name}`)
        .join(', ');
      setDrafts({});
      setInvoiceNumber('');
      setReason('Entrada de carga diária');
      setGeneratePayable(false);
      onSuccess?.(
        `Entrada registrada: ${summary}${totalReturnedEmpty > 0 ? ` (${totalReturnedEmpty} cascos vazios retornados)` : ''}.`,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao registrar entrada de produto.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-4xl w-full p-6 my-8 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#16A36A]/10 text-[#16A36A] flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#10243A]">
                Entrada de Produto (Chegada de Carga)
              </h3>
              <p className="text-xs text-[#64748B]">
                Atualiza o estoque cheio, baixa cascos vazios retornados e reflete automaticamente na Folha Diária.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer p-1 hover:bg-[#F1F5F9] rounded-lg">
            <X className="w-5 h-5 text-[#64748B]" />
          </button>
        </div>

        {error && (
          <div className="p-3 bg-[#DC3545]/10 border border-[#DC3545]/25 rounded-lg text-xs text-[#DC3545]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Dados da Carga / Fornecedor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#F8FAFC] p-3.5 rounded-xl border border-[#E2E8F0]">
            <div>
              <label className="block font-medium text-[#334155] mb-1">Fornecedor Cadastrado</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="">Informar origem manualmente</option>
                {activeSuppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-[#334155] mb-1">
                {selectedSupplier ? 'Origem Confirmada' : 'Origem / Distribuidora *'}
              </label>
              <input
                type="text"
                required={!selectedSupplier}
                disabled={Boolean(selectedSupplier)}
                value={selectedSupplier ? selectedSupplier.name : customOrigin}
                onChange={(e) => setCustomOrigin(e.target.value)}
                placeholder="Ex: Supergasbras / Ultragaz"
                className="w-full px-2.5 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white disabled:bg-[#F1F5F9]"
              />
            </div>

            <div>
              <label className="block font-medium text-[#334155] mb-1">NF de Entrada (opcional)</label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Ex: NF-10492"
                className="w-full px-2.5 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block font-medium text-[#334155] mb-1">Observação / Motivo *</label>
              <input
                type="text"
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Entrada de carga diária"
                className="w-full px-2.5 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              />
            </div>
          </div>

          {/* Barra de troca 1:1 */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#10243A] cursor-pointer">
              <input
                type="checkbox"
                checked={matchEmptyOneToOne}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setMatchEmptyOneToOne(checked);
                  if (checked) applyOneToOneAll();
                }}
              />
              Troca 1:1 automática (retornar 1 casco vazio para cada botijão cheio recebido, até o limite disponível)
            </label>
            <button
              type="button"
              onClick={applyOneToOneAll}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1769AA] hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Igualar retorno aos vazios
            </button>
          </div>

          {/* Lista rápida de produtos */}
          <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] sticky top-0 z-10">
                  <tr>
                    <th className="text-left px-3 py-2.5 font-medium">Produto</th>
                    <th className="text-right px-3 py-2.5 font-medium">Saldo Atual</th>
                    <th className="text-center px-3 py-2.5 font-medium">Qtd Entrada (+)</th>
                    <th className="text-center px-3 py-2.5 font-medium">Retorno Vazio (−)</th>
                    <th className="text-right px-3 py-2.5 font-medium">Custo Un. (R$)</th>
                    <th className="text-right px-3 py-2.5 font-medium">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {orderedProducts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[#64748B]">
                        Nenhum produto ativo cadastrado.
                      </td>
                    </tr>
                  ) : (
                    orderedProducts.map((p) => {
                      const row = getRow(p.id, p.costPrice);
                      const qty = Math.max(0, Math.floor(Number(row.quantity) || 0));
                      const retEmpty = p.isCylinderControlled
                        ? Math.max(0, Math.floor(Number(row.returnEmptyQty) || 0))
                        : 0;
                      const unitCost = canEditCost
                        ? roundMoney(Math.max(0, Number(row.unitCost) || 0))
                        : p.costPrice;
                      const emptyOverflow = p.isCylinderControlled && retEmpty > p.emptyQty;

                      return (
                        <tr
                          key={p.id}
                          className={qty > 0 ? 'bg-[#16A36A]/5' : 'hover:bg-[#F8FAFC]'}
                        >
                          <td className="px-3 py-2">
                            <p className="font-semibold text-[#10243A]">{p.name}</p>
                            <p className="text-[11px] text-[#64748B] font-mono-tabular">
                              {p.sku} · {p.category}
                            </p>
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular">
                            <span className="font-semibold text-[#16A36A]">{p.fullQty} cheios</span>
                            {p.isCylinderControlled && (
                              <span className="block text-[11px] text-[#64748B]">
                                {p.emptyQty} vazios
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="number"
                              min="0"
                              value={row.quantity}
                              onChange={(e) =>
                                updateRowQty(
                                  p.id,
                                  e.target.value,
                                  p.emptyQty,
                                  p.isCylinderControlled,
                                  p.costPrice,
                                )
                              }
                              placeholder="0"
                              className="w-20 px-2 py-1.5 text-center font-mono-tabular font-bold border border-[#CBD5E1] rounded-lg bg-white text-[#10243A] focus:outline-none focus:border-[#16A36A]"
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            {p.isCylinderControlled ? (
                              <div>
                                <input
                                  type="number"
                                  min="0"
                                  max={p.emptyQty}
                                  value={row.returnEmptyQty}
                                  onChange={(e) =>
                                    updateRowField(p.id, 'returnEmptyQty', e.target.value, p.costPrice)
                                  }
                                  placeholder="0"
                                  className={`w-20 px-2 py-1.5 text-center font-mono-tabular border rounded-lg bg-white ${
                                    emptyOverflow
                                      ? 'border-[#DC3545] text-[#DC3545]'
                                      : 'border-[#CBD5E1] text-[#10243A]'
                                  }`}
                                />
                                {emptyOverflow && (
                                  <span className="block text-[10px] text-[#DC3545]">
                                    Máx {p.emptyQty}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-[#94A3B8]">N/A</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {canEditCost ? (
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.unitCost}
                                onChange={(e) =>
                                  updateRowField(p.id, 'unitCost', e.target.value, p.costPrice)
                                }
                                className="w-24 px-2 py-1.5 text-right font-mono-tabular border border-[#CBD5E1] rounded-lg bg-white"
                              />
                            ) : (
                              <span className="font-mono-tabular text-[#475569]">
                                {formatBRL(p.costPrice)}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular font-semibold text-[#10243A]">
                            {qty > 0 ? formatBRL(roundMoney(qty * unitCost)) : '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Financeiro opcional + Resumo */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4">
            <div className="space-y-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#10243A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={generatePayable}
                  onChange={(e) => setGeneratePayable(e.target.checked)}
                />
                Gerar título em Contas a Pagar (Fornecedor) com o custo total
              </label>
              {generatePayable && (
                <div className="flex items-center gap-2 pl-5">
                  <span className="text-[#64748B]">Vencimento:</span>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="px-2.5 py-1 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-5 font-mono-tabular">
              <div>
                <span className="block text-[11px] text-[#64748B]">Total Entrada</span>
                <span className="text-base font-bold text-[#16A36A]">{totalUnits} un.</span>
              </div>
              <div>
                <span className="block text-[11px] text-[#64748B]">Cascos Vazios Ret.</span>
                <span className="text-base font-bold text-[#10243A]">{totalReturnedEmpty} un.</span>
              </div>
              <div>
                <span className="block text-[11px] text-[#64748B]">Custo Estimado</span>
                <span className="text-base font-bold text-[#1769AA]">{formatBRL(totalEstimatedCost)}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-[#CBD5E1] rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy || totalUnits === 0}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-[#16A36A] hover:bg-[#15803D] text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              <PackageCheck className="w-4 h-4" />
              {busy ? 'Registrando entrada...' : 'Confirmar Entrada de Produto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
