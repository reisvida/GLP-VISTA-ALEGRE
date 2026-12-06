import { jsPDF } from 'jspdf';
import {
  AuditLog,
  BranchConfig,
  CashMovement,
  CashRegister,
  Customer,
  DailySheet,
  DailySheetDriverSlot,
  DailySheetStockLine,
  DeliveryOrder,
  FinancialEntry,
  FleetLog,
  FleetVehicle,
  Product,
  Purchase,
  Sale,
  StockMovement,
  Supplier,
} from '../types/erp';
import { escapeCsvCell, formatBRL, formatDateBR, formatDateTimeBR, toSaoPauloDateKey } from './formatters';

export function exportSaleReceiptPDF(sale: Sale, branch: BranchConfig | null) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const company = branch?.companyName || 'REIS GÁS PRO';
  const branchName = branch?.branchName || 'Vista Alegre Gás';

  doc.setFillColor(16, 36, 58);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text('REIS GÁS PRO — COMPROVANTE DE VENDA', 14, 13);
  doc.setFontSize(10);
  doc.text(`${company} · Unidade: ${branchName}`, 14, 21);

  doc.setTextColor(16, 36, 58);
  let y = 38;
  doc.setFontSize(11);
  doc.text(`Pedido Nº: ${sale.saleNumber}`, 14, y);
  doc.text(`Data/Hora: ${formatDateTimeBR(sale.createdAt)}`, 120, y);
  y += 7;
  doc.text(`Cliente: ${sale.customerName}`, 14, y);
  doc.text(`Segmento: ${sale.customerSegment}`, 120, y);
  y += 7;
  doc.text(`Canal: ${sale.channel}`, 14, y);
  doc.text(`Vendedor: ${sale.sellerName}`, 120, y);
  y += 7;
  doc.text(`Status: ${sale.status} (${sale.paymentStatus})`, 14, y);

  y += 10;
  doc.setDrawColor(210, 218, 226);
  doc.line(14, y, 196, y);
  y += 7;

  doc.setFontSize(10);
  doc.text('ITEM', 14, y);
  doc.text('QTD', 112, y);
  doc.text('UNITÁRIO', 138, y);
  doc.text('SUBTOTAL', 170, y);
  y += 4;
  doc.line(14, y, 196, y);
  y += 7;

  for (const item of sale.items) {
    const label = `${item.productName}${item.isCylinderControlled ? (item.exchangeEmptyCylinder ? ' (Troca)' : ' (Com Vasilhame)') : ''}`;
    doc.text(label.slice(0, 48), 14, y);
    doc.text(String(item.quantity), 114, y);
    doc.text(formatBRL(item.unitPrice), 138, y);
    doc.text(formatBRL(item.totalPrice), 170, y);
    y += 7;
    if (y > 260) {
      doc.addPage();
      y = 20;
    }
  }

  y += 4;
  doc.line(14, y, 196, y);
  y += 8;

  doc.text(`Subtotal: ${formatBRL(sale.subtotal)}`, 136, y);
  y += 6;
  doc.text(`Desconto: -${formatBRL(sale.discount)}`, 136, y);
  y += 6;
  doc.text(`Taxa de Entrega: ${formatBRL(sale.deliveryFee)}`, 136, y);
  y += 6;
  if ((sale.cardFeeTotal || 0) > 0) {
    doc.text(`Taxa Máquina Cartão: -${formatBRL(sale.cardFeeTotal || 0)}`, 136, y);
    y += 6;
    doc.text(`Valor Líquido: ${formatBRL(sale.netTotal ?? sale.total - (sale.cardFeeTotal || 0))}`, 136, y);
    y += 6;
  }
  y += 2;
  doc.setFontSize(13);
  doc.text(`TOTAL: ${formatBRL(sale.total)}`, 136, y);

  y += 12;
  doc.setFontSize(10);
  doc.text('Formas de Pagamento:', 14, y);
  y += 6;
  if (sale.payments.length === 0) {
    doc.text('Pagamento pendente / a prazo', 14, y);
    y += 6;
  } else {
    for (const p of sale.payments) {
      const feeText = (p.cardFee || 0) > 0 ? ` (taxa máq. -${formatBRL(p.cardFee || 0)})` : '';
      doc.text(`- ${p.method}: ${formatBRL(p.amount)}${feeText}`, 14, y);
      y += 6;
    }
  }

  if (sale.status === 'CANCELADA' && sale.cancelReason) {
    y += 6;
    doc.setTextColor(220, 53, 69);
    doc.text(`VENDA CANCELADA — Motivo: ${sale.cancelReason}`, 14, y);
  }

  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8);
  doc.text(
    'Documento não fiscal emitido pelo sistema REIS GÁS PRO · Desenvolvido por REISVIDA / NovaForge Studio.',
    14,
    285,
  );

  doc.save(`comprovante-${sale.saleNumber}.pdf`);
}

