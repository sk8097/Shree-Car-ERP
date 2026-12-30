import { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnlineStorefront } from './components/OnlineStorefront';
import { ToastBanner } from './components/ui/Primitives';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErpDataProvider } from './contexts/ErpDataContext';
import { getCurrentFY, type LanguageCode, type ModuleId, type SalesDocType } from './lib/types';
import { AccountingFinanceModule } from './modules/AccountingFinanceModule';
import { BillingSalesModule } from './modules/BillingSalesModule';
import { DashboardModule } from './modules/DashboardModule';
import { DocumentsModule, NotificationsModule, SettingsModule } from './modules/DocumentsNotifSettingsModule';
import { InventoryProductsModule } from './modules/InventoryProductsModule';
import { OnlineShopAdminModule } from './modules/OnlineShopAdminModule';
import { PartiesModule } from './modules/PartiesModule';
import { PurchaseModule } from './modules/PurchaseModule';
import { ReportsModule } from './modules/ReportsModule';
import { StaffPayrollModule } from './modules/StaffPayrollModule';

function detectInitialView(): 'erp' | 'store' {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('shop') === '1' || window.location.hash === '#shop') {
      return 'store';
    }
  } catch {
    // ignore URL read errors
  }
  return 'erp';
}

function ErpWorkspace() {
  const { authReady, firebaseUser, profile } = useAuth();
  const [viewMode, setViewMode] = useState<'erp' | 'store'>(detectInitialView);
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [lang, setLang] = useState<LanguageCode>(() => {
    try {
      return (localStorage.getItem('sca_lang') as LanguageCode) || 'en';
    } catch {
      return 'en';
    }
  });
  const [fy, setFy] = useState<string>(getCurrentFY());
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Quick-create signals
  const [salesSignal, setSalesSignal] = useState<SalesDocType | null>(null);
  const [purchaseSignal, setPurchaseSignal] = useState(false);
  const [customerSignal, setCustomerSignal] = useState(false);
  const [productSignal, setProductSignal] = useState(false);
  const [expenseSignal, setExpenseSignal] = useState(false);
  const [paymentSignal, setPaymentSignal] = useState(false);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      setViewMode(detectInitialView());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const openStorefront = useCallback(() => {
    try {
      window.location.hash = 'shop';
    } catch {
      // ignore
    }
    setViewMode('store');
  }, []);

  const switchToErp = useCallback(() => {
    try {
      if (window.location.hash === '#shop') {
        window.history.replaceState(null, '', window.location.pathname + window.location.search.replace(/([?&])shop=1(&|$)/, (_, p1, p2) => (p2 === '&' ? p1 : '')).replace(/[?&]$/, ''));
      }
    } catch {
      // ignore
    }
    setViewMode('erp');
  }, []);

  const handleChangeLang = (l: LanguageCode) => {
    setLang(l);
    try {
      localStorage.setItem('sca_lang', l);
    } catch {
      // ignore
    }
  };

  const handleQuickCreate = (
    action: 'invoice' | 'quotation' | 'purchase' | 'customer' | 'product' | 'expense' | 'payment'
  ) => {
    if (action === 'invoice') {
      setActiveModule('billing');
      setSalesSignal('tax_invoice');
    } else if (action === 'quotation') {
      setActiveModule('quotations');
      setSalesSignal('quotation');
    } else if (action === 'purchase') {
      setActiveModule('purchase');
      setPurchaseSignal(true);
    } else if (action === 'customer') {
      setActiveModule('customers');
      setCustomerSignal(true);
    } else if (action === 'product') {
      setActiveModule('products');
      setProductSignal(true);
    } else if (action === 'expense') {
      setActiveModule('expenses');
      setExpenseSignal(true);
    } else if (action === 'payment') {
      setActiveModule('payments');
      setPaymentSignal(true);
    }
  };

  // Public Online Shop — accessible with or without ERP login
  if (viewMode === 'store') {
    return (
      <OnlineStorefront
        isErpSignedIn={Boolean(firebaseUser && profile && profile.status === 'active')}
        onSwitchToErp={switchToErp}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] text-sm text-slate-500">
        Loading Shree Car Accessories ERP...
      </div>
    );
  }

  if (!firebaseUser || !profile || profile.status !== 'active') {
    return <AuthScreen onOpenStorefront={openStorefront} />;
  }

  return (
    <ErpDataProvider>
      <AppShell
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        onQuickCreate={handleQuickCreate}
        onOpenStorefront={openStorefront}
        lang={lang}
        onChangeLang={handleChangeLang}
        fy={fy}
        onChangeFy={setFy}
      >
        {activeModule === 'dashboard' && (
          <DashboardModule
            lang={lang}
            fy={fy}
            onNavigate={setActiveModule}
            onQuickCreate={handleQuickCreate}
            notify={notify}
          />
        )}
        {activeModule === 'online_shop' && (
          <OnlineShopAdminModule
            fy={fy}
            onOpenStorefront={openStorefront}
            notify={notify}
          />
        )}
        {(activeModule === 'billing' || activeModule === 'sales' || activeModule === 'quotations') && (
          <BillingSalesModule
            mode={activeModule}
            fy={fy}
            openCreateSignal={salesSignal}
            onClearCreateSignal={() => setSalesSignal(null)}
            notify={notify}
          />
        )}
        {activeModule === 'purchase' && (
          <PurchaseModule
            fy={fy}
            openCreateSignal={purchaseSignal}
            onClearCreateSignal={() => setPurchaseSignal(false)}
            notify={notify}
          />
        )}
        {(activeModule === 'inventory' || activeModule === 'products') && (
          <InventoryProductsModule
            mode={activeModule}
            openCreateSignal={productSignal}
            onClearCreateSignal={() => setProductSignal(false)}
            notify={notify}
          />
        )}
        {(activeModule === 'customers' || activeModule === 'suppliers') && (
          <PartiesModule
            mode={activeModule}
            openCreateSignal={activeModule === 'customers' ? customerSignal : false}
            onClearCreateSignal={() => setCustomerSignal(false)}
            notify={notify}
          />
        )}
        {(activeModule === 'accounting' ||
          activeModule === 'expenses' ||
          activeModule === 'payments' ||
          activeModule === 'banking') && (
          <AccountingFinanceModule
            mode={activeModule}
            openExpenseSignal={expenseSignal}
            openPaymentSignal={paymentSignal}
            onClearSignals={() => {
              setExpenseSignal(false);
              setPaymentSignal(false);
            }}
            notify={notify}
          />
        )}
        {activeModule === 'staff' && <StaffPayrollModule notify={notify} />}
        {activeModule === 'reports' && <ReportsModule fy={fy} />}
        {activeModule === 'documents' && <DocumentsModule notify={notify} />}
        {activeModule === 'notifications' && <NotificationsModule />}
        {activeModule === 'settings' && <SettingsModule notify={notify} />}
      </AppShell>
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </ErpDataProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ErpWorkspace />
      </AuthProvider>
    </ErrorBoundary>
  );
}
