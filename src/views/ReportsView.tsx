import React, { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet } from 'lucide-react';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, formatDateBR, formatDateTimeBR, roundMoney } from '../lib/formatters';
import { exportCSV, exportFullDatabaseXLS, exportTableReportPDF } from '../lib/pdfExport';

type ReportKind =
  | 'VENDAS_PERIODO'
  | 'VENDAS_PRODUTO'
  | 'VENDAS_FUNCIONARIO'
  | 'VENDAS_BAIRRO'
  | 'RESIDENCIAL_COMERCIAL'
  | 'ESTOQUE'
  | 'MOV_VASILHAMES'
  | 'COMPRAS'
  | 'DESPESAS'
  | 'FLUXO_CAIXA'
  | 'RESULTADO_OPERACIONAL'
  | 'ENTREGAS'
  | 'FROTA'
  | 'CLIENTES_NOVOS'
  | 'CLIENTES_INATIVOS';

const REPORT_OPTIONS: { id: ReportKind; label: string }[] = [
  { id: 'VENDAS_PERIODO', label: 'Vendas por período' },
  { id: 'VENDAS_PRODUTO', label: 'Vendas por produto' },
  { id: 'VENDAS_FUNCIONARIO', label: 'Vendas por funcionário' },
  { id: 'VENDAS_BAIRRO', label: 'Vendas por bairro' },
  { id: 'RESIDENCIAL_COMERCIAL', label: 'Vendas residenciais e comerciais' },
  { id: 'ESTOQUE', label: 'Posição atual de estoque' },
  { id: 'MOV_VASILHAMES', label: 'Movimentação de vasilhames' },
  { id: 'COMPRAS', label: 'Compras e recebimentos' },
  { id: 'DESPESAS', label: 'Despesas e contas a pagar' },
  { id: 'FLUXO_CAIXA', label: 'Fluxo de caixa' },
  { id: 'RESULTADO_OPERACIONAL', label: 'Resultado operacional (DRE)' },
  { id: 'ENTREGAS', label: 'Entregas realizadas e em rota' },
  { id: 'FROTA', label: 'Frota: abastecimentos e manutenções' },
  { id: 'CLIENTES_NOVOS', label: 'Clientes novos' },
  { id: 'CLIENTES_INATIVOS', label: 'Clientes inativos (+45 dias ou desativados)' },
];

