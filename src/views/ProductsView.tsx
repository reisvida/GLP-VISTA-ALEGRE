import React, { useMemo, useState } from 'react';
import { CheckCircle2, Edit3, Plus, Search, X, XCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL } from '../lib/formatters';
import { canAdjustStock } from '../lib/permissions';
import { createProductTx, updateProductDetailsTx } from '../services/erpTransactions';
import { Product, ProductCategory } from '../types/erp';

const CATEGORY_OPTIONS: { value: ProductCategory; label: string; defaultCylinder: boolean }[] = [
  { value: 'GLP_P13', label: 'GLP P13 (13kg)', defaultCylinder: true },
  { value: 'GLP_P20', label: 'GLP P20 (20kg)', defaultCylinder: true },
  { value: 'GLP_P45', label: 'GLP P45 (45kg)', defaultCylinder: true },
  { value: 'AGUA', label: 'Água (Galão 20L)', defaultCylinder: true },
  { value: 'GARRAFA', label: 'Garrafa / Água Pack', defaultCylinder: false },
  { value: 'REGULADOR', label: 'Reguladores', defaultCylinder: false },
  { value: 'MANGUEIRA', label: 'Mangueiras', defaultCylinder: false },
  { value: 'KIT_INSTALACAO', label: 'Kit Click / Instalação', defaultCylinder: false },
  { value: 'VASILHAME', label: 'Vasilhame (Casco)', defaultCylinder: false },
  { value: 'ACESSORIO', label: 'Acessórios', defaultCylinder: false },
  { value: 'OUTRO', label: 'Outros Produtos', defaultCylinder: false },
];

const SHEET_TEMPLATES: {
  label: string;
  name: string;
  sku: string;
  category: ProductCategory;
  isCylinderControlled: boolean;
}[] = [
  { label: 'P13', name: 'Botijão GLP P13 (13kg)', sku: 'GLP-P13', category: 'GLP_P13', isCylinderControlled: true },
  { label: 'P20', name: 'Cilindro GLP P20 (20kg)', sku: 'GLP-P20', category: 'GLP_P20', isCylinderControlled: true },
  { label: 'P45', name: 'Cilindro GLP P45 (45kg)', sku: 'GLP-P45', category: 'GLP_P45', isCylinderControlled: true },
  { label: 'Água', name: 'Água Mineral Galão 20L', sku: 'AGUA-20L', category: 'AGUA', isCylinderControlled: true },
  { label: 'Garrafa', name: 'Garrafa / Fardo Água', sku: 'GARRAFA-UN', category: 'GARRAFA', isCylinderControlled: false },
  { label: 'Regulador', name: 'Regulador de Gás', sku: 'REG-GLP', category: 'REGULADOR', isCylinderControlled: false },
  { label: 'Kit Click', name: 'Kit Click (Regulador + Mangueira)', sku: 'KIT-CLICK', category: 'KIT_INSTALACAO', isCylinderControlled: false },
  { label: 'Vasilhame', name: 'Vasilhame / Casco Vazio P13', sku: 'VAS-P13', category: 'VASILHAME', isCylinderControlled: false },
];

