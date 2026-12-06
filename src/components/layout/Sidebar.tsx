import React from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  Calculator,
  Car,
  ClipboardCheck,
  ClipboardList,
  Factory,
  FileSpreadsheet,
  FileText,
  Flame,
  LayoutDashboard,
  Megaphone,
  Package,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Users,
  UserCog,
  X,
} from 'lucide-react';
import { canAccessSection } from '../../lib/permissions';
import { NavSectionId, UserRole } from '../../types/erp';

export interface NavItem {
  id: NavSectionId;
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Operação', icon: LayoutDashboard },
  { id: 'daily_sheet', label: 'Folha Diária', group: 'Operação', icon: ClipboardCheck },
  { id: 'pos', label: 'PDV / Vendas', group: 'Operação', icon: ShoppingCart },
  { id: 'orders', label: 'Pedidos', group: 'Operação', icon: ClipboardList },
  { id: 'deliveries', label: 'Entregas', group: 'Operação', icon: Truck },
  { id: 'fleet', label: 'Frota e Veículos', group: 'Operação', icon: Car },
  { id: 'customers', label: 'Clientes', group: 'Cadastros', icon: Users },
  { id: 'products', label: 'Produtos', group: 'Cadastros', icon: Package },
  { id: 'stock', label: 'Estoque', group: 'Cadastros', icon: Boxes },
  { id: 'purchases', label: 'Compras', group: 'Suprimentos', icon: ShoppingBag },
  { id: 'suppliers', label: 'Fornecedores', group: 'Suprimentos', icon: Factory },
  { id: 'financial', label: 'Financeiro', group: 'Financeiro & Fiscal', icon: FileSpreadsheet },
  { id: 'cash_register', label: 'Caixa', group: 'Financeiro & Fiscal', icon: Calculator },
  { id: 'fiscal', label: 'Fiscal', group: 'Financeiro & Fiscal', icon: FileText },
  { id: 'marketing', label: 'Marketing', group: 'Gestão', icon: Megaphone },
  { id: 'reports', label: 'Relatórios', group: 'Gestão', icon: BarChart3 },
  { id: 'staff', label: 'Funcionários', group: 'Administração', icon: UserCog },
  { id: 'audit', label: 'Auditoria', group: 'Administração', icon: Activity },
  { id: 'settings', label: 'Configurações', group: 'Administração', icon: Settings },
];

interface SidebarProps {
  activeSection: NavSectionId;
  onSelect: (id: NavSectionId) => void;
  role: UserRole;
  branchName: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  onSelect,
  role,
  branchName,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const allowedItems = NAV_ITEMS.filter((item) => canAccessSection(role, item.id));
  const groups = Array.from(new Set(allowedItems.map((i) => i.group)));

  const content = (
    <div className="flex flex-col h-full bg-[#10243A] text-white w-64 select-none">
      <div className="flex items-center justify-between px-5 h-16 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#F47721] flex items-center justify-center text-white shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight whitespace-nowrap truncate">REIS GÁS PRO</p>
            <p className="text-[11px] text-slate-300 truncate">{branchName}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-300 hover:text-white cursor-pointer"
          aria-label="Fechar menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {groups.map((group) => (
          <div key={group}>
            <p className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">{group}</p>
            <div className="space-y-0.5">
              {allowedItems
                .filter((i) => i.group === group)
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        onCloseMobile();
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#1769AA] text-white'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      <div className="px-4 py-3 border-t border-white/10 text-[11px] text-slate-400">
        REISVIDA · NovaForge Studio
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full">{content}</aside>
        </div>
      )}
    </>
  );
}
