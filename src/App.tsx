import React, { useEffect, useState } from 'react';
import { Flame } from 'lucide-react';
import { LoginView } from './components/auth/LoginView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErpDataProvider } from './contexts/ErpDataContext';
import { canAccessSection, getDefaultSectionForRole } from './lib/permissions';
import { NavSectionId } from './types/erp';
import { AuditView, SettingsView, StaffView } from './views/AdminViews';
import { CashRegisterView } from './views/CashRegisterView';
import { CustomersView } from './views/CustomersView';
import { DailySheetView } from './views/DailySheetView';
import { DashboardView } from './views/DashboardView';
import { DeliveriesView } from './views/DeliveriesView';
import { FinancialView } from './views/FinancialView';
import { FiscalView } from './views/FiscalView';
import { FleetView } from './views/FleetView';
import { MarketingView } from './views/MarketingView';
import { OrdersView } from './views/OrdersView';
import { PosView } from './views/PosView';
import { ProductsView } from './views/ProductsView';
import { ReportsView } from './views/ReportsView';
import { StockView } from './views/StockView';
import { PurchasesView, SuppliersView } from './views/SuppliersPurchasesView';

function ErpShell() {
  const { firebaseUser, branch, authReady, effectiveRole } = useAuth();
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (effectiveRole !== 'PENDING' && !canAccessSection(effectiveRole, activeSection)) {
      setActiveSection(getDefaultSectionForRole(effectiveRole));
    }
  }, [effectiveRole, activeSection]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F3F5F8] flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-[#10243A] text-[#F47721] flex items-center justify-center">
          <Flame className="w-5 h-5" />
        </div>
        <p className="text-sm font-medium text-[#10243A]">Carregando REIS GÁS PRO...</p>
      </div>
    );
  }

  if (!firebaseUser || effectiveRole === 'PENDING') {
    return <LoginView />;
  }

  const safeSection = canAccessSection(effectiveRole, activeSection)
    ? activeSection
    : getDefaultSectionForRole(effectiveRole);

  const renderSection = () => {
    switch (safeSection) {
      case 'dashboard':
        return <DashboardView onNavigate={setActiveSection} />;
      case 'daily_sheet':
        return <DailySheetView />;
      case 'pos':
        return <PosView onNavigate={setActiveSection} />;
      case 'orders':
        return <OrdersView />;
      case 'deliveries':
        return <DeliveriesView />;
      case 'fleet':
        return <FleetView />;
      case 'customers':
        return <CustomersView />;
      case 'products':
        return <ProductsView />;
      case 'stock':
        return <StockView onNavigate={setActiveSection} />;
      case 'purchases':
        return <PurchasesView />;
      case 'suppliers':
        return <SuppliersView />;
      case 'financial':
        return <FinancialView />;
      case 'cash_register':
        return <CashRegisterView />;
      case 'fiscal':
        return <FiscalView />;
      case 'marketing':
        return <MarketingView />;
      case 'reports':
        return <ReportsView />;
      case 'staff':
        return <StaffView />;
      case 'audit':
        return <AuditView />;
      case 'settings':
        return <SettingsView />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F5F8] flex">
      <Sidebar
        activeSection={safeSection}
        onSelect={setActiveSection}
        role={effectiveRole}
        branchName={branch?.branchName || 'Vista Alegre Gás'}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Topbar
          activeSection={safeSection}
          onNavigate={setActiveSection}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {renderSection()}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ErpDataProvider>
          <ErpShell />
        </ErpDataProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