export function exportTableReportPDF(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  filename: string,
) {
  const doc = new jsPDF({ orientation: headers.length > 5 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(16, 36, 58);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(`REIS GÁS PRO — ${title}`, 12, 11);
  doc.setFontSize(9);
  doc.text(`${subtitle} · Gerado em ${formatDateTimeBR(new Date())}`, 12, 18);

  let y = 34;
  const colWidth = (pageWidth - 24) / Math.max(headers.length, 1);

  doc.setTextColor(16, 36, 58);
  doc.setFontSize(8.5);
  headers.forEach((h, i) => {
    doc.text(String(h).slice(0, 22), 12 + i * colWidth, y);
  });
  y += 3;
  doc.setDrawColor(200, 210, 220);
  doc.line(12, y, pageWidth - 12, y);
  y += 6;

  for (const row of rows) {
    row.forEach((cell, i) => {
      doc.text(String(cell ?? '').slice(0, 24), 12 + i * colWidth, y);
    });
    y += 6;
    if (y > doc.internal.pageSize.getHeight() - 18) {
      doc.addPage();
      y = 20;
    }
  }

  doc.save(filename);
}

export function exportCSV(headers: string[], rows: (string | number | boolean)[][], filename: string) {
  const csvLines = [
    headers.map(escapeCsvCell).join(';'),
    ...rows.map((row) => row.map(escapeCsvCell).join(';')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface SpreadsheetSheet {
  name: string;
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
}

function escapeXml(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSheetName(name: string): string {
  return name.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Planilha';
}

export function buildSpreadsheetXml(sheets: SpreadsheetSheet[]): string {
  const worksheetXml = sheets
    .map((sheet) => {
      const headerCells = sheet.headers
        .map(
          (h) =>
            `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`,
        )
        .join('');
      const dataRows = sheet.rows
        .map((row) => {
          const cells = row
            .map((cell) => {
              if (typeof cell === 'number' && Number.isFinite(cell)) {
                return `<Cell><Data ss:Type="Number">${cell}</Data></Cell>`;
              }
              return `<Cell><Data ss:Type="String">${escapeXml(cell)}</Data></Cell>`;
            })
            .join('');
          return `<Row>${cells}</Row>`;
        })
        .join('');

      return `<Worksheet ss:Name="${escapeXml(sanitizeSheetName(sheet.name))}"><Table><Row>${headerCells}</Row>${dataRows}</Table></Worksheet>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Header">
   <Font ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#10243A" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 ${worksheetXml}
</Workbook>`;
}

export interface FullBackupPayload {
  products: Product[];
  customers: Customer[];
  sales: Sale[];
  deliveries: DeliveryOrder[];
  stockMovements: StockMovement[];
  cashRegisters: CashRegister[];
  cashMovements: CashMovement[];
  financialEntries: FinancialEntry[];
  purchases: Purchase[];
  suppliers: Supplier[];
  fleetVehicles?: FleetVehicle[];
  fleetLogs?: FleetLog[];
  dailySheets?: DailySheet[];
  auditLogs?: AuditLog[];
}

export function exportFullDatabaseXLS(data: FullBackupPayload) {
  const dateTag = toSaoPauloDateKey(new Date()) || 'backup';
  const sheets: SpreadsheetSheet[] = [
    {
      name: 'Produtos_Estoque',
      headers: [
        'ID',
        'Nome',
        'SKU',
        'Categoria',
        'Custo',
        'Preco_Venda',
        'Estoque_Min',
        'Cheios',
        'Vazios',
        'Danificados',
        'Manutencao',
        'Com_Clientes',
        'Com_Fornecedores',
        'Status',
      ],
      rows: data.products.map((p) => [
        p.id,
        p.name,
        p.sku,
        p.category,
        p.costPrice,
        p.salePrice,
        p.minStock,
        p.fullQty,
        p.emptyQty,
        p.damagedQty,
        p.maintenanceQty,
        p.withCustomersQty,
        p.withSuppliersQty,
        p.status,
      ]),
    },
    {
      name: 'Clientes',
      headers: ['ID', 'Nome', 'Tipo', 'Segmento', 'CPF_CNPJ', 'Telefone', 'Endereco', 'Bairro', 'Cidade', 'Pedidos', 'Total_Gasto'],
      rows: data.customers.map((c) => [
        c.id,
        c.name,
        c.personType,
        c.customerSegment,
        c.document || '',
        c.phone,
        c.street,
        c.neighborhood,
        c.city,
        c.ordersCount,
        c.totalSpent,
      ]),
    },
    {
      name: 'Vendas',
      headers: ['Pedido', 'Data_Hora', 'Cliente', 'Segmento', 'Canal', 'Vendedor', 'Itens', 'Subtotal', 'Desconto', 'Entrega', 'Total_Bruto', 'Taxa_Cartao', 'Total_Liquido', 'Pagamento', 'Status'],
      rows: data.sales.map((s) => [
        s.saleNumber,
        formatDateTimeBR(s.createdAt),
        s.customerName,
        s.customerSegment,
        s.channel,
        s.sellerName,
        s.items.map((i) => `${i.quantity}x ${i.productName}`).join(' | '),
        s.subtotal,
        s.discount,
        s.deliveryFee,
        s.total,
        s.cardFeeTotal || 0,
        s.netTotal ?? s.total - (s.cardFeeTotal || 0),
        s.payments.map((p) => `${p.method}:${p.amount}`).join(' | ') || s.paymentStatus,
        s.status,
      ]),
    },
    {
      name: 'Entregas',
      headers: ['Pedido', 'Data_Hora', 'Cliente', 'Telefone', 'Endereco', 'Bairro', 'Entregador', 'Status', 'Recebedor'],
      rows: data.deliveries.map((d) => [
        d.saleNumber,
        formatDateTimeBR(d.createdAt),
        d.customerName,
        d.customerPhone,
        d.address,
        d.neighborhood,
        d.driverName || '',
        d.status,
        d.receiverName || '',
      ]),
    },
    {
      name: 'Mov_Estoque',
      headers: ['Data_Hora', 'Produto', 'Tipo', 'Estado_Vasilhame', 'Quantidade', 'Origem', 'Destino', 'Usuario', 'Motivo'],
      rows: data.stockMovements.map((m) => [
        formatDateTimeBR(m.createdAt),
        m.productName,
        m.movementType,
        m.containerState,
        m.quantity,
        m.origin,
        m.destination,
        m.userName,
        m.reason,
      ]),
    },
    {
      name: 'Caixa',
      headers: ['Data_Abertura', 'Operador', 'Status', 'Saldo_Inicial', 'Saldo_Esperado', 'Saldo_Fechamento', 'Diferenca'],
      rows: data.cashRegisters.map((r) => [
        formatDateTimeBR(r.openedAt),
        r.operatorName,
        r.status,
        r.openingBalance,
        r.expectedBalance,
        r.closingBalanceDeclared ?? '',
        r.difference ?? '',
      ]),
    },
    {
      name: 'Mov_Caixa',
      headers: ['Data_Hora', 'Tipo', 'Forma', 'Valor', 'Descricao', 'Usuario'],
      rows: data.cashMovements.map((m) => [
        formatDateTimeBR(m.createdAt),
        m.type,
        m.paymentMethod,
        m.amount,
        m.description,
        m.userName,
      ]),
    },
    {
      name: 'Financeiro',
      headers: ['Vencimento', 'Tipo', 'Categoria', 'Descricao', 'Contraparte', 'Valor', 'Taxa_Cartao', 'Status'],
      rows: data.financialEntries.map((f) => [
        f.dueDate,
        f.kind,
        f.category,
        f.description,
        f.counterpartyName,
        f.amount,
        f.cardFeeAmount || 0,
        f.status,
      ]),
    },
    {
      name: 'Compras_Fornecedores',
      headers: ['Data_Hora', 'Fornecedor', 'NF', 'Itens', 'Total', 'Status'],
      rows: data.purchases.map((p) => [
        formatDateTimeBR(p.createdAt),
        p.supplierName,
        p.invoiceNumber || '',
        p.items.map((i) => `${i.quantity}x ${i.productName}`).join(' | '),
        p.totalAmount,
        p.status,
      ]),
    },
    {
      name: 'Fornecedores',
      headers: ['ID', 'Nome', 'CNPJ', 'Telefone', 'Email', 'Contato', 'Ativo'],
      rows: data.suppliers.map((s) => [
        s.id,
        s.name,
        s.cnpj,
        s.phone,
        s.email || '',
        s.contactName || '',
        s.active ? 'SIM' : 'NAO',
      ]),
    },
  ];

  if (data.fleetVehicles && data.fleetVehicles.length > 0) {
    sheets.push({
      name: 'Frota_Veiculos',
      headers: ['Placa', 'Modelo', 'Tipo', 'Ano', 'KM_Atual', 'Capacidade_P13', 'Motorista', 'Status'],
      rows: data.fleetVehicles.map((v) => [
        v.plate,
        v.model,
        v.vehicleType,
        v.year,
        v.currentKm,
        v.capacityCylinders,
        v.driverName || '',
        v.status,
      ]),
    });
  }

  if (data.fleetLogs && data.fleetLogs.length > 0) {
    sheets.push({
      name: 'Frota_Abast_Manut',
      headers: ['Data', 'Placa', 'Tipo', 'KM', 'Litros', 'Custo', 'Posto_Oficina', 'Descricao', 'Responsavel'],
      rows: data.fleetLogs.map((l) => [
        l.date,
        l.vehiclePlate,
        l.logType,
        l.odometerKm,
        l.liters ?? '',
        l.costAmount,
        l.supplierOrStation,
        l.description,
        l.userName,
      ]),
    });
  }

  if (data.dailySheets && data.dailySheets.length > 0) {
    sheets.push({
      name: 'Folha_Diaria',
      headers: [
        'Data',
        'Unidade',
        'Status',
        'Preco_Portaria',
        'Qtd_P13_Portaria',
        'Lucro_Portaria',
        'Vendas_Totais',
        'Lucro_Bruto',
        'Despesas_Dia',
        'Lucro_Liquido_Dia',
        'Fechado_Por',
      ],
      rows: data.dailySheets.map((s) => [
        s.date,
        s.unitName,
        s.status,
        s.portariaPrice,
        s.portariaP13Qty,
        s.portariaProfit,
        s.totalSalesAmount,
        s.totalGrossProfit,
        s.totalExpensesAmount,
        s.netDayProfit,
        s.closedByName || '',
      ]),
    });
  }

  if (data.auditLogs && data.auditLogs.length > 0) {
    sheets.push({
      name: 'Auditoria',
      headers: ['Data_Hora', 'Usuario', 'Perfil', 'Operacao', 'Tabela', 'Resumo', 'Motivo'],
      rows: data.auditLogs.map((a) => [
        formatDateTimeBR(a.createdAt),
        a.userName,
        a.userRole,
        a.operation,
        a.tableName,
        a.afterSummary || '',
        a.reason || '',
      ]),
    });
  }

  const xml = buildSpreadsheetXml(sheets);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `reis-gas-pro-backup-${dateTag}.xls`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportFullDatabaseJSON(data: FullBackupPayload) {
  const dateTag = toSaoPauloDateKey(new Date()) || 'backup';
  const payload = {
    exportedAt: new Date().toISOString(),
    system: 'REIS GÁS PRO — Vista Alegre Gás',
    ...data,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `reis-gas-pro-backup-${dateTag}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface DailySheetPdfPayload {
  date: string;
  unitName: string;
  status: 'ABERTA' | 'FECHADA';
  portariaPrice: number;
  portariaP13Qty: number;
  portariaProfit: number;
  stockLines: DailySheetStockLine[];
  drivers: DailySheetDriverSlot[];
  salesSummaryRows: { label: string; qty: number; amount: number }[];
  demaisVendas: { qty: number; price: number; pg: string; customerOrAddress: string; profit: number }[];
  expenses: { description: string; amount: number }[];
  comodatoNotes: string;
  notes: string;
  totalSalesAmount: number;
  totalGrossProfit: number;
  totalExpensesAmount: number;
  netDayProfit: number;
}

export function exportDailySheetPDF(payload: DailySheetPdfPayload) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const formattedDate = formatDateBR(`${payload.date}T12:00:00`);

  doc.setFillColor(16, 36, 58);
  doc.rect(0, 0, 210, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(`BOAS VENDAS! — FOLHA DIÁRIA (${payload.status})`, 10, 10);
  doc.setFontSize(9.5);
  doc.text(`UNIDADE: ${payload.unitName}   |   DATA: ${formattedDate}`, 10, 17);

  let y = 28;
  doc.setTextColor(16, 36, 58);
  doc.setFontSize(8.5);
  doc.text('ESTOQUE INICIAL / FINAL (CHEIO / VAZIO) & ENTREGADORES (SAÍDA / RETORNO)', 10, y);
  y += 4;
  doc.setDrawColor(190, 200, 210);
  doc.line(10, y, 200, y);
  y += 4;

  const visibleDrivers = payload.drivers.slice(0, 3);
  const headerDrivers = visibleDrivers.map((d, i) => `ENT${i + 1}:${(d.driverName || '-').slice(0, 10)}`);
  doc.setFontSize(7.5);
  doc.text('ITEM', 10, y);
  doc.text('INI (C/V)', 38, y);
  doc.text('FIN (C/V)', 62, y);
  doc.text('ENTRADA', 86, y);
  headerDrivers.forEach((hd, idx) => {
    doc.text(hd, 112 + idx * 30, y);
  });
  y += 4;

  for (const row of payload.stockLines) {
    doc.text(row.label.slice(0, 13), 10, y);
    doc.text(`${row.initialFull}/${row.initialEmpty}`, 38, y);
    doc.text(`${row.finalFull}/${row.finalEmpty}`, 62, y);
    doc.text(String(row.entriesQty), 88, y);
    visibleDrivers.forEach((d, idx) => {
      let outV = 0;
      let retV = 0;
      if (row.key === 'P13') {
        outV = d.p13Out;
        retV = d.p13Return;
      } else if (row.key === 'P20') {
        outV = d.p20Out;
        retV = d.p20Return;
      } else if (row.key === 'P45') {
        outV = d.p45Out;
        retV = d.p45Return;
      } else if (row.key === 'AGUA') {
        outV = d.aguaOut;
        retV = d.aguaReturn;
      } else if (row.key === 'REGULADORES') {
        outV = d.regulatorsOut;
        retV = d.regulatorsReturn;
      } else {
        outV = d.kitClickOut;
        retV = d.kitClickReturn;
      }
      doc.text(`${outV}/${retV}`, 112 + idx * 30, y);
    });
    y += 4.5;
  }

  y += 2;
  doc.setFontSize(8);
  visibleDrivers.forEach((d, idx) => {
    doc.text(
      `ENT ${idx + 1} (${(d.driverName || 'S/N').slice(0, 12)}): Vendas ${formatBRL(d.salesTotal)} | Lucro ${formatBRL(d.profitTotal)}`,
      10,
      y,
    );
    y += 4.5;
  });

  y += 3;
  doc.line(10, y, 200, y);
  y += 5;
  doc.setFontSize(8.5);
  doc.text(
    `PORTARIA — Preço Praticado: ${formatBRL(payload.portariaPrice)} | Total P13: ${payload.portariaP13Qty} | Lucro Portaria: ${formatBRL(payload.portariaProfit)}`,
    10,
    y,
  );
  y += 6;

  doc.text('RELATÓRIO DE VENDAS (TOTAL):', 10, y);
  y += 4.5;
  doc.setFontSize(7.5);
  payload.salesSummaryRows.forEach((r) => {
    doc.text(`${r.label}: ${r.qty} un (${formatBRL(r.amount)})`, 12, y);
    y += 4;
  });

  if (payload.comodatoNotes.trim()) {
    y += 2;
    doc.setFontSize(8);
    doc.text(`COMODATO E VENDA DE VASILHAMES: ${payload.comodatoNotes.slice(0, 110)}`, 10, y);
    y += 5;
  }

  y += 2;
  doc.line(10, y, 200, y);
  y += 5;
  doc.setFontSize(8.5);
  doc.text('DEMAIS VENDAS DO DIA (QNT | PREÇO | PG | ENDEREÇO / CLIENTE | LUCRO):', 10, y);
  y += 4.5;
  doc.setFontSize(7.5);

  for (const item of payload.demaisVendas.slice(0, 18)) {
    doc.text(String(item.qty), 10, y);
    doc.text(formatBRL(item.price), 22, y);
    doc.text(item.pg.slice(0, 10), 46, y);
    doc.text(item.customerOrAddress.slice(0, 48), 70, y);
    doc.text(formatBRL(item.profit), 175, y);
    y += 4.2;
    if (y > 245) {
      doc.addPage();
      y = 18;
    }
  }

  y += 3;
  doc.line(10, y, 200, y);
  y += 5;
  doc.setFontSize(8.5);
  doc.text(`DESPESAS TOTAIS DO DIA: ${formatBRL(payload.totalExpensesAmount)}`, 10, y);
  y += 4.5;
  doc.setFontSize(7.5);
  for (const exp of payload.expenses.slice(0, 8)) {
    doc.text(`- ${exp.description.slice(0, 70)}: ${formatBRL(exp.amount)}`, 12, y);
    y += 4;
  }

  if (payload.notes.trim()) {
    y += 2;
    doc.setFontSize(8);
    doc.text(`OBS: ${payload.notes.slice(0, 115)}`, 10, y);
    y += 5;
  }

  y += 3;
  doc.setFillColor(243, 245, 248);
  doc.rect(10, y - 3, 190, 12, 'F');
  doc.setFontSize(10);
  doc.text(
    `FATURAMENTO: ${formatBRL(payload.totalSalesAmount)}   |   LUCRO TOTAL DO DIA: ${formatBRL(payload.netDayProfit)}`,
    14,
    y + 4,
  );

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('"O sucesso é a soma de pequenos esforços repetidos dia após dia."', 10, 286);

  doc.save(`folha-diaria-${payload.date}.pdf`);
}
