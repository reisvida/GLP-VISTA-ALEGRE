import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Database,
  Flame,
  PackageCheck,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, formatNumber, roundMoney, toDate, toSaoPauloDateKey } from '../lib/formatters';
import { canAccessSection } from '../lib/permissions';
import { NavSectionId, ProductCategory } from '../types/erp';

type PeriodFilter = 'HOJE' | 'ONTEM' | '7_DIAS' | '30_DIAS' | 'MES_ATUAL' | 'PERSONALIZADO';
type ChartGranularity = 'DIA' | 'SEMANA' | 'MES';

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  GLP_P13: 'GLP P13',
  GLP_P20: 'GLP P20',
  GLP_P45: 'GLP P45',
  AGUA: 'Água (Galão)',
  GARRAFA: 'Garrafa',
  REGULADOR: 'Reguladores',
  MANGUEIRA: 'Mangueiras',
  KIT_INSTALACAO: 'Kit Click / Instalação',
  VASILHAME: 'Vasilhame (Casco)',
  ACESSORIO: 'Acessórios',
  OUTRO: 'Outros',
};

export function DashboardView({ onNavigate }: { onNavigate: (id: NavSectionId) => void }) {
  const { effectiveRole } = useAuth();
  const { products, sales, customers, deliveries, financialEntries } = useErpData();

  const [period, setPeriod] = useState<PeriodFilter>('30_DIAS');
  const [customStart, setCustomStart] = useState(() => toSaoPauloDateKey(new Date(Date.now() - 14 * 86400000)));
  const [customEnd, setCustomEnd] = useState(() => toSaoPauloDateKey(new Date()));
  const [granularity, setGranularity] = useState<ChartGranularity>('DIA');

  const todayKey = toSaoPauloDateKey(new Date());
  const yesterdayKey = toSaoPauloDateKey(new Date(Date.now() - 86400000));
  const currentMonthPrefix = todayKey.slice(0, 7);

  const dateRange = useMemo(() => {
    const now = new Date();
    let start = todayKey;
    let end = todayKey;
    if (period === 'ONTEM') {
      start = yesterdayKey;
      end = yesterdayKey;
    } else if (period === '7_DIAS') {
      start = toSaoPauloDateKey(new Date(now.getTime() - 6 * 86400000));
    } else if (period === '30_DIAS') {
      start = toSaoPauloDateKey(new Date(now.getTime() - 29 * 86400000));
    } else if (period === 'MES_ATUAL') {
      start = `${currentMonthPrefix}-01`;
    } else if (period === 'PERSONALIZADO') {
      start = customStart || todayKey;
      end = customEnd || todayKey;
    }
    return { start, end };
  }, [period, customStart, customEnd, todayKey, yesterdayKey, currentMonthPrefix]);

  const activeSales = useMemo(() => sales.filter((s) => s.status === 'CONFIRMADA'), [sales]);

  const periodSales = useMemo(
    () =>
      activeSales.filter((s) => {
        const key = toSaoPauloDateKey(s.createdAt);
        return key >= dateRange.start && key <= dateRange.end;
      }),
    [activeSales, dateRange],
  );

  const metrics = useMemo(() => {
    const faturamentoDia = activeSales
      .filter((s) => toSaoPauloDateKey(s.createdAt) === todayKey)
      .reduce((acc, s) => acc + s.total, 0);

    const faturamentoMes = activeSales
      .filter((s) => toSaoPauloDateKey(s.createdAt).startsWith(currentMonthPrefix))
      .reduce((acc, s) => acc + s.total, 0);

    const totalVendasValor = periodSales.reduce((acc, s) => acc + s.total, 0);
    const totalVendasQtd = periodSales.length;
    const ticketMedio = totalVendasQtd > 0 ? roundMoney(totalVendasValor / totalVendasQtd) : 0;

    let botijoesVendidos = 0;
    for (const s of periodSales) {
      for (const item of s.items) {
        if (item.isCylinderControlled) botijoesVendidos += item.quantity;
      }
    }

    const clientesNovos = customers.filter((c) => {
      const key = toSaoPauloDateKey(c.createdAt);
      return key >= dateRange.start && key <= dateRange.end;
    }).length;

    const vendasResidenciais = periodSales
      .filter((s) => s.customerSegment === 'RESIDENCIAL')
      .reduce((acc, s) => acc + s.total, 0);
    const vendasComerciais = periodSales
      .filter((s) => s.customerSegment === 'COMERCIAL')
      .reduce((acc, s) => acc + s.total, 0);

    const pedidosPendentes = activeSales.filter((s) => s.paymentStatus !== 'PAGO').length;
    const entregasEmAndamento = deliveries.filter((d) =>
      ['AGUARDANDO', 'EM_SEPARACAO', 'PRONTO_DESPACHO', 'SAIU_ENTREGA', 'EM_ROTA'].includes(d.status),
    ).length;

    const despesasTitulos = financialEntries
      .filter((f) => {
        if (f.kind !== 'PAGAR' || f.status === 'CANCELADO') return false;
        const dKey = f.dueDate || toSaoPauloDateKey(f.createdAt);
        return dKey >= dateRange.start && dKey <= dateRange.end;
      })
      .reduce((acc, f) => acc + f.amount + (f.cardFeeAmount || 0), 0);
    const taxasCartaoVendas = periodSales.reduce((acc, s) => acc + (s.cardFeeTotal || 0), 0);
    const despesasPeriodo = roundMoney(despesasTitulos + taxasCartaoVendas);

    const receitaBruta = periodSales.reduce((acc, s) => acc + s.subtotal + s.deliveryFee, 0);
    const descontos = periodSales.reduce((acc, s) => acc + s.discount, 0);
    const receitaLiquida = roundMoney(receitaBruta - descontos);
    const cpv = periodSales.reduce((acc, s) => acc + s.costTotal, 0);
    const resultadoOperacional = roundMoney(receitaLiquida - cpv - despesasPeriodo);

    return {
      faturamentoDia,
      faturamentoMes,
      totalVendasValor,
      totalVendasQtd,
      ticketMedio,
      botijoesVendidos,
      clientesNovos,
      vendasResidenciais,
      vendasComerciais,
      pedidosPendentes,
      entregasEmAndamento,
      despesasPeriodo,
      receitaLiquida,
      cpv,
      resultadoOperacional,
    };
  }, [activeSales, periodSales, customers, deliveries, financialEntries, todayKey, currentMonthPrefix, dateRange]);

  // Séries para gráfico temporal
  const timeSeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of periodSales) {
      const d = toDate(s.createdAt) || new Date();
      let label = toSaoPauloDateKey(d);
      if (granularity === 'MES') {
        label = label.slice(0, 7);
      } else if (granularity === 'SEMANA') {
        const temp = new Date(d);
        const day = temp.getDay();
        temp.setDate(temp.getDate() - day);
        label = `Sem ${toSaoPauloDateKey(temp).slice(5)}`;
      } else {
        label = `${label.slice(8, 10)}/${label.slice(5, 7)}`;
      }
      map.set(label, roundMoney((map.get(label) || 0) + s.total));
    }
    return Array.from(map.entries()).slice(-12);
  }, [periodSales, granularity]);

  // Vendas por categoria
  const byCategory = useMemo(() => {
    const map = new Map<ProductCategory, number>();
    for (const s of periodSales) {
      for (const item of s.items) {
        map.set(item.category, roundMoney((map.get(item.category) || 0) + item.totalPrice));
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [periodSales]);

  // Vendas por forma de pagamento
  const byPayment = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of periodSales) {
      if (s.payments.length === 0) {
        map.set('A PRAZO / PENDENTE', roundMoney((map.get('A PRAZO / PENDENTE') || 0) + s.total));
      } else {
        for (const p of s.payments) {
          map.set(p.method, roundMoney((map.get(p.method) || 0) + p.amount));
        }
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [periodSales]);

  // Desempenho dos funcionários
  const bySeller = useMemo(() => {
    const map = new Map<string, { name: string; count: number; total: number }>();
    for (const s of periodSales) {
      const prev = map.get(s.sellerId) ?? { name: s.sellerName, count: 0, total: 0 };
      prev.count += 1;
      prev.total = roundMoney(prev.total + s.total);
      map.set(s.sellerId, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [periodSales]);

  const isEmptyDepot = products.length === 0 && sales.length === 0 && customers.length === 0;
  const maxTimeVal = Math.max(...timeSeries.map(([, v]) => v), 1);
  const maxCatVal = Math.max(...byCategory.map(([, v]) => v), 1);
  const totalSegmentVal = Math.max(metrics.vendasResidenciais + metrics.vendasComerciais, 1);

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Filtros de Período */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Painel Gerencial</h2>
          <p className="text-sm text-[#64748B]">
            Indicadores calculados exclusivamente a partir dos registros gravados no banco de dados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-lg">
            {(
              [
                ['HOJE', 'Hoje'],
                ['ONTEM', 'Ontem'],
                ['7_DIAS', '7 dias'],
                ['30_DIAS', '30 dias'],
                ['MES_ATUAL', 'Mês atual'],
                ['PERSONALIZADO', 'Personalizado'],
              ] as [PeriodFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  period === key
                    ? 'bg-[#10243A] text-white'
                    : 'text-[#475569] hover:text-[#10243A] hover:bg-[#F3F5F8]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {period === 'PERSONALIZADO' && (
            <div className="flex items-center gap-2 bg-white border border-[#E2E8F0] rounded-lg px-2.5 py-1">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="text-xs text-[#10243A] focus:outline-none"
              />
              <span className="text-xs text-[#94A3B8]">até</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="text-xs text-[#10243A] focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* Estado inicial limpo */}
      {isEmptyDepot && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#1769AA]/10 text-[#1769AA] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#10243A]">Depósito pronto para operação real</h3>
              <p className="text-xs text-[#64748B] mt-1 max-w-2xl">
                A unidade Vista Alegre Gás está conectada ao banco de dados na nuvem. Cadastre seu catálogo de botijões, acessórios e clientes para começar a registrar vendas e entregas.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canAccessSection(effectiveRole, 'products') && (
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] transition-colors whitespace-nowrap cursor-pointer"
              >
                Cadastrar Produtos
              </button>
            )}
          </div>
        </div>
      )}

      {/* Grade de 12 Indicadores Gerenciais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Faturamento do dia" value={formatBRL(metrics.faturamentoDia)} sub="Hoje (America/Sao_Paulo)" />
        <KpiCard label="Faturamento do mês" value={formatBRL(metrics.faturamentoMes)} sub="Acumulado mensal" />
        <KpiCard label="Vendas no período" value={formatBRL(metrics.totalVendasValor)} sub={`${formatNumber(metrics.totalVendasQtd)} pedido(s) confirmado(s)`} />
        <KpiCard label="Ticket médio" value={formatBRL(metrics.ticketMedio)} sub="Média por venda confirmada" />
        <KpiCard label="Botijões vendidos" value={formatNumber(metrics.botijoesVendidos)} sub="Unidades controladas por vasilhame" />
        <KpiCard label="Clientes novos" value={formatNumber(metrics.clientesNovos)} sub="Cadastrados no período" />
        <KpiCard label="Vendas residenciais" value={formatBRL(metrics.vendasResidenciais)} sub="Segmento pessoa física / casa" />
        <KpiCard label="Vendas comerciais" value={formatBRL(metrics.vendasComerciais)} sub="Restaurantes, mercados e PJ" />
        <KpiCard label="Pedidos pendentes" value={formatNumber(metrics.pedidosPendentes)} sub="Aguardando quitação" highlight={metrics.pedidosPendentes > 0 ? 'amber' : undefined} />
        <KpiCard label="Entregas em andamento" value={formatNumber(metrics.entregasEmAndamento)} sub="Fila ativa de despacho e rota" highlight={metrics.entregasEmAndamento > 0 ? 'blue' : undefined} />
        <KpiCard label="Despesas do período" value={formatBRL(metrics.despesasPeriodo)} sub="Contas a pagar + taxas" />
        <KpiCard
          label="Resultado operacional est."
          value={formatBRL(metrics.resultadoOperacional)}
          sub={`Rec. Líq. ${formatBRL(metrics.receitaLiquida)} − CPV ${formatBRL(metrics.cpv)}`}
          highlight={metrics.resultadoOperacional >= 0 ? 'green' : 'red'}
        />
      </div>

      {/* Gráficos Analíticos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Evolução Temporal */}
        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="text-sm font-bold text-[#10243A]">Evolução de Vendas</h3>
              <p className="text-xs text-[#64748B]">Receita confirmada agrupada por período</p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#F3F5F8] rounded-lg">
              {(['DIA', 'SEMANA', 'MES'] as ChartGranularity[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGranularity(g)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    granularity === g ? 'bg-white text-[#10243A] shadow-sm' : 'text-[#64748B]'
                  }`}
                >
                  {g === 'DIA' ? 'Dia' : g === 'SEMANA' ? 'Semana' : 'Mês'}
                </button>
              ))}
            </div>
          </div>

          {timeSeries.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#E2E8F0] rounded-lg">
              Sem vendas confirmadas no período selecionado.
            </div>
          ) : (
            <div className="h-56 flex items-end gap-3 pt-4">
              {timeSeries.map(([label, val]) => {
                const pct = Math.max(6, Math.round((val / maxTimeVal) * 100));
                return (
                  <div key={label} className="flex-1 flex flex-col items-center gap-2 min-w-0">
                    <span className="text-[10px] font-mono-tabular text-[#475569] truncate max-w-full">
                      {formatBRL(val).replace('R$', '').trim()}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className="w-full bg-[#1769AA] hover:bg-[#F47721] transition-colors rounded-t-md"
                        style={{ height: `${pct}%` }}
                        title={`${label}: ${formatBRL(val)}`}
                      />
                    </div>
                    <span className="text-[11px] text-[#64748B] font-mono-tabular truncate max-w-full">
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Residencial vs Comercial + Pagamentos */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <h3 className="text-sm font-bold text-[#10243A] mb-1">Residencial vs Comercial</h3>
            <p className="text-xs text-[#64748B] mb-4">Participação no faturamento do período</p>
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#334155] font-medium">Residencial</span>
                  <span className="font-mono-tabular text-[#10243A] font-semibold">
                    {formatBRL(metrics.vendasResidenciais)}
                  </span>
                </div>
                <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#1769AA]"
                    style={{ width: `${Math.round((metrics.vendasResidenciais / totalSegmentVal) * 100)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#334155] font-medium">Comercial</span>
                  <span className="font-mono-tabular text-[#10243A] font-semibold">
                    {formatBRL(metrics.vendasComerciais)}
                  </span>
                </div>
                <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#F47721]"
                    style={{ width: `${Math.round((metrics.vendasComerciais / totalSegmentVal) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <h3 className="text-sm font-bold text-[#10243A] mb-1">Por Forma de Pagamento</h3>
            <p className="text-xs text-[#64748B] mb-3">Distribuição de recebimentos</p>
            {byPayment.length === 0 ? (
              <p className="text-xs text-[#64748B]">Sem recebimentos registrados.</p>
            ) : (
              <div className="divide-y divide-[#F1F5F9]">
                {byPayment.map(([method, val]) => (
                  <div key={method} className="py-2 flex items-center justify-between text-xs">
                    <span className="text-[#334155] font-medium">{method}</span>
                    <span className="font-mono-tabular font-semibold text-[#10243A]">
                      {formatBRL(val)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Categorias, Desempenho da Equipe e Atalhos Operacionais */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#10243A] mb-1">Vendas por Categoria</h3>
          <p className="text-xs text-[#64748B] mb-4">Receita gerada por linha de produto</p>
          {byCategory.length === 0 ? (
            <p className="text-xs text-[#64748B]">Nenhuma movimentação no período.</p>
          ) : (
            <div className="space-y-3">
              {byCategory.map(([cat, val]) => (
                <div key={cat}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#334155] font-medium">{CATEGORY_LABELS[cat] || cat}</span>
                    <span className="font-mono-tabular text-[#10243A] font-semibold">{formatBRL(val)}</span>
                  </div>
                  <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#16A36A]"
                      style={{ width: `${Math.round((val / maxCatVal) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#10243A] mb-1">Desempenho dos Funcionários</h3>
          <p className="text-xs text-[#64748B] mb-4">Volume e faturamento por vendedor no período</p>
          {bySeller.length === 0 ? (
            <p className="text-xs text-[#64748B]">Nenhuma venda registrada por equipe no período.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                  <th className="text-left py-2 font-medium">Operador / Vendedor</th>
                  <th className="text-right py-2 font-medium">Vendas</th>
                  <th className="text-right py-2 font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {bySeller.map((row) => (
                  <tr key={row.name}>
                    <td className="py-2.5 text-[#10243A] font-medium">{row.name}</td>
                    <td className="py-2.5 text-right font-mono-tabular text-[#475569]">{row.count}</td>
                    <td className="py-2.5 text-right font-mono-tabular font-semibold text-[#10243A]">
                      {formatBRL(row.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Ações rápidas contextuais */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {canAccessSection(effectiveRole, 'pos') && (
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="bg-white border border-[#E2E8F0] hover:border-[#1769AA] rounded-xl p-4 flex items-center justify-between text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#1769AA]/10 text-[#1769AA] flex items-center justify-center">
                <ShoppingCart className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#10243A]">Abrir PDV Rápido</p>
                <p className="text-xs text-[#64748B]">Lançar nova venda com pagamento dividido</p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-[#94A3B8]" />
          </button>
        )}

        {canAccessSection(effectiveRole, 'stock') && (
          <button
            type="button"
            onClick={() => onNavigate('stock')}
            className="bg-white border border-[#E2E8F0] hover:border-[#1769AA] rounded-xl p-4 flex items-center justify-between text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#F47721]/10 text-[#F47721] flex items-center justify-center">
                <Flame className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#10243A]">Mapa de Vasilhames</p>
                <p className="text-xs text-[#64748B]">Cheios, vazios, comodato e inventário</p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-[#94A3B8]" />
          </button>
        )}

        {canAccessSection(effectiveRole, 'deliveries') && (
          <button
            type="button"
            onClick={() => onNavigate('deliveries')}
            className="bg-white border border-[#E2E8F0] hover:border-[#1769AA] rounded-xl p-4 flex items-center justify-between text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#16A36A]/10 text-[#16A36A] flex items-center justify-center">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#10243A]">Central de Despacho</p>
                <p className="text-xs text-[#64748B]">Atribuir rotas e acompanhar entregas</p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-[#94A3B8]" />
          </button>
        )}
      </div>

      {/* Aviso de integridade contábil */}
      <div className="flex items-center gap-2 text-xs text-[#64748B] pt-2">
        <PackageCheck className="w-4 h-4 text-[#16A36A] shrink-0" />
        <span>
          O resultado operacional estimado separa Receita Bruta, Descontos, CPV e Despesas Operacionais (faturamento não é tratado como lucro).
        </span>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  highlight,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: 'green' | 'red' | 'amber' | 'blue';
}) {
  const valueColor =
    highlight === 'green'
      ? 'text-[#16A36A]'
      : highlight === 'red'
        ? 'text-[#DC3545]'
        : highlight === 'amber'
          ? 'text-[#C2570D]'
          : highlight === 'blue'
            ? 'text-[#1769AA]'
            : 'text-[#10243A]';

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
      <p className="text-xs font-medium text-[#64748B] truncate">{label}</p>
      <p className={`text-xl font-bold font-mono-tabular mt-1.5 ${valueColor}`}>{value}</p>
      <p className="text-[11px] text-[#64748B] mt-1 truncate">{sub}</p>
    </div>
  );
}
