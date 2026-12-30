import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  TrendingUp,
  ReceiptIndianRupee,
  FileText,
  ShoppingCart,
  Boxes,
  Package,
  Users,
  Truck,
  BookOpen,
  Wallet,
  CreditCard,
  Landmark,
  UserCheck,
  BarChart3,
  FolderOpen,
  Bell,
  Settings,
  Search,
  Plus,
  Moon,
  Sun,
  HelpCircle,
  LogOut,
  Menu,
  X,
  Globe,
  RefreshCw,
  Store,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { moduleLabel, t } from '../lib/i18n';
import { formatINR } from '../lib/indianFormat';
import { DEFAULT_BUSINESS_SETTINGS, getFinancialYears, type LanguageCode, type ModuleId } from '../lib/types';
import { BrandEmblem } from './BrandMark';
import { Modal } from './ui/Primitives';

interface NavGroup {
  label: string;
  items: { id: ModuleId; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ id: 'dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Sales & Billing',
    items: [
      { id: 'online_shop', icon: Store },
      { id: 'sales', icon: TrendingUp },
      { id: 'billing', icon: ReceiptIndianRupee },
      { id: 'quotations', icon: FileText },
      { id: 'customers', icon: Users },
    ],
  },
  {
    label: 'Procurement & Stock',
    items: [
      { id: 'purchase', icon: ShoppingCart },
      { id: 'suppliers', icon: Truck },
      { id: 'inventory', icon: Boxes },
      { id: 'products', icon: Package },
    ],
  },
  {
    label: 'Finance & Accounts',
    items: [
      { id: 'accounting', icon: BookOpen },
      { id: 'expenses', icon: Wallet },
      { id: 'payments', icon: CreditCard },
      { id: 'banking', icon: Landmark },
    ],
  },
  {
    label: 'Organization',
    items: [
      { id: 'staff', icon: UserCheck },
      { id: 'reports', icon: BarChart3 },
      { id: 'documents', icon: FolderOpen },
      { id: 'notifications', icon: Bell },
      { id: 'settings', icon: Settings },
    ],
  },
];

