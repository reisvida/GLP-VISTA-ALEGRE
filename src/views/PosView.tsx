import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Minus,
  Plus,
  Search,
  Share2,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import {
  DEFAULT_CARD_MACHINE_FEE,
  computeSaleCardFee,
  formatBRL,
  isCardPaymentMethod,
  roundMoney,
} from '../lib/formatters';
import { exportSaleReceiptPDF } from '../lib/pdfExport';
import { confirmSaleTx } from '../services/erpTransactions';
import {
  NavSectionId,
  PaymentMethod,
  Product,
  Sale,
  SaleChannel,
  SaleItem,
  SalePaymentSplit,
} from '../types/erp';

const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'DINHEIRO', label: 'Dinheiro' },
  { value: 'PIX', label: 'Pix' },
  { value: 'DEBITO', label: 'Débito' },
  { value: 'CREDITO', label: 'Crédito' },
  { value: 'TRANSFERENCIA', label: 'Transferência' },
];

export function PosView({ onNavigate }: { onNavigate: (id: NavSectionId) => void }) {
  const { profile, branch } = useAuth();
  const { products, customers, activeRegister } = useErpData();

  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<SaleItem[]>([]);
  const [channel, setChannel] = useState<SaleChannel>('PRESENCIAL');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerSegment, setCustomerSegment] = useState<'RESIDENCIAL' | 'COMERCIAL'>('RESIDENCIAL');
  const [customerName, setCustomerName] = useState('Consumidor Final');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerNeighborhood, setCustomerNeighborhood] = useState('Vista Alegre');
  const [customerCity, setCustomerCity] = useState('Goiânia');

  const [discount, setDiscount] = useState('0');
  const [deliveryFee, setDeliveryFee] = useState('0');
  const [payments, setPayments] = useState<SalePaymentSplit[]>([{ method: 'PIX', amount: 0 }]);
  const [sellOnCredit, setSellOnCredit] = useState(false);
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);

  const activeProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (p.status !== 'ATIVO') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [products, search]);

  const subtotal = useMemo(
    () => roundMoney(cart.reduce((acc, i) => acc + roundMoney(i.unitPrice * i.quantity), 0)),
    [cart],
  );
  const discountVal = roundMoney(Math.max(0, Math.min(Number(discount || 0), subtotal)));
  const deliveryVal = roundMoney(Math.max(0, Number(deliveryFee || 0)));
  const total = roundMoney(subtotal - discountVal + deliveryVal);

  const defaultCardFee = branch?.defaultCardFee ?? DEFAULT_CARD_MACHINE_FEE;

  const paidTotal = sellOnCredit
    ? 0
    : roundMoney(payments.reduce((acc, p) => acc + roundMoney(Number(p.amount) || 0), 0));
  const cardFeeTotal = sellOnCredit ? 0 : computeSaleCardFee(payments, defaultCardFee);
  const netTotal = roundMoney(Math.max(0, total - cardFeeTotal));
  const remaining = roundMoney(total - paidTotal);

  const addProductToCart = (p: Product) => {
    setCompletedSale(null);
    setError(null);
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === p.id);
      if (idx >= 0) {
        const next = [...prev];
        const nextQty = next[idx].quantity + 1;
        if (nextQty > p.fullQty) {
          setError(`Estoque máximo disponível atingido para ${p.name} (${p.fullQty}).`);
          return prev;
        }
        next[idx] = {
          ...next[idx],
          quantity: nextQty,
          totalPrice: roundMoney(nextQty * next[idx].unitPrice),
        };
        return next;
      }
      if (p.fullQty < 1) {
        setError(`Produto sem estoque disponível: ${p.name}.`);
        return prev;
      }
      const nextCart = [
        ...prev,
        {
          productId: p.id,
          productName: p.name,
          sku: p.sku,
          category: p.category,
          isCylinderControlled: p.isCylinderControlled,
          exchangeEmptyCylinder: p.isCylinderControlled,
          quantity: 1,
          unitPrice: p.salePrice,
          unitCost: p.costPrice,
          totalPrice: p.salePrice,
        },
      ];
      return nextCart;
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    const prod = products.find((p) => p.id === productId);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (prod && nextQty > prod.fullQty) {
            setError(`Saldo disponível em estoque: ${prod.fullQty} para ${prod.name}.`);
            return item;
          }
          return {
            ...item,
            quantity: nextQty,
            totalPrice: roundMoney(nextQty * item.unitPrice),
          };
        })
        .filter((x): x is SaleItem => x !== null),
    );
  };

  const toggleExchangeCylinder = (productId: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.productId === productId
          ? { ...item, exchangeEmptyCylinder: !item.exchangeEmptyCylinder }
          : item,
      ),
    );
  };

  const handleSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    if (!custId) {
      setCustomerName('Consumidor Final');
      setCustomerSegment('RESIDENCIAL');
      setCustomerPhone('');
      setCustomerAddress('');
      return;
    }
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setCustomerName(found.name);
      setCustomerSegment(found.customerSegment);
      setCustomerPhone(found.phone);
      setCustomerAddress(found.street);
      setCustomerNeighborhood(found.neighborhood);
      setCustomerCity(found.city);
    }
  };

  const handleConfirmSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setError(null);

    if (cart.length === 0) {
      setError('Adicione ao menos um produto ao carrinho.');
      return;
    }

    const effectivePayments: SalePaymentSplit[] = sellOnCredit
      ? []
      : payments
          .map((p) => {
            const amount = roundMoney(Number(p.amount) || 0);
            if (isCardPaymentMethod(p.method)) {
              const fee =
                p.cardFee !== undefined ? roundMoney(Math.max(0, Number(p.cardFee) || 0)) : defaultCardFee;
              return { method: p.method, amount, cardFee: fee };
            }
            return { method: p.method, amount };
          })
          .filter((p) => p.amount > 0);

    if (!sellOnCredit && effectivePayments.length === 0) {
      setError('Informe o valor recebido ou marque a venda como "A prazo / Pendente".');
      return;
    }
    if (paidTotal > roundMoney(total + 0.01)) {
      setError('O valor dos pagamentos não pode ser maior que o total da venda.');
      return;
    }
    if (effectivePayments.length > 0 && !activeRegister) {
      setError('Abra um caixa operacional antes de registrar vendas com pagamento imediato.');
      return;
    }

    setSubmitting(true);
    try {
      const sale = await confirmSaleTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          channel,
          customerId: selectedCustomerId || undefined,
          customerName: customerName.trim() || 'Consumidor Final',
          customerPhone,
          customerAddress,
          customerNeighborhood,
          customerCity,
          customerSegment,
          registerId: activeRegister?.id,
          items: cart,
          discount: discountVal,
          deliveryFee: deliveryVal,
          payments: effectivePayments,
          defaultCardFee,
          notes,
          isDemo: false,
        },
      );

      setCompletedSale(sale);
      setCart([]);
      setDiscount('0');
      setDeliveryFee('0');
      setPayments([{ method: 'PIX', amount: 0 }]);
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao confirmar venda.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {!activeRegister && (
        <div className="bg-white border border-[#F47721]/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs text-[#10243A]">
            <AlertTriangle className="w-5 h-5 text-[#F47721] shrink-0" />
            <span>
              <strong>Nenhum caixa aberto no momento.</strong> Vendas com pagamento imediato exigem um caixa aberto para registro financeiro.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('cash_register')}
            className="px-3.5 py-2 text-xs font-medium bg-[#10243A] text-white rounded-lg hover:bg-[#193554] whitespace-nowrap cursor-pointer"
          >
            Abrir Caixa Agora
          </button>
        </div>
      )}

      {completedSale && (
        <div className="bg-white border border-[#16A36A]/40 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#16A36A] shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#10243A]">
                Venda {completedSale.saleNumber} confirmada ({formatBRL(completedSale.total)})
              </p>
              <p className="text-xs text-[#64748B]">
                Estoque baixado e movimentações financeiras gravadas atomicamente.
                {(completedSale.cardFeeTotal || 0) > 0 && (
                  <span className="ml-1 font-semibold text-[#C2570D]">
                    Taxa cartão: -{formatBRL(completedSale.cardFeeTotal || 0)} · Líquido: {formatBRL(completedSale.netTotal ?? completedSale.total)}
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportSaleReceiptPDF(completedSale, branch)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              Comprovante PDF
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                `REIS GÁS PRO · Pedido ${completedSale.saleNumber}\nCliente: ${completedSale.customerName}\nTotal: ${formatBRL(completedSale.total)}\nStatus: ${completedSale.paymentStatus}`,
              )}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#CBD5E1] text-[#10243A] rounded-lg hover:bg-[#F8FAFC]"
            >
              <Share2 className="w-4 h-4" />
              Compartilhar WhatsApp
            </a>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Catálogo rápido */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
            <div className="relative">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar produto por nome, SKU ou código de barras..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1769AA]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {activeProducts.length === 0 ? (
              <div className="sm:col-span-2 bg-white border border-[#E2E8F0] rounded-xl p-8 text-center text-xs text-[#64748B]">
                Nenhum produto ativo encontrado para venda.
              </div>
            ) : (
              activeProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={p.fullQty <= 0}
                  onClick={() => addProductToCart(p)}
                  className="bg-white border border-[#E2E8F0] hover:border-[#1769AA] disabled:opacity-50 rounded-xl p-4 text-left transition-colors cursor-pointer flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-[#10243A]">{p.name}</p>
                      <span className="text-xs font-mono-tabular text-[#64748B] shrink-0">{p.sku}</span>
                    </div>
                    <p className="text-xs text-[#64748B] mt-1">
                      Disponível:{' '}
                      <span className={`font-mono-tabular font-semibold ${p.fullQty <= p.minStock ? 'text-[#DC3545]' : 'text-[#16A36A]'}`}>
                        {p.fullQty} {p.unit}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center justify-between mt-4 pt-3 border-t border-[#F1F5F9]">
                    <span className="text-base font-bold font-mono-tabular text-[#1769AA]">
                      {formatBRL(p.salePrice)}
                    </span>
                    <span className="text-xs font-medium text-[#10243A]">+ Adicionar</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Carrinho e Checkout */}
        <form onSubmit={handleConfirmSale} className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-[#1769AA]" />
              <h3 className="text-base font-bold text-[#10243A]">Nova Venda (PDV)</h3>
            </div>
            <span className="text-xs text-[#64748B] font-mono-tabular">{cart.length} item(ns)</span>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#DC3545]/10 border border-[#DC3545]/25 text-xs text-[#DC3545]">
              {error}
            </div>
          )}

          {/* Canal de venda */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#F3F5F8] rounded-lg">
            {(['PRESENCIAL', 'ENTREGA', 'WHATSAPP'] as SaleChannel[]).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannel(ch)}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  channel === ch ? 'bg-[#10243A] text-white' : 'text-[#475569]'
                }`}
              >
                {ch === 'PRESENCIAL' ? 'Presencial' : ch === 'ENTREGA' ? 'Entrega' : 'WhatsApp'}
              </button>
            ))}
          </div>

          {/* Cliente */}
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-[#334155]">Cliente (CRM ou Consumidor Final)</label>
            <select
              value={selectedCustomerId}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white"
            >
              <option value="">Consumidor Final (Avulso)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.personType}) · {c.neighborhood}
                </option>
              ))}
            </select>

            {!selectedCustomerId && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nome do cliente"
                  className="px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg"
                />
                <select
                  value={customerSegment}
                  onChange={(e) => setCustomerSegment(e.target.value as 'RESIDENCIAL' | 'COMERCIAL')}
                  className="px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                >
                  <option value="RESIDENCIAL">Residencial</option>
                  <option value="COMERCIAL">Comercial / PJ</option>
                </select>
              </div>
            )}

            {(channel === 'ENTREGA' || channel === 'WHATSAPP') && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <input
                  type="text"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Telefone *"
                  className="px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg"
                />
                <input
                  type="text"
                  required
                  value={customerNeighborhood}
                  onChange={(e) => setCustomerNeighborhood(e.target.value)}
                  placeholder="Bairro *"
                  className="px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg"
                />
                <input
                  type="text"
                  required
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Endereço completo para entrega *"
                  className="col-span-2 px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg"
                />
              </div>
            )}
          </div>

          {/* Itens do Carrinho */}
          <div className="border-t border-b border-[#E2E8F0] py-3 space-y-2.5 max-h-60 overflow-y-auto">
            {cart.length === 0 ? (
              <p className="text-xs text-[#64748B] text-center py-4">
                Clique nos produtos ao lado para adicionar ao pedido.
              </p>
            ) : (
              cart.map((item) => (
                <div key={item.productId} className="flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#10243A] truncate">{item.productName}</p>
                    <p className="text-[#64748B] font-mono-tabular">
                      {formatBRL(item.unitPrice)} × {item.quantity} ={' '}
                      <strong className="text-[#10243A]">{formatBRL(item.totalPrice)}</strong>
                    </p>
                    {item.isCylinderControlled && (
                      <label className="inline-flex items-center gap-1.5 mt-1 text-[11px] text-[#475569] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.exchangeEmptyCylinder}
                          onChange={() => toggleExchangeCylinder(item.productId)}
                        />
                        {item.exchangeEmptyCylinder
                          ? 'Troca de casco vazio no ato'
                          : 'Venda sem retorno de casco (Comodato)'}
                      </label>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, -1)}
                      className="p-1 border border-[#CBD5E1] rounded hover:bg-[#F3F5F8] cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center font-mono-tabular font-semibold">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, 1)}
                      className="p-1 border border-[#CBD5E1] rounded hover:bg-[#F3F5F8] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, -item.quantity)}
                      className="p-1 text-[#DC3545] hover:bg-[#DC3545]/10 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desconto, Taxa de Entrega e Total */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[#64748B] mb-1">Desconto (R$)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-[#64748B] mb-1">Taxa de Entrega (R$)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono-tabular"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-sm font-semibold text-[#334155]">Total da Venda</span>
            <span className="text-2xl font-bold font-mono-tabular text-[#10243A]">{formatBRL(total)}</span>
          </div>

          {/* Pagamento Dividido */}
          <div className="space-y-2.5 pt-2 border-t border-[#E2E8F0]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#10243A]">Pagamentos (aceita dividido)</span>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#475569] cursor-pointer">
                <input
                  type="checkbox"
                  checked={sellOnCredit}
                  onChange={(e) => setSellOnCredit(e.target.checked)}
                />
                A prazo / Pendente
              </label>
            </div>

            {!sellOnCredit && (
              <div className="space-y-2">
                {payments.map((p, idx) => {
                  const isCard = isCardPaymentMethod(p.method);
                  const currentFee = p.cardFee !== undefined ? p.cardFee : defaultCardFee;
                  return (
                    <div key={idx} className="space-y-1">
                      <div className="flex items-center gap-2">
                        <select
                          value={p.method}
                          onChange={(e) => {
                            const newMethod = e.target.value as PaymentMethod;
                            const next = [...payments];
                            next[idx] = isCardPaymentMethod(newMethod)
                              ? {
                                  ...next[idx],
                                  method: newMethod,
                                  cardFee: isCardPaymentMethod(next[idx].method)
                                    ? next[idx].cardFee ?? defaultCardFee
                                    : defaultCardFee,
                                }
                              : { method: newMethod, amount: next[idx].amount };
                            setPayments(next);
                          }}
                          className="flex-1 px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                        >
                          {PAYMENT_METHODS.map((pm) => (
                            <option key={pm.value} value={pm.value}>
                              {pm.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={p.amount}
                          onChange={(e) => {
                            const next = [...payments];
                            next[idx] = { ...next[idx], amount: Number(e.target.value) };
                            setPayments(next);
                          }}
                          className="w-28 px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg font-mono-tabular"
                        />
                        {payments.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setPayments(payments.filter((_, i) => i !== idx))}
                            className="p-1.5 text-[#DC3545] hover:bg-[#DC3545]/10 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {isCard && (
                        <div className="flex items-center justify-between gap-2 pl-2 pr-1 py-1 bg-[#F47721]/10 border border-[#F47721]/25 rounded-md text-[11px]">
                          <span className="text-[#9A3412] font-medium">
                            Taxa máquina cartão (apenas cartão):
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="text-[#9A3412]">-R$</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={currentFee}
                              onChange={(e) => {
                                const next = [...payments];
                                next[idx] = {
                                  ...next[idx],
                                  cardFee: Math.max(0, Number(e.target.value) || 0),
                                };
                                setPayments(next);
                              }}
                              className="w-16 px-1.5 py-0.5 text-right text-[11px] font-mono-tabular font-semibold border border-[#F47721]/40 rounded bg-white text-[#10243A]"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {cardFeeTotal > 0 && (
                  <div className="p-2.5 rounded-lg bg-[#FFF7ED] border border-[#FDBA74] text-xs space-y-1">
                    <div className="flex justify-between text-[#9A3412]">
                      <span>Desconto Taxa Máquina (Cartão)</span>
                      <span className="font-mono-tabular font-semibold">-{formatBRL(cardFeeTotal)}</span>
                    </div>
                    <div className="flex justify-between text-[#10243A] font-bold">
                      <span>Valor Líquido da Venda</span>
                      <span className="font-mono-tabular text-[#16A36A]">{formatBRL(netTotal)}</span>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs pt-1">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPayments([...payments, { method: 'DINHEIRO', amount: Math.max(0, remaining) }])}
                      className="text-[#1769AA] font-medium hover:underline cursor-pointer"
                    >
                      + Dividir pagamento
                    </button>
                    {payments.length === 1 && total > 0 && (
                      <button
                        type="button"
                        onClick={() => setPayments([{ ...payments[0], amount: total }])}
                        className="text-[#16A36A] font-medium hover:underline cursor-pointer"
                      >
                        Preencher total
                      </button>
                    )}
                  </div>
                  <span className={`font-mono-tabular font-semibold ${remaining > 0 ? 'text-[#C2570D]' : 'text-[#16A36A]'}`}>
                    Restante: {formatBRL(remaining)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || cart.length === 0}
            className="w-full py-2.5 bg-[#F47721] hover:bg-[#DC6616] text-white text-sm font-bold rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Processando transação...' : 'Confirmar Venda'}
          </button>
        </form>
      </div>
    </div>
  );
}