export function ProductsView() {
  const { profile, effectiveRole } = useAuth();
  const { products } = useErpData();
  const canEdit = canAdjustStock(effectiveRole);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('TODOS');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    sku: '',
    barcode: '',
    category: 'GLP_P13' as ProductCategory,
    costPrice: '82',
    salePrice: '115',
    minStock: '15',
    unit: 'UN',
    isCylinderControlled: true,
    fullQty: '0',
    emptyQty: '0',
    damagedQty: '0',
    maintenanceQty: '0',
    withCustomersQty: '0',
    withSuppliersQty: '0',
    depotOwnedQty: '0',
    thirdPartyQty: '0',
    status: 'ATIVO' as 'ATIVO' | 'INATIVO',
    reason: 'Ajuste de catálogo de produtos',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'TODOS' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, catFilter]);

  const openCreate = () => {
    setEditing(null);
    setError(null);
    setForm({
      name: '',
      sku: '',
      barcode: '',
      category: 'GLP_P13',
      costPrice: '0',
      salePrice: '0',
      minStock: '10',
      unit: 'UN',
      isCylinderControlled: true,
      fullQty: '0',
      emptyQty: '0',
      damagedQty: '0',
      maintenanceQty: '0',
      withCustomersQty: '0',
      withSuppliersQty: '0',
      depotOwnedQty: '0',
      thirdPartyQty: '0',
      status: 'ATIVO',
      reason: 'Cadastro inicial',
    });
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setError(null);
    setForm({
      name: p.name,
      sku: p.sku,
      barcode: p.barcode || '',
      category: p.category,
      costPrice: String(p.costPrice),
      salePrice: String(p.salePrice),
      minStock: String(p.minStock),
      unit: p.unit,
      isCylinderControlled: p.isCylinderControlled,
      fullQty: String(p.fullQty),
      emptyQty: String(p.emptyQty),
      damagedQty: String(p.damagedQty),
      maintenanceQty: String(p.maintenanceQty),
      withCustomersQty: String(p.withCustomersQty),
      withSuppliersQty: String(p.withSuppliersQty),
      depotOwnedQty: String(p.depotOwnedQty),
      thirdPartyQty: String(p.thirdPartyQty),
      status: p.status,
      reason: 'Atualização de cadastro e preço',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await updateProductDetailsTx(
          { uid: profile.uid, name: profile.name, role: profile.role },
          editing.id,
          {
            name: form.name,
            sku: form.sku,
            barcode: form.barcode,
            category: form.category,
            costPrice: Number(form.costPrice),
            salePrice: Number(form.salePrice),
            minStock: Number(form.minStock),
            unit: form.unit,
            status: form.status,
            isCylinderControlled: form.isCylinderControlled,
            fullQty: Number(form.fullQty),
            emptyQty: Number(form.emptyQty),
            damagedQty: Number(form.damagedQty),
            maintenanceQty: Number(form.maintenanceQty),
            withCustomersQty: Number(form.withCustomersQty),
            withSuppliersQty: Number(form.withSuppliersQty),
            depotOwnedQty: Number(form.depotOwnedQty),
            thirdPartyQty: Number(form.thirdPartyQty),
          },
          form.reason || 'Atualização cadastral e de saldo',
        );
      } else {
        await createProductTx(
          { uid: profile.uid, name: profile.name, role: profile.role },
          {
            name: form.name,
            sku: form.sku,
            barcode: form.barcode,
            category: form.category,
            costPrice: Number(form.costPrice),
            salePrice: Number(form.salePrice),
            minStock: Number(form.minStock),
            unit: form.unit,
            isCylinderControlled: form.isCylinderControlled,
            fullQty: Number(form.fullQty),
            emptyQty: Number(form.emptyQty),
            damagedQty: Number(form.damagedQty),
            maintenanceQty: Number(form.maintenanceQty),
            withCustomersQty: Number(form.withCustomersQty),
            withSuppliersQty: Number(form.withSuppliersQty),
            depotOwnedQty: Number(form.depotOwnedQty),
            thirdPartyQty: Number(form.thirdPartyQty),
          },
        );
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar produto.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Produtos e Catálogo GLP</h2>
          <p className="text-sm text-[#64748B]">
            Cadastro de botijões P13, P20, P45, reguladores, mangueiras, kits e controle de vasilhames.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#1769AA] hover:bg-[#13558A] text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Novo Produto
          </button>
        )}
      </div>

      {/* Filtros */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por nome, SKU ou código de barras..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1769AA]"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#10243A] focus:outline-none focus:border-[#1769AA]"
        >
          <option value="TODOS">Todas as categorias</option>
          {CATEGORY_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {/* Tabela */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs text-[#64748B]">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Produto / SKU</th>
                <th className="text-left px-4 py-3 font-medium">Categoria</th>
                <th className="text-right px-4 py-3 font-medium">Custo</th>
                <th className="text-right px-4 py-3 font-medium">Venda</th>
                <th className="text-right px-4 py-3 font-medium">Cheios / Disp.</th>
                <th className="text-right px-4 py-3 font-medium">Vazios</th>
                <th className="text-left px-4 py-3 font-medium">Status</th>
                {canEdit && <th className="text-right px-4 py-3 font-medium">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 8 : 7} className="px-4 py-10 text-center text-xs text-[#64748B]">
                    Nenhum produto encontrado. Cadastre os itens de GLP e acessórios para iniciar.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#10243A]">{p.name}</p>
                      <p className="text-xs text-[#64748B] font-mono-tabular">
                        {p.sku}
                        {p.barcode ? ` · EAN ${p.barcode}` : ''}
                        {p.isCylinderControlled ? ' · Controlado por vasilhame' : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#334155]">
                      {CATEGORY_OPTIONS.find((c) => c.value === p.category)?.label || p.category}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-[#475569]">
                      {formatBRL(p.costPrice)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-[#10243A]">
                      {formatBRL(p.salePrice)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular">
                      <span
                        className={`font-semibold ${
                          p.fullQty <= p.minStock ? 'text-[#DC3545]' : 'text-[#16A36A]'
                        }`}
                      >
                        {p.fullQty} {p.unit}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-[#475569]">
                      {p.isCylinderControlled ? p.emptyQty : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {p.status === 'ATIVO' ? (
                        <span className="inline-flex items-center gap-1 text-[#16A36A] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Ativo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#DC3545] font-medium">
                          <XCircle className="w-3.5 h-3.5" /> Inativo
                        </span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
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

      {/* Modal Cadastro / Edição */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-2xl w-full p-6 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-[#E2E8F0] mb-5">
              <h3 className="text-base font-bold text-[#10243A]">
                {editing ? `Editar Produto: ${editing.name}` : 'Novo Produto no Catálogo'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#64748B] hover:text-[#10243A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-[#DC3545]/10 border border-[#DC3545]/25 text-xs text-[#DC3545]">
                {error}
              </div>
            )}

            {!editing && (
              <div className="mb-4 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                <p className="text-[11px] font-semibold text-[#10243A] mb-2">
                  Preenchimento rápido conforme Folha Diária:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SHEET_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.sku}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          name: tpl.name,
                          sku: tpl.sku,
                          category: tpl.category,
                          isCylinderControlled: tpl.isCylinderControlled,
                        }))
                      }
                      className="px-2.5 py-1 text-[11px] font-medium bg-white border border-[#CBD5E1] rounded-md text-[#10243A] hover:border-[#1769AA] hover:text-[#1769AA] cursor-pointer"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#334155] mb-1">Nome do Produto *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Ex: Botijão GLP P13 (13kg)"
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1769AA]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">SKU *</label>
                  <input
                    type="text"
                    required
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="GLP-P13"
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1769AA]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Código de Barras</label>
                  <input
                    type="text"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1769AA]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Categoria *</label>
                  <select
                    value={form.category}
                    onChange={(e) => {
                      const cat = e.target.value as ProductCategory;
                      const opt = CATEGORY_OPTIONS.find((c) => c.value === cat);
                      setForm({
                        ...form,
                        category: cat,
                        isCylinderControlled: opt ? opt.defaultCylinder : form.isCylinderControlled,
                      });
                    }}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Unidade de Medida *</label>
                  <input
                    type="text"
                    required
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Custo Unitário (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.costPrice}
                    onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Preço de Venda (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.salePrice}
                    onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Estoque Mínimo</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.minStock}
                    onChange={(e) => setForm({ ...form, minStock: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as 'ATIVO' | 'INATIVO' })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="ATIVO">Ativo</option>
                    <option value="INATIVO">Inativo</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-[#10243A] pt-1">
                <input
                  type="checkbox"
                  checked={form.isCylinderControlled}
                  onChange={(e) => setForm({ ...form, isCylinderControlled: e.target.checked })}
                />
                Produto controlado por vasilhame (GLP retornável)
              </label>

              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-3">
                <p className="text-xs font-semibold text-[#10243A]">
                  {editing
                    ? 'Saldos de Estoque (alterações geram movimentação automática no Estoque)'
                    : 'Saldos Iniciais (geram movimentação auditável)'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1">Cheios / Disp.</label>
                    <input
                      type="number"
                      min="0"
                      value={form.fullQty}
                      onChange={(e) => setForm({ ...form, fullQty: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded-md bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1">Vazios</label>
                    <input
                      type="number"
                      min="0"
                      value={form.emptyQty}
                      onChange={(e) => setForm({ ...form, emptyQty: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded-md bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1">Com Clientes</label>
                    <input
                      type="number"
                      min="0"
                      value={form.withCustomersQty}
                      onChange={(e) => setForm({ ...form, withCustomersQty: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded-md bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1">Com Fornecedores</label>
                    <input
                      type="number"
                      min="0"
                      value={form.withSuppliersQty}
                      onChange={(e) => setForm({ ...form, withSuppliersQty: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded-md bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1">Danificados</label>
                    <input
                      type="number"
                      min="0"
                      value={form.damagedQty}
                      onChange={(e) => setForm({ ...form, damagedQty: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded-md bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1">Manutenção</label>
                    <input
                      type="number"
                      min="0"
                      value={form.maintenanceQty}
                      onChange={(e) => setForm({ ...form, maintenanceQty: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded-md bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1">Próprios Depósito</label>
                    <input
                      type="number"
                      min="0"
                      value={form.depotOwnedQty}
                      onChange={(e) => setForm({ ...form, depotOwnedQty: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded-md bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1">De Terceiros</label>
                    <input
                      type="number"
                      min="0"
                      value={form.thirdPartyQty}
                      onChange={(e) => setForm({ ...form, thirdPartyQty: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded-md bg-white font-mono-tabular"
                    />
                  </div>
                </div>
                {editing && (
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1">Motivo da alteração</label>
                    <input
                      type="text"
                      minLength={3}
                      value={form.reason}
                      onChange={(e) => setForm({ ...form, reason: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-md bg-white"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#475569] border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Salvando...' : editing ? 'Salvar Alterações' : 'Cadastrar Produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
