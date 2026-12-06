import React, { useMemo, useState } from 'react';
import { Link2, Megaphone, Plus, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, roundMoney } from '../lib/formatters';
import { createMarketingCampaignTx } from '../services/erpTransactions';
import { MarketingChannel } from '../types/erp';

export function MarketingView() {
  const { profile, effectiveRole } = useAuth();
  const { customers, sales, campaigns } = useErpData();
  const canCreate = effectiveRole === 'OWNER' || effectiveRole === 'MANAGER';

  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [utmSource, setUtmSource] = useState('whatsapp');
  const [utmCampaign, setUtmCampaign] = useState('recompra_p13');
  const [whatsappNum, setWhatsappNum] = useState('5521999999999');

  const [form, setForm] = useState({
    name: '',
    channel: 'WHATSAPP' as MarketingChannel,
    utmSource: 'whatsapp',
    utmCampaign: '',
    budget: '0',
    leadsCount: '0',
  });

  const analytics = useMemo(() => {
    const residentialCount = customers.filter((c) => c.customerSegment === 'RESIDENCIAL').length;
    const commercialCount = customers.filter((c) => c.customerSegment === 'COMERCIAL').length;

    const byOrigin = new Map<string, { customers: number; revenue: number }>();
    const customerOriginMap = new Map<string, string>();
    for (const c of customers) {
      const orig = c.origin || 'Balcão / Direto';
      customerOriginMap.set(c.id, orig);
      const prev = byOrigin.get(orig) ?? { customers: 0, revenue: 0 };
      prev.customers += 1;
      byOrigin.set(orig, prev);
    }

    const byNeighborhood = new Map<string, { orders: number; revenue: number }>();
    const customerNeighborhoodMap = new Map<string, string>();
    for (const c of customers) {
      customerNeighborhoodMap.set(c.id, c.neighborhood);
    }

    for (const s of sales) {
      if (s.status !== 'CONFIRMADA') continue;
      const orig = (s.customerId && customerOriginMap.get(s.customerId)) || (s.channel === 'WHATSAPP' ? 'WhatsApp' : 'Balcão / Direto');
      const prevOrig = byOrigin.get(orig) ?? { customers: 0, revenue: 0 };
      prevOrig.revenue = roundMoney(prevOrig.revenue + s.total);
      byOrigin.set(orig, prevOrig);

      const hood = (s.customerId && customerNeighborhoodMap.get(s.customerId)) || 'Não informado';
      const prevHood = byNeighborhood.get(hood) ?? { orders: 0, revenue: 0 };
      prevHood.orders += 1;
      prevHood.revenue = roundMoney(prevHood.revenue + s.total);
      byNeighborhood.set(hood, prevHood);
    }

    return {
      residentialCount,
      commercialCount,
      byOrigin: Array.from(byOrigin.entries()).sort((a, b) => b[1].revenue - a[1].revenue),
      byNeighborhood: Array.from(byNeighborhood.entries()).sort((a, b) => b[1].orders - a[1].orders),
    };
  }, [customers, sales]);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    try {
      await createMarketingCampaignTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          name: form.name,
          channel: form.channel,
          utmSource: form.utmSource,
          utmCampaign: form.utmCampaign,
          budget: Number(form.budget),
          leadsCount: Number(form.leadsCount),
        },
      );
      setModalOpen(false);
      setForm({ name: '', channel: 'WHATSAPP', utmSource: 'whatsapp', utmCampaign: '', budget: '0', leadsCount: '0' });
    } finally {
      setBusy(false);
    }
  };

  const generatedLink = `https://wa.me/${whatsappNum.replace(/\D/g, '')}?text=${encodeURIComponent(
    `Olá! Vim pela campanha ${utmCampaign} (${utmSource}) e gostaria de pedir gás.`,
  )}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Marketing e Aquisição de Clientes</h2>
          <p className="text-sm text-[#64748B]">
            Atribuição por canal de origem, pedidos por bairro, campanhas locais e links rastreáveis.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#1769AA] text-white text-sm font-medium rounded-lg hover:bg-[#13558A] cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Nova Campanha
          </button>
        )}
      </div>

      {/* Aviso LGPD */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex items-start gap-3 text-xs text-[#334155]">
        <ShieldCheck className="w-5 h-5 text-[#16A36A] shrink-0 mt-0.5" />
        <p>
          <strong>Conformidade LGPD e Limites de Plataforma:</strong> O rastreamento de Google Ads, Meta Ads, links de WhatsApp e QR Codes registra apenas atribuições declaradas ou parâmetros UTM em pedidos efetivados com consentimento, sem identificação individual de pessoas que apenas visualizaram anúncios.
        </p>
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
          <p className="text-xs text-[#64748B]">Clientes Totais na Base</p>
          <p className="text-2xl font-bold font-mono-tabular text-[#10243A] mt-1">{customers.length}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
          <p className="text-xs text-[#64748B]">Clientes Residenciais</p>
          <p className="text-2xl font-bold font-mono-tabular text-[#1769AA] mt-1">{analytics.residentialCount}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
          <p className="text-xs text-[#64748B]">Clientes Comerciais</p>
          <p className="text-2xl font-bold font-mono-tabular text-[#F47721] mt-1">{analytics.commercialCount}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#10243A] mb-3">Receita e Clientes por Origem</h3>
          <table className="w-full text-xs">
            <thead className="border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="text-left py-2 font-medium">Origem</th>
                <th className="text-right py-2 font-medium">Clientes</th>
                <th className="text-right py-2 font-medium">Receita</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {analytics.byOrigin.map(([orig, stats]) => (
                <tr key={orig}>
                  <td className="py-2.5 font-medium text-[#10243A]">{orig}</td>
                  <td className="py-2.5 text-right font-mono-tabular">{stats.customers}</td>
                  <td className="py-2.5 text-right font-mono-tabular font-semibold">{formatBRL(stats.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#10243A] mb-3">Pedidos por Bairro</h3>
          <table className="w-full text-xs">
            <thead className="border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="text-left py-2 font-medium">Bairro</th>
                <th className="text-right py-2 font-medium">Pedidos</th>
                <th className="text-right py-2 font-medium">Receita</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {analytics.byNeighborhood.map(([hood, stats]) => (
                <tr key={hood}>
                  <td className="py-2.5 font-medium text-[#10243A]">{hood}</td>
                  <td className="py-2.5 text-right font-mono-tabular">{stats.orders}</td>
                  <td className="py-2.5 text-right font-mono-tabular font-semibold">{formatBRL(stats.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Gerador de Link Rastreável WhatsApp / QR */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4 text-[#1769AA]" />
          <h3 className="text-sm font-bold text-[#10243A]">Gerador de Link WhatsApp / Campanha UTM</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <input
            type="text"
            value={whatsappNum}
            onChange={(e) => setWhatsappNum(e.target.value)}
            placeholder="WhatsApp (55 + DDD + Número)"
            className="px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono-tabular"
          />
          <input
            type="text"
            value={utmSource}
            onChange={(e) => setUtmSource(e.target.value)}
            placeholder="utm_source (ex: google_ads, meta, imã)"
            className="px-3 py-2 border border-[#CBD5E1] rounded-lg"
          />
          <input
            type="text"
            value={utmCampaign}
            onChange={(e) => setUtmCampaign(e.target.value)}
            placeholder="utm_campaign"
            className="px-3 py-2 border border-[#CBD5E1] rounded-lg"
          />
        </div>
        <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-xs font-mono-tabular break-all text-[#1769AA]">
          {generatedLink}
        </div>
      </div>

      {/* Campanhas Cadastradas */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-[#F47721]" />
          <h3 className="text-sm font-bold text-[#10243A]">Campanhas Registradas</h3>
        </div>
        <table className="w-full text-xs">
          <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
            <tr>
              <th className="text-left px-4 py-2.5 font-medium">Campanha</th>
              <th className="text-left px-4 py-2.5 font-medium">Canal</th>
              <th className="text-right px-4 py-2.5 font-medium">Orçamento</th>
              <th className="text-right px-4 py-2.5 font-medium">Leads</th>
              <th className="text-right px-4 py-2.5 font-medium">Pedidos</th>
              <th className="text-right px-4 py-2.5 font-medium">Receita</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {campaigns.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-[#64748B]">
                  Nenhuma campanha cadastrada.
                </td>
              </tr>
            ) : (
              campaigns.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-2.5 font-semibold text-[#10243A]">{c.name}</td>
                  <td className="px-4 py-2.5 text-[#475569]">{c.channel}</td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular">{formatBRL(c.budget)}</td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular">{c.leadsCount}</td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular">{c.convertedOrders}</td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular font-semibold">{formatBRL(c.revenueGenerated)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 mb-4">
              <h3 className="text-base font-bold text-[#10243A]">Nova Campanha</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-[#64748B]" />
              </button>
            </div>
            <form onSubmit={handleCreateCampaign} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#334155] mb-1">Nome da Campanha *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Canal</label>
                <select
                  value={form.channel}
                  onChange={(e) => setForm({ ...form, channel: e.target.value as MarketingChannel })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                >
                  <option value="GOOGLE_ADS">Google Ads</option>
                  <option value="META_ADS">Meta Ads</option>
                  <option value="WHATSAPP">Links de WhatsApp</option>
                  <option value="QR_CODE">QR Codes</option>
                  <option value="LOCAL">Campanha Local</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Orçamento (R$)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.budget}
                    onChange={(e) => setForm({ ...form, budget: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Leads Registrados</label>
                  <input
                    type="number"
                    min="0"
                    value={form.leadsCount}
                    onChange={(e) => setForm({ ...form, leadsCount: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-[#CBD5E1] rounded-lg cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 bg-[#1769AA] text-white rounded-lg cursor-pointer">
                  {busy ? 'Salvando...' : 'Criar Campanha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
