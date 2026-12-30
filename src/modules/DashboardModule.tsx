import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { SlidersHorizontal, ArrowRight, CheckCircle2, AlertTriangle, PackageX } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { initializeBusinessWorkspace } from '../lib/erpService';
import { t } from '../lib/i18n';
import { formatINR, formatINRCompact, round2 } from '../lib/indianFormat';
import type { LanguageCode, ModuleId } from '../lib/types';
import { btnPrimary, btnSecondary, EmptyState, KpiCard, Modal, PageHeader } from '../components/ui/Primitives';

const CHART_COLORS = ['#1D4ED8', '#0F766E', '#D97706', '#6366F1', '#DC2626', '#475569'];

interface WidgetPrefs {
  kpis: boolean;
  salesPurchase: boolean;
  revenueExpense: boolean;
  gstTrend: boolean;
  customerPie: boolean;
  productPerf: boolean;
  alerts: boolean;
}

const DEFAULT_PREFS: WidgetPrefs = {
  kpis: true,
  salesPurchase: true,
  revenueExpense: true,
  gstTrend: true,
  customerPie: true,
  productPerf: true,
  alerts: true,
};

function monthKey(dateStr?: string): string {
  if (!dateStr || dateStr.length < 7) return 'Unknown';
  const [y, m] = dateStr.slice(0, 7).split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${names[idx]} ${y.slice(2)}`;
}

export function DashboardModule({
  lang,
  fy,
  onNavigate,
  onQuickCreate,
  notify,
}: {
  lang: LanguageCode;
  fy: string;
  onNavigate: (m: ModuleId) => void;
  onQuickCreate: (action: 'invoice' | 'quotation' | 'purchase' | 'customer' | 'product' | 'expense' | 'payment') => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { profile, isOwnerOrManager } = useAuth();
  const {
    kpis,
    hasSettingsDoc,
    settings,
    accounts,
    salesInvoices,
    purchaseInvoices,
    expenses,
    payments,
    products,
    payroll,
    refreshAll,
  } = useErpData();

  const [initializing, setInitializing] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [prefs, setPrefs] = useState<WidgetPrefs>(() => {
    try {
      const saved = localStorage.getItem('sca_dashboard_widgets');
      return saved ? { ...DEFAULT_PREFS, ...JSON.parse(saved) } : DEFAULT_PREFS;
    } catch {
      return DEFAULT_PREFS;
    }
  });

  const toggleWidget = (key: keyof WidgetPrefs) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      localStorage.setItem('sca_dashboard_widgets', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleInit = async () => {
    if (!profile) return;
    setInitializing(true);
    try {
      await initializeBusinessWorkspace(profile, hasSettingsDoc ? settings : null);
      await refreshAll();
      notify('success', `${settings.companyName || 'Shree Car Accessories'} workspace initialized with Indian GST Chart of Accounts and Main Warehouse.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Initialization failed.');
    } finally {
      setInitializing(false);
    }
  };

  // Monthly aggregates from actual DB records
  const monthlyData = useMemo(() => {
    const map = new Map<
      string,
      { month: string; sortKey: string; sales: number; purchases: number; revenue: number; expenses: number; profit: number; gstOut: number; gstIn: number }
    >();

    const ensure = (dateStr?: string) => {
      const sortKey = (dateStr || '').slice(0, 7) || '0000-00';
      const label = monthKey(dateStr);
      if (!map.has(sortKey)) {
        map.set(sortKey, { month: label, sortKey, sales: 0, purchases: 0, revenue: 0, expenses: 0, profit: 0, gstOut: 0, gstIn: 0 });
      }
      return map.get(sortKey)!;
    };

    for (const inv of salesInvoices) {
      if (inv.status === 'cancelled') continue;
      if (!['tax_invoice', 'bill_of_supply', 'export', 'credit_note'].includes(inv.docType)) continue;
      const sign = inv.docType === 'credit_note' ? -1 : 1;
      const bucket = ensure(inv.invoiceDate);
      bucket.sales = round2(bucket.sales + sign * (inv.grandTotal || 0));
      bucket.revenue = round2(bucket.revenue + sign * (inv.taxableTotal || 0));
      bucket.gstOut = round2(bucket.gstOut + sign * ((inv.cgstTotal || 0) + (inv.sgstTotal || 0) + (inv.igstTotal || 0)));
    }

    for (const po of purchaseInvoices) {
      if (po.status === 'cancelled' || !['purchase_invoice', 'purchase_return'].includes(po.docType)) continue;
      const sign = po.docType === 'purchase_return' ? -1 : 1;
      const bucket = ensure(po.docDate);
      bucket.purchases = round2(bucket.purchases + sign * (po.grandTotal || 0));
      bucket.gstIn = round2(bucket.gstIn + sign * ((po.cgstTotal || 0) + (po.sgstTotal || 0) + (po.igstTotal || 0)));
    }

    for (const exp of expenses) {
      if (exp.status !== 'approved') continue;
      const bucket = ensure(exp.expenseDate);
      bucket.expenses = round2(bucket.expenses + (exp.totalAmount || 0));
    }

    for (const slip of payroll) {
      if (slip.status !== 'paid') continue;
      const d = slip.paidDate || `${slip.year}-${String(slip.month).padStart(2, '0')}-01`;
      const bucket = ensure(d);
      bucket.expenses = round2(bucket.expenses + (slip.netSalary || 0));
    }

    return Array.from(map.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .map((row) => ({ ...row, profit: round2(row.revenue - row.purchases - row.expenses) }));
  }, [salesInvoices, purchaseInvoices, expenses, payroll]);

  const customerDistribution = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of salesInvoices) {
      if (inv.status === 'cancelled' || !['tax_invoice', 'bill_of_supply', 'export'].includes(inv.docType)) continue;
      map.set(inv.customerName, round2((map.get(inv.customerName) || 0) + inv.grandTotal));
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [salesInvoices]);

  const productPerf = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of salesInvoices) {
      if (inv.status === 'cancelled' || !['tax_invoice', 'bill_of_supply', 'export'].includes(inv.docType)) continue;
      for (const it of inv.items || []) {
        map.set(it.name, round2((map.get(it.name) || 0) + it.taxableValue));
      }
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name: name.length > 22 ? name.slice(0, 22) + '…' : name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [salesInvoices]);

  const paymentModes = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of payments) {
      if (p.paymentType !== 'receipt') continue;
      const label = p.paymentMode.toUpperCase();
      map.set(label, round2((map.get(label) || 0) + p.amount));
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [payments]);

  const lowStockItems = useMemo(
    () =>
      products.filter(
        (p) => p.itemType === 'product' && p.minStock !== undefined && p.stockQty <= p.minStock
      ),
    [products]
  );

  const overdueInvoices = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return salesInvoices.filter(
      (i) => i.status !== 'cancelled' && i.balanceDue > 0.01 && i.dueDate && i.dueDate < today
    );
  }, [salesInvoices]);

  const needsSetup = !hasSettingsDoc || accounts.length === 0;
  const hasAnyTransactions = monthlyData.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${settings.companyName || 'Shree Car Accessories'} · Dashboard`}
        subtitle={`Financial Year ${fy} · Live figures computed from Firestore transactions`}
        actions={
          <>
            <button onClick={() => setCustomizeOpen(true)} className={btnSecondary}>
              <SlidersHorizontal className="w-4 h-4" />
              Customize Widgets
            </button>
            <button onClick={() => onQuickCreate('invoice')} className={btnPrimary}>
              Create GST Invoice
            </button>
          </>
        }
      />

      {/* First-time setup callout */}
      {needsSetup && isOwnerOrManager && (
        <div className="bg-white dark:bg-[#111827] border border-orange-200 dark:border-orange-900/60 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
              Complete workspace initialization
            </h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Set up {settings.companyName || 'Shree Car Accessories'} default GST tax slabs, invoice numbering series, Main Warehouse, and the 16-account double-entry Chart of Accounts. No fake transactions are created.
            </p>
          </div>
          <button
            onClick={() => void handleInit()}
            disabled={initializing}
            className={btnPrimary}
          >
            {initializing ? 'Initializing...' : t(lang, 'initializeWorkspace')}
          </button>
        </div>
      )}

      {/* 12 Financial KPI Cards */}
      {prefs.kpis && (
        <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
          <KpiCard label={t(lang, 'totalSales')} value={formatINR(kpis.totalSales, 0)} onClick={() => onNavigate('billing')} />
          <KpiCard label={t(lang, 'totalPurchases')} value={formatINR(kpis.totalPurchases, 0)} onClick={() => onNavigate('purchase')} />
          <KpiCard label={t(lang, 'totalRevenue')} value={formatINR(kpis.totalRevenue, 0)} subtext="Taxable sales value" />
          <KpiCard
            label={t(lang, 'grossProfit')}
            value={formatINR(kpis.grossProfit, 0)}
            tone={kpis.grossProfit >= 0 ? 'positive' : 'negative'}
          />
          <KpiCard
            label={t(lang, 'netProfit')}
            value={formatINR(kpis.netProfit, 0)}
            tone={kpis.netProfit >= 0 ? 'positive' : 'negative'}
            subtext="After expenses & payroll"
          />
          <KpiCard label={t(lang, 'totalExpenses')} value={formatINR(kpis.totalExpenses, 0)} onClick={() => onNavigate('expenses')} />
          <KpiCard label={t(lang, 'gstCollected')} value={formatINR(kpis.gstCollected, 0)} tone="accent" subtext="Output GST liability" />
          <KpiCard label={t(lang, 'gstPaid')} value={formatINR(kpis.gstPaid, 0)} subtext="Input Tax Credit" />
          <KpiCard
            label={t(lang, 'receivables')}
            value={formatINR(kpis.accountsReceivable, 0)}
            tone={kpis.accountsReceivable > 0 ? 'warning' : 'default'}
            subtext={`${kpis.unpaidInvoicesCount} unpaid invoice(s)`}
            onClick={() => onNavigate('customers')}
          />
          <KpiCard
            label={t(lang, 'payables')}
            value={formatINR(kpis.accountsPayable, 0)}
            onClick={() => onNavigate('suppliers')}
          />
          <KpiCard label={t(lang, 'cashBalance')} value={formatINR(kpis.cashBalance, 0)} onClick={() => onNavigate('accounting')} />
          <KpiCard label={t(lang, 'bankBalance')} value={formatINR(kpis.bankBalance, 0)} onClick={() => onNavigate('banking')} />
        </section>
      )}

      {/* Alerts & Inventory summary strip */}
      {prefs.alerts && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
                {t(lang, 'businessAlerts')}
              </h2>
              <button
                onClick={() => onNavigate('notifications')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                Open center <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {lowStockItems.slice(0, 3).map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.stockQty <= 0 ? (
                      <PackageX className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    )}
                    <span className="truncate text-slate-800 dark:text-slate-200">
                      {item.name} · {item.stockQty <= 0 ? 'Out of stock' : `Low stock (${item.stockQty} left)`}
                    </span>
                  </div>
                  <button
                    onClick={() => onNavigate('inventory')}
                    className="text-xs text-blue-700 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                  >
                    Restock
                  </button>
                </div>
              ))}
              {overdueInvoices.slice(0, 2).map((inv) => (
                <div key={inv.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                    <span className="truncate text-slate-800 dark:text-slate-200">
                      Overdue: {inv.invoiceNo} ({inv.customerName}) · {formatINR(inv.balanceDue, 0)}
                    </span>
                  </div>
                  <button
                    onClick={() => onNavigate('billing')}
                    className="text-xs text-blue-700 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                  >
                    Collect
                  </button>
                </div>
              ))}
              {kpis.pendingApprovalsCount > 0 && (
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-amber-700 dark:text-amber-400">
                    {kpis.pendingApprovalsCount} pending approval(s) across expenses, POs, or payroll
                  </span>
                  <button
                    onClick={() => onNavigate('expenses')}
                    className="text-xs text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Review
                  </button>
                </div>
              )}
              {lowStockItems.length === 0 && overdueInvoices.length === 0 && kpis.pendingApprovalsCount === 0 && (
                <div className="py-4 flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  All stock levels, invoices, and approvals are currently clear.
                </div>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Inventory Valuation</div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatINR(kpis.inventoryValue, 0)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {products.filter((p) => p.itemType === 'product').length} stocked SKUs · {kpis.lowStockCount} low · {kpis.outOfStockCount} out
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Net GST Liability</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {formatINR(Math.max(0, kpis.gstCollected - kpis.gstPaid), 0)}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Analytics Charts */}
      {!hasAnyTransactions ? (
        <EmptyState
          title="No transaction analytics yet"
          description="Create your first GST invoice, purchase bill, or approved expense to populate live sales, profit & loss, GST collection, and customer distribution charts."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button onClick={() => onQuickCreate('product')} className={btnSecondary}>
                Add Product
              </button>
              <button onClick={() => onQuickCreate('customer')} className={btnSecondary}>
                Add Customer
              </button>
              <button onClick={() => onQuickCreate('invoice')} className={btnPrimary}>
                Create First Tax Invoice
              </button>
            </div>
          }
        />
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {prefs.salesPurchase && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold mb-4">Monthly Sales vs Purchase</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} width={64} />
                    <Tooltip formatter={(v) => formatINR(Number(v), 0)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="sales" name="Sales" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="purchases" name="Purchases" fill="#0F766E" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {prefs.revenueExpense && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold mb-4">Revenue, Expenses &amp; Net Profit Trend</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} width={64} />
                    <Tooltip formatter={(v) => formatINR(Number(v), 0)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#1D4ED8" strokeWidth={2} />
                    <Line type="monotone" dataKey="expenses" name="Expenses" stroke="#DC2626" strokeWidth={2} />
                    <Line type="monotone" dataKey="profit" name="Profit" stroke="#16A34A" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {prefs.gstTrend && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold mb-4">GST Output vs Input Tax Credit</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} width={64} />
                    <Tooltip formatter={(v) => formatINR(Number(v), 0)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="gstOut" name="Output GST" fill="#6366F1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="gstIn" name="Input GST (ITC)" fill="#D97706" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {prefs.customerPie && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold mb-4">Customer Sales Distribution</h3>
              <div className="h-64">
                {customerDistribution.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={customerDistribution} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={86} label={(e) => String(e.name ?? '').slice(0, 12)}>
                        {customerDistribution.map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => formatINR(Number(v), 0)} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-500">No sales invoices yet.</div>
                )}
              </div>
            </div>
          )}

          {prefs.productPerf && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold mb-4">Top Product / Service Sales</h3>
              <div className="h-64">
                {productPerf.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={productPerf} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                      <XAxis type="number" tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} />
                      <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => formatINR(Number(v), 0)} />
                      <Bar dataKey="value" name="Taxable Sales" fill="#0F766E" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-500">No product line items billed yet.</div>
                )}
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="font-display text-sm font-semibold mb-4">Payment Collection by Mode</h3>
            <div className="h-64">
              {paymentModes.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={paymentModes} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={84} label>
                      {paymentModes.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatINR(Number(v), 0)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">No payment receipts logged yet.</div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Widget customization modal */}
      <Modal open={customizeOpen} title="Customize Dashboard Widgets" onClose={() => setCustomizeOpen(false)} size="sm">
        <div className="space-y-2.5 text-sm">
          {(
            [
              ['kpis', 'Financial KPI Cards (12 metrics)'],
              ['alerts', 'Business Alerts & Inventory Valuation'],
              ['salesPurchase', 'Monthly Sales vs Purchase Chart'],
              ['revenueExpense', 'Revenue, Expenses & Profit Trend'],
              ['gstTrend', 'GST Output vs Input Chart'],
              ['customerPie', 'Customer Sales Distribution'],
              ['productPerf', 'Top Product Performance'],
            ] as Array<[keyof WidgetPrefs, string]>
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800 cursor-pointer">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={prefs[key]}
                onChange={() => toggleWidget(key)}
                className="w-4 h-4 accent-blue-700"
              />
            </label>
          ))}
        </div>
      </Modal>
    </div>
  );
}