export function AppShell({
  activeModule,
  onSelectModule,
  onQuickCreate,
  onOpenStorefront,
  lang,
  onChangeLang,
  fy,
  onChangeFy,
  children,
}: {
  activeModule: ModuleId;
  onSelectModule: (m: ModuleId) => void;
  onQuickCreate: (action: 'invoice' | 'quotation' | 'purchase' | 'customer' | 'product' | 'expense' | 'payment') => void;
  onOpenStorefront: () => void;
  lang: LanguageCode;
  onChangeLang: (l: LanguageCode) => void;
  fy: string;
  onChangeFy: (fy: string) => void;
  children: React.ReactNode;
}) {
  const { profile, logout, canView } = useAuth();
  const {
    settings,
    notifications,
    kpis,
    salesInvoices,
    purchaseInvoices,
    customers,
    suppliers,
    products,
    payments,
    storeOrders,
    refreshAll,
    loading,
  } = useErpData();

  const businessName = settings.companyName?.trim() || DEFAULT_BUSINESS_SETTINGS.companyName;

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sca_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('sca_theme', dark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [dark]);

  const pendingStoreOrders = useMemo(
    () => storeOrders.filter((o) => o.status === 'pending').length,
    [storeOrders]
  );

  const unreadNotifs =
    notifications.filter((n) => !n.read).length +
    kpis.lowStockCount +
    kpis.outOfStockCount +
    kpis.overdueInvoicesCount +
    pendingStoreOrders;

  const fyOptions = useMemo(() => getFinancialYears(), []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const out: { kind: string; title: string; meta: string; module: ModuleId }[] = [];

    for (const inv of salesInvoices) {
      if (
        inv.invoiceNo.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.vehicleNo || '').toLowerCase().includes(q) ||
        (inv.customerPhone || '').toLowerCase().includes(q)
      ) {
        out.push({
          kind: inv.docType === 'quotation' ? 'Quotation' : 'Invoice',
          title: `${inv.invoiceNo} · ${inv.customerName}${inv.vehicleNo ? ` (${inv.vehicleNo})` : ''}`,
          meta: `${formatINR(inv.grandTotal, 0)} · ${inv.status}`,
          module: inv.docType === 'quotation' ? 'quotations' : 'billing',
        });
      }
    }
    for (const po of purchaseInvoices) {
      if (po.docNo.toLowerCase().includes(q) || po.supplierName.toLowerCase().includes(q)) {
        out.push({
          kind: 'Purchase',
          title: `${po.docNo} · ${po.supplierName}`,
          meta: `${formatINR(po.grandTotal, 0)} · ${po.status}`,
          module: 'purchase',
        });
      }
    }
    for (const c of customers) {
      if (
        c.name.toLowerCase().includes(q) ||
        (c.mobile || '').toLowerCase().includes(q) ||
        (c.gstin || '').toLowerCase().includes(q)
      ) {
        out.push({
          kind: 'Customer',
          title: c.name,
          meta: `${c.customerType} · ${c.mobile || c.gstin || c.customerCode}`,
          module: 'customers',
        });
      }
    }
    for (const s of suppliers) {
      if (s.companyName.toLowerCase().includes(q) || (s.mobile || '').toLowerCase().includes(q)) {
        out.push({
          kind: 'Supplier',
          title: s.companyName,
          meta: `${s.supplierCode} · ${s.mobile || s.gstin || ''}`,
          module: 'suppliers',
        });
      }
    }
    for (const p of products) {
      if (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      ) {
        out.push({
          kind: 'Product',
          title: p.name,
          meta: `SKU ${p.sku} · Stock ${p.stockQty} · ${formatINR(p.sellingPrice, 0)}`,
          module: 'products',
        });
      }
    }
    for (const pay of payments) {
      if (
        pay.voucherNo.toLowerCase().includes(q) ||
        pay.partyName.toLowerCase().includes(q) ||
        (pay.referenceNo || '').toLowerCase().includes(q)
      ) {
        out.push({
          kind: 'Payment',
          title: `${pay.voucherNo} · ${pay.partyName}`,
          meta: `${pay.paymentMode.toUpperCase()} · ${formatINR(pay.amount, 0)}`,
          module: 'payments',
        });
      }
    }
    return out.slice(0, 20);
  }, [searchQuery, salesInvoices, purchaseInvoices, customers, suppliers, products, payments]);

  const closePopovers = () => {
    setQuickOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800">
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          onClick={() => {
            onSelectModule('dashboard');
            setMobileNavOpen(false);
          }}
          className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
        >
          <BrandEmblem companyName={businessName} size="sm" />
          <div className="min-w-0 leading-tight">
            <div className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
              {businessName}
            </div>
            {settings.tagline && (
              <div className="text-[10px] font-medium text-orange-600 dark:text-orange-400 tracking-wider truncate">
                {settings.tagline}
              </div>
            )}
          </div>
        </button>
        <button
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => canView(item.id));
          if (!visibleItems.length) return null;
          return (
            <div key={group.label}>
              <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500 tracking-wide">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onSelectModule(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate flex-1 text-left">{moduleLabel(lang, item.id)}</span>
                      {item.id === 'notifications' && unreadNotifs > 0 && (
                        <span className="text-[11px] font-mono tabular-nums text-red-600 dark:text-red-400">
                          {unreadNotifs}
                        </span>
                      )}
                      {item.id === 'online_shop' && pendingStoreOrders > 0 && (
                        <span className="text-[11px] font-mono tabular-nums text-orange-600 dark:text-orange-400 font-semibold">
                          {pendingStoreOrders}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0 text-xs text-slate-500 dark:text-slate-400">
        <div className="font-medium text-slate-700 dark:text-slate-300 truncate">
          {profile?.displayName}
        </div>
        <div className="truncate capitalize">
          {profile?.role} · FY {fy}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 h-screen sticky top-0 no-print">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-64 h-full">{SidebarContent}</div>
          <div className="flex-1 bg-slate-950/50" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 sticky top-0 z-30 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 overflow-hidden">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              onClick={() => setSearchOpen(true)}
              aria-label={t(lang, 'searchPlaceholder')}
              className="flex items-center justify-center sm:justify-start gap-2 w-9 h-9 sm:h-auto sm:w-full sm:max-w-sm sm:px-3 sm:py-1.5 text-sm text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer min-w-0 overflow-hidden shrink-0 sm:shrink"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline truncate">{t(lang, 'searchPlaceholder')}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* FY Selector */}
            <select
              aria-label={t(lang, 'financialYear')}
              value={fy}
              onChange={(e) => onChangeFy(e.target.value)}
              className="hidden lg:block px-2.5 py-1.5 text-xs font-mono font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {fyOptions.map((y) => (
                <option key={y} value={y}>
                  FY {y}
                </option>
              ))}
            </select>

            {/* Language Selector */}
            <div className="hidden md:flex items-center gap-1 border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 rounded-lg px-2 py-1">
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <select
                aria-label="Language"
                value={lang}
                onChange={(e) => onChangeLang(e.target.value as LanguageCode)}
                className="text-xs font-medium bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="en">EN</option>
                <option value="mr">मराठी</option>
                <option value="hi">हिन्दी</option>
              </select>
            </div>

            {/* Online Shop */}
            <button
              onClick={onOpenStorefront}
              title="Open Online Shop"
              aria-label="Open Online Shop"
              className="inline-flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1.5 rounded-lg border border-orange-200 dark:border-orange-900/70 bg-orange-50/70 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-950/60 transition-colors cursor-pointer shrink-0"
            >
              <Store className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden xl:inline text-xs font-medium whitespace-nowrap">Shop</span>
            </button>

            {/* Refresh */}
            <button
              onClick={() => void refreshAll()}
              title={t(lang, 'refresh')}
              aria-label={t(lang, 'refresh')}
              className="hidden sm:inline-flex p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {/* Theme toggle */}
            <button
              onClick={() => setDark((d) => !d)}
              title="Toggle light/dark mode"
              aria-label="Toggle theme"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => {
                  const next = !notifOpen;
                  closePopovers();
                  setNotifOpen(next);
                }}
                aria-label="Notifications"
                className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute top-1 right-1 text-[10px] leading-none font-mono font-semibold text-red-600 dark:text-red-400">
                    {unreadNotifs > 9 ? '9+' : unreadNotifs}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-3 z-40">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-xs font-semibold">{t(lang, 'businessAlerts')}</span>
                    <button
                      onClick={() => {
                        setNotifOpen(false);
                        onSelectModule('notifications');
                      }}
                      className="text-xs text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                    {kpis.outOfStockCount > 0 && (
                      <div className="text-red-700 dark:text-red-400">
                        {kpis.outOfStockCount} product(s) out of stock
                      </div>
                    )}
                    {kpis.lowStockCount > 0 && (
                      <div className="text-amber-700 dark:text-amber-400">
                        {kpis.lowStockCount} product(s) below minimum stock
                      </div>
                    )}
                    {kpis.overdueInvoicesCount > 0 && (
                      <div className="text-red-700 dark:text-red-400">
                        {kpis.overdueInvoicesCount} overdue customer invoice(s)
                      </div>
                    )}
                    {notifications.slice(0, 5).map((n) => (
                      <div key={n.id} className="pt-1 border-t border-slate-100 dark:border-slate-800">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{n.title}</div>
                        <div className="text-slate-500 dark:text-slate-400">{n.message}</div>
                      </div>
                    ))}
                    {unreadNotifs === 0 && (
                      <div className="py-4 text-center text-slate-500 dark:text-slate-400">
                        No active alerts.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Quick Create */}
            <div className="relative">
              <button
                onClick={() => {
                  const next = !quickOpen;
                  closePopovers();
                  setQuickOpen(next);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t(lang, 'quickCreate')}</span>
              </button>
              {quickOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg py-1.5 z-40">
                  {[
                    { key: 'invoice' as const, label: 'Tax Invoice' },
                    { key: 'quotation' as const, label: 'Quotation' },
                    { key: 'purchase' as const, label: 'Purchase Invoice' },
                    { key: 'payment' as const, label: 'Record Payment' },
                    { key: 'customer' as const, label: 'New Customer' },
                    { key: 'product' as const, label: 'New Product' },
                    { key: 'expense' as const, label: 'Log Expense' },
                  ].map((item) => (
                    <button
                      key={item.key}
                      onClick={() => {
                        setQuickOpen(false);
                        onQuickCreate(item.key);
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Profile */}
            <div className="relative">
              <button
                onClick={() => {
                  const next = !profileOpen;
                  closePopovers();
                  setProfileOpen(next);
                }}
                aria-label="User menu"
                className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center overflow-hidden cursor-pointer shrink-0"
              >
                {profile?.photoURL ? (
                  <img
                    src={profile.photoURL}
                    alt={profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  (profile?.displayName || 'U').slice(0, 1).toUpperCase()
                )}
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg py-2 z-40">
                  <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {profile?.displayName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {profile?.email}
                    </div>
                    <div className="text-[11px] text-blue-700 dark:text-blue-400 capitalize mt-0.5">
                      {profile?.role}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      setHelpOpen(true);
                    }}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    {t(lang, 'helpCenter')}
                  </button>
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      void logout();
                    }}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {t(lang, 'signOut')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>

      {/* Global Search Modal */}
      <Modal
        open={searchOpen}
        title="Global Search"
        subtitle="Search across invoices, customers, suppliers, products, SKUs, POs, and payments"
        onClose={() => setSearchOpen(false)}
        size="md"
      >
        <input
          autoFocus
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Type invoice no, phone, SKU, barcode, customer name..."
          className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
        />
        <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
          {searchResults.map((res, i) => (
            <button
              key={i}
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery('');
                onSelectModule(res.module);
              }}
              className="w-full flex items-center justify-between py-2.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {res.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {res.kind} · {res.meta}
                </div>
              </div>
              <span className="text-xs text-blue-700 dark:text-blue-400 ml-3 shrink-0">Open</span>
            </button>
          ))}
          {searchQuery.trim() && searchResults.length === 0 && (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No matching records found.
            </div>
          )}
          {!searchQuery.trim() && (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Start typing to search live Firestore records.
            </div>
          )}
        </div>
      </Modal>

      {/* Help Center Modal */}
      <Modal
        open={helpOpen}
        title={`${businessName} — Quick Guide`}
        onClose={() => setHelpOpen(false)}
        size="md"
      >
        <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">1. Setup &amp; Chart of Accounts</h4>
            <p className="mt-1">
              Click “Initialize Workspace” on the Dashboard or Settings to create default Indian GST accounts, Main Warehouse, and numbering series.
            </p>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">2. Automatic Stock &amp; Accounting</h4>
            <p className="mt-1">
              Creating a Tax Invoice automatically deducts inventory stock, creates permanent stock movement logs, updates customer outstanding balances, and posts balanced CGST/SGST/IGST journal entries.
            </p>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">3. GST Filing Compliance</h4>
            <p className="mt-1">
              Reports → GST Compliance prepares GSTR-1, GSTR-3B, HSN summary, and ITC reconciliation CSV/PDF exports from real transactions. Direct GSTN portal filing requires authorized GSP API credentials configured on a secure backend.
            </p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