export function ReportsView() {
  const {
    sales,
    products,
    stockMovements,
    purchases,
    financialEntries,
    cashRegisters,
    cashMovements,
    deliveries,
    customers,
    suppliers,
    fleetVehicles,
    fleetLogs,
    dailySheets,
  } = useErpData();

  const [report, setReport] = useState<ReportKind>('VENDAS_PERIODO');

  const dataset = useMemo((): { title: string; headers: string[]; rows: (string | number)[][] } => {
    const validSales = sales.filter((s) => s.status === 'CONFIRMADA');
    const custMap = new Map(customers.map((c) => [c.id, c]));

    switch (report) {
      case 'VENDAS_PERIODO':
        return {
          title: 'Vendas por Período',
          headers: ['Pedido', 'Data', 'Cliente', 'Canal', 'Total Bruto', 'Taxa Cartão', 'Líquido', 'Pagamento'],
          rows: validSales.map((s) => [
            s.saleNumber,
            formatDateTimeBR(s.createdAt),
            s.customerName,
            s.channel,
            formatBRL(s.total),
            formatBRL(s.cardFeeTotal || 0),
            formatBRL(s.netTotal ?? roundMoney(s.total - (s.cardFeeTotal || 0))),
            s.paymentStatus,
          ]),
        };

      case 'VENDAS_PRODUTO': {
        const map = new Map<string, { qty: number; total: number }>();
        for (const s of validSales) {
          for (const i of s.items) {
            const p = map.get(i.productName) ?? { qty: 0, total: 0 };
            p.qty += i.quantity;
            p.total = roundMoney(p.total + i.totalPrice);
            map.set(i.productName, p);
          }
        }
        return {
          title: 'Vendas por Produto',
          headers: ['Produto', 'Quantidade Vendida', 'Receita Total'],
          rows: Array.from(map.entries()).map(([name, v]) => [name, v.qty, formatBRL(v.total)]),
        };
      }

      case 'VENDAS_FUNCIONARIO': {
        const map = new Map<string, { count: number; total: number }>();
        for (const s of validSales) {
          const p = map.get(s.sellerName) ?? { count: 0, total: 0 };
          p.count += 1;
          p.total = roundMoney(p.total + s.total);
          map.set(s.sellerName, p);
        }
        return {
          title: 'Vendas por Funcionário',
          headers: ['Funcionário', 'Qtd Vendas', 'Total Faturado'],
          rows: Array.from(map.entries()).map(([name, v]) => [name, v.count, formatBRL(v.total)]),
        };
      }

      case 'VENDAS_BAIRRO': {
        const map = new Map<string, { count: number; total: number }>();
        for (const s of validSales) {
          const hood = (s.customerId && custMap.get(s.customerId)?.neighborhood) || 'Não informado';
          const p = map.get(hood) ?? { count: 0, total: 0 };
          p.count += 1;
          p.total = roundMoney(p.total + s.total);
          map.set(hood, p);
        }
        return {
          title: 'Vendas por Bairro',
          headers: ['Bairro', 'Pedidos', 'Total'],
          rows: Array.from(map.entries()).map(([hood, v]) => [hood, v.count, formatBRL(v.total)]),
        };
      }

      case 'RESIDENCIAL_COMERCIAL': {
        const res = validSales.filter((s) => s.customerSegment === 'RESIDENCIAL');
        const com = validSales.filter((s) => s.customerSegment === 'COMERCIAL');
        return {
          title: 'Vendas Residenciais vs Comerciais',
          headers: ['Segmento', 'Quantidade de Pedidos', 'Faturamento'],
          rows: [
            ['Residencial', res.length, formatBRL(res.reduce((a, b) => a + b.total, 0))],
            ['Comercial', com.length, formatBRL(com.reduce((a, b) => a + b.total, 0))],
          ],
        };
      }

      case 'ESTOQUE':
        return {
          title: 'Posição Atual de Estoque e Vasilhames',
          headers: ['Produto', 'SKU', 'Cheios', 'Vazios', 'Com Clientes', 'Manut./Danif.'],
          rows: products.map((p) => [
            p.name,
            p.sku,
            p.fullQty,
            p.emptyQty,
            p.withCustomersQty,
            p.maintenanceQty + p.damagedQty,
          ]),
        };

      case 'MOV_VASILHAMES':
        return {
          title: 'Movimentação de Vasilhames',
          headers: ['Data', 'Produto', 'Tipo', 'Estado', 'Qtd', 'Motivo'],
          rows: stockMovements.map((m) => [
            formatDateTimeBR(m.createdAt),
            m.productName,
            m.movementType,
            m.containerState,
            m.quantity,
            m.reason,
          ]),
        };

      case 'COMPRAS':
        return {
          title: 'Relatório de Compras',
          headers: ['Data', 'Fornecedor', 'NF Entrada', 'Status', 'Total'],
          rows: purchases.map((p) => [
            formatDateTimeBR(p.createdAt),
            p.supplierName,
            p.invoiceNumber || '—',
            p.status,
            formatBRL(p.totalAmount),
          ]),
        };

      case 'DESPESAS':
        return {
          title: 'Despesas e Contas a Pagar',
          headers: ['Vencimento', 'Categoria', 'Descrição', 'Fornecedor', 'Valor', 'Status'],
          rows: financialEntries
            .filter((f) => f.kind === 'PAGAR')
            .map((f) => [
              formatDateBR(f.dueDate),
              f.category,
              f.description,
              f.counterpartyName,
              formatBRL(f.amount),
              f.status,
            ]),
        };

      case 'FLUXO_CAIXA':
        return {
          title: 'Fluxo de Caixa',
          headers: ['Data/Hora', 'Tipo', 'Forma', 'Descrição', 'Valor'],
          rows: cashMovements.map((m) => [
            formatDateTimeBR(m.createdAt),
            m.type,
            m.paymentMethod,
            m.description,
            formatBRL(m.amount),
          ]),
        };

      case 'RESULTADO_OPERACIONAL': {
        const recBruta = validSales.reduce((a, b) => a + b.subtotal + b.deliveryFee, 0);
        const desc = validSales.reduce((a, b) => a + b.discount, 0);
        const recLiq = recBruta - desc;
        const cpv = validSales.reduce((a, b) => a + b.costTotal, 0);
        const desp = financialEntries
          .filter((f) => f.kind === 'PAGAR' && f.status !== 'CANCELADO')
          .reduce((a, b) => a + b.amount, 0);
        const taxasCartao = roundMoney(
          validSales.reduce((a, b) => a + (b.cardFeeTotal || 0), 0) +
            financialEntries.reduce((a, b) => a + (b.cardFeeAmount || 0), 0),
        );
        return {
          title: 'Resultado Operacional',
          headers: ['Linha Contábil', 'Valor'],
          rows: [
            ['(+) Receita Bruta', formatBRL(recBruta)],
            ['(-) Descontos', formatBRL(desc)],
            ['(=) Receita Líquida', formatBRL(recLiq)],
            ['(-) CPV (Custo Produtos Vendidos)', formatBRL(cpv)],
            ['(-) Despesas Operacionais', formatBRL(desp)],
            ['(-) Taxas de Máquina Cartão / Financeiras', formatBRL(taxasCartao)],
            ['(=) Resultado Operacional Estimado', formatBRL(recLiq - cpv - desp - taxasCartao)],
          ],
        };
      }

      case 'ENTREGAS':
        return {
          title: 'Relatório de Entregas',
          headers: ['Pedido', 'Cliente', 'Bairro', 'Entregador', 'Status', 'Total'],
          rows: deliveries.map((d) => [
            d.saleNumber,
            d.customerName,
            d.neighborhood,
            d.driverName || 'Não atribuído',
            d.status,
            formatBRL(d.totalAmount),
          ]),
        };

      case 'FROTA':
        return {
          title: 'Frota: Abastecimentos e Manutenções',
          headers: ['Data', 'Placa', 'Tipo', 'Hodômetro (KM)', 'Litros', 'Posto / Oficina', 'Descrição', 'Custo'],
          rows: fleetLogs.map((l) => [
            formatDateBR(`${l.date}T12:00:00`),
            l.vehiclePlate,
            l.logType,
            l.odometerKm,
            l.liters ?? '—',
            l.supplierOrStation,
            l.description,
            formatBRL(l.costAmount),
          ]),
        };

      case 'CLIENTES_NOVOS':
        return {
          title: 'Clientes Cadastrados',
          headers: ['Nome', 'Segmento', 'Telefone', 'Bairro', 'Origem', 'Cadastro'],
          rows: customers.map((c) => [
            c.name,
            c.customerSegment,
            c.phone,
            c.neighborhood,
            c.origin || 'Direto',
            formatDateBR(c.createdAt),
          ]),
        };

      case 'CLIENTES_INATIVOS': {
        const cutoff = Date.now() - 45 * 86400000;
        const inactive = customers.filter(
          (c) =>
            !c.active ||
            !c.lastPurchaseAt ||
            new Date(c.lastPurchaseAt).getTime() < cutoff,
        );
        return {
          title: 'Clientes Inativos',
          headers: ['Cliente', 'Telefone', 'Bairro', 'Última Compra', 'Total Comprado'],
          rows: inactive.map((c) => [
            c.name,
            c.phone,
            c.neighborhood,
            c.lastPurchaseAt ? formatDateBR(c.lastPurchaseAt) : 'Nunca comprou',
            formatBRL(c.totalSpent),
          ]),
        };
      }
    }
  }, [report, sales, products, stockMovements, purchases, financialEntries, cashMovements, deliveries, fleetLogs, customers]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Relatórios Gerenciais</h2>
          <p className="text-sm text-[#64748B]">
            Exportação direta em PDF e CSV (compatível com Excel/Planilhas) a partir dos dados reais.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportFullDatabaseXLS({
                products,
                customers,
                sales,
                deliveries,
                stockMovements,
                cashRegisters,
                cashMovements,
                financialEntries,
                purchases,
                suppliers,
                fleetVehicles,
                fleetLogs,
                dailySheets,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#16A36A] text-white rounded-lg hover:bg-[#15803D] cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" /> Backup Planilha (.xls)
          </button>
          <button
            type="button"
            onClick={() => exportCSV(dataset.headers, dataset.rows, `relatorio-${report.toLowerCase()}.csv`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#CBD5E1] bg-white text-[#10243A] rounded-lg hover:bg-[#F8FAFC] cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#16A36A]" /> Exportar CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportTableReportPDF(
                dataset.title,
                'REIS GÁS PRO · Unidade Vista Alegre Gás',
                dataset.headers,
                dataset.rows,
                `relatorio-${report.toLowerCase()}.pdf`,
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] cursor-pointer"
          >
            <FileDown className="w-4 h-4" /> Exportar PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-3 bg-white border border-[#E2E8F0] rounded-xl p-2 space-y-0.5 h-fit">
          {REPORT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setReport(opt.id)}
              className={`w-full text-left px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                report === opt.id ? 'bg-[#10243A] text-white' : 'text-[#334155] hover:bg-[#F3F5F8]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="lg:col-span-9 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#10243A]">{dataset.title}</h3>
            <span className="text-xs text-[#64748B] font-mono-tabular">{dataset.rows.length} linha(s)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  {dataset.headers.map((h) => (
                    <th key={h} className="text-left px-4 py-2.5 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {dataset.rows.length === 0 ? (
                  <tr>
                    <td colSpan={dataset.headers.length} className="px-4 py-8 text-center text-[#64748B]">
                      Sem registros para este relatório.
                    </td>
                  </tr>
                ) : (
                  dataset.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-[#F8FAFC]">
                      {row.map((cell, ci) => (
                        <td key={ci} className="px-4 py-2.5 text-[#10243A] font-mono-tabular">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
