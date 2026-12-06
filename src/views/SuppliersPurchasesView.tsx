import React, { useState } from 'react';
import { CheckCircle2, Edit3, PackageCheck, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, formatDateTimeBR, roundMoney } from '../lib/formatters';
import { canAdjustStock } from '../lib/permissions';
import {
  createPurchaseOrderTx,
  createSupplierTx,
  receivePurchaseTx,
  updateSupplierTx,
} from '../services/erpTransactions';
import { Purchase, PurchaseItem, Supplier } from '../types/erp';

export function SuppliersView() {
  const { profile, effectiveRole } = useAuth();
  const { suppliers } = useErpData();
  const canEdit = canAdjustStock(effectiveRole);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    cnpj: '',
    phone: '',
    email: '',
    address: '',
    contactName: '',
    active: true,
  });

  const openCreate = () => {
    setEditing(null);
    setError(null);
    setForm({ name: '', cnpj: '', phone: '', email: '', address: '', contactName: '', active: true });
    setModalOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setError(null);
    setForm({
      name: s.name,
      cnpj: s.cnpj,
      phone: s.phone,
      email: s.email || '',
      address: s.address || '',
      contactName: s.contactName || '',
      active: s.active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setError(null);
    try {
      const actor = { uid: profile.uid, name: profile.name, role: profile.role };
      if (editing) {
        await updateSupplierTx(actor, editing.id, form);
      } else {
        await createSupplierTx(actor, form);
      }
      setModalOpen(false);
      setEditing(null);
      setForm({ name: '', cnpj: '', phone: '', email: '', address: '', contactName: '', active: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar fornecedor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Fornecedores e Distribuidoras</h2>
          <p className="text-sm text-[#64748B]">Cadastro de distribuidoras de GLP e fornecedores de acessórios.</p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#1769AA] text-white text-sm font-medium rounded-lg hover:bg-[#13558A] cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Novo Fornecedor
          </button>
        )}
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Razão Social</th>
                <th className="text-left px-4 py-3 font-medium">CNPJ</th>
                <th className="text-left px-4 py-3 font-medium">Telefone</th>
                <th className="text-left px-4 py-3 font-medium">Contato</th>
                <th className="text-left px-4 py-3 font-medium">E-mail / Endereço</th>
                {canEdit && <th className="text-right px-4 py-3 font-medium">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {suppliers.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} className="px-4 py-8 text-center text-[#64748B]">
                    Nenhum fornecedor cadastrado.
                  </td>
                </tr>
              ) : (
                suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-semibold text-[#10243A]">
                      {s.name}
                      {!s.active && (
                        <span className="ml-2 text-[10px] font-medium text-[#DC3545]">(Inativo)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-[#475569]">{s.cnpj}</td>
                    <td className="px-4 py-3 text-[#334155]">{s.phone}</td>
                    <td className="px-4 py-3 text-[#334155]">{s.contactName || '—'}</td>
                    <td className="px-4 py-3 text-[#475569]">
                      {s.email || '—'}
                      {s.address ? ` · ${s.address}` : ''}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#1769AA] hover:bg-[#1769AA]/10 rounded-md cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Editar
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 mb-4">
              <h3 className="text-base font-bold text-[#10243A]">
                {editing ? 'Editar Fornecedor' : 'Cadastrar Fornecedor'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setEditing(null);
                }}
                className="cursor-pointer"
              >
                <X className="w-5 h-5 text-[#64748B]" />
              </button>
            </div>
            {error && <div className="mb-3 p-2.5 bg-[#DC3545]/10 text-[#DC3545] text-xs rounded-lg">{error}</div>}
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#334155] mb-1">Nome / Razão Social *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">CNPJ *</label>
                  <input
                    type="text"
                    required
                    value={form.cnpj}
                    onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Telefone *</label>
                  <input
                    type="text"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Contato Comercial</label>
                  <input
                    type="text"
                    value={form.contactName}
                    onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">E-mail</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Endereço</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              {editing && (
                <label className="flex items-center gap-2 font-medium text-[#10243A]">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  />
                  Fornecedor ativo
                </label>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setEditing(null);
                  }}
                  className="px-4 py-2 text-xs border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs bg-[#1769AA] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Salvando...' : editing ? 'Salvar Alterações' : 'Salvar Fornecedor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function PurchasesView() {
  const { profile } = useAuth();
  const { purchases, suppliers, products } = useErpData();

  const [createOpen, setCreateOpen] = useState(false);
  const [receiveTarget, setReceiveTarget] = useState<Purchase | null>(null);
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [items, setItems] = useState<PurchaseItem[]>([]);
  const [notes, setNotes] = useState('');

  const [recInvoice, setRecInvoice] = useState('');
  const [recPayable, setRecPayable] = useState(true);
  const [recDueDate, setRecDueDate] = useState(() => new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const addItemRow = () => {
    const p = products[0];
    if (!p) return;
    setItems([
      ...items,
      {
        productId: p.id,
        productName: p.name,
        quantity: 10,
        unitCost: p.costPrice,
        totalCost: roundMoney(10 * p.costPrice),
      },
    ]);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const sup = suppliers.find((s) => s.id === supplierId);
    if (!sup || items.length === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      await createPurchaseOrderTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          supplierId: sup.id,
          supplierName: sup.name,
          invoiceNumber,
          items,
          notes,
          isDemo: false,
        },
      );
      setCreateOpen(false);
      setItems([]);
      setInvoiceNumber('');
      setNotes('');
      setFeedback('Pedido de compra criado como PENDENTE. O estoque só será atualizado ao confirmar o recebimento.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao criar pedido de compra.');
    } finally {
      setBusy(false);
    }
  };

  const handleReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !receiveTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await receivePurchaseTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        receiveTarget.id,
        recInvoice,
        recPayable,
        recDueDate,
      );
      setReceiveTarget(null);
      setFeedback('Recebimento confirmado: estoque atualizado, custo médio recalculado e conta a pagar gerada.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao confirmar recebimento.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Pedidos de Compra e Entradas</h2>
          <p className="text-sm text-[#64748B]">
            Compras pendentes não alteram o estoque até a conferência física e confirmação de recebimento.
          </p>
        </div>
        <button
          type="button"
          disabled={suppliers.length === 0 || products.length === 0}
          onClick={() => {
            setSupplierId(suppliers[0]?.id || '');
            if (items.length === 0 && products[0]) {
              setItems([
                {
                  productId: products[0].id,
                  productName: products[0].name,
                  quantity: 10,
                  unitCost: products[0].costPrice,
                  totalCost: roundMoney(10 * products[0].costPrice),
                },
              ]);
            }
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#1769AA] text-white text-sm font-medium rounded-lg hover:bg-[#13558A] disabled:opacity-50 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Novo Pedido de Compra
        </button>
      </div>

      {feedback && (
        <div className="p-3 bg-[#1769AA]/10 border border-[#1769AA]/25 rounded-lg text-xs text-[#10243A] font-medium">
          {feedback}
        </div>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Data</th>
                <th className="text-left px-4 py-3 font-medium">Fornecedor</th>
                <th className="text-left px-4 py-3 font-medium">Doc. Fiscal Entrada</th>
                <th className="text-left px-4 py-3 font-medium">Itens</th>
                <th className="text-right px-4 py-3 font-medium">Total</th>
                <th className="text-left px-4 py-3 font-medium">Status</th>
                <th className="text-right px-4 py-3 font-medium">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {purchases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">
                    Nenhum pedido de compra registrado.
                  </td>
                </tr>
              ) : (
                purchases.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono-tabular text-[#475569]">{formatDateTimeBR(p.createdAt)}</td>
                    <td className="px-4 py-3 font-semibold text-[#10243A]">{p.supplierName}</td>
                    <td className="px-4 py-3 font-mono-tabular text-[#475569]">{p.invoiceNumber || 'Aguardando NF'}</td>
                    <td className="px-4 py-3 text-[#334155]">
                      {p.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-bold text-[#10243A]">
                      {formatBRL(p.totalAmount)}
                    </td>
                    <td className="px-4 py-3">
                      {p.status === 'RECEBIDA' ? (
                        <span className="inline-flex items-center gap-1 text-[#16A36A] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Recebida
                        </span>
                      ) : (
                        <span className="text-[#C2570D] font-medium">{p.status}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.status === 'PENDENTE' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReceiveTarget(p);
                            setRecInvoice(p.invoiceNumber || '');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#16A36A] text-white rounded-md hover:bg-[#138A58] cursor-pointer"
                        >
                          <PackageCheck className="w-3.5 h-3.5" /> Confirmar Recebimento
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

      {/* Modal Criar Pedido */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-2xl w-full p-6 my-8">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 mb-4">
              <h3 className="text-base font-bold text-[#10243A]">Novo Pedido de Compra</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-[#64748B]" />
              </button>
            </div>
            <form onSubmit={handleCreateOrder} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Fornecedor *</label>
                  <select
                    required
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">NF de Entrada (opcional)</label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="Ex: 00045120"
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#10243A]">Itens do Pedido</span>
                  <button
                    type="button"
                    onClick={addItemRow}
                    className="text-[#1769AA] font-medium hover:underline cursor-pointer"
                  >
                    + Adicionar Item
                  </button>
                </div>
                {items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={item.productId}
                      onChange={(e) => {
                        const prod = products.find((p) => p.id === e.target.value);
                        if (!prod) return;
                        const next = [...items];
                        next[idx] = {
                          productId: prod.id,
                          productName: prod.name,
                          quantity: next[idx].quantity,
                          unitCost: prod.costPrice,
                          totalCost: roundMoney(next[idx].quantity * prod.costPrice),
                        };
                        setItems(next);
                      }}
                      className="col-span-5 px-2 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      value={item.quantity}
                      onChange={(e) => {
                        const q = Math.max(1, Number(e.target.value));
                        const next = [...items];
                        next[idx] = { ...next[idx], quantity: q, totalCost: roundMoney(q * next[idx].unitCost) };
                        setItems(next);
                      }}
                      className="col-span-2 px-2 py-1.5 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                      placeholder="Qtd"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={item.unitCost}
                      onChange={(e) => {
                        const c = Math.max(0, Number(e.target.value));
                        const next = [...items];
                        next[idx] = { ...next[idx], unitCost: c, totalCost: roundMoney(next[idx].quantity * c) };
                        setItems(next);
                      }}
                      className="col-span-3 px-2 py-1.5 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                      placeholder="Custo Un."
                    />
                    <span className="col-span-1 font-mono-tabular text-right font-semibold">
                      {formatBRL(item.totalCost)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setItems(items.filter((_, i) => i !== idx))}
                      className="col-span-1 text-[#DC3545] flex justify-end cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs bg-[#1769AA] text-white rounded-lg cursor-pointer"
                >
                  {busy ? 'Salvando...' : 'Criar Pedido Pendente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Recebimento */}
      {receiveTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-[#10243A]">
              Confirmar Recebimento — {receiveTarget.supplierName}
            </h3>
            <p className="text-xs text-[#475569]">
              Total da compra: <strong className="font-mono-tabular">{formatBRL(receiveTarget.totalAmount)}</strong>. Esta ação dará entrada física no estoque e atualizará o custo médio ponderado.
            </p>
            <form onSubmit={handleReceive} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#334155] mb-1">Número da NF-e de Entrada</label>
                <input
                  type="text"
                  value={recInvoice}
                  onChange={(e) => setRecInvoice(e.target.value)}
                  placeholder="Ex: 00045120"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                />
              </div>
              <label className="flex items-center gap-2 font-medium text-[#10243A]">
                <input
                  type="checkbox"
                  checked={recPayable}
                  onChange={(e) => setRecPayable(e.target.checked)}
                />
                Gerar título em Contas a Pagar automaticamente
              </label>
              {recPayable && (
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Data de Vencimento</label>
                  <input
                    type="date"
                    required
                    value={recDueDate}
                    onChange={(e) => setRecDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setReceiveTarget(null)}
                  className="px-4 py-2 text-xs border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs bg-[#16A36A] text-white rounded-lg cursor-pointer"
                >
                  {busy ? 'Processando...' : 'Confirmar Entrada'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
