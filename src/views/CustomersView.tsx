import React, { useMemo, useState } from 'react';
import { BellRing, Edit3, Plus, Search, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, formatDateBR, roundMoney } from '../lib/formatters';
import { saveCustomerTx } from '../services/erpTransactions';
import { Customer } from '../types/erp';

export function CustomersView() {
  const { profile } = useAuth();
  const { customers } = useErpData();

  const [search, setSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<'TODOS' | 'RESIDENCIAL' | 'COMERCIAL' | 'LEMBRETE'>('TODOS');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    personType: 'PF' as 'PF' | 'PJ',
    customerSegment: 'RESIDENCIAL' as 'RESIDENCIAL' | 'COMERCIAL',
    name: '',
    tradeName: '',
    document: '',
    stateRegistration: '',
    phone: '',
    email: '',
    street: '',
    neighborhood: '',
    city: 'Goiânia',
    state: 'GO',
    zipCode: '',
    origin: 'WhatsApp',
    campaign: '',
    reorderIntervalDays: '',
    notes: '',
    active: true,
  });

  const isDueForReorder = (c: Customer) => {
    if (!c.reorderIntervalDays || !c.lastPurchaseAt) return false;
    const daysSince = (Date.now() - new Date(c.lastPurchaseAt).getTime()) / 86400000;
    return daysSince >= c.reorderIntervalDays;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (segmentFilter === 'RESIDENCIAL' && c.customerSegment !== 'RESIDENCIAL') return false;
      if (segmentFilter === 'COMERCIAL' && c.customerSegment !== 'COMERCIAL') return false;
      if (segmentFilter === 'LEMBRETE' && !isDueForReorder(c)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.neighborhood.toLowerCase().includes(q) ||
        (c.document || '').toLowerCase().includes(q)
      );
    });
  }, [customers, search, segmentFilter]);

  const openNew = () => {
    setEditing(null);
    setError(null);
    setForm({
      personType: 'PF',
      customerSegment: 'RESIDENCIAL',
      name: '',
      tradeName: '',
      document: '',
      stateRegistration: '',
      phone: '',
      email: '',
      street: '',
      neighborhood: '',
      city: 'Goiânia',
      state: 'GO',
      zipCode: '',
      origin: 'WhatsApp',
      campaign: '',
      reorderIntervalDays: '',
      notes: '',
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setError(null);
    setForm({
      personType: c.personType,
      customerSegment: c.customerSegment,
      name: c.name,
      tradeName: c.tradeName || '',
      document: c.document || '',
      stateRegistration: c.stateRegistration || '',
      phone: c.phone,
      email: c.email || '',
      street: c.street,
      neighborhood: c.neighborhood,
      city: c.city,
      state: c.state || 'GO',
      zipCode: c.zipCode || '',
      origin: c.origin || 'Balcão / Direto',
      campaign: c.campaign || '',
      reorderIntervalDays: c.reorderIntervalDays ? String(c.reorderIntervalDays) : '',
      notes: c.notes || '',
      active: c.active,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setError(null);
    try {
      await saveCustomerTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          id: editing?.id,
          personType: form.personType,
          customerSegment: form.customerSegment,
          name: form.name,
          tradeName: form.tradeName,
          document: form.document,
          stateRegistration: form.stateRegistration,
          phone: form.phone,
          email: form.email,
          street: form.street,
          neighborhood: form.neighborhood,
          city: form.city,
          state: form.state,
          zipCode: form.zipCode,
          origin: form.origin,
          campaign: form.campaign,
          reorderIntervalDays: form.reorderIntervalDays ? Number(form.reorderIntervalDays) : undefined,
          notes: form.notes,
          active: form.active,
        },
      );
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar cliente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">CRM e Gestão de Clientes</h2>
          <p className="text-sm text-[#64748B]">
            Cadastro de consumidores residenciais e comerciais com histórico, origem e lembrete configurável por cliente.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#1769AA] text-white text-sm font-medium rounded-lg hover:bg-[#13558A] cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Novo Cliente
        </button>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col md:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, telefone, CPF/CNPJ ou bairro..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F3F5F8] rounded-lg w-fit">
          {(
            [
              ['TODOS', 'Todos'],
              ['RESIDENCIAL', 'Residencial'],
              ['COMERCIAL', 'Comercial'],
              ['LEMBRETE', 'Lembretes de Recompra'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSegmentFilter(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                segmentFilter === id ? 'bg-white text-[#10243A] shadow-sm' : 'text-[#64748B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Cliente / Documento</th>
                <th className="text-left px-4 py-3 font-medium">Segmento · Origem</th>
                <th className="text-left px-4 py-3 font-medium">Endereço</th>
                <th className="text-right px-4 py-3 font-medium">Pedidos</th>
                <th className="text-right px-4 py-3 font-medium">Ticket Médio</th>
                <th className="text-right px-4 py-3 font-medium">Total Comprado</th>
                <th className="text-left px-4 py-3 font-medium">Última Compra</th>
                <th className="text-right px-4 py-3 font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#64748B]">
                    Nenhum cliente encontrado.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const ticket = c.ordersCount > 0 ? roundMoney(c.totalSpent / c.ordersCount) : 0;
                  const due = isDueForReorder(c);
                  return (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#10243A]">{c.name}</p>
                        <p className="text-[#64748B] font-mono-tabular">
                          {c.phone} {c.document ? `· ${c.document}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[#334155]">
                        {c.customerSegment} ({c.personType})
                        <span className="block text-[11px] text-[#64748B]">
                          {c.origin || 'Direto'}
                          {c.campaign ? ` · ${c.campaign}` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#475569]">
                        {c.street}
                        <span className="block text-[11px] text-[#64748B]">
                          {c.neighborhood} · {c.city}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular">{c.ordersCount}</td>
                      <td className="px-4 py-3 text-right font-mono-tabular">{formatBRL(ticket)}</td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-[#10243A]">
                        {formatBRL(c.totalSpent)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono-tabular text-[#475569]">
                          {c.lastPurchaseAt ? formatDateBR(c.lastPurchaseAt) : 'Sem compras'}
                        </span>
                        {due && (
                          <span className="flex items-center gap-1 text-[11px] text-[#C2570D] font-medium mt-0.5">
                            <BellRing className="w-3 h-3" /> Lembrete ({c.reorderIntervalDays}d)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#1769AA] hover:bg-[#1769AA]/10 rounded cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Editar
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-2xl w-full p-6 my-8">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 mb-4">
              <h3 className="text-base font-bold text-[#10243A]">
                {editing ? `Editar Cliente: ${editing.name}` : 'Novo Cliente'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-[#64748B]" />
              </button>
            </div>
            {error && <div className="mb-3 p-2.5 bg-[#DC3545]/10 text-[#DC3545] text-xs rounded-lg">{error}</div>}
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Tipo Pessoa</label>
                  <select
                    value={form.personType}
                    onChange={(e) => {
                      const pt = e.target.value as 'PF' | 'PJ';
                      setForm({
                        ...form,
                        personType: pt,
                        customerSegment: pt === 'PJ' ? 'COMERCIAL' : 'RESIDENCIAL',
                      });
                    }}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="PF">Pessoa Física (PF)</option>
                    <option value="PJ">Pessoa Jurídica (PJ)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Classificação</label>
                  <select
                    value={form.customerSegment}
                    onChange={(e) => setForm({ ...form, customerSegment: e.target.value as 'RESIDENCIAL' | 'COMERCIAL' })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="RESIDENCIAL">Residencial</option>
                    <option value="COMERCIAL">Comercial</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-[#334155] mb-1">
                    {form.personType === 'PJ' ? 'Razão Social *' : 'Nome Completo *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                {form.personType === 'PJ' && (
                  <>
                    <div>
                      <label className="block font-medium text-[#334155] mb-1">Nome Fantasia</label>
                      <input
                        type="text"
                        value={form.tradeName}
                        onChange={(e) => setForm({ ...form, tradeName: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#334155] mb-1">Inscrição Estadual</label>
                      <input
                        type="text"
                        value={form.stateRegistration}
                        onChange={(e) => setForm({ ...form, stateRegistration: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                  </>
                )}
                <div>
                  <label className="block font-medium text-[#334155] mb-1">
                    {form.personType === 'PJ' ? 'CNPJ' : 'CPF'}
                  </label>
                  <input
                    type="text"
                    value={form.document}
                    onChange={(e) => setForm({ ...form, document: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Telefone / WhatsApp *</label>
                  <input
                    type="text"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-[#334155] mb-1">Endereço *</label>
                  <input
                    type="text"
                    required
                    value={form.street}
                    onChange={(e) => setForm({ ...form, street: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Bairro *</label>
                  <input
                    type="text"
                    required
                    value={form.neighborhood}
                    onChange={(e) => setForm({ ...form, neighborhood: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Cidade *</label>
                  <input
                    type="text"
                    required
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Origem de Aquisição</label>
                  <select
                    value={form.origin}
                    onChange={(e) => setForm({ ...form, origin: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Google Ads">Google Ads</option>
                    <option value="Meta Ads">Meta Ads</option>
                    <option value="QR Code">QR Code / Imã</option>
                    <option value="Indicação">Indicação</option>
                    <option value="Balcão / Direto">Balcão / Direto</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">
                    Lembrete de Recompra (dias, opcional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.reorderIntervalDays}
                    onChange={(e) => setForm({ ...form, reorderIntervalDays: e.target.value })}
                    placeholder="Configurado por perfil de consumo"
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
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
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Salvando...' : 'Salvar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
