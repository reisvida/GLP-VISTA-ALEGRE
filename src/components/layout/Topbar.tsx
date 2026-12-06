import React, { useMemo, useState } from 'react';
import { Bell, LogOut, Menu, Search, User } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useErpData } from '../../contexts/ErpDataContext';
import { formatBRL } from '../../lib/formatters';
import { canAccessSection, ROLE_LABELS } from '../../lib/permissions';
import { NavSectionId } from '../../types/erp';
import { NAV_ITEMS } from './Sidebar';

interface TopbarProps {
  activeSection: NavSectionId;
  onNavigate: (id: NavSectionId) => void;
  onOpenMobileMenu: () => void;
}

export function Topbar({ activeSection, onNavigate, onOpenMobileMenu }: TopbarProps) {
  const { profile, effectiveRole, logout } = useAuth();
  const {
    products,
    customers,
    sales,
    deliveries,
    financialEntries,
    staff,
  } = useErpData();

  const [searchTerm, setSearchTerm] = useState('');
  const [showNotif, setShowNotif] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);

  const currentNav = NAV_ITEMS.find((n) => n.id === activeSection);

  const notifications = useMemo(() => {
    const items: { id: string; title: string; detail: string; target: NavSectionId }[] = [];

    const lowStock = products.filter((p) => p.status === 'ATIVO' && p.fullQty <= p.minStock);
    if (lowStock.length > 0 && canAccessSection(effectiveRole, 'stock')) {
      items.push({
        id: 'low-stock',
        title: `${lowStock.length} produto(s) no estoque mínimo`,
        detail: lowStock.map((p) => `${p.name} (${p.fullQty})`).slice(0, 2).join(', '),
        target: 'stock',
      });
    }

    const pendingDeliveries = deliveries.filter(
      (d) => d.status === 'AGUARDANDO' || d.status === 'PRONTO_DESPACHO',
    );
    if (pendingDeliveries.length > 0 && canAccessSection(effectiveRole, 'deliveries')) {
      items.push({
        id: 'pending-del',
        title: `${pendingDeliveries.length} entrega(s) aguardando despacho`,
        detail: 'Acesse a central de entregas para atribuir ou acompanhar.',
        target: 'deliveries',
      });
    }

    const todayKey = new Date().toISOString().slice(0, 10);
    const overdue = financialEntries.filter(
      (f) => f.status === 'PENDENTE' && f.dueDate < todayKey,
    );
    if (overdue.length > 0 && canAccessSection(effectiveRole, 'financial')) {
      items.push({
        id: 'overdue-fin',
        title: `${overdue.length} título(s) vencido(s) no financeiro`,
        detail: 'Verifique contas a pagar e a receber em atraso.',
        target: 'financial',
      });
    }

    const pendingStaff = staff.filter((s) => s.role === 'PENDING' || !s.active);
    if (pendingStaff.length > 0 && canAccessSection(effectiveRole, 'staff')) {
      items.push({
        id: 'pending-staff',
        title: `${pendingStaff.length} usuário(s) pendente(s) de aprovação`,
        detail: 'Defina o perfil de acesso na aba Funcionários.',
        target: 'staff',
      });
    }

    return items;
  }, [products, deliveries, financialEntries, staff, effectiveRole]);

  const searchResults = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: { id: string; label: string; meta: string; target: NavSectionId }[] = [];

    for (const p of products) {
      if (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) {
        results.push({
          id: `p-${p.id}`,
          label: p.name,
          meta: `Produto · ${p.sku} · ${formatBRL(p.salePrice)}`,
          target: 'products',
        });
      }
    }
    for (const c of customers) {
      if (c.name.toLowerCase().includes(q) || c.phone.includes(q)) {
        results.push({
          id: `c-${c.id}`,
          label: c.name,
          meta: `Cliente · ${c.neighborhood} · ${c.phone}`,
          target: 'customers',
        });
      }
    }
    for (const s of sales) {
      if (s.saleNumber.toLowerCase().includes(q) || s.customerName.toLowerCase().includes(q)) {
        results.push({
          id: `s-${s.id}`,
          label: `${s.saleNumber} — ${s.customerName}`,
          meta: `Pedido · ${formatBRL(s.total)} · ${s.status}`,
          target: 'orders',
        });
      }
    }
    return results.slice(0, 8);
  }, [searchTerm, products, customers, sales]);

  return (
    <header className="h-16 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-lg text-[#10243A] hover:bg-[#F3F5F8] cursor-pointer"
          aria-label="Abrir menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-base font-bold text-[#10243A] truncate">
            {currentNav?.label || 'REIS GÁS PRO'}
          </h1>
          <p className="text-xs text-[#64748B] truncate hidden sm:block">
            Vista Alegre Gás · Operação em tempo real
          </p>
        </div>
      </div>

      {/* Pesquisa Global */}
      <div className="relative flex-1 max-w-md hidden md:block">
        <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Buscar produto, cliente ou pedido..."
          className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1769AA] focus:bg-white"
        />
        {searchResults.length > 0 && (
          <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#E2E8F0] rounded-lg shadow-lg z-40 py-1 max-h-80 overflow-y-auto">
            {searchResults.map((res) => (
              <button
                key={res.id}
                type="button"
                onClick={() => {
                  if (canAccessSection(effectiveRole, res.target)) {
                    onNavigate(res.target);
                  }
                  setSearchTerm('');
                }}
                className="w-full text-left px-3 py-2 hover:bg-[#F3F5F8] transition-colors cursor-pointer"
              >
                <p className="text-sm font-medium text-[#10243A] truncate">{res.label}</p>
                <p className="text-xs text-[#64748B] truncate">{res.meta}</p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Ações do topo */}
      <div className="flex items-center gap-2 shrink-0">

        {/* Notificações operacionais reais */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowNotif(!showNotif);
              setShowUserMenu(false);
            }}
            className="relative p-2 rounded-lg text-[#475569] hover:bg-[#F3F5F8] transition-colors cursor-pointer"
            aria-label="Notificações operacionais"
          >
            <Bell className="w-5 h-5" />
            {notifications.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F47721] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {notifications.length}
              </span>
            )}
          </button>

          {showNotif && (
            <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E2E8F0] rounded-xl shadow-lg z-40 p-3">
              <p className="text-xs font-semibold text-[#10243A] px-2 pb-2 border-b border-[#E2E8F0]">
                Alertas Operacionais
              </p>
              {notifications.length === 0 ? (
                <p className="text-xs text-[#64748B] p-3">Nenhum alerta operacional no momento.</p>
              ) : (
                <div className="divide-y divide-[#F1F5F9] mt-1">
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        onNavigate(n.target);
                        setShowNotif(false);
                      }}
                      className="w-full text-left p-2 hover:bg-[#F8FAFC] rounded-lg transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[#10243A]">{n.title}</p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">{n.detail}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Usuário */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowUserMenu(!showUserMenu);
              setShowNotif(false);
            }}
            className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-lg hover:bg-[#F3F5F8] transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-[#10243A] text-white flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="text-left hidden sm:block">
              <p className="text-xs font-semibold text-[#10243A] max-w-[140px] truncate">
                {profile?.name || 'Operador'}
              </p>
              <p className="text-[11px] text-[#64748B]">{ROLE_LABELS[effectiveRole]}</p>
            </div>
          </button>

          {showUserMenu && (
            <div className="absolute right-0 mt-2 w-60 bg-white border border-[#E2E8F0] rounded-xl shadow-lg z-40 p-2">
              <div className="px-3 py-2 border-b border-[#E2E8F0] mb-1">
                <p className="text-xs font-semibold text-[#10243A] truncate">{profile?.name}</p>
                <p className="text-[11px] text-[#64748B] truncate">{profile?.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowUserMenu(false);
                  logout();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#DC3545] hover:bg-[#DC3545]/10 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Encerrar sessão
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
